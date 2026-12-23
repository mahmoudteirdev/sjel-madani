// npx drizzle-kit generate    after a change in server/accounts.schema.ts; npm run setup-db applies the result.
import { defineConfig } from 'drizzle-kit'

export default defineConfig({ dialect: 'postgresql', schema: './server/accounts.schema.ts', out: './server/migrations', casing: 'snake_case' })
