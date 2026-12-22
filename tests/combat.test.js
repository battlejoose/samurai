import test from 'node:test'
import assert from 'node:assert/strict'
import { createFighter, step, botInput } from '../shared/sim.js'
import { obstacles } from '../shared/terrain.js'

const dt = 1 / 120
function duel({ distance = 1.55, hp = 100, ticks = 100, aInput, bInput } = {}) {
  const a = createFighter('a', 0, 0, 0)
  const b = createFighter('b', 0, -distance, Math.PI)
  b.hp = hp
  const events = []
  for (let i = -40; i < ticks; i++) {
    const input = new Map([
      ['a', aInput?.(i, a, b)],
      ['b', bInput?.(i, b, a)],
    ])
    for (const e of step([a, b], input, dt)) {
      events.push({ ...e, i, stun: a.stun, recovery: a.recovery, recoil: a.blade.yawV })
    }
  }
  return { a, b, events }
}

const drag =
  (dx, dy = 0, ticks = 20, packet = 1) =>
  (i) => {
    if (i < 0 || i >= ticks) return {}
    const weight = i % packet ? 0 : Math.min(packet, ticks - i) / ticks
    return { attack: true, dx: dx * weight, dy: dy * weight }
  }

// Drag out, hold at the edge, then pass through center in the same press.
function stroke(dx = 215, dy = 0, ticks = 20, packet = 1) {
  const prepare = drag(-dx, -dy, 20, packet)
  const swing = drag(dx * 2, dy * 2, ticks, packet)
  return (i) => (i < 20 ? prepare(i) : i < 30 ? { attack: true } : swing(i - 30))
}

test('holding, drawing and releasing never trigger an automatic stroke', () => {
  for (const [dx, dy] of [
    [0, 0],
    [215, 0],
    [-215, 0],
    [0, 215],
    [0, -215],
    [180, 180],
  ]) {
    for (const ticks of [1, 8, 20, 65]) {
      const { events, b } = duel({ aInput: drag(dx, dy, ticks) })
      assert.equal(events.length, 0)
      assert.equal(b.hp, 100)
    }
  }
  const { events, b } = duel({ distance: 3, aInput: stroke() })
  assert.deepEqual(
    events.map((e) => e.type),
    ['swing']
  )
  assert.equal(b.hp, 100)
})

test('full draws reach behind either shoulder in every direction and never clip the floor', () => {
  for (const [dx, dy] of [
    [215, 0],
    [-215, 0],
    [0, 215],
    [0, -215],
    [152, 152],
    [152, -152],
    [-152, 152],
    [-152, -152],
  ]) {
    const prepare = drag(dx, dy)
    let width = 0
    const { a, events } = duel({
      distance: 3,
      ticks: 65,
      aInput: (i, f) => {
        width = Math.max(width, Math.abs(f.tip.x))
        assert.ok(f.tip.y >= 0)
        return i < 20 ? prepare(i) : { attack: true }
      },
    })
    assert.equal(events.length, 0)
    assert.equal(a.windup, 1)
    assert.ok(a.tip.z > a.hilt.z)
    if (!dy) {
      assert.ok(a.blade.yaw * Math.sign(dx) > 2.4)
      assert.ok(width > 1.6)
    }
    if (!dx) assert.ok(-a.blade.pitch * Math.sign(dy) > 2.08)
    assert.ok(duel({ distance: 1.85, aInput: stroke(dx, dy) }).b.hp < 100)
  }
})

test('short swipes, wiggling in contact and false starts cause no damage', () => {
  for (const distance of [1.22, 1.55, 1.8]) {
    for (const interval of [1, 4, 12, 24]) {
      for (const [dx, dy] of [
        [18, 0],
        [0, 100],
        [70, -70],
        [100, 0],
      ]) {
        const { b, events } = duel({
          distance,
          ticks: 160,
          aInput: (i) => {
            if (i < 0) return {}
            // Alternate between both sides of center without ever drawing fully.
            const delta = i === 0 ? 1 : i % interval ? 0 : (i / interval) % 2 ? -2 : 2
            return { attack: true, dx: delta * dx, dy: delta * dy }
          },
        })
        assert.equal(b.hp, 100)
        assert.ok(!events.some((e) => e.zone))
      }
    }
  }
  for (const aInput of [
    // A deep mouse flick reversed before the physical backswing catches up.
    (i) => ({ attack: i >= 0, dx: i === 0 ? -215 : i === 3 ? 430 : 0 }),
    // A short return from full draw, or a large return from a short draw.
    (i) => ({ attack: i >= 0, dx: i === 0 ? -215 : i === 36 ? 55 : 0 }),
    (i) => ({ attack: i >= 0, dx: i === 0 ? -90 : i === 36 ? 420 : 0 }),
    (i) => ({ attack: i >= 0, guard: i < 0, dx: i === 0 ? 80 : 0 }),
    (i) => ({ attack: i >= 0, dash: i === 0, moveZ: i >= 0 ? 1 : 0, dx: i === 0 ? 85 : 0 }),
    (i) => ({ attack: i >= 0 && i % 40 === 0, dx: 215 }),
  ]) {
    assert.equal(duel({ aInput, ticks: 240 }).b.hp, 100)
  }
})

test('backswing depth limits damage even at high return velocity', () => {
  for (const sign of [-1, 1]) {
    const damage = [100, 120, 140, 160, 180, 215].map((dx) => 100 - duel({ aInput: stroke(sign * dx) }).b.hp)
    assert.equal(damage[0], 0)
    assert.ok(damage[1] < 7 && damage[2] < 22)
    assert.ok(
      damage.every((value, i) => !i || value > damage[i - 1]),
      damage.join(', ')
    )
    assert.equal(damage.at(-1), 100)
  }
  for (const dy of [-140, 140]) assert.ok(duel({ aInput: stroke(0, dy) }).b.hp > 78)
})

test('pausing mid-stroke, turning back or switching to guard discards stored travel', () => {
  const { a } = duel({ distance: 3, ticks: 36, aInput: stroke() })
  const tick = (input) => step([a], new Map([[a.id, input]]), dt)
  assert.ok(a.blade.striking && a.blade.sweep > 0.2)
  for (let i = 0; i < 45; i++) tick({ attack: true })
  assert.equal(a.blade.sweep, 0)
  assert.equal(a.blade.strength, 0)
  tick({ attack: true, dx: -215 })
  for (let i = 0; i < 25; i++) tick({ attack: true })
  assert.equal(a.windup, 1)
  tick({ attack: true, dx: 90 })
  assert.ok(a.blade.striking)
  for (let i = 0; i < 8; i++) tick({ attack: true, dx: -18 })
  assert.equal(a.blade.sweep, 0)
  tick({ guard: true })
  assert.equal(a.windup, 0)
  assert.equal(a.blade.strength, 0)
  tick({ attack: true, dx: 315 })
  assert.equal(a.blade.striking, false)
})

test('fast follow-through survives release and network batching, slow returns hit lighter', () => {
  const hits = [1, 2, 4, 20].map((packet) => {
    const { events } = duel({ aInput: stroke(215, 0, 20, packet) })
    const impacts = events.filter((e) => e.zone)
    assert.equal(impacts.length, 1)
    assert.equal(impacts[0].type, 'kill')
    return impacts[0]
  })
  for (const hit of hits) {
    assert.ok(hit.i > 30 && hit.i < 49)
    assert.equal(hit.zone, hits[0].zone)
    assert.equal(hit.damage, 100)
  }
  const slow = duel({ aInput: stroke(215, 0, 90), ticks: 160 })
  assert.ok(slow.b.hp > 50 && slow.b.hp < 100)
})

test('dragging straight up makes a horizontal guard and stops a descending overhead swing', () => {
  const aInput = stroke(0, 215)
  const bInput = (i) => ({ guard: true, dy: i === -35 ? -110 : 0 })
  const { b } = duel({ aInput, bInput, ticks: 25 })
  assert.ok(b.hilt.y > 1.73 && b.tip.y > 1.73)
  assert.ok(Math.abs(b.tip.y - b.hilt.y) < 0.01)
  assert.ok(b.hilt.x * b.tip.x < 0 && Math.abs(b.tip.x - b.hilt.x) > 1)
  const defended = duel({ aInput, bInput })
  const highBlock = defended.events.find((e) => e.type === 'clash' && e.i >= 30)
  assert.ok(highBlock && highBlock.y > 1.7)
  assert.equal(defended.b.hp, 100)
  const lowGuard = duel({ aInput, bInput: (i) => ({ guard: true, dy: i === -35 ? 110 : 0 }) })
  assert.equal(lowGuard.b.death, 'head')
})

test('the guard intercepts matching attacks around the full circle and leaves the opposite side open', () => {
  for (let degrees = 0; degrees < 360; degrees += 15) {
    const angle = (degrees * Math.PI) / 180
    const x = Math.cos(angle),
      y = Math.sin(angle)
    const aInput = stroke(215 * x, 215 * y)
    // The opposing player sees the origin of the swing mirrored left to right.
    const guard = (time, amount) => (i) => ({
      guard: true,
      dx: i === time ? amount * x : 0,
      dy: i === time ? -amount * y : 0,
    })
    for (const distance of [1.22, 1.55, 1.9]) {
      const run = (bInput) => duel({ aInput, bInput, distance, ticks: 60 })
      const early = run(guard(-35, 110))
      const timed = run(guard(30, 110))
      const opposite = run(guard(-35, -110))
      const label = degrees + ' degrees at ' + distance + ' m'
      assert.ok(
        early.events.some((e) => e.i >= 30 && e.type === 'clash'),
        label
      )
      assert.ok(
        timed.events.some((e) => e.i >= 30 && e.type === 'parry'),
        label
      )
      assert.equal(early.b.hp, 100, label)
      assert.equal(timed.b.hp, 100, label)
      assert.ok(opposite.b.hp < 100, label)
    }
  }
})

test('aimed guard intercepts swings, timely movement reverses them more strongly', () => {
  const guard = (t, pixels) => (i) => ({ guard: true, dx: i === t ? pixels : 0 })
  for (const side of [-1, 1]) {
    const aInput = stroke(215 * side)
    const block = duel({ aInput, bInput: guard(-35, side * 110) })
    const swat = duel({ aInput, bInput: guard(32, side * 110) })
    const miss = duel({ aInput, bInput: guard(32, -side * 110) })
    const passive = block.events.find((e) => e.type === 'clash' && e.i >= 30)
    const active = swat.events.find((e) => e.type === 'parry')
    assert.ok(active && passive)
    assert.equal(active.from, 'b')
    assert.equal(active.to, 'a')
    assert.equal(block.b.hp, 100)
    assert.equal(swat.b.hp, 100)
    assert.ok(miss.b.hp < 100)
    assert.equal(active.stun, 0)
    assert.equal(passive.stun, 0)
    assert.ok(active.opening > passive.opening + 0.15)
    assert.ok(Math.abs(active.recoil) > 1.7 * Math.abs(passive.recoil))
    assert.ok(active.recoil * side < 0)
  }
})

test('a moving guard can interrupt a visible windup without inflicting damage', () => {
  const { a, b, events } = duel({
    aInput: (i) => ({ attack: i >= 0, dx: i === 0 ? -215 : 0 }),
    bInput: (i) => ({ guard: true, dx: i === 0 ? 140 : 0 }),
  })
  assert.ok(events.some((e) => e.type === 'parry' && e.recovery > 0))
  assert.equal(a.hp + b.hp, 200)
})

test('a low guard covers both legs against level sweeps and rising diagonal attacks', () => {
  const guard =
    (dy, dx = 0) =>
    (i) => ({ guard: true, dx: i === -35 ? dx : 0, dy: i === -35 ? dy : 0 })
  for (const side of [-1, 1]) {
    for (const offset of [35, 55, 70, 75]) {
      const draw = drag(-205 * side, offset)
      const cut = drag(410 * side)
      const aInput = (i) => (i < 20 ? draw(i) : i < 30 ? { attack: true } : cut(i - 30))
      const missed = duel({ aInput, bInput: guard(-110) })
      assert.match(missed.b.death, /Leg$/)
      for (const distance of [1.22, 1.4, 1.55, 1.7]) {
        const { b, events } = duel({ distance, aInput, bInput: guard(110) })
        assert.equal(b.hp, 100, [side, offset, distance].join(', '))
        assert.ok(!events.some((e) => e.zone))
      }
    }
    for (const distance of [1.22, 1.55, 1.85]) {
      for (const x of [0, 10 * side]) {
        const { b, events } = duel({ distance, aInput: stroke(19 * side, -214, 30), bInput: guard(107, x) })
        assert.equal(b.hp, 100)
        assert.ok(events.some((e) => e.opening > 0))
      }
    }
    // Low coverage cannot absorb a horizontal attack at chest height.
    assert.ok(duel({ aInput: stroke(215 * side), bInput: guard(110) }).b.hp < 100)
  }
})

test('a block delays attacks only, and guarding a counter immediately returns the initiative', () => {
  for (const timed of [false, true]) {
    const fighters = [createFighter('a', 0, 0, 0), createFighter('b', 0, -1.55, Math.PI)]
    const attack = stroke()
    let start = 0,
      blocks = 0,
      nextGuard = -35
    for (let i = -40; i < 220 && blocks < 3; i++) {
      const a = fighters[blocks % 2],
        b = fighters[1 - (blocks % 2)]
      const t = timed ? start + 32 : nextGuard
      const moves = new Map([
        [a.id, attack(i - start)],
        [b.id, { guard: true, dx: i === t ? 110 : 0 }],
      ])
      const events = step(fighters, moves, dt)
      if (i === nextGuard) assert.equal(b.mode, 'guard')
      if (events.some((e) => e.type === 'swing') && blocks) assert.ok(b.recovery > 0 && b.mode === 'guard')
      const hit = events.find((e) => e.opening)
      if (!hit) continue
      assert.equal(hit.type, timed ? 'parry' : 'clash')
      assert.equal(hit.from, b.id)
      assert.equal(a.recovery, hit.opening)
      assert.equal(a.stun, 0)
      assert.equal(a.hitStop, 0)
      assert.equal(b.recovery, 0)
      assert.equal(a.hp + b.hp, 200)
      nextGuard = i + 1
      start = i + 17
      blocks++
    }
    assert.equal(blocks, 3)
  }
})

test('trying another attack instead of guarding leaves a real opening for a counter', () => {
  const strike = stroke()
  for (const time of [-35, 32]) {
    const { a, b, events } = duel({
      ticks: 140,
      aInput: (i) => (i < 60 ? strike(i) : strike(i - 60)),
      bInput: (i) => (i < 60 ? { guard: true, dx: i === time ? 110 : 0 } : strike(i - 60)),
    })
    const block = events.find((e) => e.opening)
    const counter = events.find((e) => e.type === 'kill')
    assert.ok(block && counter && counter.i > block.i && (counter.i - block.i) * dt < block.opening)
    assert.deepEqual(
      events.filter((e) => e.type === 'swing').map((e) => e.from),
      ['a', 'b']
    )
    assert.equal(a.hp, 0)
    assert.equal(b.hp, 100)
  }
})

test('a held drag can strike again after a full follow-through becomes the next backswing', () => {
  const initial = stroke(150)
  const held = (i) => (i < 50 ? initial(i) : { attack: true, dx: i === 50 ? 65 : 0 })
  const forward = duel({ distance: 1.4, aInput: held })
  const reversed = duel({
    distance: 1.4,
    ticks: 140,
    aInput: (i) => (i >= 80 && i < 100 ? { attack: true, dx: -21 } : held(i)),
  })
  assert.equal(forward.events.filter((e) => e.zone).length, 1)
  assert.deepEqual(
    reversed.events.filter((e) => e.zone).map((e) => e.type),
    ['hit', 'kill']
  )
})

test('intersecting swings clash, simultaneous separated contacts trade', () => {
  const blocked = duel({ aInput: stroke(), bInput: stroke(-215) })
  assert.ok(blocked.events.some((e) => e.type === 'clash'))
  assert.equal(blocked.a.hp + blocked.b.hp, 200)
  const trade = duel({ aInput: stroke(), bInput: stroke() })
  assert.ok(trade.a.hp < 100)
  assert.equal(trade.a.hp, trade.b.hp)
})

test('all seven contact zones produce the matching finish exactly once', () => {
  for (const [zone, dx, dy] of [
    ['head', 0, 215],
    ['gut', 0, -215],
    ['body', 123, 176],
    ['leftArm', -215, 0],
    ['rightArm', 215, 0],
    ['leftLeg', -91, -195],
    ['rightLeg', 19, -214],
  ]) {
    const { events, b } = duel({ hp: 20, aInput: stroke(dx, dy) })
    assert.deepEqual(
      events.filter((e) => e.type === 'kill').map((e) => e.zone),
      [zone]
    )
    assert.equal(b.death, zone)
    assert.equal(b.mode, 'dead')
    assert.ok(b.deadTime > 0)
  }
})

test('quicksteps cost stamina, respect cooldown and cannot pass through obstacles', () => {
  const obstacle = obstacles[0]
  const f = createFighter('me', obstacle.x, obstacle.z + obstacle.r + 0.61, 0)
  const inputs = new Map([[f.id, { moveZ: 1, dash: true }]])
  const events = []
  for (let i = 0; i < 40; i++) events.push(...step([f], inputs, dt))
  assert.equal(events.filter((e) => e.type === 'dash').length, 1)
  assert.ok(f.stamina < 100)
  assert.ok(f.z >= obstacle.z + obstacle.r + 0.36)
  for (let i = 0; i < 200; i++) step([f], new Map(), dt)
  assert.equal(f.stamina, 100)
})

test('seeded AI approaches, visibly telegraphs, then resolves its own strikes', () => {
  let tell = -1
  const ai = (i, f, target) => {
    const input = botInput(f, target, dt, 0.5)
    if (tell === -1 && f.windup > 0.5) tell = i
    return input
  }
  const run = () => duel({ distance: 4.5, ticks: 1200, aInput: ai })
  const result = run()
  assert.ok(tell > 0)
  assert.ok(result.events.find((e) => e.zone).i > tell + 20)
  assert.equal(result.b.hp, 0)
  assert.deepEqual(run().events, result.events)
})

test('a saved physics snapshot can resume deterministically mid-swing', () => {
  const { a, b } = duel({ aInput: stroke(), ticks: 36 })
  assert.ok(a.blade.striking)
  const restored = JSON.parse(JSON.stringify([a, b]))
  for (let i = 0; i < 40; i++) {
    const inputs = new Map([['a', { attack: true, dx: 4 }]])
    const events = step([a, b], inputs, dt)
    assert.deepEqual(step(restored, inputs, dt), events)
    assert.ok(Math.abs(Math.hypot(a.tip.x - a.hilt.x, a.tip.y - a.hilt.y, a.tip.z - a.hilt.z) - 1.05) < 1e-8)
  }
  assert.deepEqual(restored, [a, b])
})
