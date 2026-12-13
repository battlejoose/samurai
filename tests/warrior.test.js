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
