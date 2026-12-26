// npm run setup-db     prepares the server's database: account tables, and the two roles the server signs in as.
// Uses the owner's link (DIRECT_URL in .env.local) and writes the server's own links and secret there, never on
// screen. Safe to run again: what exists is kept.
import { randomBytes } from 'node:crypto'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const ENV = fileURLToPath(new URL('../.env.local', import.meta.url))
const file = (name: string) => fileURLToPath(new URL(`../server/${name}`, import.meta.url))
const owner = process.env.DIRECT_URL
if (!owner) throw new Error('DIRECT_URL is missing from .env.local')

/** Puts a value in .env.local, replacing the line that holds it now. */
function setEnv(name: string, value: string) {
  const text = readFileSync(ENV, 'utf8')
  const line = `${name}="${value}"`
  const at = new RegExp(`^${name}=.*$`, 'm')
  if (at.test(text)) writeFileSync(ENV, text.replace(at, () => line))
  else appendFileSync(ENV, `${text.endsWith('\n') ? '' : '\n'}${line}\n`)
}

/** Creates the role unless the link in .env.local already signs in as it. Made in SQL: a role made in Neon's console may read everything. */
async function role(client: pg.Client, name: string, env: string) {
  const now = process.env[env]
  if (now && new URL(now).username === name) return
  const password = randomBytes(32).toString('hex')
  const exists = (await client.query('select 1 from pg_roles where rolname = $1', [name])).rowCount
  await client.query(`${exists ? 'alter' : 'create'} role ${name} login password '${password}'`)
  const url = new URL(owner!)
  url.username = name
  url.password = password
  // The pooled address of the same database, for an app with many short connections.
  if (url.hostname.endsWith('.neon.tech')) url.hostname = url.hostname.replace('.', '-pooler.')
  setEnv(env, url.href)
  console.log(`${name}: ${env}`)
}

const client = new pg.Client({ connectionString: owner })
await client.connect()
try {
  await migrate(drizzle({ client }), { migrationsFolder: file('migrations') })
  await role(client, 'sjel_app', 'DATABASE_URL')
  await role(client, 'sjel_reader', 'REGISTRY_URL')
  await client.query(`
    grant usage on schema app to sjel_app;
    grant select, insert, update, delete on app."user", app.session, app.account, app.verification, app.login_attempt, app.usage to sjel_app;
    grant select, insert on app.log to sjel_app; -- the access log is never changed; old entries go by prune_log only
    grant execute on function app.prune_log() to sjel_app;
    -- A query that hangs is stopped instead of holding its connection.
    alter role sjel_app set statement_timeout = '30s';
    alter role sjel_reader set statement_timeout = '30s';`)
  const loaded = (await client.query("select 1 from pg_namespace where nspname = 'registry'")).rowCount
  if (loaded) await client.query(readFileSync(file('grants.sql'), 'utf8'))
  // LOG_KEY: must stay the same, or people can no longer be found in the older part of the log.
  for (const name of ['AUTH_SECRET', 'LOG_KEY']) if (!process.env[name]) setEnv(name, randomBytes(32).toString('hex'))
  console.log('ready')
} finally {
  await client.end()
}
