// The two databases of the server, on Neon. Each link signs in as a role that can do only its own job (setup-db.ts).
import { neon, Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import * as schema from './accounts.schema.ts'
import type { Db } from './accounts.ts'
import type { Run } from './query.ts'

/** Accounts: a pool, since some changes need a transaction. */
export const accountsDb = (url: string) => {
  const pool = new Pool({ connectionString: url })
  // A connection lost while idle: the pool makes another. Without a listener it would end the process.
  pool.on('error', (e: Error) => console.error('db', e.name))
  return { db: drizzle({ client: pool, schema, casing: 'snake_case' }) as Db, pool, close: () => pool.end() }
}

/** The registry: single read-only queries over HTTP. */
export function registryDb(url: string): Run {
  const sql = neon(url)
  return (query, params) => sql.query(query, params)
}
