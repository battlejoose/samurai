import * as THREE from 'three'
import { createFighter } from '../shared/sim.js'
import { createWarrior } from './warrior.js'

export function createPreview(canvas, settings) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, canvas })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8))
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 10)
  camera.position.set(0, 1.13, 3.74)
  camera.lookAt(0, 0.95, 0)
  const sun = new THREE.DirectionalLight(0xffebd4, 2.6)
  sun.position.set(-4, 7, 5)
  const edge = new THREE.DirectionalLight(0xffd7b7, 3.3)
  edge.position.set(3, 5, -4)
  scene.add(sun, edge, new THREE.HemisphereLight(0xf5f8ff, 0xffead1, 1.86))
  let angle = Math.PI - 0.56,
    actor,
    last = performance.now(),
    rotating = false
  function dress() {
    if (actor) {
      scene.remove(actor.root)
      actor.dispose()
    }
    actor = createWarrior({ hat: settings.hat, color: settings.color })
    scene.add(actor.root)
  }
  dress()
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    rotating = true
  }
  canvas.onpointermove = (e) => {
    if (rotating) angle += e.movementX * 0.021
  }
  canvas.onlostpointercapture = () => (rotating = false)
  const resize = new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect()
    if (!height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  })
  resize.observe(canvas)
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.06)
    last = now
    if (!rotating) angle += dt * 0.19
    actor.update(createFighter('preview', 0, 0, angle), dt, now / 1000)
    renderer.render(scene, camera)
  })
  return {
    dress,
    dispose() {
      renderer.setAnimationLoop(null)
      resize.disconnect()
      actor.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
