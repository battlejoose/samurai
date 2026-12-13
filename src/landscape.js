import * as THREE from 'three'
import { randomSource, noiseSource } from './scenery/brush.js'
import { horizon } from './scenery/horizon.js'
import { structures } from './scenery/structures.js'
import { trees } from './scenery/maples.js'
import { meadow } from './scenery/meadow.js'
import { atmosphere } from './scenery/atmosphere.js'

export function createLandscape(scene, renderer) {
  const parent = new THREE.Group()
  parent.name = 'The autumn clearing'
  const previousFog = scene.fog,
    previousBackground = scene.background
  const clock = { value: 0 }
  const theme = { value: 0 }
  scene.background = new THREE.Color(0xf8e6c8)
  scene.fog = new THREE.FogExp2(0xb4bfc1, 0.019)
  scene.add(parent)
  const hemi = new THREE.HemisphereLight(0xfff5eb, 0x959ca0, 1.72)
  const sun = new THREE.DirectionalLight(0xffe1b8, 2.15)
  const fill = new THREE.DirectionalLight(0xc8e5ff, 0.6)
  sun.position.set(10, 14, -13).multiplyScalar(3)
  fill.position.set(-3, 4, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -37, right: 37, top: 37, bottom: -37, near: 10, far: 120 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.018
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  parent.add(hemi, sun, fill)
  const noise = noiseSource(randomSource(1077))
  horizon(parent, clock, noise, randomSource(98535), theme)
  meadow(parent, clock, noise, randomSource(21568))
  trees(parent, clock, randomSource(82828), noise)
  structures(parent, randomSource(356))
  const wash = atmosphere(
    parent,
    clock,
    noise,
    renderer.getContext().getContextAttributes()?.antialias,
    theme
  )
  return {
    // The sky, scattering and lighting share a uniform. Travelling between
    // provinces never recreates geometry or recompiles shaders.
    season(index) {
      const t = index === 1 || index === 2 ? index : 0
      if (theme.value === t) return
      theme.value = t
      scene.fog.color.setHex([0xb4bfc1, 0x69849c, 0xddbea1][t])
      hemi.color.setHex([0xfff5eb, 0xabcfff, 0xffeed8][t])
      hemi.groundColor.setHex([0x959ca0, 0x627390, 0xb39278][t])
      hemi.intensity = [1.72, 1.38, 1.82][t]
      sun.color.setHex([0xffe1b8, 0x94c7ff, 0xffc279][t])
      sun.intensity = [2.15, 1.55, 2.81][t]
      fill.color.setHex([0xc8e5ff, 0xffcfad, 0xffe7d2][t])
    },
    update(dt, time) {
      clock.value = time
    },
    dispose() {
      scene.remove(parent)
      scene.fog = previousFog
      scene.background = previousBackground
      sun.shadow.dispose()
      wash.dispose()
      const materials = new Set(),
        textures = new Set()
      parent.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose()
        if (obj.material) materials.add(obj.material)
      })
      for (const material of materials) {
        if (material.map) textures.add(material.map)
        if (material.uniforms?.field) textures.add(material.uniforms.field.value)
        material.dispose()
      }
      for (const map of textures) map.dispose()
    },
  }
}
