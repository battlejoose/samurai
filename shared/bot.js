import { obstacles } from './terrain.js'

const clamp = (x) => Math.max(-1, Math.min(1, x))

// Seed decisions per fighter. Replaying a duel at the same fixed timestep
// needs neither a wall clock nor hidden mutable state outside the fighters.
function random(brain) {
  brain.seed = (Math.imul(brain.seed, 1664525) + 1013904223) >>> 0
  return brain.seed / 4294967296
}

function init(id, target) {
  let seed = 5381
  for (const ch of String(id)) seed = Math.imul(seed, 33) ^ ch.charCodeAt(0)
  const brain = { target, seed, phase: 'circle', age: 0, delay: 0, reacts: false }
  brain.side = random(brain) < 0.5 ? -1 : 1
  brain.delay = 0.6 + 0.8 * random(brain)
  return brain
}

function phase(brain, name, duration) {
  brain.phase = name
  brain.delay = duration
  brain.age = 0
}

function telegraph(brain, duration, gentle = false) {
  phase(brain, 'tell', duration + (gentle ? 0.25 : 0))
  const dir = random(brain) < 0.5 ? 1 : -1
  const angle = gentle ? 0 : random(brain) < 0.23 ? -1.49 : (random(brain) - 0.54) * 1.64
  brain.gentle = gentle
  brain.x = dir * Math.cos(angle)
  brain.y = Math.sin(angle)
  brain.side *= -1
}

function approach(input, f, distance) {
  const x = -Math.sin(input.yaw),
    z = -Math.cos(input.yaw)
  for (const o of obstacles) {
    const dx = o.x - f.x,
      dz = o.z - f.z
    const ahead = dx * x + dz * z
    const side = dz * x - dx * z
    if (ahead > 0 && ahead < Math.min(distance, o.r + 2.1) && Math.abs(side) < o.r + 0.52) {
      input.moveX = side < 0 ? 1 : -1
      input.moveZ = Math.min(1, Math.max(0.08, ahead - o.r))
      return
    }
  }
}

// The opponent is a controller, not another damage model. Tells are visual
// poses only. Every committed stroke still goes through the same input path.
export function botInput(f, target, dt, difficulty = 0.5) {
  if (!f.hp || !target?.hp) return {}
  if (!f.brain || f.brain.target !== target.id) {
    f.brain = init(f.variant === undefined ? f.id : f.id + '/' + f.variant, target.id)
  }
  const brain = f.brain
  const d = Math.max(0, Math.min(difficulty, 1))
  const x = f.x - target.x,
    z = f.z - target.z
  const distance = Math.hypot(x, z)
  const input = { moveX: 0, moveZ: 0, yaw: Math.atan2(x, z), dx: 0, dy: 0 }
  brain.age += dt
  if (f.stun) {
    phase(brain, 'recover', 0.62 - 0.34 * d)
    return input
  }
  if (target.mode !== 'attack') brain.reacts = false
  if (distance > 3.25 && brain.phase !== 'strike') phase(brain, 'circle', 0.4 + 0.32 * (1 - d))
  if (f.stamina < 18 && brain.phase !== 'strike') phase(brain, 'recover', 0.78)
  const canGuard =
    brain.phase === 'circle' ||
    (brain.phase === 'recover' && brain.age > 0.22 - 0.18 * d) ||
    (brain.phase === 'tell' && brain.age < brain.delay * 0.5)
  if (canGuard && !brain.reacts && distance < 2.35 && target.mode === 'attack') {
    brain.reacts = true
    if (random(brain) < 0.13 + 0.8 * d) {
      phase(brain, 'guard', 0.45 + 0.16 * random(brain))
      brain.reaction = 0.116 - 0.066 * d
    }
  }

  if (brain.phase === 'recover') {
    input.moveZ = clamp((distance - 2.17) * 0.6)
    input.moveX = 0.4 * brain.side
    if (brain.age > brain.delay) phase(brain, 'circle', 0.25 + 0.52 * random(brain))
  } else if (brain.phase === 'circle') {
    input.moveZ = distance > 2.7 ? 1 : clamp((distance - 1.53) * 1.52)
    input.moveX = distance > 2.7 ? 0 : brain.side * 0.32
    if (distance > 2.2) approach(input, f, distance)
    if (brain.age > brain.delay && distance < 1.94) {
      // A beginner gets a slower opening. This is still a normal physical
      // swing, with no special damage immunity or hidden health modifier.
      telegraph(brain, 0.735 - 0.37 * d + 0.18 * random(brain), d < 0.36 && !brain.hasAttacked)
    }
  } else if (brain.phase === 'guard') {
    input.guard = true
    input.moveZ = clamp(distance - 1.65)
    if (brain.age >= brain.reaction) {
      // Read the visible blade, never the opponent's pending input.
      const x =
        (target.tip.x - target.x) * Math.cos(input.yaw) - (target.tip.z - target.z) * Math.sin(input.yaw)
      const y = target.tip.y - 1.28
      const scale = 106 / Math.max(0.12, Math.hypot(x, y))
      input.dx = x * scale
      input.dy = -y * scale
      brain.reaction = 1
    }
    if (target.stun > 0.25 && d > 0.4) telegraph(brain, 0.37 - 0.19 * d)
    else if (brain.age > brain.delay) phase(brain, 'circle', 0.45 - 0.38 * d)
  } else if (brain.phase === 'tell') {
    input.windup = Math.min(1, (brain.age / brain.delay) * 1.36)
    input.tellX = brain.x
    input.tellY = brain.y
    input.moveZ = clamp((distance - 1.585) * 1.44)
    if (brain.age > brain.delay) {
      brain.hasAttacked = true
      brain.rate = brain.gentle ? 421 + 283 * d : 502 + 374 * d + 206 * random(brain)
      phase(brain, 'strike', 0.283)
    }
  } else if (brain.phase === 'strike') {
    input.attack = true
    if (brain.age < 0.2) {
      input.dx = brain.x * brain.rate * dt
      input.dy = -brain.y * brain.rate * dt
    }
    input.moveZ = clamp((distance - 1.39) * 1.12)
    if (brain.age > brain.delay) phase(brain, 'recover', 0.97 - 0.58 * d + 0.33 * random(brain))
  }
  return input
}
