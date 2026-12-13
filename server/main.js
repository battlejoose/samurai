import http from 'node:http'
import {
  createReadStream,
  existsSync,
  statSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { resolve, sep, extname } from 'node:path'
import { WebSocketServer } from 'ws'
import { Province, readInput } from './world.js'
import { cleanName, dyes, CAPACITY } from '../shared/realm.js'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 5193)
const root = resolve('dist')
const directory = resolve(process.env.WORLD_DIR || '.world')
const file = resolve(directory, 'state.json')
const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { users: {}, lands: [[], [], []] }
let dirty = false
function flush() {
  if (!dirty) return
  mkdirSync(directory, { recursive: true })
  writeFileSync(file + '.new', JSON.stringify(data))
  renameSync(file + '.new', file)
  dirty = false
}
const realms = []
function addRealm() {
  const index = realms.length
  const land = (data.lands[index] ||= [])
  const world = new Province(index, land, () => (dirty = true))
  realms.push(world)
  return world
}
for (let i = 0; i < data.lands.length; i++) addRealm()
function counts() {
  return realms.map((w) => w.people.size)
}
function list() {
  const leaders = Object.values(data.users)
    .filter((p) => p.xp)
    .sort((a, b) => b.xp - a.xp)
    .slice(0, 10)
  return { type: 'list', counts: counts(), leaders }
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
}
const server = http.createServer((req, res) => {
  const url = URL.parse(req.url, 'http://localhost')
  if (!url) {
    res.writeHead(400)
    return res.end()
  }
  if (url.pathname === '/api/realm') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(JSON.stringify({ counts: counts() }))
  }
  if (vite) return vite.middlewares(req, res)
  const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
  if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile()) {
    res.writeHead(404)
    return res.end('Not found')
  }
  res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream' })
  createReadStream(path).pipe(res)
})
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: {
        middlewareMode: true,
        hmr: { server },
        fs: { deny: ['.env*', '**/.git/**', '**/.world/**', '**/.tmp/**', '**/server/**', '**/*.{crt,pem}'] },
      },
    })
  : null
if (!dev && !existsSync(resolve(root, 'index.html'))) throw Error('Run npm run build first.')
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 })
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/realm') return
  if (req.headers.origin && !['https://', 'http://'].some((s) => req.headers.origin === s + req.headers.host))
    return socket.destroy()
  sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws))
})
sockets.on('connection', (ws) => {
  const send = (obj) => {
    if (ws.readyState !== 1) return
    // Snapshots are disposable. Keep roster and control messages ordered,
    // closing a stalled connection rather than dropping a membership change.
    if (ws.bufferedAmount > 1024000) return ws.close(1013, 'Slow connection')
    if (obj instanceof Uint8Array) {
      if (ws.bufferedAmount < 256000) ws.send(obj)
    } else ws.send(JSON.stringify(obj))
  }
  let p,
    world,
    messages = 0,
    last = performance.now()
  function join(index) {
    const next = realms[index] || realms.find((w) => w.people.size < CAPACITY) || addRealm()
    if (next === world) return
    if (next.people.size >= CAPACITY) return send({ type: 'full' })
    if (world) world.remove(p)
    world = next
    const population = counts()
    population[next.index]++
    send({
      type: 'welcome',
      id: p.id,
      index: next.index,
      stats: p.profile,
      sites: world.sites,
      counts: population,
    })
    next.add(p)
    if (realms.every((w) => w.people.size >= CAPACITY)) addRealm()
  }
  ws.alive = true
  ws.on('pong', () => (ws.alive = true))
  ws.on('error', () => ws.terminate())
  ws.on('close', () => world?.remove(p))
  ws.on('message', (buffer) => {
    if (performance.now() - last > 1000) {
      messages = 0
      last = performance.now()
    }
    if (++messages > 200) return ws.close(1008)
    let m
    try {
      m = JSON.parse(buffer.toString())
    } catch {
      return
    }
    if (!m || typeof m !== 'object') return
    if (!world) {
      if (m.type !== 'join' || typeof m.token !== 'string' || !/^[a-f0-9]{48}$/.test(m.token))
        return ws.close(1008)
      const key = createHash('sha256').update(m.token).digest('hex')
      const profile = (data.users[key] ||= { xp: 0, kills: 0, deaths: 0 })
      profile.name = cleanName(m.name)
      dirty = true
      p = {
        send,
        key,
        profile,
        id: randomUUID().slice(0, 12),
        name: profile.name,
        color: dyes.find(([, color]) => color === m.color)?.[1] || dyes[0][1],
        hat: m.hat === 'kabuto' ? 'kabuto' : 'kasa',
        lastInput: performance.now(),
      }
      join(-1)
    } else if (m.type === 'move') {
      p.input = readInput(p.input, m)
      p.lastInput = performance.now()
    } else if (m.type === 'travel' && Number.isInteger(m.index) && realms[m.index]) join(m.index)
    else if (m.type === 'list') send(list())
    else if (m.type === 'ping') send({ type: 'pong', at: m.at })
  })
})

let counter = 0,
  previous = performance.now(),
  debt = 0
setInterval(() => {
  const now = performance.now()
  debt = Math.min(12, debt + (now - previous) * 0.12)
  previous = now
  while (debt >= 1) {
    counter++
    for (const w of realms)
      if (w.people.size) {
        w.advance()
        if (counter % 4 === 0) w.broadcast(counter % 24 === 0)
      }
    debt--
  }
}, 5)
setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate()
    else {
      ws.alive = false
      ws.ping()
    }
  }
}, 15000)
setInterval(flush, 2000)
process.on('exit', flush)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0))
server.listen(port, process.env.HOST || '127.0.0.1', () =>
  console.log('Ronin listening at http://localhost:' + server.address().port)
)
