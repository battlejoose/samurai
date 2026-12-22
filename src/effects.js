import * as T from 'three'
const up = new T.Vector3(0, 1, 0)
const random = (min, max) => min + Math.random() * (max - min)
function spatter() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 192
  const ctx = tile.getContext('2d')
  ctx.translate(96, 96)
  ctx.fillStyle = 'white'
  ctx.beginPath()
  for (let i = 0; i < 128; i++) {
    const a = (i * Math.PI) / 64
    const r = 57 + Math.sin(a * 7) * 2.5 + Math.cos(a * 13) * 2 + random(-4, 4)
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i < 75; i++) {
    const a = random(-Math.PI, Math.PI),
      r = random(55, 90)
    ctx.beginPath()
    ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r, random(2, 9), random(0.4, 3.8), a, 0, 2 * Math.PI)
    ctx.fill()
  }
  return new T.CanvasTexture(tile)
}

function droplet() {
  // Stretch the rear pole along the velocity axis. A single instanced
  // mesh serves both ballistic ink droplets and thin hot metal sparks.
  return new T.LatheGeometry(
    [
      [0, -2.2],
      [0.53, -0.41],
      [1, 0.08],
      [0.8, 0.55],
      [0, 0.96],
    ].map(([r, y]) => new T.Vector2(r, y)),
    7
  )
}
export function effects(scene, settings) {
  const drops = [],
    marks = [],
    trails = new Map()
  const helper = new T.Object3D(),
    direction = new T.Vector3(),
    color = new T.Color()
  const particles = new T.InstancedMesh(droplet(), new T.MeshBasicMaterial(), 580)
  const stains = new T.InstancedMesh(
    new T.PlaneGeometry(3, 3),
    new T.MeshBasicMaterial({
      map: spatter(),
      color: 0x610808,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    650
  )
  for (const batch of [particles, stains]) {
    batch.frustumCulled = false
    batch.count = 0
    scene.add(batch)
  }
  function stain(x, z, r) {
    marks.push({ x, z, r, aspect: random(0.3, 1), a: random(0, Math.PI), time: 0 })
    if (marks.length > 650) marks.shift()
  }
  function burst(e) {
    const blood = e.type === 'kill' || e.type === 'hit'
    if ((blood && !settings.gore) || (!blood && !['parry', 'clash'].includes(e.type))) return
    const heavy = e.type === 'kill'
    const angle = Math.random() * Math.PI * 2
    if (e.type === 'parry' && e.opening > 0) {
      // A short white-hot burst at the contact point, visible from any angle.
      for (let i = 0; i < 18; i++) {
        const a = angle + i * 2.4
        const y = (i + 0.5) / 9 - 1
        const speed = 2.3 + e.power * 1.45
        const radial = speed * Math.sqrt(1 - y * y)
        drops.push({
          x: e.x,
          y: e.y,
          z: e.z,
          vx: Math.cos(a) * radial,
          vy: speed * y,
          vz: Math.sin(a) * radial,
          r: random(0.007, 0.011),
          t: 0,
          ttl: random(0.1, 0.16),
          blood: false,
          color: i % 3 ? 0xfffbe9 : 0xffda78,
        })
      }
    }
    const count = blood ? (heavy ? 235 : 72) : e.type === 'parry' ? 80 : 42
    for (let i = 0; i < count; i++) {
      const a = angle + random(-1, 1) * (i % 3 ? 1.2 : 3.14)
      const speed = random(0.3, blood ? (heavy ? 6 : 4) : 6)
      drops.push({
        x: e.x,
        y: e.y,
        z: e.z,
        vx: Math.cos(a) * speed,
        vy: random(-1.8, heavy ? 4.3 : 3.2),
        vz: Math.sin(a) * speed,
        r: blood ? random(0.003, heavy ? 0.023 : 0.016) : random(0.003, 0.007),
        t: 0,
        ttl: blood ? 1.6 : random(0.08, 0.35),
        blood,
        color: blood ? (i % 2 ? 0x830605 : 0xbe1009) : i % 3 ? 0xffb53a : 0xfffbd9,
      })
    }
    if (heavy) {
      stain(e.x, e.z, 0.54)
      for (let i = 0; i < 6; i++) stain(e.x + random(-0.3, 0.3), e.z + random(-0.3, 0.3), random(0.14, 0.37))
    }
    if (drops.length > 580) drops.splice(0, drops.length - 580)
  }
  function ribbon() {
    const geo = new T.BufferGeometry()
    const pos = new T.BufferAttribute(new Float32Array(14 * 3), 3)
    geo.setAttribute('position', pos)
    const index = [],
      colors = []
    for (let i = 0; i < 7; i++) {
      const alpha = 0.53 * (1 - i / 6)
      colors.push(1, 0.88, 0.68, 0, 1, 0.96, 0.93, alpha)
      if (i < 6) {
        const v = 2 * i
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
      }
    }
    geo.setIndex(index)
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
    const mesh = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      })
    )
    mesh.frustumCulled = false
    scene.add(mesh)
    return {
      mesh,
      pos,
      samples: [],
      dispose() {
        scene.remove(mesh)
        geo.dispose()
        mesh.material.dispose()
      },
    }
  }
  function update(dt, fighters) {
    for (const [id, t] of trails)
      if (!fighters.some((f) => f.id === id)) {
        t.dispose()
        trails.delete(id)
      }
    for (const f of fighters) {
      const tracing = f.mode === 'attack' || (f.mode === 'stagger' && f.recovery > 0)
      if (!trails.has(f.id) && !tracing) continue
      if (!trails.has(f.id)) trails.set(f.id, ribbon())
      const { mesh, samples, pos } = trails.get(f.id)
      for (const v of samples) v.age += dt
      if (tracing) samples.unshift({ a: f.hilt, b: f.tip, age: 0 })
      while (samples.length && (samples.length > 7 || samples.at(-1).age > 0.086)) samples.pop()
      mesh.visible = samples.length > 1
      if (!mesh.visible) continue
      for (let i = 0; i < samples.length; i++) {
        const { a, b } = samples[i]
        pos.setXYZ(i * 2, 0.65 * a.x + 0.35 * b.x, 0.65 * a.y + 0.35 * b.y, 0.65 * a.z + 0.35 * b.z)
        pos.setXYZ(i * 2 + 1, b.x, b.y, b.z)
      }
      pos.needsUpdate = true
      mesh.geometry.setDrawRange(0, (samples.length - 1) * 6)
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i]
      p.t += dt
      p.vy -= dt * 12
      p.x += p.vx * dt
      p.z += p.vz * dt
      p.y += p.vy * dt
      if (p.t > p.ttl || p.y <= 0.005 || (p.blood && !settings.gore)) {
        if (p.blood && settings.gore) stain(p.x, p.z, p.r * random(1.1, 4.4))
        drops.splice(i, 1)
      }
    }
    particles.count = drops.length
    drops.forEach((p, i) => {
      helper.position.set(p.x, p.y, p.z)
      helper.quaternion.setFromUnitVectors(up, direction.set(p.vx, p.vy, p.vz).normalize())
      helper.scale.set(p.r, p.r * (p.blood ? 1 + 3.4 * Math.exp(-p.t * 6) : 8), p.r)
      helper.updateMatrix()
      particles.setMatrixAt(i, helper.matrix)
      particles.setColorAt(i, color.set(p.color))
    })
    particles.instanceMatrix.needsUpdate = true
    if (particles.instanceColor) particles.instanceColor.needsUpdate = true
    if (!settings.gore) marks.length = 0
    while (marks[0]?.time > 28) marks.shift()
    stains.count = marks.length
    marks.forEach((p, i) => {
      p.time += dt
      const r = p.r * Math.min(1, p.time * 1.7 + 0.24, 28.2 - p.time)
      helper.position.set(p.x, 0.012, p.z)
      helper.rotation.set(-Math.PI / 2, 0, p.a)
      helper.scale.set(r, r * p.aspect, 1)
      helper.updateMatrix()
      stains.setMatrixAt(i, helper.matrix)
    })
    stains.instanceMatrix.needsUpdate = true
  }
  function clear() {
    marks.length = drops.length = 0
    for (const t of trails.values()) t.dispose()
    trails.clear()
  }
  return {
    update,
    burst,
    clear,
    dispose() {
      clear()
      stains.material.map.dispose()
      for (const obj of [particles, stains]) {
        scene.remove(obj)
        obj.dispose()
        obj.material.dispose()
        obj.geometry.dispose()
      }
    },
  }
}
