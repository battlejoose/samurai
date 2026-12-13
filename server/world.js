import { createFighter, botInput, step } from '../shared/sim.js'
import { shrines, CAPACITY, CAPTURE_RADIUS, RESPAWN, distance, bearing, neutral } from '../shared/realm.js'
import { prepareSnapshot } from '../shared/wire.js'

const guards = [
  ['Hayato', 0, -0.6, 0.16],
  ['Masao', 0, -16, 0.38],
  ['Suzu', -22, 3, 0.58],
  ['Takeda', 21, 3, 0.8],
  ['Jun', -4, 19, 0.4],
  ['Kuro', 13, -14, 0.55],
  ['Shin', -14, -12, 0.28],
]
const spawns = [
  [0, 4],
  [4, -1],
  [-4, 0],
  [3, 9],
  [-3, 10],
  [9, 5],
  [-9, 3],
  [6, -6],
  [-6, -5],
]
const tick = 1 / 120
const clamp = (v, m) => (Number.isFinite(v) ? Math.min(m, Math.max(-m, v)) : 0)
export function readInput(previous, p) {
  // A release packet can arrive in the same physics tick as the drag. Let
  // the outstanding displacement reach the blade with its original button.
  const carry = !p.attack && !p.guard && (previous.dx || previous.dy)
  return {
    moveX: clamp(p.moveX, 1),
    moveZ: clamp(p.moveZ, 1),
    yaw: clamp(p.yaw, 20),
    guard: carry ? previous.guard : p.guard === true,
    attack: carry ? previous.attack : p.attack === true,
    dash: previous.dash || p.dash === true,
    release: !!carry,
    dx: clamp(previous.dx + clamp(p.dx, 320), 320),
    dy: clamp(previous.dy + clamp(p.dy, 320), 320),
  }
}

export class Province {
  constructor(index, holdings, save) {
    this.index = index
    this.save = save
    this.people = new Map()
    this.actors = new Map()
    this.inputs = new Map()
    this.events = []
    this.holdings = holdings
    this.sites = shrines.map((s, i) => ({
      ...s,
      owner: holdings[i]?.name || '',
      color: holdings[i]?.color,
      challenger: '',
      progress: 0,
    }))
    this.time = 0
    this.rosterDirty = true
    for (let i = 0; i < guards.length; i++) this.guard(i)
  }
  guard(i) {
    const [name, x, z, difficulty] = guards[i]
    const id = 'b' + i
    this.actors.set(id, {
      fighter: createFighter(id, x, z, Math.PI),
      name,
      home: { x, z },
      difficulty,
      bot: true,
      hat: 'kabuto',
      color: ['#dc8822', '#5b80b2', '#398a7d', '#b265aa'][i % 4],
    })
  }
  spawn(player) {
    const others = [...this.people.values()].filter((p) => p !== player && p.fighter.hp > 0)
    const places = spawns.map(([x, z]) => ({ x, z }))
    let spot = places[0]
    if (others.length) {
      for (let i = 0; i < 40; i++)
        places.push({ x: Math.sin(i) * (i % 2 ? 12 : 7), z: Math.cos(i) * (i % 2 ? 13 : 9) })
      const clearance = (p) => Math.min(...others.map((o) => distance(p, o.fighter)))
      spot = places.find((p) => clearance(p) > 3.7) || places.sort((a, b) => clearance(b) - clearance(a))[0]
    }
    const yaw = bearing(spot, { x: 0, z: -0.6 })
    player.fighter = createFighter(player.id, spot.x, spot.z, yaw)
    player.input = neutral(yaw)
    player.hurtTime = this.time
    player.safeUntil = this.time + 4
    player.send({ type: 'spawn', yaw })
  }
  add(p) {
    if (this.people.size >= CAPACITY) return false
    this.spawn(p)
    this.people.set(p.id, p)
    this.actors.set(p.id, p)
    this.rosterDirty = true
    return true
  }
  remove(p) {
    this.people.delete(p.id)
    this.actors.delete(p.id)
    this.inputs.delete(p.id)
    this.rosterDirty = true
    if (!this.people.size) {
      for (let i = 0; i < guards.length; i++) this.guard(i)
      this.events = []
      for (const site of this.sites) {
        site.challenger = ''
        site.progress = 0
      }
    }
  }
  controlBot(a) {
    const f = a.fighter
    let target,
      closest = 9
    for (const p of this.people.values()) {
      if (p.fighter.hp <= 0 || p.safeUntil > this.time) continue
      const d = distance(p.fighter, f)
      if (d < closest && distance(p.fighter, a.home) < 10.5) {
        closest = d
        target = p.fighter
      }
    }
    if (target) return botInput(f, target, tick, a.difficulty)
    const away = distance(f, a.home) > 0.4
    return { ...neutral(away ? bearing(f, a.home) : Math.PI), moveZ: away ? 0.55 : 0 }
  }
  updateSites(dt) {
    this.sites.forEach((s, i) => {
      let visitor
      for (const a of this.actors.values()) {
        if (a.fighter.hp <= 0 || distance(a.fighter, s) > CAPTURE_RADIUS) continue
        if (a.bot || visitor) {
          visitor = null
          break
        }
        visitor = a
      }
      if (!visitor || this.holdings[i]?.key === visitor.key) {
        s.challenger = ''
        s.progress = 0
        return
      }
      if (s.challenger !== visitor.id) {
        s.challenger = visitor.id
        s.progress = 0
      }
      s.progress += dt / 3
      if (s.progress >= 1) {
        s.owner = visitor.name
        s.color = visitor.color
        this.holdings[i] = { name: s.owner, color: s.color, key: visitor.key }
        s.challenger = ''
        s.progress = 0
        this.events.push({ type: 'capture', from: visitor.id, site: i, award: 35 })
        visitor.profile.xp += 35
        this.save()
      }
    })
  }
  advance() {
    if (!this.people.size) return
    this.time += tick
    const fighters = []
    for (let a of this.actors.values()) {
      if (a.fighter.deadTime >= (a.bot ? 13 : RESPAWN)) {
        if (a.bot) {
          this.guard(Number(a.fighter.id.slice(1)))
          a = this.actors.get(a.fighter.id)
        } else this.spawn(a)
      }
      const f = a.fighter
      if (!a.bot && (a.input.attack || a.input.guard || a.input.dash || a.input.moveX || a.input.moveZ))
        a.safeUntil = 0
      if (!a.bot && f.hp > 0 && this.time - a.hurtTime > 7) f.hp = Math.min(100, f.hp + tick * 6)
      this.inputs.set(f.id, a.bot ? this.controlBot(a) : a.input)
      fighters.push(f)
    }
    for (const e of step(fighters, this.inputs, tick)) {
      if (e.type === 'kill' || e.type === 'hit') {
        const victim = this.actors.get(e.to),
          victor = this.actors.get(e.from)
        if (victim) victim.hurtTime = this.time
        if (e.type === 'kill') {
          if (victim?.profile) victim.profile.deaths++
          if (victor?.profile) {
            e.award = victim?.bot ? 10 : 25
            victor.profile.kills++
            victor.profile.xp += e.award
          }
          this.save()
        }
      }
      this.events.push(e)
    }
    for (const p of this.people.values()) {
      const c = p.input
      c.dx = c.dy = 0
      c.dash = false
      if (c.release) c.attack = c.guard = c.release = false
      if (performance.now() - p.lastInput > 500) p.input = neutral(c.yaw)
    }
    this.updateSites(tick)
  }
  broadcast(includeInfo = false) {
    const actors = Array.from(this.actors.values())
    if (this.rosterDirty) {
      const roster = actors.map((a) => ({
        id: a.fighter.id,
        name: a.name,
        hat: a.hat,
        color: a.color,
        bot: !!a.bot,
      }))
      for (const p of this.people.values()) p.send({ type: 'roster', roster })
      this.rosterDirty = false
    }
    const sites = includeInfo || this.events.some((e) => e.type === 'capture') ? this.sites : undefined
    const snapshot = prepareSnapshot(
      actors.map((a) => a.fighter),
      this.events,
      sites
    )
    for (const p of this.people.values()) p.send(snapshot(p.fighter, p.profile))
    this.events = []
  }
}
