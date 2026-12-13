import * as THREE from 'three'
import { maples } from '../../shared/terrain.js'
import { Batch, C, TAU, V, paintTexture, windMaterial } from './brush.js'

function leaf(ctx, x, y, size, angle, color) {
  ctx.setTransform(
    size * Math.cos(angle),
    size * Math.sin(angle),
    -size * Math.sin(angle),
    size * Math.cos(angle),
    x,
    y
  )
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, 0.47)
  ctx.lineTo(-0.638, 0.547)
  ctx.lineTo(-0.44, 0.234)
  ctx.lineTo(-0.963, -0.25)
  ctx.lineTo(-0.55, -0.197)
  ctx.lineTo(-0.65, -0.747)
  ctx.lineTo(-0.201, -0.436)
  ctx.lineTo(0, -1.14)
  ctx.lineTo(0.201, -0.436)
  ctx.lineTo(0.65, -0.747)
  ctx.lineTo(0.55, -0.197)
  ctx.lineTo(0.963, -0.25)
  ctx.lineTo(0.44, 0.234)
  ctx.lineTo(0.638, 0.547)
  ctx.lineTo(0.021, 0.47)
  ctx.lineTo(0.031, 0.939)
  ctx.closePath()
  ctx.fill()
  ctx.resetTransform()
}

function canopyTexture(random) {
  return paintTexture(512, (ctx) => {
    const palette = ['#421114', '#701012', '#a2100b', '#c41e0f', '#e0260b', '#ff4a14', '#ff8223']
    const points = []
    ctx.strokeStyle = '#391f17'
    for (let i = 0; i < 45; i++) {
      const a = random(0, TAU),
        d = Math.sqrt(random())
      const x = 256 + 202 * d * Math.cos(a),
        y = 246 + 170 * d * Math.sin(a) + random(-14, 14)
      const tone = 4.65 - y * 0.008 + random(-1.13, 1.54)
      ctx.lineWidth = random(1.2, 3.4)
      ctx.beginPath()
      ctx.moveTo(251, 281)
      ctx.quadraticCurveTo(x + (270 - x) * 0.29, y + 21, x, y)
      ctx.stroke()
      points.push({ x, y, tone })
    }
    for (const { x, y, tone } of points.sort((a, b) => b.y - a.y)) {
      for (let j = 0; j < 36; j++) {
        const a = random(0, TAU),
          radius = Math.sqrt(random())
        const value = Math.min(6, Math.max(0, Math.floor(tone + random(-1.5, 2.45))))
        leaf(
          ctx,
          x + radius * 42 * Math.cos(a),
          y + radius * 52 * Math.sin(a),
          random(5, 13),
          a + random(-0.6, 0.6),
          palette[value]
        )
      }
    }
  })
}

function tree(trunks, crowns, random, { x, z, yaw, size }) {
  const at = (azimuth, radius, y) =>
    V(x + Math.cos(azimuth + yaw) * size * radius, size * y, z + Math.sin(azimuth + yaw) * size * radius)
  const bark = C(0x2d2927, random(0.72, 1.15))
  const branch = (a, b, r, s, n = 5) =>
    trunks.beam(a, b, r * size, s * size, bark.clone().multiplyScalar(random(0.71, 1.19)), n)
  const color = C(0xfff6ea, random(0.75, 1.05))
  const cluster = (tip, scale, angle) => {
    const w = scale * size
    const tint = color.clone().multiplyScalar(random(0.74, 1.14))
    const amount = w * random(0.74, 1.129)
    const lower = tip.clone().add(V(-0.15 * w, -0.451 * w, 0.18 * w))
    crowns.card(lower, w * 1.88, amount, angle, tint, 0.263 * w, -0.18 * w)
    // A tilted second layer keeps the crown full when seen from below.
    const dx = Math.cos(angle) * w,
      dz = Math.sin(angle) * w
    crowns.card(
      tip.clone().add(V(dz * 0.56, -0.12 * w, -dx * 0.56)),
      w * 1.65,
      w * 0.276,
      angle + 0.22,
      tint,
      -dz * 1.12,
      dx * 1.12
    )
  }
  const stem = [
    at(0, 0, -0.106),
    at(0, 0.063, 0.43),
    at(0, 0.251, 1.33),
    at(-0.319, 0.234, 2.051),
    at(-1.158, 0.526, 2.71),
    at(-1.142, 0.74, 3.34),
  ]
  const radii = [0.517, 0.352, 0.304, 0.239, 0.184, 0.123]
  for (let i = 1; i < stem.length; i++) branch(stem[i - 1], stem[i], radii[i - 1] * 1.08, radii[i], 10)
  for (let i = 0; i < 8; i++) {
    branch(stem[1], at(i * 0.78, random(0.69, 1.07), -0.086), 0.178, 0.07)
  }
  // Spiral an open fan of crooked boughs around the trunk. Lower limbs
  // extend further out, giving the maples their wide horizontal profile.
  for (let i = 0; i < 10; i++) {
    const a = i * 2.39996 + random(-0.28, 0.28)
    const y = 2.38 + 0.295 * i + random(-0.23, 0.23)
    const span = (3.37 - 0.019 * i * i) * random(0.869, 1.18)
    const root = stem[2 + Math.floor(i * 0.36)]
    const elbow = at(a + 0.127, span * 0.304, y - 0.305)
    const bend = at(a, span * 0.665, y)
    branch(root, elbow, 0.149, 0.113, 6)
    branch(elbow, bend, 0.116, 0.074)
    for (let j = -1; j <= 1; j++) {
      const angle = a + j * random(0.19, 0.447)
      const h = y + random(0.134, 0.747)
      const fork = at(angle, span * 0.861, h)
      branch(bend, fork, 0.065, 0.034)
      for (let k = -1; k <= 1; k += 2) {
        const tip = at(angle + 0.126 * k, span * random(0.91, 1.13), h + random(0.086, 0.66))
        branch(fork, tip, 0.034, 0.014, 4)
        cluster(tip, random(0.784, 1.34), angle + yaw + random(-1.6, 1.6))
      }
    }
    cluster(bend, 1.082, a + yaw + 1.72)
  }
}

function fallingLeaves(group, clock, random, map) {
  const leaves = new Batch()
  const palette = [C(0xcd2110), C(0xa61810), C(0xf3560f)]
  for (let i = 0; i < 1100; i++) {
    const r = Math.sqrt(random()) * 36,
      a = random(0, TAU)
    const p = V(r * Math.sin(a), random(0, 7.64), r * Math.cos(a))
    const w = random(0.041, 0.112)
    leaves.card(p, w, w, random(0, TAU), palette[i % 3])
  }
  const material = new THREE.MeshBasicMaterial({
    map,
    side: THREE.DoubleSide,
    vertexColors: true,
    alphaTest: 0.274,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.landscapeTime = clock
    shader.vertexShader =
      'uniform float landscapeTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float t = landscapeTime;
      float a = floor(float(gl_VertexID) * .25);
      float k = a * 35.47;
      float ty = mod(t * (.575 + .128 * sin(k)) + k, 8.);
      float b = ty * 3.9 + k;
      transformed.y = 7.95 - ty + (uv.y-.5) * .084 * cos(b);
      transformed.x += 1.19*ty + .79*sin(ty*1.67+k) + (uv.y-.5)*.078*sin(b);
      transformed.z += .8*cos(ty*1.88+a) + (uv.x-.5)*.065*cos(b);`
      )
  }
  leaves.finish(group, material)
}

export function trees(group, clock, random, noise) {
  const wood = new Batch(),
    canopy = new Batch(),
    litter = new Batch()
  const map = paintTexture(128, (ctx) => leaf(ctx, 64, 66, 55, 0, '#fff'))
  for (const maple of maples) tree(wood, canopy, random, maple)
  const colors = [0x9f1c0e, 0xe64113, 0x95200c, 0xca390d, 0xf57a0e, 0x701911]
  for (let i = 0; i < 7900; i++) {
    let x, z
    if (i < 2600) {
      const maple = maples[i % maples.length],
        a = random(0, TAU),
        d = random(0.44, 5.6) * maple.size
      x = maple.x + d * Math.cos(a)
      z = maple.z + d * Math.sin(a)
    } else {
      x = random(-13, 13)
      z = random(-13, 13)
    }
    if (noise(x * 0.494, z * 0.723) < 0.248) continue
    const a = random(0, TAU),
      w = random(0.034, 0.105)
    const dx = w * Math.sin(a),
      dz = w * Math.cos(a),
      y = random(0.006, 0.021)
    const tint = C(colors[i % 6], random(0.41, 1.097))
    litter.quad(
      V(x - dx, y, z - dz),
      V(x + dz, y, z - dx),
      V(x + dx, y, z + dz),
      V(x - dz, y + 0.007, z + dx),
      tint
    )
  }
  wood.finish(
    group,
    new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
    { cast: true, receive: true }
  )
  canopy.finish(group, windMaterial(canopyTexture(random), clock, 0.065), { cast: true })
  litter.finish(
    group,
    new THREE.MeshBasicMaterial({ map, alphaTest: 0.423, vertexColors: true, side: THREE.DoubleSide })
  )
  fallingLeaves(group, clock, random, map)
}
