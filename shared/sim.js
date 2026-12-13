import { obstacles } from './terrain.js'
import { resolveContacts } from './collision.js'
export { botInput } from './bot.js'

const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const limit = (x, radius) => clamp(x, -radius, radius)
const number = (x) => (Number.isFinite(x) ? x : 0)
const length = Math.hypot
const rest = { yaw: 0.33, pitch: 0.66, right: 0.16, height: 1.11, depth: 0.4 }

// A serializable physics state, independent of Three, the clock and the network.
export function createFighter(id, x, z, yaw) {
  const fighter = {
    id,
    x,
    z,
    yaw,
    vx: 0,
    vz: 0,
    hp: 100,
    stamina: 100,
    mode: 'idle',
    death: '',
    deadTime: 0,
    windup: 0,
    stun: 0,
    dashTime: 0,
    cooldown: 0,
    breath: 0,
    hitStop: 0,
    hilt: null,
    tip: null,
    blade: {
      ...rest,
      yawV: 0,
      pitchV: 0,
      rightV: 0,
      heightV: 0,
      depthV: 0,
      aimX: 0,
      aimY: 0,
      load: 0,
      commit: 0,
      motion: 0,
      push: 0,
      ready: false,
      striking: false,
      released: false,
      contacted: false,
      sounded: false,
      clang: 0,
      rearm: 0,
      recoilX: 0,
      recoilY: 0,
      followX: 0,
      followY: 0,
    },
  }
  pose(fighter)
  return fighter
}

// Local +X is the fighter's right, forward is -Z. The model draws this exact
// segment, including the return stroke and recoil, on every machine.
function pose(f) {
  const b = f.blade
  const c = Math.cos(f.yaw),
    s = Math.sin(f.yaw)
  const h = (f.hilt = {
    x: f.x + b.right * c - b.depth * s,
    y: b.height,
    z: f.z - b.right * s - b.depth * c,
  })
  const reach = 1.05 * Math.cos(b.pitch)
  f.tip = {
    x: h.x + reach * Math.sin(b.yaw - f.yaw),
    y: h.y + 1.05 * Math.sin(b.pitch),
    z: h.z - reach * Math.cos(b.yaw - f.yaw),
  }
}

function walk(f, input, dt, events) {
  const yaw = Number.isFinite(input.yaw) ? input.yaw - f.yaw : 0
  const turn = dt * (f.stun ? 3 : f.mode === 'attack' ? 6 : 12)
  f.yaw += limit(Math.atan2(Math.sin(yaw), Math.cos(yaw)), turn)
  const mx = limit(number(input.moveX), 1),
    mz = limit(number(input.moveZ), 1)
  const norm = Math.max(1, length(mx, mz))
  const c = Math.cos(f.yaw),
    s = Math.sin(f.yaw)
  const x = (c * mx - s * mz) / norm,
    z = (-s * mx - c * mz) / norm
  if (!f.stun && input.dash && !f.cooldown && f.stamina >= 20) {
    f.cooldown = 0.64
    f.dashTime = 0.155
    f.breath = 0.42
    f.stamina -= 20
    f.vx = 5.8 * (mx || mz ? x : s)
    f.vz = 5.8 * (mx || mz ? z : c)
    events.push({ type: 'dash', from: f.id, to: f.id, x: f.x, y: 0.08, z: f.z, power: 1 })
  }
  if (!f.dashTime) {
    const speed = f.stun ? 0 : input.guard ? 1.82 : input.attack || f.windup ? 2.02 : mz < 0 ? 2.53 : 3.03
    const damping = 1 - Math.exp(-(f.stun ? 9 : 16) * dt)
    f.vx += (speed * x - f.vx) * damping
    f.vz += (speed * z - f.vz) * damping
  }
  f.x += f.vx * dt
  f.z += f.vz * dt
}

function exclude(a, b, radius, share) {
  const x = a.x - b.x,
    z = a.z - b.z
  const d2 = x * x + z * z
  if (d2 >= radius * radius) return
  const distance = Math.sqrt(d2)
  const push = (radius - distance) * (share ? 0.5 : 1)
  const dx = distance ? (x * push) / distance : push
  const dz = distance ? (z * push) / distance : 0
  a.x += dx
  a.z += dz
  if (share) {
    b.x -= dx
    b.z -= dz
  }
}

function separate(fighters) {
  for (let i = 0; i < fighters.length; i++) {
    const a = fighters[i]
    if (!a.hp) continue
    for (let j = i + 1; j < fighters.length; j++) {
      const b = fighters[j]
      if (b.hp) exclude(a, b, 1.22, true)
    }
    for (const obstacle of obstacles) exclude(a, obstacle, obstacle.r + 0.37, false)
    const r = length(a.x, a.z)
    if (r > 32) {
      a.x *= 32 / r
      a.z *= 32 / r
    }
  }
}

// Semi-implicit damped springs. A mouse delta moves the target, never the
// collider. A large, infrequent pointer packet obeys the same speed limits.
function spring(b, axis, target, frequency, dt, maxSpeed) {
  const v = axis + 'V'
  const accel = (target - b[axis]) * frequency * frequency - 1.58 * frequency * b[v]
  b[v] = limit(b[v] + accel * dt, maxSpeed)
  b[axis] += b[v] * dt
}

function drive(f, input, dt, events) {
  const b = f.blade
  b.clang = Math.max(0, b.clang - dt)
  b.rearm = Math.max(0, b.rearm - dt)
  b.push = Math.max(0, b.push - 5 * dt)
  b.motion = Math.max(0, b.motion - dt)
  const dx = limit(number(input.dx), 480),
    dy = -limit(number(input.dy), 480)
  const pixels = length(dx, dy)
  const energy = 0.54 + 0.46 * Math.min(1, f.stamina / 38)
  f.windup = clamp(number(input.windup), 0, 1)
  let { yaw, pitch, right, height, depth } = rest
  let frequency = 16
  b.striking = false
  if (f.stun) {
    f.mode = 'stagger'
    f.windup = b.load = b.commit = 0
    b.ready = false
    yaw = b.recoilX
    pitch = b.recoilY
    right = 0.35 * Math.sin(yaw)
    depth = 0.29
    height += 0.18 * Math.sin(pitch)
    frequency = 12
  } else if (input.guard) {
    if (f.mode !== 'guard') b.aimX = b.aimY = 0
    f.mode = 'guard'
    b.load = b.commit = 0
    b.ready = false
    b.aimX = limit(b.aimX + dx / 118, 1)
    b.aimY = limit(b.aimY + dy / 140, 1)
    b.push = Math.min(1, b.push + pixels / 85)
    yaw = -1.19 + 0.37 * b.aimX
    pitch = 1.27 + (b.aimY < 0 ? 0.93 : 0.1) * b.aimY - 0.2 * Math.abs(b.aimX)
    right = Math.min(0.5, 0.215 + 0.45 * b.aimX)
    height = 0.895 + (b.aimY < 0 ? 0.225 : 0.42) * b.aimY
    depth = 0.5 + 0.19 * b.push
    frequency = 29
  } else if (input.attack || b.commit > 0) {
    if (f.mode !== 'attack') {
      b.aimX = b.aimY = b.load = 0
      b.ready = false
    }
    f.mode = 'attack'
    b.commit = Math.max(0, b.commit - dt)
    if (input.attack && pixels) {
      b.aimX = limit(b.aimX + dx / 118, 1.32)
      b.aimY = limit(b.aimY + dy / 135, 1.14)
      b.motion = 0.148
      // Load opposite the player's initial pull. Direction and magnitude keep
      // changing throughout the stroke. Tapping without dragging does nothing.
      if (!b.ready && length(b.aimX, b.aimY) > 0.053) {
        b.ready = true
        b.contacted = false
        b.released = false
        b.sounded = false
        b.load = 0.092
        b.commit = 0.255
      }
    }
    if (b.ready) {
      const amount = length(b.aimX, b.aimY)
      if (b.load > 0) {
        b.load = Math.max(0, b.load - dt)
        const scale = Math.min(1.95, 1.12 / Math.max(amount, 0.01))
        yaw = -b.aimX * scale
        pitch = -b.aimY * scale + 0.06
        frequency = 33
      } else {
        yaw = b.aimX
        pitch = b.aimY + 0.025
        frequency = 23
        // A held, reversing drag can land another hit. Jittering in contact
        // or leaving the pointer stationary can't apply damage every tick.
        if (b.contacted && !b.rearm && b.motion && b.yawV * b.followX + b.pitchV * b.followY < -5) {
          b.contacted = false
          b.sounded = false
        }
        b.striking = b.motion > 0 || b.commit > 0
      }
      right = 0.415 * Math.sin(yaw)
      height = 1.195 + 0.405 * Math.sin(pitch)
      depth = b.load ? 0.32 : 0.41 + 0.223 * Math.cos(yaw) * Math.cos(pitch)
    }
  } else {
    f.mode = 'idle'
    b.ready = false
    if (f.windup) {
      const wind = f.windup
      yaw += (-number(input.tellX) * 1.24 - yaw) * wind
      pitch += (0.24 - number(input.tellY) * 0.91 - pitch) * wind
      right = 0.39 * Math.sin(yaw)
      height += 0.26 * Math.sin(pitch)
    }
  }
  const speed = length(b.yawV, b.pitchV)
  spring(b, 'yaw', yaw, frequency * energy, dt, 14 * energy)
  spring(b, 'pitch', pitch, frequency * energy, dt, 14 * energy)
  spring(b, 'right', right, frequency * energy, dt, 5.5 * energy)
  spring(b, 'height', height, frequency * energy, dt, 5.5 * energy)
  spring(b, 'depth', depth, (b.striking ? 42 : frequency) * energy, dt, 5 * energy)
  const nextSpeed = length(b.yawV, b.pitchV)
  const movingToward = (yaw - b.yaw) * b.yawV + (pitch - b.pitch) * b.pitchV > 0
  if (b.striking && !b.released) {
    b.released = movingToward
    b.striking = movingToward
  }
  if (nextSpeed < 3) b.sounded = false
  if (b.striking && !b.sounded && nextSpeed >= 4.5 && movingToward) {
    b.sounded = true
    events.push({
      type: 'swing',
      from: f.id,
      to: f.id,
      ...f.hilt,
      power: Math.min(1, length(yaw - b.yaw, pitch - b.pitch) * 0.73),
    })
  }
  if (f.mode === 'attack' && b.ready && speed > 1) {
    f.stamina = Math.max(0, f.stamina - speed * 3.15 * dt)
    f.breath = 0.28
  }
}

const empty = {}

// Call at 120 Hz. Input deltas are totals accumulated since the previous tick.
export function step(fighters, inputs, dt) {
  const events = []
  const previous = fighters.map((f) => ({ x: f.x, z: f.z, hilt: f.hilt, tip: f.tip }))
  for (const f of fighters) {
    if (!f.hp) {
      f.deadTime += dt
      continue
    }
    f.hitStop = Math.max(0, f.hitStop - dt)
    if (f.hitStop) {
      f.blade.striking = false
      continue
    }
    f.stun = Math.max(0, f.stun - dt)
    f.dashTime = Math.max(0, f.dashTime - dt)
    f.cooldown = Math.max(0, f.cooldown - dt)
    f.breath = Math.max(0, f.breath - dt)
    if (!f.breath) f.stamina = Math.min(100, f.stamina + (f.mode === 'guard' ? 9 : 21) * dt)
    const input = inputs.get(f.id) || empty
    walk(f, input, dt, events)
    drive(f, input, dt, events)
  }
  separate(fighters)
  for (const f of fighters) if (f.hp) pose(f)
  resolveContacts(fighters, previous, dt, events)
  return events
}
