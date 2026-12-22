import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { createFighter } from '../shared/sim.js'
import { prepareSnapshot, decodeSnapshot } from '../shared/wire.js'

const serverURL = new URL('../server/main.js', import.meta.url).href
const token = () => randomBytes(24).toString('hex')

test('31-byte records preserve roster slots, blade positions and viewer-specific extras', () => {
  const a = createFighter('a', 32, 0, -Math.PI / 2 + Math.PI * 12)
  const b = createFighter('b', -32, 0, Math.PI / 2)
  const c = createFighter('c', 30.1234, -0.7651, -1.2)
  Object.assign(a, {
    mode: 'guard',
    vx: 5.8,
    vz: -1.114,
    hp: 56.3,
    stamina: 43.7,
    windup: 0.78,
    stun: 0.539,
    dashTime: 0.153,
  })
  Object.assign(c, { mode: 'dead', death: 'rightArm', deadTime: 12.175, hp: 0 })
  const roster = [a, b, c].map(({ id }) => ({ id }))
  const bare = prepareSnapshot([a, b, c])(a)
  assert.equal(bare.length, 2 + 2 * 31)
  assert.deepEqual(decodeSnapshot(bare, roster).events, [])
  const events = [{ type: 'kill', from: 'a', to: 'c', zone: 'rightArm' }]
  const sites = [{ name: '城', owner: '美希' }]
  const snapshot = prepareSnapshot([a, b, c], events, sites)
  const packet = snapshot(a, { xp: 45 })
  const decoded = decodeSnapshot(packet.buffer.slice(0, packet.byteLength), roster)
  assert.deepEqual(decoded.events, events)
  assert.deepEqual(decoded.sites, sites)
  assert.equal(decoded.stats.xp, 45)
  const [one, two] = decoded.fighters
  assert.deepEqual(
    decoded.fighters.map((f) => f.id),
    ['a', 'c']
  )
  assert.equal(one.mode, 'guard')
  assert.equal(two.death, c.death)
  assert.equal(two.deadTime, c.deadTime)
  assert.deepEqual([one.hp, one.stamina, one.vx, one.vz, one.dashTime], [57, 44, 5.8, -1.114, 0.153])
  assert.ok(Math.abs(one.yaw + Math.PI / 2) < 0.00006)
  assert.ok(Math.abs(one.windup - a.windup) < 0.002 && Math.abs(one.stun - a.stun) <= 0.002)
  assert.equal(one.recovery, 0)
  for (const [original, result] of [
    [a, one],
    [c, two],
  ]) {
    for (const point of ['hilt', 'tip']) {
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Math.abs(original[point][axis] - result[point][axis]) <= 0.00051)
      }
    }
  }
  // A Node Buffer may share a larger receive buffer at a nonzero offset.
  const wrapped = Buffer.concat([Buffer.alloc(11), snapshot(b, { xp: 8 })])
  const distant = decodeSnapshot(wrapped.subarray(11), roster)
  assert.equal(distant.stats.xp, 8)
  assert.deepEqual(
    distant.fighters.map((f) => f.id),
    ['b']
  )
  assert.ok(distant.fighters[0].tip.x < -32.767)
  assert.throws(() => decodeSnapshot(bare.subarray(0, -1), roster), /header/)
  assert.throws(() => decodeSnapshot(bare, roster.slice(0, 2)), /record/)
})

test('multiplayer shows immediate defense during attack recovery without confusing it with windup', () => {
  const f = createFighter('a', 0, 0, 0)
  f.mode = 'guard'
  f.recovery = 0.642
  const events = [{ type: 'parry', from: 'b', to: 'a', opening: 0.9 }]
  const out = decodeSnapshot(prepareSnapshot([f], events)(f), [{ id: f.id }])
  const [defender] = out.fighters
  assert.equal(defender.mode, 'guard')
  assert.ok(Math.abs(defender.recovery - f.recovery) < 0.003)
  assert.equal(defender.windup, 0)
  assert.equal(defender.stun, 0)
  assert.deepEqual(out.events, events)
})

async function sandbox(t) {
  const base = resolve(tmpdir())
  const root = await mkdtemp(join(base, 'ronin-net-'))
  assert.equal(dirname(root), base)
  t.after(() => rm(root, { recursive: true, force: true }))
  // Exercise production routing with no dependency on an existing Vite build.
  await mkdir(join(root, 'dist'))
  await writeFile(join(root, 'dist/index.html'), '<title>Test</title>')
  return root
}

async function start(root) {
  // Closing stdin allows a normal exit (including the production save hook)
  // on both Windows and Unix. No port allocation race or fixed startup delay.
  const boot = 'await import(process.argv[1]); process.stdin.resume().on("end", () => process.exit(0))'
  const child = spawn(process.execPath, ['--input-type=module', '--eval', boot, serverURL], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', WORLD_DIR: join(root, 'world') },
  })
  const exited = once(child, 'close')
  const sockets = new Set()
  let diagnostics = ''
  child.stderr.on('data', (bytes) => {
    diagnostics += bytes
  })
  async function stop() {
    for (const socket of sockets) socket.terminate()
    child.stdin.end()
    const [code] = await exited
    assert.equal(code, 0, diagnostics)
  }
  const lines = createInterface({ input: child.stdout })
  let origin
  try {
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(6000) })
    const port = line.match(/:(\d+)$/)?.[1]
    assert.ok(Number(port) > 0, line)
    origin = 'http://127.0.0.1:' + port
  } catch (error) {
    child.kill()
    await exited
    throw new Error('Server failed to start. ' + diagnostics, { cause: error })
  }

  async function connect(name, key = token()) {
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/realm', { origin })
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    const inbox = []
    let roster = []
    socket.on('message', (raw, binary) => {
      const packet = binary ? decodeSnapshot(raw, roster) : JSON.parse(raw)
      if (packet.type === 'welcome') roster = []
      if (packet.type === 'roster') roster = packet.roster
      assert.equal(binary, packet.type === 'frame')
      inbox.push(packet)
    })
    await once(socket, 'open', { signal: AbortSignal.timeout(4000) })
    const send = (packet) => socket.send(JSON.stringify(packet))
    async function next(type, check = () => true) {
      const signal = AbortSignal.timeout(4000)
      for (;;) {
        const index = inbox.findIndex((m) => m.type === type && check(m))
        if (index >= 0) return inbox.splice(index, 1)[0]
        assert.equal(socket.readyState, WebSocket.OPEN, 'Connection closed while waiting for ' + type)
        await once(socket, 'message', { signal })
      }
    }
    async function close() {
      const closed = once(socket, 'close')
      socket.close()
      await closed
    }
    send({ type: 'join', token: key, name, hat: 'kabuto', color: '#38539c' })
    const welcome = await next('welcome')
    const spawn = await next('spawn')
    assert.ok(Number.isFinite(spawn.yaw))
    return { id: welcome.id, welcome, next, send, close }
  }
  async function counts() {
    const response = await fetch(origin + '/api/realm')
    assert.equal(response.status, 200)
    return (await response.json()).counts
  }
  return { connect, counts, stop }
}

test('clients see one another and the same events, then travel independently', async (t) => {
  const server = await start(await sandbox(t))
  try {
    const a = await server.connect('Aya')
    const b = await server.connect('Jun')
    assert.notEqual(a.id, b.id)
    assert.equal(a.welcome.counts[0], 1)
    assert.equal(b.welcome.counts[0], 2)
    assert.deepEqual(await server.counts(), b.welcome.counts)
    for (const client of [a, b]) {
      const { roster } = await client.next('roster', (msg) => msg.roster.some((f) => f.id === b.id))
      assert.deepEqual(
        roster.filter((f) => !f.bot).map((f) => f.name),
        ['Aya', 'Jun']
      )
      assert.equal(roster.find((f) => f.id === b.id).hat, 'kabuto')
      const { fighters } = await client.next('frame', (m) => m.fighters.some((f) => f.id === b.id))
      const one = fighters.find((f) => f.id === a.id),
        two = fighters.find((f) => f.id === b.id)
      assert.equal(one.hp, 100)
      assert.equal(two.hp, 100)
      assert.ok(Math.hypot(one.x - two.x, one.z - two.z) > 3)
    }
    a.send({ type: 'ping', at: 42 })
    assert.equal((await a.next('pong')).at, 42)
    a.send({ type: 'move', moveX: 1, dash: true, yaw: 0 })
    const dash = (m) => m.events.some((e) => e.type === 'dash' && e.from === a.id)
    const first = await a.next('frame', dash)
    const second = await b.next('frame', dash)
    assert.deepEqual(first.events, second.events)
    assert.ok(second.fighters.find((f) => f.id === a.id).x > 0)
    b.send({ type: 'travel', index: 1 })
    const arrival = await b.next('welcome')
    assert.equal(arrival.id, b.id)
    assert.equal(arrival.index, 1)
    assert.ok(Number.isFinite((await b.next('spawn')).yaw))
    await b.next('roster', (m) => !m.roster.some((f) => f.id === a.id))
    await a.next('roster', (m) => !m.roster.some((f) => f.id === b.id))
    await b.next(
      'frame',
      (m) => m.fighters.some((f) => f.id === b.id) && !m.fighters.some((f) => f.id === a.id)
    )
    a.send({ type: 'list' })
    const list = await a.next('list')
    assert.deepEqual(list.counts.slice(0, 2), [1, 1])
    assert.deepEqual(await server.counts(), list.counts)
  } finally {
    await server.stop()
  }
})

test('earned stats survive a reconnect and a fresh server process', async (t) => {
  const root = await sandbox(t)
  const key = token()
  const server = await start(root)
  let earned
  try {
    const player = await server.connect('Miki', key)
    const { roster } = await player.next('roster')
    const opponent = roster.find((f) => f.bot)
    assert.ok(opponent)
    // Use only the public input protocol and steer from incoming snapshots.
    for (let i = 0; i < 150; i++) {
      const { fighters, events } = await player.next('frame')
      const kill = events.find((e) => e.type === 'kill' && e.from === player.id)
      if (kill) {
        earned = kill.award
        break
      }
      const me = fighters.find((f) => f.id === player.id)
      const rival = fighters.find((f) => f.id === opponent.id)
      const x = me.x - rival.x,
        z = me.z - rival.z,
        gap = Math.hypot(x, z)
      // Hold through the draw, wait for server-confirmed readiness, then reverse.
      const draw = gap < 2 && me.mode === 'idle'
      player.send({
        type: 'move',
        yaw: Math.atan2(x, z),
        moveZ: gap > 1.55 ? 1 : 0,
        dash: i === 0,
        attack: draw || me.windup > 0,
        dy: draw ? -215 : me.windup === 1 ? 320 : 0,
      })
    }
    assert.ok(earned > 0, 'expected experience from a server-resolved duel')
    player.send({ type: 'list' })
    const standings = await player.next('list')
    assert.equal(standings.leaders[0].xp, earned)
    assert.equal(standings.leaders[0].name, 'Miki')
    await player.close()
    const returned = await server.connect('Miki', key)
    assert.notEqual(returned.id, player.id)
    assert.equal(returned.welcome.stats.kills, 1)
    assert.equal(returned.welcome.stats.xp, earned)
  } finally {
    await server.stop()
  }
  const save = await readFile(join(root, 'world/state.json'), 'utf8')
  assert.equal(save.includes(key), false)
  const fresh = await start(root)
  try {
    const returning = await fresh.connect('Miki', key)
    const newcomer = await fresh.connect('Miki')
    assert.equal(returning.welcome.stats.xp, earned)
    assert.equal(returning.welcome.stats.kills, 1)
    assert.equal(newcomer.welcome.stats.xp, 0)
  } finally {
    await fresh.stop()
  }
})
