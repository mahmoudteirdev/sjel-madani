import { createReadStream, statSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// للتطوير فقط: يقدّم ملف الفهرس المحلي على /__dev/index.sqlite إذا عُيّن SJEL_INDEX،
// ليُستورد في المتصفح دون اختيار ملف يدويًا. لا يدخل في البناء (apply: 'serve').
const devIndex = (): Plugin => ({
  name: 'sjel-dev-index',
  apply: 'serve',
  configureServer(server) {
    const file = process.env.SJEL_INDEX
    if (!file) return
    server.middlewares.use('/__dev/index.sqlite', (_req, res) => {
      res.setHeader('Content-Type', 'application/octet-stream')
      res.setHeader('Content-Length', statSync(file).size)
      res.setHeader('Cache-Control', 'no-store')
      createReadStream(file).pipe(res)
    })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), devIndex()],
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
})
