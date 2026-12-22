import { obstacles } from './terrain.js'
import { resolveContacts } from './collision.js'
export { botInput } from './bot.js'

const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const limit = (x, radius) => clamp(x, -radius, radius)
const number = (x) => (Number.isFinite(x) ? x : 0)
const length = Math.hypot
const bladeLength = 1.05
const dragRadius = 215
const horizontal = 2.45
const vertical = 2.12
const minDraw = 0.48
const fullDraw = 0.88
const followThrough = 0.25
const reversalThreshold = 0.06
const guardRadius = 108
const neutralTilt = 0.28

// Use a radial angular offset from straight ahead. This lets diagonal
// swings pass smoothly over either shoulder, even beyond vertical.
function offset(yaw, pitch) {
  const angle = Math.acos(Math.cos(yaw) * Math.cos(pitch))
  const k = angle ? angle / Math.sin(angle) : 1
  return { yaw: k * Math.sin(yaw) * Math.cos(pitch), pitch: k * Math.sin(pitch) }
}
const rest = { ...offset(0.33, 0.66), right: 0.16, height: 1.11, depth: 0.4 }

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
    recovery: 0,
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
      guardTilt: neutralTilt,
      drawX: 0,
      drawY: 0,
      sweep: 0,
      sweepStart: 0,
      strength: 0,
      commit: 0,
      push: 0,
      striking: false,
      contacted: false,
      clang: 0,
      recoilX: 0,
      recoilY: 0,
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
  const angle = length(b.yaw, b.pitch)
  const lateral = angle ? (bladeLength * Math.sin(angle)) / angle : bladeLength
  const forward = bladeLength * Math.cos(angle)
  f.tip = {
    x: h.x + lateral * b.yaw * c - forward * s,
    y: h.y + lateral * b.pitch,
    z: h.z - lateral * b.yaw * s - forward * c,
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

function cancelStroke(b) {
  b.drawX = b.drawY = b.sweep = b.sweepStart = b.strength = b.commit = 0
  b.striking = b.contacted = false
}

// All distances below are fractions of the full reach in that direction.
// A backswing requires both mouse displacement and actual blade travel.
// Turning, resting, guard recovery and the first outward pull cannot hit.
function trackStroke(f, held, pixels, dt, events) {
  const b = f.blade
  const x = b.yaw / horizontal,
    y = b.pitch / vertical
  const vx = b.yawV / horizontal,
    vy = b.pitchV / vertical
  const draw = length(b.drawX, b.drawY)
  const speed = length(vx, vy)
  const along = draw ? -(vx * b.drawX + vy * b.drawY) / draw : 0
  const back = draw ? draw - (b.aimX * b.drawX + b.aimY * b.drawY) / draw : 0
  const returning = along > 0.72 && along > speed * 0.5
  if (b.striking) {
    // A stop or turn ends this cut. After passing through, the far side
    // becomes the backswing for a new cut without releasing the button.
    if (!returning || (held && b.sweep > draw + 0.4)) cancelStroke(b)
  } else if (draw > minDraw && back > reversalThreshold && returning) {
    b.striking = true
    b.contacted = false
    b.strength = clamp((draw - minDraw) / (fullDraw - minDraw), 0, 1) ** 2
    b.commit = followThrough
    events.push({ type: 'swing', from: f.id, to: f.id, ...f.hilt, power: b.strength })
  }
  if (b.striking) {
    if (held && pixels) b.commit = followThrough
    b.sweepStart = b.sweep
    b.sweep += along * dt
    return
  }
  if (!held) return
  // Preserve the turning point through a few pixels of hand jitter.
  // Project onto the actual aim to exclude residual motion from other poses.
  const radius = length(b.aimX, b.aimY)
  const reached = radius ? clamp((x * b.aimX + y * b.aimY) / radius, 0, radius) : 0
  const leftPeak = x * b.drawX + y * b.drawY < draw * (draw - reversalThreshold)
  if (draw <= reversalThreshold || reached >= draw || leftPeak) {
    b.drawX = radius ? (reached * b.aimX) / radius : 0
    b.drawY = radius ? (reached * b.aimY) / radius : 0
  }
  f.windup = Math.min(1, length(b.drawX, b.drawY) / fullDraw)
}

// Place the guard across the indicated approach in the fighter's shoulder
// plane. The same line has two possible grip ends. Choose the nearer one
// so dragging through the top or bottom doesn't flip the blade around.
function guardPose(b, dx, dy) {
  const x = b.aimX + dx / guardRadius
  const y = b.aimY + dy / guardRadius
  const distance = length(x, y)
  b.aimX = x / Math.max(1, distance)
  b.aimY = y / Math.max(1, distance)
  const nx = distance ? x / distance : 0
  const ny = distance ? y / distance : 0
  const tilt = distance > 0.08 ? Math.atan2(ny, nx) : neutralTilt
  const delta = tilt - b.guardTilt
  b.guardTilt += 0.5 * Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta))
  const tx = -Math.sin(b.guardTilt)
  const ty = Math.cos(b.guardTilt)
  // A short movement should already cover a useful part of the arc.
  const reach = 1 - Math.max(0, 1 - distance) ** 2
  // Center the lower guard across both knees instead of leaving the
  // grip-side leg outside the blade. Keep angled guards on their side.
  const low = clamp((-ny - 0.68) / 0.32, 0, 1) * reach
  const extension = 0.32 + 0.18 * low
  return {
    yaw: 1.46 * tx,
    pitch: 1.46 * ty,
    right: 0.51 * nx * reach - extension * tx,
    height: 1.21 + 0.56 * ny * reach - extension * ty + 0.035 * low,
    depth: 0.48 + 0.14 * b.push - 0.055 * low,
  }
}

function drive(f, input, dt, events) {
  const b = f.blade
  b.clang = Math.max(0, b.clang - dt)
  b.push = Math.max(0, b.push - 5 * dt)
  b.commit = Math.max(0, b.commit - dt)
  const dx = limit(number(input.dx), 480),
    dy = -limit(number(input.dy), 480)
  const pixels = length(dx, dy)
  const energy = 0.54 + 0.46 * Math.min(1, f.stamina / 38)
  f.windup = 0
  let { yaw, pitch, right, height, depth } = rest
  let frequency = 16
  if (f.stun) {
    f.mode = 'stagger'
    yaw = b.recoilX
    pitch = b.recoilY
    right = 0.35 * Math.sin(yaw)
    depth = 0.29
    height += 0.18 * Math.sin(pitch)
    frequency = 12
  } else if (input.guard) {
    if (f.mode !== 'guard') {
      b.aimX = b.aimY = 0
      b.guardTilt = neutralTilt
    }
    f.mode = 'guard'
    b.push = Math.min(1, b.push + pixels / 85)
    ;({ yaw, pitch, right, height, depth } = guardPose(b, dx, dy))
    frequency = 42
  } else if (f.recovery && f.mode === 'stagger') {
    // A blocked stroke throws the grip out of line. Guard takes priority
    // above, even on the very next tick. Let the blade settle near the end.
    const settle = Math.min(1, f.recovery / 0.23)
    yaw = b.recoilX * settle
    pitch = b.recoilY * settle
    right = 0.54 * Math.tanh(yaw)
    height = 1.18 + 0.39 * Math.sin(pitch)
    depth = 0.41 - 0.13 * settle
    frequency = 25
  } else if (!f.recovery && (input.attack || b.commit > 0)) {
    if (f.mode !== 'attack') b.aimX = b.aimY = 0
    f.mode = 'attack'
    if (input.attack && pixels) {
      const x = b.aimX + dx / dragRadius,
        y = b.aimY + dy / dragRadius
      const radius = Math.max(1, length(x, y))
      b.aimX = x / radius
      b.aimY = y / radius
    }
    yaw = b.aimX * horizontal
    pitch = b.aimY * vertical
    frequency = 38
  } else {
    f.mode = 'idle'
  }

  const attacking = f.mode === 'attack'
  const deflected = f.recovery && f.mode === 'stagger' && !f.stun
  const turnSpeed = deflected ? 28 : (attacking ? 22 : f.mode === 'guard' ? 25 : 14) * energy
  spring(b, 'yaw', yaw, frequency * energy, dt, turnSpeed)
  spring(b, 'pitch', pitch, frequency * energy, dt, turnSpeed)
  const angle = length(b.yaw, b.pitch)
  if (attacking) {
    // Lead the damped grip slightly so it stays with the blade through
    // the center. At full draw the hands stay clear of the head.
    const x = b.yaw + b.yawV * 0.03,
      y = b.pitch + b.pitchV * 0.03
    const r = length(x, y)
    const reach = r ? Math.sin(Math.min(r, Math.PI / 2)) / r : 1
    right = 0.62 * reach * x
    height = 1.195 + (y > 0 ? 0.65 : 0.455) * reach * y
    depth = Math.max(0.45 - 0.55 * Math.abs(right), 0.22 + 0.48 * Math.max(0, Math.cos(r)))
    trackStroke(f, input.attack, pixels, dt, events)
  } else cancelStroke(b)

  const gripSpeed = (attacking || f.mode === 'guard' ? 10 : 5.5) * energy
  spring(b, 'right', right, frequency * energy, dt, gripSpeed)
  spring(b, 'height', height, frequency * energy, dt, gripSpeed)
  if (angle) b.height = Math.max(b.height, 0.015 - (bladeLength * Math.sin(angle) * b.pitch) / angle)
  spring(b, 'depth', depth, frequency * energy, dt, (attacking ? 7 : 5) * energy)
  const speed = length(b.yawV, b.pitchV)
  if (attacking && (b.aimX || b.aimY || b.striking) && speed > 1) {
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
      if (!f.blade.contacted) cancelStroke(f.blade)
      f.windup = 0
      continue
    }
    f.stun = Math.max(0, f.stun - dt)
    f.recovery = Math.max(0, f.recovery - dt)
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
