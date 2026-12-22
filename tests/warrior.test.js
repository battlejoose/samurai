import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { createFighter, step } from '../shared/sim.js'
import { createWarrior } from '../src/warrior.js'

test('rendered grip and tip track the simulation through a turn, swing and guard', () => {
  const f = createFighter(1, -2, 1.7, -0.42)
  const actor = createWarrior()
  const blade = actor.root.getObjectByName('sword')
  const dt = 1 / 120
  try {
    for (let i = 0; i < 100; ++i) {
      const input = {
        yaw: 1,
        moveZ: 0.5,
        attack: i < 50,
        guard: i >= 50,
        dx: i === 2 ? 152 : i === 52 ? -95 : 0,
        dy: i === 2 ? -69 : i === 52 ? 102 : 0,
      }
      step([f], new Map([[f.id, input]]), dt)
      actor.setDetail(i < 78)
      actor.update(f, dt, i * dt)
      assert.ok(blade.localToWorld(new Vector3()).distanceTo(f.hilt) < 1e-6)
      assert.ok(blade.localToWorld(new Vector3(0, 1.05, 0)).distanceTo(f.tip) < 1e-6)
    }
  } finally {
    actor.dispose()
  }
})

function checkGrip(actor) {
  const blade = actor.root.getObjectByName('sword')
  const hands = [actor.root.getObjectByName('hand-1'), actor.root.getObjectByName('hand1')]
  const sleeves = actor.root.getObjectsByProperty('name', 'arm')
  for (const [j, hand] of hands.entries()) {
    const grip = blade.localToWorld(new Vector3(0, j ? 0 : -0.18, 0))
    assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(grip) < 1e-6)
    assert.ok(sleeves[j].scale.y < 1.07, `Arm ${j} stretched by ${(sleeves[j].scale.y - 1) * 100}%`)
  }
}

test('wide draws and reversals keep both hands on the grip without overstretching the arms', () => {
  const actor = createWarrior()
  const dt = 1 / 120
  try {
    for (let direction = 0; direction < 8; ++direction) {
      const f = createFighter(1, 0.6, -1, 0.9)
      const angle = (direction * Math.PI) / 4
      for (let i = 0; i < 80; ++i) {
        const drag = i === 0 ? 240 : i === 40 ? -480 : 0
        const input = { attack: true, dx: Math.cos(angle) * drag, dy: Math.sin(angle) * drag }
        step([f], new Map([[f.id, input]]), dt)
        actor.update(f, dt, i * dt)
        checkGrip(actor)
      }
    }
  } finally {
    actor.dispose()
  }
})

test('both hands follow a complete guard rotation through side, high, low and diagonal poses', () => {
  const actor = createWarrior()
  const blade = actor.root.getObjectByName('sword')
  const f = createFighter(1, 0.6, -1, 0.9)
  const dt = 1 / 120
  let x = 0,
    y = 0
  try {
    // Drag a circle and sidestep while the guard passes overhead.
    for (let tick = -24; tick <= 120; ++tick) {
      const angle = (Math.max(tick, 0) * 2 * Math.PI) / 120
      const nextX = 100 * Math.cos(angle),
        nextY = -100 * Math.sin(angle)
      const input = { guard: true, dx: nextX - x, dy: nextY - y, dash: tick === 24, moveX: -1 }
      step([f], new Map([[f.id, input]]), dt)
      actor.update(f, dt, (tick + 24) * dt)
      checkGrip(actor)
      if (tick >= 0 && tick % 15 === 0) {
        const point = actor.root.worldToLocal(blade.localToWorld(new Vector3(0, 0.32, 0)))
        assert.ok(point.x * Math.cos(angle) + (point.y - 1.21) * Math.sin(angle) > 0.4)
      }
      x = nextX
      y = nextY
    }
  } finally {
    actor.dispose()
  }
})

test('a deflected fighter turns with the blade and can catch a low guard during recovery', () => {
  const actor = createWarrior()
  const blade = actor.root.getObjectByName('sword')
  const [left, right] = actor.root.getObjectsByProperty('name', 'arm')
  const dt = 1 / 120
  try {
    for (const side of [-1, 1]) {
      for (const lift of [-0.5, 0, 0.6]) {
        const f = createFighter(1, 0, 0, 0)
        const across = side * Math.sqrt(1 - lift * lift)
        f.mode = 'stagger'
        f.recovery = 0.9
        Object.assign(f.blade, {
          recoilX: 2.4 * across,
          recoilY: 2.4 * lift,
          yawV: 28 * across,
          pitchV: 28 * lift,
        })
        for (let tick = 0; tick < 76; ++tick) {
          const input = { guard: tick >= 36, dx: tick === 36 ? lift * 70 : 0, dy: tick === 36 ? 110 : 0 }
          step([f], new Map([[f.id, input]]), dt)
          actor.update(f, dt, tick * dt)
          checkGrip(actor)
          assert.ok(blade.localToWorld(new Vector3(0, 1.05, 0)).distanceTo(f.tip) < 1e-6)
          if (tick === 30) assert.ok(side * (right.position.z - left.position.z) > 0.16)
        }
        assert.equal(f.mode, 'guard')
        assert.ok(f.hilt.y < 1)
      }
    }
  } finally {
    actor.dispose()
  }
})

test('injuries clear on respawn and actors release their shared shadow batch', () => {
  const scene = new Scene()
  const a = createWarrior({ hat: 'kabuto' })
  const b = createWarrior({ near: false })
  const f = createFighter(1, 0, 1, 0.3)
  scene.add(a.root, b.root)
  for (const death of ['head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'gut', 'body']) {
    a.update({ ...f, hp: 0, mode: 'dead', death, deadTime: 0.8 }, 0.02, 1)
    a.root.updateMatrixWorld()
    a.root.traverseVisible((obj) => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)))
    assert.equal(a.root.getObjectByName('wound').visible, !['body', 'gut'].includes(death))
    assert.equal(!!a.root.getObjectByName('spill')?.visible, death === 'gut')
  }
  a.update(f, 0.02, 1.02)
  b.update(f, 0.02, 1.02)
  assert.equal(a.root.getObjectByName('wound').visible, false)
  assert.equal(a.root.getObjectByName('spill').visible, false)
  assert.equal(scene.children.filter((x) => x.isInstancedMesh).length, 1)
  a.dispose()
  b.dispose()
  assert.equal(scene.children.length, 0)
})
