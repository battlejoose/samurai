import * as THREE from 'three'
import { obstacles } from '../../shared/terrain.js'
import { shrines, CAPTURE_RADIUS } from '../../shared/realm.js'
import { Batch, C, V, TAU, paintTexture, windMaterial } from './brush.js'

// Tileable soil with a coarse mineral pattern, gravel and fine paper grain.
function soil(noise, random) {
  const map = paintTexture(768, (ctx, size) => {
    const pixels = ctx.createImageData(size, size)
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = i / size,
          y = j / size
        const n = (f) => noise(x * f, y * f, f) - 0.5
        const value =
          201 + 34 * n(4) + 22 * n(8) + 26 * n(16) + 21 * n(32) + 33 * n(64) + 37 * n(128) + random(-25, 25)
        const index = (j * size + i) * 4
        pixels.data[index] = value
        pixels.data[index + 1] = value
        pixels.data[index + 2] = value
        pixels.data[index + 3] = 255
      }
    ctx.putImageData(pixels, 0, 0)
    for (let i = 0; i < 23489; i++) {
      const x = random(1, size - 1),
        y = random(1, size - 1)
      const w = 0.53 + 3.4 * random() ** 6,
        a = random(0, TAU)
      ctx.fillStyle = '#27190b51'
      ctx.beginPath()
      ctx.ellipse(x - 0.156 * w, y + 0.248 * w, w, w * 0.63, a, 0, TAU)
      ctx.fill()
      ctx.fillStyle = random() < 0.46 ? '#fffee87a' : '#6e6b6219'
      ctx.beginPath()
      ctx.ellipse(x, y, w, w * 0.571, a, 0, TAU)
      ctx.fill()
    }
  })
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(14, 14)
  map.anisotropy = 4
  return map
}

// Preserve clear sightlines through the gate and across the central ring.
function field(x, z, noise) {
  const center = (Math.hypot(x, z * 0.9) - 3.5) * 0.18
  const path = Math.abs(x + 0.74 * Math.sin(0.436 * z)) * 0.36 - 0.197
  let shrine = 1
  for (const site of shrines) {
    const edge = Math.hypot(x - site.x, z - site.z) - CAPTURE_RADIUS
    shrine = Math.min(shrine, 0.31 * edge)
  }
  const islands = 0.46 * noise(x * 0.329, z * 0.329) + 0.57 * noise(x * 0.187, z * 0.187)
  return THREE.MathUtils.clamp(Math.min(center, path, shrine) + 1.28 * (islands - 0.642), 0, 1)
}

function ground(group, noise, random) {
  const geometry = new THREE.PlaneGeometry(100, 100, 104, 104).rotateX(-Math.PI * 0.5)
  const { position } = geometry.attributes
  const color = [],
    loam = C(0xbbaa99),
    moss = C(0x716e52)
  const wet = C(0x51515b)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i)
    const radius = Math.hypot(x, z)
    // Fold the meadow up into the forested foothills beyond the rope.
    if (radius > 40) {
      const slope = THREE.MathUtils.smoothstep(radius, 40, 51)
      position.setY(i, slope * (1.26 + noise(x * 0.17, z * 0.17) * 0.748))
    }
    const density = field(x, z, noise)
    const water = noise((x + 7) * 0.42, z * 0.56) * noise(x * 0.18, z * 0.16)
    const tint = loam
      .clone()
      .lerp(wet, Math.min(0.92, water * 1.4))
      .lerp(moss, density)
    const detail = 0.376 + 0.564 * noise(x * 0.347, z * 0.347) + 0.318 * noise(x * 0.97, z * 0.97)
    let shade = 1 - 0.51 * density
    for (const o of obstacles) {
      const d = ((x - o.x) ** 2 + (z - o.z) ** 2) / (o.r + 0.42) ** 2
      if (d < 6) shade *= 1 - 0.804 * Math.exp(-0.904 * d)
    }
    tint.multiplyScalar(shade * detail)
    color.push(tint.r, tint.g, tint.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshLambertMaterial({
      map: soil(noise, random),
      vertexColors: true,
    })
  )
  mesh.receiveShadow = true
  group.add(mesh)
}

function path(group, random) {
  const walk = new Batch()
  // Irregular, low slate paving breaks up the approach to the shrine.
  for (let i = 0; i < 31; i++) {
    const z = -7.65 - i * 0.912
    const offset = random(-0.67, 0.64)
    for (const k of [-1, 1]) {
      if (i < 4 && random() < 0.44) continue
      const left = (k === 1 ? offset : -1.986) + 0.015
      const right = (k === 1 ? 1.986 : offset) - 0.015
      const y = random(0.006, 0.009)
      const axis = [
        [left, z - 0.39],
        [left + 0.067, z - 0.443],
        [right - 0.127, z - 0.443],
        [right, z - 0.318],
        [right, z + 0.331],
        [right - 0.069, z + 0.443],
        [left + 0.126, z + 0.443],
        [left, z + 0.322],
      ]
      const color = C(i % 5 === 0 ? 0x747570 : 0x837f74, random(0.84, 1.163))
      const p = axis.map(([x, z]) => V(x + random(-0.014, 0.015), y, z + random(-0.014, 0.015)))
      for (let j = 0; j < 8; j++) {
        const a = p[j],
          b = p[(j + 1) % 8]
        walk.quad(V(a.x, 0, a.z), V(b.x, 0, b.z), b, a, C(0x514b44))
        if (j > 0 && j < 7) walk.quad(a, b, p[0], p[0], color)
      }
    }
  }
  walk.finish(group, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }), {
    receive: true,
  })
}

function silvergrass(random) {
  return paintTexture(512, (ctx) => {
    const blade = ctx.createLinearGradient(0, 512, 0, 116)
    blade.addColorStop(0, '#373636')
    blade.addColorStop(0.59, '#948356')
    blade.addColorStop(1, '#edd8a0')
    ctx.fillStyle = blade
    for (let i = 0; i < 113; i++) {
      const x = random(166, 330),
        h = random(127, 362),
        dx = random(-159, 184)
      const top = 525 - h,
        k = random(1.27, 4.5)
      ctx.beginPath()
      ctx.moveTo(x - k, 519)
      ctx.quadraticCurveTo(x - k + dx * 0.26, top + 27, x + dx, top)
      ctx.quadraticCurveTo(x + k + dx * 0.28, top + 45, x + k, 519)
      ctx.fill()
    }
    for (let i = 0; i < 10; i++) {
      const x = random(105, 325),
        y = random(14, 168)
      const dx = random(-55, 149),
        length = random(66, 127)
      ctx.lineWidth = random(2.78, 3.66)
      ctx.strokeStyle = '#ead99a'
      ctx.beginPath()
      ctx.moveTo(x, 517)
      ctx.quadraticCurveTo(x, y + 46, x + dx, y)
      ctx.stroke()
      ctx.fillStyle = i % 3 === 0 ? '#e8d6b1' : '#fff6df'
      for (let j = 0; j < 127; j++) {
        const t = random()
        const u = x + dx * (1 - t * 0.482) + (1 - t) * (1 - t) * 19
        const v = y + length * t
        ctx.beginPath()
        ctx.ellipse(
          u + random(-4.7, 4.7),
          v,
          random(1.7, 2.7),
          random(2.6, 12),
          dx * 0.004 + random(-0.18, 0.37),
          0,
          TAU
        )
        ctx.fill()
      }
    }
  })
}

function grass(group, clock, noise, random) {
  const plumes = new Batch(),
    blades = new Batch()
  for (let i = 0; i < 11000; i++) {
    const a = i * 2.39996,
      d = Math.sqrt(random()) * 36
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d
    const density = field(x, z, noise)
    if (density < 0.12 || (z < -7 && Math.abs(x) < 2.05)) continue
    const h = 0.136 + density * random(0.39, 0.9)
    const s = h * random(1.37, 2.44)
    const tint = 0.289 + 0.86 * noise(x * 0.156, z * 0.156)
    plumes.card(V(x, -0.063, z), s, h, a * 1.563, C(0x737980, tint), 0.05 * h, 0, C(0xfffdeb, tint))
  }
  for (let i = 0; i < 1960; i++) {
    const x = random(-11, 11),
      z = random(-11, 11)
    if (z < -7 && Math.abs(x) < 2.05) continue
    const density = field(x, z, noise)
    if (density < 0.22 && random() > 0.19) continue
    const h = (0.101 + density * 0.33) * random(0.74, 1.25)
    for (let j = 0; j < 9; j++) {
      const u = x + random(-0.14, 0.14),
        v = z + random(-0.14, 0.14)
      const a = random(0, TAU),
        c = Math.cos(a) * 0.012,
        s = Math.sin(a) * 0.012
      const tip = V(u + h * s * 45, random(0.38, 1.16) * h, v - h * c * 45)
      const k = blades.p.length / 3
      blades.i.push(k, k + 1, k + 2)
      blades.vertex(V(u - c, 0, v - s), C(0x463c22))
      blades.vertex(V(u + c, 0, v + s), C(0x463c22))
      blades.vertex(tip, C(0xe8d094, random(0.47, 1)), 0.5, 1)
    }
  }
  const grassMaterial = windMaterial(silvergrass(random), clock, 0.075, 0.278)
  grassMaterial.userData.sharp = true
  plumes.finish(group, grassMaterial)
  blades.finish(group, windMaterial(null, clock, 0.039))
}

export function meadow(group, clock, noise, random) {
  ground(group, noise, random)
  path(group, random)
  grass(group, clock, noise, random)
}
