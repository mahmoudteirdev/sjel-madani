// The API on Vercel: one function for every POST /api/<name>. All it does is give createApi() what only the host knows.
import { attachDatabasePool } from '@vercel/functions'
import { createApi } from './api.ts'
import { accountsDb, registryDb } from './db.ts'

const env = (name: string) => {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set`)
  return v
}

const accounts = accountsDb(env('DATABASE_URL'))
// Vercel suspends the server between requests: idle connections are closed first, not found dead afterwards.
attachDatabasePool(accounts.pool)

// Made once and kept between requests: the database pool, and the employees directory in memory.
const api = createApi({
  db: accounts.db,
  registry: registryDb(env('REGISTRY_URL')),
  secret: env('AUTH_SECRET'),
  logKey: env('LOG_KEY'),
  // The site's one address, set by Vercel; never taken from the request, which a visitor can write.
  url: `https://${env('VERCEL_PROJECT_PRODUCTION_URL')}`,
  // Vercel overwrites this header with the visitor's real address.
  clientIp: req => req.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || null,
})

export default { fetch: api }
