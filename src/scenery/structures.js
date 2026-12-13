import * as THREE from 'three'
import { gates, lanterns, stones } from '../../shared/terrain.js'
import { Batch, C, V, TAU, paintTexture } from './brush.js'

const vermilion = C(0xad2716),
  cinnabar = C(0xd54020),
  chestnut = C(0x582220)
const tile = C(0x23292a),
  eave = C(0x465253),
  brass = C(0xc98f45)
const granite = C(0x7c7970),
  slate = C(0x545450),
  flax = C(0xc5985f)

function builder(batch, x, z, yaw, scale) {
  const c = Math.cos(yaw) * scale,
    s = Math.sin(yaw) * scale
  const at = (u, v, w) => V(x + c * u + s * w, scale * v, z + c * w - s * u)
  const post = (u, w, y, h, r, top, col, sides = 12) =>
    batch.beam(at(u, y, w), at(u, y + h, w), r * scale, top * scale, col, sides, true)
  function box(u, y, w, width, h, d, col) {
    const a = u - width * 0.5,
      b = u + width * 0.5
    const l = w - d * 0.5,
      r = w + d * 0.5,
      t = y + h
    const p = [at(a, y, r), at(b, y, r), at(b, y, l), at(a, y, l)]
    const q = [at(a, t, r), at(b, t, r), at(b, t, l), at(a, t, l)]
    for (let i = 0; i < 4; i++) {
      batch.quad(p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i], col)
    }
    batch.quad(...q, col)
    batch.quad(...p.reverse(), col)
  }
  return { at, post, box }
}

function torii(batch, { x, z, yaw, scale }) {
  const { at, box, post } = builder(batch, x, z, yaw, scale)
  for (const dir of [-1, 1]) {
    const u = dir * 2.48
    post(u, 0, -0.02, 0.18, 0.41, 0.35, granite)
    post(u, 0, 0.16, 0.57, 0.286, 0.257, tile)
    post(u, 0, 0.71, 3.61, 0.24, 0.211, vermilion, 16)
    for (const h of [0.68, 0.76, 3.56, 4.16]) {
      post(u, 0, h, 0.041, 0.265, 0.265, h === 0.68 ? slate : brass)
    }
    post(u, 0, 4.19, 0.16, 0.27, 0.358, tile)
    box(u, 3.36, 0, 0.54, 0.096, 0.55, chestnut)
    box(u, 3.57, 0, 0.45, 0.11, 0.5, vermilion)
  }
  box(0, 3.41, 0, 6.68, 0.205, 0.26, cinnabar)
  box(0, 4.325, 0, 7.34, 0.194, 0.42, chestnut)
  // The lintel lifts subtly toward the ends.
  for (const [y, height, width, depth, color] of [
    [4.395, 0.185, 7.46, 0.54, vermilion],
    [4.557, 0.197, 8.14, 0.66, cinnabar],
    [4.75, 0.157, 8.25, 0.72, tile],
    [4.902, 0.055, 8.28, 0.54, eave],
  ]) {
    const corner = (i, h, d) => at((i * width) / 28, y + h + 0.36 * (i / 14) ** 4, d * depth * 0.5)
    for (let i = -14; i < 14; i++) {
      for (const k of [-1, 1]) {
        batch.quad(
          corner(i, 0, k),
          corner(i + 1, 0, k),
          corner(i + 1, height, k),
          corner(i, height, k),
          color
        )
        const h = k < 0 ? 0 : height
        batch.quad(corner(i, h, -1), corner(i + 1, h, -1), corner(i + 1, h, 1), corner(i, h, 1), color)
      }
    }
    for (const k of [-14, 14]) {
      batch.quad(corner(k, 0, -1), corner(k, 0, 1), corner(k, height, 1), corner(k, height, -1), tile)
    }
  }
  box(0, 3.5, 0, 0.57, 0.99, 0.38, brass)
  for (const d of [-1, 1]) {
    box(0, 3.534, d * 0.194, 0.492, 0.91, 0.035, tile)
    for (const h of [3.87, 4.12]) {
      const [a, b, c, f] = [
        [0, -0.15],
        [0.124, 0],
        [0, 0.15],
        [-0.124, 0],
      ].map(([u, v]) => at(u, h + v, 0.218 * d))
      batch.quad(a, b, c, f, brass)
    }
  }
  const rope = (u) => 2.88 + 0.078 * u * u
  for (let i = -32; i < 32; i++) {
    const a = i * 0.077,
      b = a + 0.077
    batch.beam(at(a, rope(a), 0), at(b, rope(b), 0), 0.038 * scale, 0.044 * scale, i % 2 ? flax : brass, 5)
  }
  for (let i = -3; i <= 3; i++) {
    const u = i * 0.601
    let y = rope(u)
    batch.beam(at(u, y, 0), at(u, y - 0.116, 0), 0.041 * scale, 0.066 * scale, flax)
    y -= 0.115
    for (let j = 0; j < 3; j++) {
      const k = j % 2 ? -1 : 1
      batch.quad(
        at(u - 0.045, y, 0),
        at(u + 0.056, y, 0),
        at(u + 0.056 + k * 0.063, y - 0.106, 0.035),
        at(u - 0.045 + k * 0.063, y - 0.106, 0.03),
        C(0xfdf4dc)
      )
      y -= 0.094
    }
  }
}

function lantern(batch, lights, halos, x, z, scale = 1) {
  const { at, post, box } = builder(batch, x, z, 0.24, scale)
  post(0, 0, 0, 0.119, 0.405, 0.36, slate, 8)
  post(0, 0, 0.114, 0.166, 0.342, 0.178, granite, 8)
  post(0, 0, 0.273, 0.637, 0.14, 0.11, slate, 8)
  post(0, 0, 0.838, 0.18, 0.139, 0.33, granite, 8)
  box(0, 0.99, 0, 0.57, 0.093, 0.57, slate)
  for (const u of [-0.174, 0.174])
    for (const v of [-0.174, 0.174]) {
      box(u, 1.08, v, 0.055, 0.382, 0.055, slate)
    }
  lights.beam(at(0, 1.081, 0), at(0, 1.441, 0), 0.229 * scale, 0.229 * scale, C(0xffcf6a), 4)
  post(0, 0, 1.432, 0.061, 0.423, 0.46, slate, 4)
  post(0, 0, 1.49, 0.107, 0.502, 0.245, granite, 4)
  post(0, 0, 1.592, 0.104, 0.245, 0.112, granite, 4)
  post(0, 0, 1.674, 0.103, 0.101, 0.143, slate, 8)
  post(0, 0, 1.762, 0.183, 0.143, 0.012, granite, 8)
  const p = at(0, 0.481, 0)
  for (const a of [0, Math.PI * 0.5]) {
    halos.card(p, 1.58 * scale, 1.58 * scale, a, C(0xff9732))
  }
}

function temple(batch, lights, x, z, yaw, scale, floors) {
  const { at, box } = builder(batch, x, z, yaw, scale)
  for (let i = 0; i < 4; i++) {
    box(0, i * 0.245, 0, 8.4 - i * 0.69, 0.25, 8.4 - i * 0.69, slate)
  }
  const roof = (h, size) => {
    for (let side = 0; side < 4; side++) {
      function edge(u, t, v) {
        const k = size * (1 - t * 0.76)
        const y = h + 0.571 * u ** 4 * (1 - t) + t * t * 1.71 + t * 0.55 + v
        return [at(u * k, y, k), at(k, y, -u * k), at(-u * k, y, -k), at(-k, y, u * k)][side]
      }
      for (let i = -5; i < 5; i++) {
        const a = i / 5,
          b = (i + 1) / 5
        batch.quad(edge(a, 0, -0.195), edge(b, 0, -0.195), edge(b, 0, 0), edge(a, 0, 0), chestnut)
        batch.quad(edge(a, 0, -0.051), edge(b, 0, -0.051), edge(b, 0, 0.068), edge(a, 0, 0.068), tile)
        batch.quad(edge(a, 0, -0.187), edge(b, 0, -0.187), edge(b, 0.54, 0.5), edge(a, 0.54, 0.5), chestnut)
        for (let j = 0; j < 3; j++) {
          const c = j / 3,
            d = (j + 1) / 3
          batch.quad(edge(a, c, 0), edge(b, c, 0), edge(b, d, 0), edge(a, d, 0), eave)
          if (i === -5) batch.beam(edge(a, c, 0), edge(a, d, 0), 0.119, 0.119, tile)
        }
      }
    }
  }
  let y = 0.96
  for (let i = 0; i < floors; i++) {
    const size = 2.25 - i * 0.226
    box(0, y, 0, size * 2.5, 0.287, size * 2.5, chestnut)
    box(0, y + 0.275, 0, size * 1.78, 2.84, size * 1.78, tile)
    for (const d of [-1, 1]) {
      const w = size * d
      for (let j = -2; j <= 2; j++) {
        const u = size * j * 0.5
        box(u, y + 0.15, w, 0.16, 2.426, 0.192, vermilion)
        if (Math.abs(j) !== 2) box(w, y + 0.15, u, 0.16, 2.426, 0.192, vermilion)
        if (j < 2) {
          lights.quad(
            at(u + 0.137, y + 1.18, w * 0.9),
            at(u + size * 0.5 - 0.137, y + 1.18, w * 0.9),
            at(u + size * 0.5 - 0.137, y + 1.996, w * 0.9),
            at(u + 0.137, y + 1.996, w * 0.9),
            C(0xffbf68)
          )
        }
      }
      for (const h of [0.516, 0.806, 2.31]) {
        box(0, y + h, w * 1.208, size * 2.58, 0.094, 0.11, vermilion)
        box(w * 1.208, y + h, 0, 0.11, 0.094, size * 2.58, vermilion)
      }
    }
    box(0, y + 2.14, 0, size * 2.346, 0.549, size * 2.346, chestnut)
    roof(y + 2.396, size + 1.964)
    y += 3.17
  }
  batch.beam(at(0, y, 0), at(0, y + 5, 0), 0.156 * scale, 0.026 * scale, tile)
  for (let i = 0; i < 10; i++) {
    const t = y + 1.57 + i * 0.273
    batch.beam(
      at(0, t, 0),
      at(0, t + 0.143, 0),
      (0.371 - 0.021 * i) * scale,
      0.093,
      i === 9 ? brass : tile,
      8
    )
  }
}

function rock(batch, random, x, z, r) {
  const n = 7
  const h = r * random(0.77, 1.34),
    tilt = random(-0.42, 0.42)
  const base = C(0x545553, random(0.67, 1.23))
  let ring = []
  for (const [k, f] of [
    [0.88, -0.13],
    [1, 0.37],
    [0.74, 0.77],
    [0.4, 0.965],
  ]) {
    const points = []
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n + 0.785
      const d = k * r * random(0.78, 1.148)
      points.push(
        V(x + d * Math.cos(a) + f * r * tilt, h * f * random(0.84, 1.14), z + d * Math.sin(a) * 0.928)
      )
    }
    if (ring.length)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const color = base.clone().multiplyScalar(random(0.84, 1.22))
        if (f > 0.8) color.lerp(C(0x706739), random(0, 0.76))
        batch.quad(ring[i], ring[j], points[j], points[i], color)
      }
    ring = points
  }
  for (let i = 1; i < n - 1; i++) batch.quad(ring[0], ring[i], ring[i + 1], ring[0], base)
}

// Low sacred rope and posts trace the playable boundary without hiding
// the distant temples or catching the shoulder camera at the rim.
function boundary(batch) {
  const n = 64,
    r = 32.56
  const point = (a, h) => V(Math.sin(a) * r, h, -Math.cos(a) * r)
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n
    batch.beam(point(a, 0), point(a, 1), 0.089, 0.078, chestnut, 6)
    batch.beam(point(a, 0.946), point(a, 1.055), 0.094, 0.094, brass, 6, true)
    let previous = point(a, 0.931)
    for (let j = 1; j <= 6; j++) {
      const t = j / 6,
        k = a + (t * TAU) / n
      const h = 0.601 + 1.32 * (t - 0.5) ** 2
      const end = point(k, h)
      batch.beam(previous, end, 0.024, 0.024, flax, 4)
      if (j === 3) {
        batch.quad(
          point(k - 0.002, h),
          point(k + 0.002, h),
          point(k + 0.001, h - 0.2),
          point(k - 0.003, h - 0.2),
          C(0xffe5bd)
        )
      }
      previous = end
    }
  }
}

function stairway(batch) {
  const { box } = builder(batch, 0, -35.4, 0, 1)
  for (let i = 0; i < 24; i++) {
    const h = i * 0.157,
      z = -i * 0.495
    box(0, h - 0.038, z, 4.42, 0.18, 0.505, i % 3 ? slate : granite)
    if (i % 4 !== 0) continue
    for (const s of [-2.34, 2.34]) {
      box(s, h - 0.124, z, 0.24, 1.11, 0.24, vermilion)
      box(s, h + 0.954, z, 0.258, 0.093, 0.258, tile)
    }
  }
  for (const x of [-2.34, 2.34]) {
    batch.beam(V(x, 0.771, -35.1), V(x, 4.28, -46.428), 0.081, 0.081, vermilion, 4)
    batch.beam(V(x, 0.51, -35.1), V(x, 4.019, -46.428), 0.051, 0.051, chestnut, 4)
  }
}

export function structures(group, random) {
  const props = new Batch(),
    backdrop = new Batch(),
    lights = new Batch(),
    halos = new Batch()
  for (const gate of gates) torii(props, gate)
  for (const [x, z] of lanterns) lantern(props, lights, halos, x, z)
  for (const [x, z, r] of stones) rock(props, random, x, z, r)
  for (let i = 0; i < 76; i++) {
    const a = i * 2.39996,
      d = random(35.4, 39.6)
    const x = Math.sin(a) * d,
      z = -Math.cos(a) * d
    if ((Math.abs(x) < 4 && z < 0) || (x > 31 && Math.abs(z - 2) < 8)) continue
    rock(backdrop, random, x, z, random(0.72, 2.79))
  }
  boundary(backdrop)
  stairway(backdrop)
  temple(backdrop, lights, -13.8, -41, 0.228, 0.856, 5)
  temple(backdrop, lights, 37.8, 2, -1.566, 1.543, 1)
  temple(backdrop, lights, -26, 34, 2.598, 0.966, 3)
  torii(backdrop, { x: 0, z: -34.2, yaw: 0, scale: 1.23 })
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  props.finish(group, material, { cast: true, receive: true })
  backdrop.finish(group, material)
  const windows = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  windows.userData.luminous = true
  lights.finish(group, windows)
  const glow = paintTexture(64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, '#ffffff70')
    g.addColorStop(0.35, '#ffffff45')
    g.addColorStop(1, '#ffffff00')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  })
  halos.finish(
    group,
    new THREE.MeshBasicMaterial({
      map: glow,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      transparent: true,
      forceSinglePass: true,
    })
  )
}
