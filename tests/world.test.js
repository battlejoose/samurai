import test from 'node:test'
import assert from 'node:assert/strict'
import { Province, readInput } from '../server/world.js'
import { neutral, RESPAWN } from '../shared/realm.js'

function human(id) {
  return {
    id,
    key: 'key-' + id,
    profile: { xp: 0, kills: 0, deaths: 0 },
    color: '#38539c',
    name: id,
    lastInput: performance.now(),
    send() {},
  }
}
function vacant() {
  const world = new Province(0, [], () => {})
  world.actors.clear()
  return world
}

test('contested shrines reset, rejoining with a different ID cannot farm claims', () => {
  const world = vacant(),
    a = human('Aiko'),
    b = human('Nobu')
  world.add(a)
  function visit(visitor) {
    visitor.fighter.x = 0
    visitor.fighter.z = -13
  }
  visit(a)
  world.updateSites(2.4)
  assert.equal(a.profile.xp, 0)
  assert.equal(world.sites[0].challenger, a.id)
  world.add(b)
  visit(b)
  world.updateSites(1)
  assert.equal(world.sites[0].progress, 0)
  world.remove(b)
  world.updateSites(3.1)
  assert.equal(a.profile.xp, 35)
  assert.equal(world.holdings[0].key, a.key)
  assert.equal(world.sites[0].color, a.color)
  const restored = new Province(0, world.holdings, () => {})
  restored.actors.clear()
  const alias = human('Tomo')
  alias.key = a.key
  restored.add(alias)
  visit(alias)
  restored.updateSites(3.1)
  assert.equal(alias.profile.xp, 0)
  assert.equal(restored.sites[0].owner, a.name)
  assert.ok(!JSON.stringify(restored.sites).includes(a.key))
})

test('switching buttons between simulation ticks keeps each drag separate and prioritizes guard', () => {
  let p = readInput(neutral(0), { attack: true, dx: 150, dy: -98 })
  p = readInput(p, { attack: true, guard: true, dx: 0, dy: 50 })
  assert.deepEqual([p.guard, p.attack, p.dx, p.dy], [true, false, 0, 50])
  p = readInput(p, { guard: true, dx: 5, dy: 40 })
  assert.deepEqual([p.dx, p.dy], [5, 90])
  p = readInput(p, { attack: true, dx: -100, dy: 0 })
  assert.deepEqual([p.guard, p.attack, p.dx, p.dy], [false, true, -100, 0])
})

test('input limits, same-tick release, health recovery and respawn', () => {
  const w = vacant(),
    p = human('Miki')
  w.add(p)
  p.input = readInput(neutral(0), { moveZ: 99, moveX: 'a', yaw: NaN, dx: 50000, dy: Infinity, attack: true })
  assert.deepEqual([p.input.moveX, p.input.moveZ, p.input.yaw, p.input.dx, p.input.dy], [0, 1, 0, 320, 0])
  p.input = readInput(p.input, neutral(0))
  w.advance()
  assert.equal(p.fighter.mode, 'attack')
  assert.equal(p.input.attack, false)
  assert.equal(p.input.dx, 0)
  p.fighter.hp = 64
  for (let i = 0; i < 120 * 8; i++) w.advance()
  assert.ok(p.fighter.hp >= 69 && p.fighter.hp < 71)
  p.fighter.hp = 0
  for (let i = 0; i < 120 * RESPAWN + 2; i++) w.advance()
  assert.equal(p.fighter.hp, 100)
  assert.equal(p.fighter.id, p.id)
})
