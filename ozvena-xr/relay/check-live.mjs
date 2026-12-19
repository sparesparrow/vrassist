#!/usr/bin/env node
// Run on the tablet with the LAN certificate from make-cert.sh.
// Only observe SSE. Never send a Join push or read the ingest token.
import https from 'node:https'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [duration, ...sources] = process.argv.slice(2)
const seconds = Number(duration)
if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400 || !sources.length) {
  console.error('Usage: node relay/check-live.mjs SECONDS SOURCE [SOURCE ...]')
  process.exit(2)
}
const start = Date.now()
const stats = new Map(sources.map(src => [src, { count: 0, last: start, gap: 0, t: -1 }]))
const cfg = path.join(os.homedir(), '.config/ozvena')
const ca = fs.readFileSync(path.join(cfg, 'relay-cert.pem'))
const host = fs.readFileSync(path.join(cfg, 'relay-host'), 'utf8').trim()
const request = https.get({
  host, port: 8791, path: '/ozvena/stream', ca
}, res => {
  if (res.statusCode !== 200 || !res.headers['content-type']?.startsWith('text/event-stream')) {
    return finish('Očekávám SSE, HTTP ' + res.statusCode)
  }
  let pending = ''
  res.setEncoding('utf8')
  res.on('data', chunk => {
    pending += chunk
    const frames = pending.split('\n\n')
    pending = frames.pop()
    for (const frame of frames) {
      const data = frame.split('\n').find(line => line.startsWith('data: '))
      if (!data) continue
      let m
      try { m = JSON.parse(data.slice(6)) } catch { return finish('Neplatný JSON') }
      const s = stats.get(m.src)
      // Only count new, distinct batches with at least one valid RSSI.
      if (!s || m.rt < start || m.t <= s.t || !Object.values(m.rssi).some(a => a.some(Number.isFinite))) continue
      s.gap = Math.max(s.gap, m.rt - s.last)
      s.last = m.rt
      s.t = m.t
      if (++s.count === 1) console.log(m.src + ' připojeno')
    }
  })
  res.on('error', e => finish(e.message))
  res.on('end', () => finish('Relé ukončilo stream'))
})
const timer = setTimeout(() => finish(), seconds * 1000)
request.on('error', e => finish(e.message))
let done = false
function finish(error) {
  if (done) return
  done = true
  clearTimeout(timer)
  request.destroy()
  if (error) console.error(error)
  let ok = !error
  for (const [src, s] of stats) {
    const gap = Math.max(s.gap, Date.now() - s.last)
    console.log(src, '· dávek', s.count, '· nejdelší prodleva', (gap / 1000).toFixed(1), 's')
    if (!s.count || gap >= 30000) ok = false
  }
  process.exitCode = ok ? 0 : 1
}
