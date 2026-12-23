// The whole server's database in memory, with the fictional demo index and three fictional accounts: for trying the
// app and for the browser tests, without a connection. Never part of a build.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { asc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { loadPostgres } from '../scripts/load-postgres.ts'
import type { Role } from '../src/auth/accounts.ts'
import { createAuth, createUser, type Db } from './accounts.ts'
import * as schema from './accounts.schema.ts'
import { ACCOUNTS } from './demo-accounts.ts'
import type { Run } from './query.ts'

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export async function demoDatabase(options: { secret: string; url: string }) {
  const index = file('../../demo-index.sqlite')
  if (!existsSync(index)) throw new Error('demo-index.sqlite is missing: run «npm run build-demo-index»')
  const pglite = new PGlite()
  const run: Run = async (sql, params) => (await pglite.query<Record<string, unknown>>(sql, params)).rows
  const sqlite = new DatabaseSync(index, { readOnly: true })
  await loadPostgres(sqlite, run, sql => pglite.exec(sql))
  sqlite.close()
  await migrate(drizzle({ client: pglite }), { migrationsFolder: file('./migrations') })

  const db = drizzle({ client: pglite, schema, casing: 'snake_case' }) as unknown as Db
  const auth = createAuth(db, options)
  for (const role of Object.keys(ACCOUNTS) as Role[]) await createUser(db, auth, { ...ACCOUNTS[role], role, mustChange: false })
  const users = await db.select().from(schema.user), passwords = await db.select().from(schema.account)

  return {
    db, run,
    /** As at the start: the three accounts, nobody signed in, an empty log. */
    async reset() {
      for (const t of [schema.log, schema.usage, schema.loginAttempt, schema.user]) await db.delete(t)
      await db.insert(schema.user).values(users)
      await db.insert(schema.account).values(passwords)
    },
    /** The log exactly as stored. */
    entries: () => db.select().from(schema.log).orderBy(asc(schema.log.seq)),
  }
}
