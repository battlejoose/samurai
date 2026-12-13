import { createFighter, step, botInput } from '../shared/sim.js'
import { angleDiff, neutral } from '../shared/realm.js'
import { decodeSnapshot } from '../shared/wire.js'

export function connect({ settings, fail }, onSpawn) {
  const ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/realm'
  )
  ws.binaryType = 'arraybuffer'
  let roster = []
  const send = (m) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(m))
  }
  let resolve,
    stopped = false,
    latest = [],
    lastList,
    lastPing = 0,
    sequence = 0
  let packet = neutral(0)
  const s = {
    fighters: [],
    roster: new Map(),
    stats: {},
    events: [],
    sites: [],
    ready: new Promise((r) => (resolve = r)),
    list(cb) {
      lastList = cb
      send({ type: 'list' })
    },
    travel(index) {
      send({ type: 'travel', index })
    },
    dispose() {
      stopped = true
      clearTimeout(timer)
      ws.close()
      resolve()
    },
    tick(dt, input) {
      lastPing += dt
      if (lastPing >= 1) {
        lastPing = 0
        send({ type: 'ping', at: performance.now() })
      }
      sequence += dt
      if ((packet.attack !== input.attack || packet.guard !== input.guard) && (packet.dx || packet.dy)) {
        send({ type: 'move', ...packet })
        packet = neutral(input.yaw)
      }
      packet = { ...input, dx: packet.dx + input.dx, dy: packet.dy + input.dy }
      if (input.dash || sequence >= 1 / 90) {
        sequence = 0
        send({ type: 'move', ...packet })
        packet = neutral(input.yaw)
      }
      const prev = new Map(s.fighters.map((f) => [f.id, f]))
      s.fighters = latest.map((f) => {
        const old = prev.get(f.id)
        if (!old || old.deadTime > f.deadTime || f.hp === 0) return f
        const weight = 1 - Math.exp(-dt * (f.id === s.id ? 54 : 34))
        const mix = (a, b) => a + (b - a) * weight
        const lerp = (a, b) => ({ x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z) })
        return {
          ...f,
          x: mix(old.x, f.x),
          z: mix(old.z, f.z),
          yaw: old.yaw + angleDiff(f.yaw, old.yaw) * weight,
          tip: lerp(old.tip, f.tip),
          hilt: lerp(old.hilt, f.hilt),
        }
      })
    },
  }
  const timer = setTimeout(() => {
    if (!stopped) fail('The server did not respond in time.')
  }, 12000)
  ws.onopen = () =>
    send({
      type: 'join',
      name: settings.name,
      token: settings.token,
      color: settings.color,
      hat: settings.hat,
    })
  ws.onclose = () => {
    if (!stopped) fail('The shared world is unavailable. You can still play in Training.')
  }
  ws.onmessage = (e) => {
    if (stopped) return
    let msg
    try {
      msg = typeof e.data === 'string' ? JSON.parse(e.data) : decodeSnapshot(e.data, roster)
    } catch {
      ws.close(4001, 'Invalid server message')
      return
    }
    if (msg.sites) s.sites = msg.sites
    if (msg.stats) s.stats = msg.stats
    if (msg.type === 'welcome') {
      s.id = msg.id
      s.index = msg.index
      s.fighters = []
      roster = []
      s.roster.clear()
      latest = []
      s.events.length = 0
    }
    if (msg.type === 'spawn') {
      packet = neutral(msg.yaw)
      onSpawn(msg.yaw)
    }
    if (msg.type === 'roster') {
      roster = msg.roster
      s.roster = new Map(roster.map((r) => [r.id, r]))
    }
    if (msg.type === 'list') lastList?.(msg)
    if (msg.type === 'pong') s.ping = Math.round(performance.now() - msg.at)
    if (msg.type === 'full') s.events.push({ type: 'full' })
    if (msg.type === 'frame') {
      clearTimeout(timer)
      latest = msg.fighters
      if (!s.fighters.length) s.fighters = latest
      s.events.push(...msg.events)
      if (s.events.length > 80) s.events.splice(0, s.events.length - 80)
      resolve()
    }
  }
  return s
}

export function training({ settings }, onSpawn) {
  let debt = 0,
    pending,
    round = 0
  const tick = 1 / 120
  const s = {
    id: 'self',
    stats: { kills: 0, deaths: 0 },
    events: [],
    sites: [],
    ready: Promise.resolve(),
    roster: new Map([
      ['self', { name: settings.name, hat: settings.hat, color: settings.color }],
      ['rival', { name: 'Takeshi', hat: 'kabuto', color: '#be872c', bot: true }],
    ]),
    restart() {
      debt = 0
      pending = neutral(0)
      s.fighters = [createFighter('self', 0, 4, 0), createFighter('rival', 0, -0.45, Math.PI)]
      s.waiting = true
      s.events.length = 0
      round++
      s.fighters[1].variant = round
      onSpawn(0)
    },
    dispose() {},
    tick(dt, input) {
      if (s.waiting && !input.attack && !input.guard && !input.dash && !input.moveX && !input.moveZ) return
      s.waiting = false
      debt += dt
      const held = (pending.dx || pending.dy) && !input.attack && !input.guard
      pending = {
        ...input,
        attack: held ? pending.attack : input.attack,
        guard: held ? pending.guard : input.guard,
        dx: pending.dx + input.dx,
        dy: pending.dy + input.dy,
        dash: input.dash || pending.dash,
      }
      const [me, rival] = s.fighters
      while (debt >= tick) {
        debt -= tick
        const bot = botInput(rival, me, tick, [0.03, 0.27, 0.92][settings.difficulty])
        const events = step(
          s.fighters,
          new Map([
            ['self', pending],
            ['rival', bot],
          ]),
          tick
        )
        pending.dx = pending.dy = 0
        pending.dash = false
        for (const e of events) {
          if (e.type === 'kill') s.stats[e.from === 'self' ? 'kills' : 'deaths']++
          s.events.push(e)
        }
        if (me.deadTime > 4 || rival.deadTime > 4) {
          s.restart()
          break
        }
      }
    },
  }
  s.restart()
  return s
}
