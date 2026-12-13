import * as THREE from 'three'

export const TAU = 2 * Math.PI
export const V = (x, y, z) => new THREE.Vector3(x, y, z)
export const C = (color, value = 1) => new THREE.Color(color).multiplyScalar(value)

export function randomSource(seed) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return a + ((seed >>> 0) / 4294967296) * (b - a)
  }
}

// Smooth, tileable value noise. Reused for terrain shading and clouds.
export function noiseSource(random) {
  const values = Float32Array.from({ length: 256 * 256 }, () => random())
  return (x, y, n = 256) => {
    const ix = Math.floor(x),
      iy = Math.floor(y)
    const u = x - ix,
      v = y - iy
    const a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v)
    const x1 = ix & (n - 1),
      x2 = (ix + 1) & (n - 1)
    const y1 = (iy & (n - 1)) * 256,
      y2 = ((iy + 1) & (n - 1)) * 256
    return (
      (1 - b) * ((1 - a) * values[y1 + x1] + a * values[y1 + x2]) +
      b * ((1 - a) * values[y2 + x1] + a * values[y2 + x2])
    )
  }
}

export function paintTexture(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d'), size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Accumulate each type of scenery in a single indexed mesh. Generate geometry
// directly in world coordinates to avoid scene nodes for individual strokes.
export class Batch {
  p = []
  c = []
  uv = []
  i = []

  vertex(point, color, u = 0, v = 0) {
    this.p.push(point.x, point.y, point.z)
    this.c.push(color.r, color.g, color.b)
    this.uv.push(u, v)
  }

  quad(a, b, c, d, color, upper = color) {
    const k = this.p.length / 3
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    this.vertex(a, color, 0, 0)
    this.vertex(b, color, 1, 0)
    this.vertex(c, upper, 1, 1)
    this.vertex(d, upper, 0, 1)
  }

  card(p, width, h, angle, color, dx = 0, dz = 0, upper = color) {
    const x = Math.cos(angle) * width * 0.5,
      z = Math.sin(angle) * width * 0.5
    const { x: cx, y, z: cz } = p
    this.quad(
      V(cx - x, y, cz - z),
      V(cx + x, y, cz + z),
      V(cx + x + dx, y + h, cz + z + dz),
      V(cx - x + dx, y + h, cz - z + dz),
      color,
      upper
    )
  }

  // Straight or tapered beam in any orientation. Four sides yield square posts.
  beam(start, end, bottom, top, color, sides = 5, capped = false) {
    const up = end.clone().sub(start).normalize()
    const i = V()
      .crossVectors(up, Math.abs(up.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0))
      .normalize()
    const j = V().crossVectors(up, i)
    const base = this.p.length / 3
    let a, b
    for (let k = 0; k <= sides; k++) {
      const angle = ((k + 0.5) * TAU) / sides
      const delta = i.clone().multiplyScalar(Math.cos(angle)).addScaledVector(j, Math.sin(angle))
      const c = start.clone().addScaledVector(delta, bottom)
      const d = end.clone().addScaledVector(delta, top)
      if (k) this.quad(a, c, d, b, color)
      a = c
      b = d
    }
    if (capped) {
      for (let k = 1; k < sides - 1; k++) {
        this.i.push(base, base + k * 4 + 1, base + k * 4)
        this.i.push(base + 3, base + k * 4 + 3, base + k * 4 + 2)
      }
    }
  }

  finish(parent, material, { cast = false, receive = false } = {}) {
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(this.i)
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    if (!material.isMeshBasicMaterial) geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    parent.add(mesh)
    return mesh
  }
}

export function windMaterial(map, clock, sway, alphaTest = 0.38) {
  const material = new THREE.MeshBasicMaterial({
    map,
    alphaTest: map ? alphaTest : 0,
    vertexColors: true,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.landscapeTime = clock
    shader.uniforms.sway = { value: sway }
    shader.vertexShader =
      'uniform float landscapeTime, sway;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float phase = dot(position.xz,vec2(-.76,.58)) + landscapeTime * 1.64;
      float breeze = (sin(phase) + .4 * sin(phase * 2.3 + position.x * 2.5)) * sway;
      transformed.xz += uv.y * vec2(breeze, breeze * .42);`
      )
  }
  return material
}
