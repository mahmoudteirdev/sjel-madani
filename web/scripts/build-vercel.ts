// npm run build-vercel     makes .vercel/output, the only folder that is sent to Vercel («vercel deploy --prebuilt»):
// the pages, and the API as one file. Nothing else of the project leaves this computer. The format is Vercel's Build
// Output API; its own builder gave no output for this project's TypeScript files.
import { rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const out = '.vercel/output'
const json = (file: string, data: object) => writeFileSync(`${out}/${file}`, JSON.stringify(data, null, 2))

rmSync(out, { recursive: true, force: true })
await build({ build: { outDir: `${out}/static` } })
await build({
  configFile: false,
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'server/vercel.ts', outDir: `${out}/functions/api.func`, target: 'node26', rolldownOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } } },
})

// Frankfurt, beside the database. Answers are streamed: a whole one may not be over 4.5 MB, and a large export is.
json('functions/api.func/.vc-config.json', { runtime: 'nodejs26.x', handler: 'index.mjs', launcherType: 'Nodejs', supportsResponseStreaming: true, regions: ['fra1'], maxDuration: 60 })
json('config.json', {
  version: 3,
  routes: [
    {
      src: '/.*',
      headers: {
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff',
        'x-robots-tag': 'noindex, nofollow',
      },
      continue: true,
    },
    { src: '/assets/.*', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/api/.*', dest: '/api' },
    { handle: 'filesystem' },
  ],
})
