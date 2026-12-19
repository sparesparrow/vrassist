// Live readings: wire format, lab feed, XR panel, relay, collector script and Tasker task.
// Offline: the collector talks to a stub Join API on 127.0.0.1 and reads a stub "iw".
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), os = require('node:os')
const http = require('node:http'), { execFileSync, execFile } = require('node:child_process')

const Live = require('./dist/live.js')
const page = fs.readFileSync('dist/index.html', 'utf8')
const lab = () => vm.runInContext(page.match(/<script id="lab">([\s\S]*?)<\/script>/)[1] + '\nLab', vm.createContext({}))
const msg = (o = {}) => ({ v: 1, src: 'router', t: 100000, dt: 1000, rssi: { pixel: [-50, -60, null, -55] }, ...o })

test('validate accepts the Join command text and rejects malformed or oversized readings', () => {
  const m = Live.validate('ozvena=:=' + JSON.stringify(msg()))
  assert.deepEqual(m.rssi.pixel, [-50, -60, null, -55])
  assert.deepEqual(m.motion, {})
  for (const bad of [
    msg({ v: 2 }), msg({ src: 'a b' }), msg({ src: '<x>' }), msg({ dt: 5 }), msg({ t: -1 }),
    msg({ rssi: { pixel: [-50, 3] } }), msg({ rssi: { pixel: ['-50'] } }), msg({ rssi: { '../x': [-50] } }),
    msg({ rssi: { pixel: [] } }), msg({ rssi: {} }), msg({ rssi: { p: Array(121).fill(-50) } }),
    msg({ motion: { esp: [1.5] } }), msg({ rssi: Object.fromEntries([...Array(17)].map((_, i) => ['l' + i, [-50]])) }),
  ]) assert.throws(() => Live.validate(bad))
  assert.throws(() => Live.validate('ozvena=:={not json'))
  assert.ok(Live.validate(msg({ rssi: undefined, motion: { esp: [0, .5, 1] } })))
})

test('dBm maps onto the lab scale and samples land at their own times despite clock skew', () => {
  assert.equal(Live.percent(-90), 0); assert.equal(Live.percent(-30), 100); assert.equal(Live.percent(-60), 50)
  assert.equal(Live.percent(-120), 0); assert.equal(Live.percent(0), 100)
  const store = Live.fresh()
  // Device clock 5 minutes ahead: the relay receive time (rt) anchors the lag, clamped to 30 s.
  const keys = Live.ingest(store, Live.validate(msg({ t: 400000, rt: 100000 })), 1e6)
  assert.deepEqual(keys, ['router/pixel'])
  const pts = store.links['router/pixel'].pts
  assert.deepEqual(pts.map(p => p.at), [1e6 - 3000, 1e6 - 2000, 1e6])
  Live.ingest(store, Live.validate(msg({ t: 102000, rt: 102000, rssi: undefined, motion: { pixel: [.8] } })), 1e6 + 2000)
  assert.equal(pts.at(-1).m, .8)
  const sum = Live.summary(store, 'router/pixel', 1e6 + 5000)
  assert.equal(sum.rssi, -55); assert.equal(sum.value, 80); assert.equal(sum.age, 3); assert.equal(sum.motion.from, 'csi')
})

test('motion is estimated from RSSI wobble when the device sends no CSI score', () => {
  const steady = { pts: [-50, -50, -51, -50, -50, -51].map((r, i) => ({ at: i * 1000, rssi: r })) }
  const moving = { pts: [-50, -58, -47, -61, -52, -45].map((r, i) => ({ at: i * 1000, rssi: r })) }
  assert.ok(Live.motion(steady, 5000).score < .1)
  assert.ok(Live.motion(moving, 5000).score > .9)
  assert.equal(Live.motion({ pts: steady.pts.slice(0, 3) }, 5000), null)
})

test('live mode shows measured values, keeps time while paused and gives way to the probe', () => {
  const L = lab(), s = L.fresh()
  L.act(s, 'pause'); L.act(s, 'live'); assert.equal(s.live, true)
  L.feed(s, [{ age: 2, v: 30 }, { age: 1, v: 60 }, { age: 0, v: 90 }], .7)
  assert.equal(L.signal(s), 90); assert.equal(L.signal(s, s.t - 1.5), 30); assert.equal(s.motion, .7)
  L.tick(s, .5); assert.equal(s.t, .5)
  // A later batch replaces the overlapping span instead of interleaving with it.
  L.feed(s, [{ age: 1, v: 10 }, { age: 0, v: 20 }])
  assert.deepEqual([...s.feed.map(p => p.v)], [30, 60, 10, 20])
  L.act(s, { probe: [1, 1] }); assert.equal(s.live, false); assert.equal(L.signal(s), Math.round(L.field(s, 1, 1)))
  L.act(s, 'live'); assert.equal(s.probe, null); assert.equal(s.feed.length, 0)
  L.act(s, 'game'); L.act(s, 'live'); assert.equal(s.live, true, 'the game does not toggle live mode')
  L.act(s, 'lab'); assert.equal(s.live, false, 'Laboratoř returns to the simulation')
  L.feed({ ...L.fresh() }, [{ age: 0, v: 50 }])
})

test('the XR panel offers Živě and a source switch only when a relay is connected', () => {
  const raw = fs.readFileSync('dist/xr.js', 'utf8').split('// Session lifecycle')[0]
  const L = lab(), env = vm.createContext({ Lab: L })
  vm.runInContext(raw, env)
  const s = L.fresh(), keys = () => env.panelActions(s).map(b => b.action)
  assert.ok(!keys().includes('live'))
  env.live = { store: { order: ['router/a', 'router/b'] } }
  vm.runInContext('var live = this.live', env)
  assert.ok(keys().includes('live') && !keys().includes('nextlink'))
  L.act(s, 'live'); assert.ok(keys().includes('nextlink'))
  const buttons = env.panelActions(s)
  for (const b of buttons) {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1440 && b.y + b.h <= 600)
    for (const dx of [.05, .95]) for (const dy of [.05, .95])
      assert.equal(env.findButton(buttons, [(b.x + b.w * dx) / 1440, (b.y + b.h * dy) / 600]), b.action)
  }
})

// ------------------------------------------------------------------------------------- relay
async function startRelay(t) {
  const { createRelay } = await import('./relay/ozvena-relay.mjs')
  const relay = createRelay({ token: 'test-token-0123456789', now: () => 5000 })
  const pub = http.createServer(relay.handler()), ing = http.createServer(relay.handler({ ingestOnly: true }))
  await Promise.all([pub, ing].map(s => new Promise(r => s.listen(0, '127.0.0.1', r))))
  t.after(() => { relay.close(); pub.close(); ing.close() })
  return { relay, pub: `http://127.0.0.1:${pub.address().port}`, ing: `http://127.0.0.1:${ing.address().port}` }
}
const post = (url, body, token = 'test-token-0123456789') =>
  fetch(url + '/ozvena/ingest', { method: 'POST', headers: token ? { 'X-Token': token } : {}, body })

test('the relay checks the token, validates readings and streams them to pages with replay', async t => {
  const { pub, ing } = await startRelay(t)
  assert.equal((await fetch(pub + '/ozvena/status').then(r => r.json())).ozvena, 1)
  assert.equal((await post(ing, JSON.stringify(msg()), 'wrong')).status, 401)
  assert.equal((await post(ing, JSON.stringify(msg()), null)).status, 401)
  assert.equal((await post(ing, '{"v":1}')).status, 400)
  assert.equal((await post(ing, 'x'.repeat(20000))).status, 413)
  assert.equal((await post(ing, 'ozvena=:=' + JSON.stringify(msg({ junk: '<script>' })))).status, 202)
  assert.equal((await fetch(ing + '/ozvena/status')).status, 404, 'the ingest port serves nothing else')
  // A page that connects later gets the recent readings, then live ones.
  const ctl = new AbortController(), res = await fetch(pub + '/ozvena/stream', { signal: ctl.signal })
  assert.match(res.headers.get('content-type'), /text\/event-stream/)
  const reader = res.body.getReader(), dec = new TextDecoder()
  let text = ''
  const until = async re => { while (!re.test(text)) text += dec.decode((await reader.read()).value) }
  await until(/"rt":5000/)
  assert.ok(!text.includes('junk'), 'the relay re-serialises the validated fields only')
  await post(pub, JSON.stringify(msg({ src: 'phone' })))
  await until(/"src":"phone"/)
  ctl.abort()
})

test('the relay serves dist and never a file outside it', async t => {
  const { pub } = await startRelay(t)
  const html = await fetch(pub + '/').then(r => r.text())
  assert.match(html, /live\.js/)
  for (const p of ['/../README.md', '/%2e%2e/README.md', '/..%2frelay/ozvena-relay.mjs'])
    assert.equal((await fetch(pub + p)).status, 404, p)
})

// --------------------------------------------------------------------------------- collector
function stubIw(dir) {
  fs.writeFileSync(path.join(dir, 'iw'), `#!/bin/sh
if [ "$1" = dev ] && [ $# -eq 1 ]; then printf 'phy#0\\n\\tInterface wlan0\\n'; exit; fi
cat <<'EOF'
Station aa:bb:cc:dd:ee:01 (on wlan0)
\tinactive time:\t10 ms
\tsignal:  \t-52 [-55, -54] dBm
Station aa:bb:cc:dd:ee:02 (on wlan0)
\tsignal:  \t-71 [-73, -72] dBm
EOF
`, { mode: 0o755 })
}
const collector = path.resolve('collect/ozvena-collect.sh')

test('the collector reads station RSSI from iw and builds valid v1 messages', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oz-')); stubIw(dir)
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH }
  const out = execFileSync('sh', [collector, '--dry-run', '--source', 'iw', '--src', 'openwrt', '--every', '0.05', '--batch', '3', '--count', '1'], { env, encoding: 'utf8' })
  const m = Live.validate(out.trim())
  assert.equal(m.src, 'openwrt'); assert.equal(m.dt, 50)
  assert.deepEqual(m.rssi, { 'sta-ee01': [-52, -52, -52], 'sta-ee02': [-71, -71, -71] })
  fs.writeFileSync(path.join(dir, 'aliases'), 'AA:BB:CC:DD:EE:02 pixel\n')
  const only = execFileSync('sh', [collector, '--dry-run', '--source', 'iw', '--aliases', path.join(dir, 'aliases'), '--every', '0.05', '--batch', '2', '--count', '1'], { env, encoding: 'utf8' })
  assert.deepEqual(Live.validate(only.trim()).rssi, { pixel: [-71, -71] })
})

test('the collector reads Termux RSSI and sends it through the Join API without printing the key', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oz-'))
  fs.writeFileSync(path.join(dir, 'termux-wifi-connectioninfo'), '#!/bin/sh\necho \'{"bssid":"x","rssi": -63,"ssid":"home"}\'\n', { mode: 0o755 })
  const seen = []
  const join = http.createServer((req, res) => { seen.push(new URL(req.url, 'http://x')); res.end('{"success": true}') })
  await new Promise(r => join.listen(0, '127.0.0.1', r)); t.after(() => join.close())
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, JOIN_API: `http://127.0.0.1:${join.address().port}`, JOIN_API_KEY: 'SECRET-KEY-123' }
  const { stderr } = await new Promise((resolve, reject) => execFile('sh', [collector, '--source', 'termux', '--device', 'T Tablet 2', '--src', 'pixel', '--every', '0.05', '--batch', '2', '--count', '1'], { env, encoding: 'utf8' },
    (err, stdout, stderr) => err ? reject(err) : resolve({ stdout, stderr })))
  assert.equal(seen.length, 1)
  const q = seen[0].searchParams
  assert.equal(seen[0].pathname, '/_ah/api/messaging/v1/sendPush')
  assert.equal(q.get('apikey'), 'SECRET-KEY-123'); assert.equal(q.get('deviceNames'), 'T Tablet 2')
  assert.deepEqual(Live.validate(q.get('text')).rssi, { wifi: [-63, -63] })
  assert.match(stderr, /sent 1 link/); assert.ok(!stderr.includes('SECRET'))
})

// ------------------------------------------------------------------------------------ Tasker
test('the Tasker task finds the Join command text and posts it to the local relay through a file', () => {
  const xml = execFileSync('python3', ['tasker/build-ozvena-relay.py', '--dry-run'], { encoding: 'utf8' })
  assert.match(xml, /<nme>OZ Relay<\/nme>/)
  const js = xml.match(/<Str sr="arg0" ve="3">([\s\S]*?)<\/Str>/)[1]
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const payload = JSON.stringify(msg())
  const calls = { shell: [], files: {} }
  vm.runInContext(js, vm.createContext({
    local: n => n === 'joincommand' ? 'ozvena=:=' + payload : '%' + n,
    writeFile: (f, d) => { calls.files[f] = d }, shell: c => { calls.shell.push(c); return 'HTTP/1.0 202 Accepted\n\n{}' },
    flash: m => { throw new Error('unexpected flash ' + m) }, unescape, encodeURIComponent,
  }))
  assert.equal(Object.values(calls.files)[0], payload)
  assert.equal(calls.shell.length, 1)
  assert.match(calls.shell[0], /POST \/ozvena\/ingest HTTP\/1\.0\\r\\nX-Token: DRY-RUN-TOKEN-0123456789/)
  assert.match(calls.shell[0], /nc -q 3 127\.0\.0\.1 8792$/)
  assert.ok(!calls.shell[0].includes('"src"'), 'the reading never appears on the shell command line')
})
