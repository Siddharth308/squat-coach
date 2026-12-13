import react from '@vitejs/plugin-react'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Dev-only: POST /__evidence?name=file.jpg with a body saves it to docs/evidence/.
 * Used to export annotated frames and measurements as submission evidence.
 */
function evidenceSaver(): Plugin {
  return {
    name: 'evidence-saver',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__evidence', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
        const name = basename(new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '')
        if (!/^[\w.-]+\.(jpg|png|json|md|bin)$/.test(name)) { res.statusCode = 400; res.end('bad name'); return }
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          const dir = join(server.config.root, 'docs', 'evidence')
          mkdirSync(dir, { recursive: true })
          writeFileSync(join(dir, name), Buffer.concat(chunks))
          res.end('ok')
        })
      })
    },
  }
}

/**
 * Dev-only: serves api/assess.ts at /api/assess, as Vercel does in production.
 * The module is loaded per request, so edits to it (and to skill/rules.json, read from disk) apply at once.
 */
function apiRoutes(): Plugin {
  return {
    name: 'api-routes',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/assess', async (req, res) => {
        try {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const request = new Request('http://localhost/api/assess', {
            method: req.method,
            headers: { 'content-type': req.headers['content-type'] ?? 'application/json' },
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          })
          const mod = await server.ssrLoadModule('/api/assess.ts')
          if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
          const response: Response = await mod.POST(request)
          res.statusCode = response.status
          res.setHeader('content-type', response.headers.get('content-type') ?? 'application/json')
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(err) }))
        }
      })
    },
  }
}

/**
 * Dev-only: serves ../test-videos at /test-videos. Kept out of public/ so the downloaded
 * videos are never copied into a production build or uploaded on deploy.
 */
function testVideos(): Plugin {
  return {
    name: 'test-videos',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/test-videos', (req, res, next) => {
        const name = basename(decodeURIComponent(new URL(req.url ?? '', 'http://x').pathname))
        const file = join(server.config.root, '..', 'test-videos', name)
        if (!/\.(mp4|webm|mov)$/.test(name) || !existsSync(file)) return next()
        res.setHeader('content-type', name.endsWith('.webm') ? 'video/webm' : 'video/mp4')
        res.setHeader('content-length', String(statSync(file).size))
        createReadStream(file).pipe(res)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Make ANTHROPIC_API_KEY from .env.local (gitignored) visible to the dev API route. Never exposed to the browser:
  // only VITE_-prefixed variables reach client code.
  const env = loadEnv(mode, process.cwd(), 'ANTHROPIC_')
  for (const [k, v] of Object.entries(env)) process.env[k] ??= v
  return { plugins: [react(), evidenceSaver(), apiRoutes(), testVideos()] }
})
