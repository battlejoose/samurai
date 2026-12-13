import * as THREE from 'three'
import { CAPACITY as PLAYER_CAPACITY } from '../shared/realm.js'
const CAPACITY = PLAYER_CAPACITY + 8 // space for the province's non-player warriors

// One instanced draw for the whole province, including on low settings where
// the directional shadow map is switched off. Each slot has one soft area
// under the body, a firmer patch under each sandal, and a spare for debris.
const batches = new WeakMap()
const slots = 4
const matrix = new THREE.Matrix4(),
  size = new THREE.Vector3()

function makeBatch(parent) {
  const count = CAPACITY * slots
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1)
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  geometry.setAttribute('strength', opacity.setUsage(THREE.DynamicDrawUsage))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `
      attribute float strength;
      varying float weight;
      varying vec2 p;
      void main() {
        p = 2.0 * uv - 1.0;
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        weight = strength * (1.0 - smoothstep(10.0, 32.0, -view.z));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float weight;
      varying vec2 p;
      void main() {
        float r = max(0.0, 1.0 - dot(p,p));
        gl_FragColor = vec4(0.006, 0.003, 0.005, weight * r * r * r);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = 'Contact shadows'
  mesh.renderOrder = -1
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  parent.add(mesh)
  const batch = {
    mesh,
    opacity,
    free: Array.from({ length: CAPACITY }, (_, i) => (CAPACITY - 1 - i) * slots),
  }
  batches.set(parent, batch)
  return batch
}

export function addFootprint(parent) {
  const { mesh, opacity, free } = batches.get(parent) || makeBatch(parent)
  const index = free.pop()
  if (index === undefined) return
  mesh.count = Math.max(mesh.count, index + slots)
  return {
    parent,
    update(f, legs, piece, fall) {
      const c = Math.cos(f.yaw),
        s = Math.sin(f.yaw)
      const fade = 1 - 0.65 * THREE.MathUtils.smoothstep(f.deadTime || 0, 1, 4)
      function disc(i, x, z, w, d, weight) {
        matrix.makeRotationY(f.yaw)
        matrix.scale(size.set(w, 1, d))
        matrix.setPosition(f.x + c * x + s * z, 0.004, f.z - s * x + c * z)
        mesh.setMatrixAt(index + i, matrix)
        opacity.setX(index + i, weight * fade)
      }
      disc(0, 0, 0.16 * fall, 0.95, 0.76 + 0.88 * fall, 0.37 + 0.23 * fall)
      for (let i = 0; i < 2; ++i) {
        const pos = legs?.[i].foot.position
        const sign = i ? 1 : -1
        disc(
          i + 1,
          pos?.x ?? sign * 0.25,
          (pos?.z ?? -sign * 0.12) - 0.05,
          0.239,
          0.384,
          Math.max(0, 0.6 - 3.1 * (pos?.y ?? 0))
        )
      }
      if (piece?.visible) {
        const { x, y, z } = piece.position
        disc(3, x, z, 0.45, 0.38, Math.max(0, 0.6 - y))
      } else opacity.setX(index + 3, 0)
      mesh.instanceMatrix.needsUpdate = opacity.needsUpdate = true
    },
    dispose() {
      free.push(index)
      opacity.array.fill(0, index, index + slots)
      opacity.needsUpdate = true
      if (free.length === CAPACITY) {
        batches.delete(parent)
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.dispose()
      }
    },
  }
}
