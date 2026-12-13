// Opt-in, local-only smoke test. The production server runs in a disposable
// directory, and the measured window starts after every client receives a frame.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeSnapshot } from '../shared/wire.js'

const count = 200,
  duration = 4000,
  inputMs = 50
const base = resolve(tmpdir())
const root = await mkdtemp(join(base, 'ronin-soak-'))
if (dirname(root) !== base) throw Error('Unexpected temporary path')
const controller = new AbortController()
for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => controller.abort())
const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)])
const clients = [],
  gaps = []
let running = false,
  received = 0,
  sent = 0,
  inputs = 0,
  errors = 0

function connect(port, i) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/realm', {
      origin: 'http://127.0.0.1:' + port,
    })
    const peer = { socket, frames: 0, last: 0, i }
    clients.push(peer)
    socket.on('open', () =>
      socket.send(
        JSON.stringify({
          type: 'join',
          name: 'Runner ' + i,
          token: randomBytes(24).toString('hex'),
        })
      )
    )
    socket.on('error', (err) => {
      errors++
      reject(err)
    })
    socket.on('close', (code) => reject(Error('Disconnected during join with code ' + code)))
    let roster = []
    socket.on('message', (bytes, binary) => {
      let packet
      try {
        packet = binary ? decodeSnapshot(bytes, roster) : JSON.parse(bytes)
      } catch (error) {
        errors++
        reject(error)
        socket.terminate()
        return
      }
      if (packet.type === 'roster') roster = packet.roster
      if (running) received += bytes.length
      if (!binary) return
      if (!running) return resolve()
      const now = performance.now()
      if (peer.last) gaps.push(now - peer.last)
      peer.last = now
      peer.frames++
    })
  })
}

function move(tick) {
  for (const { socket, i } of clients) {
    if (socket.readyState !== WebSocket.OPEN) continue
    const phase = (i + tick) % 30,
      side = i % 2 ? 1 : -1
    const input = JSON.stringify({
      type: 'move',
      moveX: 0.35 * side,
      moveZ: phase < 21 ? 0.8 : -0.5,
      yaw: ((i * 2.4 + tick * 0.037) % 6.28) - 3.14,
      attack: phase < 4,
      guard: phase >= 16 && phase < 21,
      dx: phase < 4 || phase === 16 ? 41 * side : 0,
      dy: phase < 4 ? 9 : 0,
      dash: (i + tick) % 77 === 0,
    })
    socket.send(input)
    sent += Buffer.byteLength(input)
    inputs++
  }
}

const round = (n) => Math.round(n * 100) / 100
const percentile = (sorted, p) => round(sorted[Math.floor((sorted.length - 1) * p)] || 0)
let child, exited, timer
try {
  await mkdir(join(root, 'dist'))
  await writeFile(join(root, 'dist/index.html'), '<title>Local test</title>')
  const boot = 'await import(process.argv[1]); process.stdin.resume().on("end", () => process.exit(0))'
  const entry = new URL('../server/main.js', import.meta.url).href
  child = spawn(process.execPath, ['--input-type=module', '--eval', boot, entry], {
    cwd: root,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', WORLD_DIR: join(root, 'world') },
  })
  exited = once(child, 'close')
  const lines = createInterface({ input: child.stdout })
  const [line] = await once(lines, 'line', { signal })
  const port = Number(line.match(/:(\d+)$/)?.[1])
  if (!(port > 0)) throw Error('No ephemeral server port')
  await Promise.race([
    Promise.all(Array.from({ length: count }, (_, i) => connect(port, i))),
    once(signal, 'abort').then(() => signal.throwIfAborted()),
  ])
  const { counts } = await (await fetch('http://127.0.0.1:' + port + '/api/realm', { signal })).json()
  let tick = 0
  running = true
  const start = performance.now()
  // Anchor sends to elapsed time so a few late timers do not reduce the
  // requested rate. Skip missed periods instead of sending bursts.
  function drive() {
    tick = Math.max(tick, Math.floor((performance.now() - start) / inputMs))
    if (tick * inputMs >= duration) return
    move(tick++)
    timer = setTimeout(drive, Math.max(1, start + tick * inputMs - performance.now()))
  }
  drive()
  await wait(duration, undefined, { signal })
  const seconds = (performance.now() - start) / 1000
  running = false
  const rates = clients.map((c) => c.frames / seconds).sort((a, b) => a - b)
  gaps.sort((a, b) => a - b)
  const disconnects = clients.filter((c) => c.socket.readyState !== WebSocket.OPEN).length
  console.log(
    JSON.stringify(
      {
        clients: count,
        seconds: round(seconds),
        provinceCounts: counts,
        inputsPerClientHz: round(inputs / count / seconds),
        framesPerClientHz: {
          mean: round(rates.reduce((a, b) => a + b, 0) / count),
          min: round(rates[0]),
          median: percentile(rates, 0.5),
          p95: percentile(rates, 0.95),
        },
        frameGapMs: { p95: percentile(gaps, 0.95), max: percentile(gaps, 1) },
        payloadMBPerSecond: {
          clientToServer: round(sent / seconds / 1e6),
          serverToClients: round(received / seconds / 1e6),
        },
        disconnects,
        errors,
      },
      null,
      2
    )
  )
  if (disconnects || errors || !rates[0] || counts.reduce((a, b) => a + b, 0) !== count) process.exitCode = 1
} finally {
  clearTimeout(timer)
  for (const client of clients) client.socket.terminate()
  try {
    if (child) {
      child.stdin.end()
      const fallback = setTimeout(() => child.kill(), 2500).unref()
      const [code] = await exited
      clearTimeout(fallback)
      if (code !== 0) process.exitCode = 1
    }
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  }
}
