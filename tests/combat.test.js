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
      events.push({ ...e, i, stun: a.stun, recoil: a.blade.yawV, push: a.vz })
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

test('holding without dragging does not attack and out-of-range swings miss', () => {
  assert.equal(duel({ aInput: () => ({ attack: true }) }).events.length, 0)
  const { events, b } = duel({ distance: 3, aInput: drag(175) })
  assert.deepEqual(
    events.map((e) => e.type),
    ['swing']
  )
  assert.equal(b.hp, 100)
})

test('short drags keep momentum after release and survive packet batching', () => {
  const hits = [1, 2, 4, 20].map((packet) => {
    const { events } = duel({ aInput: drag(160, 0, 20, packet) })
    assert.equal(events.filter((e) => e.type === 'hit').length, 1)
    return events.find((e) => e.type === 'hit')
  })
  for (const hit of hits) {
    assert.ok(hit.i > 8 && hit.i < 30)
    assert.equal(hit.zone, hits[0].zone)
    assert.ok(Math.abs(hit.damage - hits[0].damage) <= 5)
  }
  const flick = duel({ aInput: drag(160, 0, 1) })
  const slow = duel({ aInput: drag(160, 0, 80) })
  assert.ok(100 - flick.b.hp > 1.6 * (100 - slow.b.hp))
})

test('aimed guard intercepts swings, timely movement reverses them more strongly', () => {
  const guard = (t, pixels) => (i) => ({ guard: true, dx: i === t ? pixels : 0 })
  for (const side of [-1, 1]) {
    const aInput = drag(160 * side)
    const block = duel({ aInput, bInput: guard(-35, side * 110) })
    const swat = duel({ aInput, bInput: guard(5, side * 110) })
    const miss = duel({ aInput, bInput: guard(5, -side * 110) })
    const passive = block.events.find((e) => e.type === 'clash')
    const active = swat.events.find((e) => e.type === 'parry')
    assert.ok(active && passive)
    assert.equal(active.from, 'b')
    assert.equal(active.to, 'a')
    assert.equal(block.b.hp, 100)
    assert.equal(swat.b.hp, 100)
    assert.ok(miss.b.hp < 100)
    assert.ok(active.stun > passive.stun)
    assert.ok(active.push > passive.push)
    assert.ok(active.recoil * side < 0)
  }
})

test('a moving guard can interrupt a visible windup without inflicting damage', () => {
  const { a, b, events } = duel({
    aInput: () => ({ windup: 0.5, tellX: 1, tellY: 0 }),
    bInput: (i) => ({ guard: true, dx: i === 0 ? 140 : 0 }),
  })
  assert.ok(events.some((e) => e.type === 'parry' && e.stun > 0))
  assert.equal(a.hp + b.hp, 200)
})

test('one impact per stroke, reversing a continuous drag can strike again', () => {
  const held = (i) => ({ attack: i >= 0, dx: i < 20 ? 8 : 0 })
  const forward = duel({ distance: 1.4, aInput: held })
  const reversed = duel({
    distance: 1.4,
    aInput: (i) => (i >= 40 && i < 70 ? { attack: true, dx: -12 } : held(i)),
  })
  assert.equal(forward.events.filter((e) => e.zone).length, 1)
  assert.deepEqual(
    reversed.events.filter((e) => e.zone).map((e) => e.type),
    ['hit', 'kill']
  )
})

test('intersecting swings clash, simultaneous separated contacts trade', () => {
  const blocked = duel({ aInput: drag(160), bInput: drag(-160) })
  assert.ok(blocked.events.some((e) => e.type === 'clash'))
  assert.equal(blocked.a.hp + blocked.b.hp, 200)
  const trade = duel({ aInput: drag(160), bInput: drag(160) })
  assert.ok(trade.a.hp < 100)
  assert.equal(trade.a.hp, trade.b.hp)
})

test('all seven contact zones produce the matching finish exactly once', () => {
  for (const [zone, dx, dy] of [
    ['head', 0, 160],
    ['gut', 0, -160],
    ['body', -160, 180],
    ['leftArm', -160, 0],
    ['rightArm', 160, 0],
    ['leftLeg', -90, -180],
    ['rightLeg', 50, -180],
  ]) {
    const { events, b } = duel({ distance: 1.45, hp: 20, aInput: drag(dx, dy) })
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
    if (tell === -1 && input.windup > 0.5) tell = i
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
  const { a, b } = duel({ aInput: drag(160), ticks: 11 })
  const restored = JSON.parse(JSON.stringify([a, b]))
  for (let i = 0; i < 40; i++) {
    const inputs = new Map([['a', { attack: true, dx: 4 }]])
    const events = step([a, b], inputs, dt)
    assert.deepEqual(step(restored, inputs, dt), events)
    assert.ok(Math.abs(Math.hypot(a.tip.x - a.hilt.x, a.tip.y - a.hilt.y, a.tip.z - a.hilt.z) - 1.05) < 1e-8)
  }
  assert.deepEqual(restored, [a, b])
})
