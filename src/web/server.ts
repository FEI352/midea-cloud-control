import { spawn } from 'node:child_process'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { hostname } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { registerAirConditionerHandlers } from '../main/air-conditioner/ac-ipc'
import { registerAirConditionerPresetHandlers } from '../main/air-conditioner/ac-preset-ipc'
import { registerAuthHandlers } from '../main/auth/auth-ipc'
import { hasSession } from '../main/auth/auth-service'
import { registerDevicesHandlers } from '../main/devices/devices-ipc'
import { getDataDir, getRegisteredIpcHandlers } from './electron-shim'

const HOST = process.env.MIDEA_HOST || '127.0.0.1'
const PORT = Number(process.env.MIDEA_PORT || 3842)
const SYNC_CMD = (process.env.MIDEA_SYNC_CMD || '').trim()
const MAX_BODY_BYTES = 256 * 1024

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const PUBLIC_DIR = resolve(process.env.MIDEA_PUBLIC_DIR || join(__dirname, 'public'))

const STATE_MUTATING_CHANNELS = new Set([
  'auth:login-with-password',
  'auth:login-with-sms-code',
  'auth:logout',
  'air-conditioner:control',
  'air-conditioner-presets:save-current',
  'air-conditioner-presets:rename',
  'air-conditioner-presets:overwrite',
  'air-conditioner-presets:remove',
  'air-conditioner-presets:apply'
])

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8'
}

let syncTimer: NodeJS.Timeout | undefined
let syncRunning = false
let syncQueued = false

function scheduleStateSync(): void {
  if (!SYNC_CMD) return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    syncTimer = undefined
    runStateSync()
  }, 1500)
}

function runStateSync(): void {
  if (!SYNC_CMD) return
  if (syncRunning) {
    syncQueued = true
    return
  }
  syncRunning = true
  const child = spawn('/bin/bash', ['-c', SYNC_CMD], {
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let errOut = ''
  child.stderr.on('data', (chunk: Buffer) => {
    errOut += chunk.toString('utf8')
  })
  child.on('close', (code) => {
    syncRunning = false
    if (code !== 0) {
      console.error(`[midea-web] state sync exited ${String(code)}: ${errOut.trim().slice(0, 200)}`)
    }
    if (syncQueued) {
      syncQueued = false
      runStateSync()
    }
  })
  child.on('error', (err) => {
    syncRunning = false
    console.error('[midea-web] state sync spawn error:', err.message)
  })
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store'
  })
  res.end(body)
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer)
    total += buf.length
    if (total > MAX_BODY_BYTES) {
      throw new Error('payload_too_large')
    }
    chunks.push(buf)
  }
  if (total === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function serveStatic(req: IncomingMessage, res: ServerResponse, urlPath: string): void {
  const decoded = decodeURIComponent(urlPath.split('?')[0] || '/')
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  let filePath = resolve(PUBLIC_DIR, rel)

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    if (decoded.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: 'not_found' })
      return
    }
    filePath = join(PUBLIC_DIR, 'index.html')
    if (!existsSync(filePath)) {
      res.writeHead(503)
      res.end('Frontend bundle missing')
      return
    }
  }

  const ext = extname(filePath).toLowerCase()
  const mime = MIME_TYPES[ext] || 'application/octet-stream'
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff'
  }

  if (rel === 'sw.js' || rel === 'manifest.webmanifest') {
    headers['Cache-Control'] = 'no-store, no-cache, must-revalidate'
    if (rel === 'sw.js') headers['Service-Worker-Allowed'] = '/'
  } else if (rel.startsWith('assets/')) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable'
  } else {
    headers['Cache-Control'] = 'public, max-age=0, must-revalidate'
  }

  const st = statSync(filePath)
  headers['Content-Length'] = String(st.size)
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(filePath).pipe(res)
}

// Register all upstream IPC handlers verbatim
getDataDir()
registerAuthHandlers()
registerDevicesHandlers()
registerAirConditionerHandlers()
registerAirConditionerPresetHandlers()
const rpcHandlers = getRegisteredIpcHandlers()
const startedAt = Date.now()

const server = createServer(async (req, res) => {
  try {
    const urlPath = req.url || '/'

    if ((req.method === 'GET' || req.method === 'HEAD') && urlPath.split('?')[0] === '/healthz') {
      const loggedIn = await hasSession().catch(() => false)
      sendJson(res, 200, {
        ok: true,
        service: 'midea-cloud-control-web',
        node: hostname(),
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        dataDir: getDataDir(),
        loggedIn,
        channels: rpcHandlers.size
      })
      return
    }

    if (req.method === 'POST' && urlPath.split('?')[0] === '/api/rpc') {
      let body: unknown
      try {
        body = await readJsonBody(req)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'invalid_json'
        sendJson(res, msg === 'payload_too_large' ? 413 : 400, { ok: false, error: msg })
        return
      }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        sendJson(res, 400, { ok: false, error: 'invalid_rpc_payload' })
        return
      }
      const record = body as Record<string, unknown>
      const channel = typeof record.channel === 'string' ? record.channel : ''
      const args = Array.isArray(record.args) ? record.args : []
      const handler = rpcHandlers.get(channel)
      if (!handler) {
        sendJson(res, 404, { ok: false, error: `unknown_channel:${channel}` })
        return
      }
      const result = await handler(null, ...args)
      if (STATE_MUTATING_CHANNELS.has(channel)) {
        scheduleStateSync()
      }
      sendJson(res, 200, { ok: true, result })
      return
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, urlPath)
      return
    }

    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
  } catch (error) {
    console.error('[midea-web] request error:', error)
    if (!res.headersSent) {
      sendJson(res, 500, {
        ok: false,
        error: error instanceof Error ? error.message : 'internal_error'
      })
    }
  }
})

server.listen(PORT, HOST, () => {
  console.log(
    `[midea-web] listening on http://${HOST}:${String(PORT)} | data=${getDataDir()} | public=${PUBLIC_DIR} | channels=${String(rpcHandlers.size)} | sync=${SYNC_CMD ? 'enabled' : 'off'}`
  )
})
