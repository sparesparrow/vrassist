#!/usr/bin/env node
// Ozvěna relay: takes Wi-Fi readings that arrive through Join (Tasker task "OZ Relay" posts them to
// /ozvena/ingest) and streams them to Ozvěna pages over Server-Sent Events. It also serves dist/, so
// the PICO Browser opens one HTTPS address and needs no cross-origin setup. No dependencies; Node 18+.
//
//   node ozvena-relay.mjs [--port 8791] [--host 0.0.0.0] [--cert C --key K]
//                         [--ingest-port 8792] [--token-file F] [--dist DIR]
//
// Two listeners:
//  - public (--port, HTTPS with --cert/--key): the page, GET /ozvena/status, GET /ozvena/stream.
//    POST /ozvena/ingest works here too, but only with the token.
//  - ingest (--ingest-port, plain HTTP on 127.0.0.1 only): POST /ozvena/ingest from Tasker on this phone.
// Every ingest needs the X-Token header (token file, created with mode 600 on first start).
// Readings are untrusted data: each one is checked with Live.validate from dist/live.js and re-serialised.
import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MAX_BODY = 16 * 1024
const KEEP_MS = 60_000
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }

export function loadLive(dist) {
  const ctx = vm.createContext({})
  return vm.runInContext(fs.readFileSync(path.join(dist, 'live.js'), 'utf8') + '\nLive', ctx)
}

export function readToken(file) {
  try {
    const t = fs.readFileSync(file, 'utf8').trim()
    if (/^[A-Za-z0-9_-]{16,128}$/.test(t)) return t
    throw new Error(`token in ${file} has unexpected characters or length`)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const t = crypto.randomBytes(24).toString('base64url')
  fs.writeFileSync(file, t + '\n', { mode: 0o600 })
  return t
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export function createRelay({ dist = path.join(HERE, '..', 'dist'), token, now = () => Date.now(), log = () => {} }) {
  const Live = loadLive(dist)
  const root = path.resolve(dist)
  const clients = new Set()
  let recent = [], received = 0, rejected = 0

  function event(msg, sent) {
    // Both timestamps come from this clock, including after a reconnect.
    return `event: m\ndata: ${JSON.stringify({ ...msg, st: sent })}\n\n`
  }

  function prune(time) {
    recent = recent.filter(m => m.rt > time - KEEP_MS)
  }

  function ingest(text) {
    const msg = Live.validate(String(text).trim())
    msg.rt = now()
    prune(msg.rt)
    recent.push(msg)
    received++
    const line = event(msg, msg.rt)
    for (const res of clients) res.write(line)
    return msg
  }

  function send(res, code, body, type = 'application/json') {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' })
    res.end(typeof body === 'string' ? body : JSON.stringify(body))
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0
      const parts = []
      req.on('data', c => {
        size += c.length
        if (size > MAX_BODY) { req.removeAllListeners('data'); req.resume(); reject(Object.assign(new Error('body too large'), { code: 413 })) }
        else parts.push(c)
      })
      req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
      req.on('error', reject)
    })
  }

  function serveFile(req, res, pathname) {
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
    const file = path.resolve(root, '.' + rel)
    if (!file.startsWith(root + path.sep)) return send(res, 404, { error: 'not found' })
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, { error: 'not found' })
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
      if (req.method === 'HEAD') return res.end()
      fs.createReadStream(file).pipe(res)
    })
  }

  function handler({ ingestOnly = false } = {}) {
    return async (req, res) => {
      try {
        const url = new URL(req.url, 'http://relay')
        if (url.pathname === '/ozvena/ingest') {
          if (req.method === 'OPTIONS') return send(res, 204, '')
          if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
          if (!sameToken(req.headers['x-token'], token)) { rejected++; return send(res, 401, { error: 'bad token' }) }
          const body = await readBody(req)
          let msg
          try { msg = ingest(body) } catch (e) { rejected++; log(`rejected: ${e.message}`); return send(res, 400, { error: e.message }) }
          log(`${msg.src}: ${Object.keys(msg.rssi).concat(Object.keys(msg.motion)).join(',')} -> ${clients.size} page(s)`)
          return send(res, 202, { ok: true, pages: clients.size })
        }
        if (ingestOnly) return send(res, 404, { error: 'ingest only' })
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'GET only' })
        if (url.pathname === '/ozvena/status') {
          prune(now())
          return send(res, 200, { ozvena: 1, pages: clients.size, received, rejected, last: recent.at(-1)?.rt ?? null })
        }
        if (url.pathname === '/ozvena/stream') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive',
            'Access-Control-Allow-Origin': '*', 'X-Accel-Buffering': 'no' })
          res.write('retry: 3000\n\n')
          const sent = now()
          prune(sent)
          for (const m of recent) res.write(event(m, sent))
          clients.add(res)
          req.on('close', () => clients.delete(res))
          return
        }
        return serveFile(req, res, url.pathname)
      } catch (e) {
        return send(res, e.code === 413 ? 413 : 500, { error: e.code === 413 ? 'body too large' : 'server error' })
      }
    }
  }

  const beat = setInterval(() => { for (const res of clients) res.write(': ping\n\n') }, 15000)
  beat.unref()
  return { handler, ingest, clients, close: () => { clearInterval(beat); for (const r of clients) r.end() } }
}

function parseArgs(argv) {
  const a = { port: 8791, host: '0.0.0.0', ingestPort: 8792,
    tokenFile: path.join(os.homedir(), '.config', 'ozvena', 'relay-token'), dist: path.join(HERE, '..', 'dist') }
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(`${k} needs a value`); return argv[++i] }
    if (k === '--port') a.port = Number(v())
    else if (k === '--host') a.host = v()
    else if (k === '--ingest-port') a.ingestPort = Number(v())
    else if (k === '--token-file') a.tokenFile = v()
    else if (k === '--dist') a.dist = v()
    else if (k === '--cert') a.cert = v()
    else if (k === '--key') a.key = v()
    else if (k === '-h' || k === '--help') { a.help = true }
    else throw new Error(`unknown option ${k}`)
  }
  return a
}

async function main() {
  let a
  try { a = parseArgs(process.argv.slice(2)) } catch (e) { console.error(e.message); process.exit(2) }
  if (a.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].replace(/^#!.*\n/, '').replace(/^\/\/ ?/gm, '')); return }
  const token = readToken(a.tokenFile)
  const relay = createRelay({ dist: a.dist, token, log: m => console.log(new Date().toISOString(), m) })
  const tls = a.cert && a.key ? { cert: fs.readFileSync(a.cert), key: fs.readFileSync(a.key) } : null
  const pub = tls ? https.createServer(tls, relay.handler()) : http.createServer(relay.handler())
  pub.listen(a.port, a.host, () => console.log(`page and stream: ${tls ? 'https' : 'http'}://${a.host}:${a.port}/` +
    (tls ? '' : '  (plain HTTP: WebXR on PICO needs --cert/--key)')))
  if (a.ingestPort) {
    http.createServer(relay.handler({ ingestOnly: true })).listen(a.ingestPort, '127.0.0.1',
      () => console.log(`ingest for Tasker: http://127.0.0.1:${a.ingestPort}/ozvena/ingest (token in ${a.tokenFile})`))
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
