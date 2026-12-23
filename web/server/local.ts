// The API on this computer, beside the pages, for «vite» and «vite preview» only: the site's host runs createApi() by
// itself. On its own it is the demo server (demo.ts); with «--mode neon» it uses the database of .env.local.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'

async function toRequest(req: IncomingMessage, site: string): Promise<Request> {
  const parts: Buffer[] = []
  for await (const part of req as AsyncIterable<Buffer>) parts.push(part)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(':')) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(parts)
  return new Request(new URL(req.url!, site), { method: req.method, headers, body })
}

async function answer(res: ServerResponse, r: Response) {
  res.statusCode = r.status
  r.headers.forEach((v, k) => { if (k !== 'set-cookie') res.setHeader(k, v) })
  const cookies = r.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  res.end(Buffer.from(await r.arrayBuffer()))
}

/** Loaded on the first request, so nothing of the server is read for a build. */
async function start(site: string, neon: boolean, root: string) {
  const { createApi } = await import('./api.ts')
  const from = new WeakMap<Request, string>()
  const clientIp = (req: Request) => from.get(req) ?? null
  if (neon) {
    const { accountsDb, registryDb } = await import('./db.ts')
    const env = loadEnv('', root, '')
    for (const k of ['DATABASE_URL', 'REGISTRY_URL', 'AUTH_SECRET', 'LOG_KEY']) if (!env[k]) throw new Error(`${k} is missing from .env.local: run «npm run setup-db»`)
    const api = createApi({ db: accountsDb(env.DATABASE_URL).db, registry: registryDb(env.REGISTRY_URL), secret: env.AUTH_SECRET, logKey: env.LOG_KEY, url: site, clientIp })
    return { api, from, demo: null }
  }
  const { demoDatabase } = await import('./demo.ts')
  const secret = 'the demo server only: no real account'
  const demo = await demoDatabase({ secret, url: site })
  return { api: createApi({ db: demo.db, registry: demo.run, secret, logKey: secret, url: site, clientIp }), from, demo }
}

export function localApi(): Plugin {
  // The browser tests run several at a time: each worker names itself and gets a demo server of its own.
  const servers = new Map<string, ReturnType<typeof start>>()
  const attach = ({ middlewares, httpServer, config }: ViteDevServer | PreviewServer) => {
    const run = (worker = '') => {
      const site = `http://localhost:${(httpServer!.address() as AddressInfo).port}`
      const neon = config.mode === 'neon'
      const name = neon ? '' : worker
      let started = servers.get(name)
      if (!started) servers.set(name, started = start(site, neon, config.root))
      return started.then(s => ({ ...s, site }))
    }
    // The first request should not wait for the database.
    httpServer?.once('listening', () => { run().catch(e => config.logger.error(`api: ${(e as Error).message}`)) })
    middlewares.use(async (req, res, next) => {
      const path = req.url ?? ''
      if (!path.startsWith('/api/') && !path.startsWith('/__demo/')) return next()
      try {
        const { api, from, demo, site } = await run(String(req.headers['x-sjel-worker'] ?? ''))
        if (path.startsWith('/api/')) {
          const request = await toRequest(req, site)
          if (req.socket.remoteAddress) from.set(request, req.socket.remoteAddress)
          return await answer(res, await api(request))
        }
        // For the browser tests: a fresh start, and the log as it is stored. The demo server only.
        if (demo && path === '/__demo/reset' && req.method === 'POST') return await answer(res, Response.json(await demo.reset() ?? null))
        if (demo && path === '/__demo/log') return await answer(res, Response.json(await demo.entries()))
        await answer(res, new Response(null, { status: 404 }))
      } catch (e) {
        config.logger.error(`api: ${(e as Error).message}`)
        await answer(res, Response.json({ error: 'failed' }, { status: 500 }))
      }
    })
  }
  return { name: 'sjel-local-api', apply: (_c, { command, isPreview }) => command === 'serve' || !!isPreview, configureServer: attach, configurePreviewServer: attach }
}
