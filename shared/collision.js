// Continuous blade contacts. Each substep covers at most 4 cm of relative
// endpoint travel. Sort contacts so that hitting a guard in front of another
// player takes precedence over the later hit, regardless of array order.
const clamp = (x) => Math.max(0, Math.min(1, x))
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z
const norm = (a) => Math.sqrt(dot(a, a))
const mix = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
})

// Closest points on two finite segments. s and t are also the interpolation
// weights for computing contact velocities, so speed near a grip differs
// from speed near a tip. Both segments always have positive length.
function contact(p, q, a, b, radius) {
  const u = sub(q, p),
    v = sub(b, a),
    w = sub(p, a)
  const uu = dot(u, u),
    vv = dot(v, v),
    uv = dot(u, v)
  const uw = dot(u, w),
    vw = dot(v, w)
  const det = uu * vv - uv * uv
  let s = det > 1e-10 ? clamp((uv * vw - vv * uw) / det) : 0
  let t = (uv * s + vw) / vv
  if (t < 0 || t > 1) {
    t = clamp(t)
    s = clamp((t * uv - uw) / uu)
  }
  const r = mix(p, q, s),
    k = mix(a, b, t),
    delta = sub(r, k)
  if (dot(delta, delta) <= radius * radius) return { point: mix(r, k, 0.5), s, t }
}

// Each entry describes an upright capsule in the same space as the fighter
// mesh. zone, lateral and forward offsets, bottom, top, radius, damage scale.
const zones = [
  ['head', 0, 0.025, 1.59, 1.72, 0.167, 1.45],
  ['body', 0, 0.015, 1.23, 1.39, 0.225, 1],
  ['gut', 0, 0.035, 0.95, 1.05, 0.202, 1.25],
  ['leftArm', -0.286, 0.096, 1.09, 1.365, 0.097, 0.78],
  ['rightArm', 0.286, 0.096, 1.09, 1.365, 0.097, 0.78],
  ['leftLeg', -0.15, -0.115, 0.18, 0.8, 0.124, 0.82],
  ['rightLeg', 0.15, 0.12, 0.18, 0.8, 0.124, 0.82],
]

function bodyHit(weapon, body) {
  const c = Math.cos(body.f.yaw),
    s = Math.sin(body.f.yaw)
  for (const [zone, side, front, low, high, radius, scale] of zones) {
    if (
      Math.min(weapon.h.y, weapon.t.y) > high + radius + 0.025 ||
      Math.max(weapon.h.y, weapon.t.y) < low - radius - 0.025
    )
      continue
    const x = body.x + c * side - s * front,
      z = body.z - s * side - c * front
    const hit = contact(weapon.h, weapon.t, { x, y: low, z }, { x, y: high, z }, radius + 0.025)
    if (hit && hit.s > 0.075) return { ...hit, zone, scale }
  }
}

function sample(f, old, time) {
  return {
    f,
    x: old.x + (f.x - old.x) * time,
    z: old.z + (f.z - old.z) * time,
    h: mix(old.hilt, f.hilt, time),
    t: mix(old.tip, f.tip, time),
  }
}

function travel(f, old) {
  return Math.max(norm(sub(f.hilt, old.hilt)), norm(sub(f.tip, old.tip)))
}

function velocity(f, old, s, dt) {
  const v = mix(sub(f.hilt, old.hilt), sub(f.tip, old.tip), s)
  return { x: v.x / dt, y: v.y / dt, z: v.z / dt }
}

function swatting(f, opponent) {
  const b = f.blade
  return (
    f.mode === 'guard' &&
    opponent.mode !== 'guard' &&
    !opponent.blade.load &&
    b.push > 0.4 &&
    b.rightV ** 2 + b.heightV ** 2 + b.depthV ** 2 + b.pitchV ** 2 > 2.25
  )
}

function sweep(a, b, oldA, oldB, dt, queue) {
  let attackA = a.blade.striking && !a.blade.contacted
  let attackB = b.blade.striking && !b.blade.contacted
  // A quick moving guard can intercept a blade before its release. It can
  // only move a weapon or interrupt a windup, never deal body damage.
  const swat = swatting(a, b) || swatting(b, a)
  if (!attackA && !attackB && !swat) return
  const dx = a.x - b.x,
    dz = a.z - b.z
  const d2 = dx * dx + dz * dz
  if (d2 > 13) return
  let clash = !a.blade.clang && !b.blade.clang && !a.stun && !b.stun
  if (d2 > 5.2) attackA = attackB = false
  const radius = a.mode === 'guard' || b.mode === 'guard' ? 0.103 : 0.056
  const n = Math.max(1, Math.ceil((travel(a, oldA) + travel(b, oldB)) / 0.04))
  for (let i = 1; i <= n && (clash || attackA || attackB); i++) {
    const time = i / n
    const p = sample(a, oldA, time),
      q = sample(b, oldB, time)
    if (clash) {
      const hit = contact(p.h, p.t, q.h, q.t, radius)
      if (hit) {
        const va = velocity(a, oldA, hit.s, dt)
        const vb = velocity(b, oldB, hit.t, dt)
        const rel = sub(va, vb)
        if (norm(rel) > 1.1) {
          queue.push({ time, a, b, point: hit.point, rel, va, vb, swat })
          clash = false
        }
      }
    }
    if (attackA) {
      const hit = bodyHit(p, q)
      if (hit && Math.hypot(a.blade.yawV, a.blade.pitchV) >= 1.9) {
        queue.push({ time, a, b, ...hit, va: velocity(a, oldA, hit.s, dt) })
        attackA = false
      }
    }
    if (attackB) {
      const hit = bodyHit(q, p)
      if (hit && Math.hypot(b.blade.yawV, b.blade.pitchV) >= 1.9) {
        queue.push({ time, a: b, b: a, ...hit, va: velocity(b, oldB, hit.s, dt) })
        attackB = false
      }
    }
  }
}

function push(f, source, impulse) {
  const dx = f.x - source.x,
    dz = f.z - source.z
  const k = impulse / Math.max(0.01, Math.hypot(dx, dz))
  f.vx += dx * k
  f.vz += dz * k
}

// Resolve a collision into the two angular degrees of freedom, retaining
// some tangential velocity while reversing the motion along the impact.
function rebound(f, incoming, impulse, stagger) {
  const b = f.blade
  const theta = b.yaw - f.yaw
  const yawForce = incoming.x * Math.cos(theta) + incoming.z * Math.sin(theta)
  const pitchForce =
    incoming.y * Math.cos(b.pitch) -
    Math.sin(b.pitch) * (incoming.x * Math.sin(theta) - incoming.z * Math.cos(theta))
  b.yawV = b.yawV * 0.17 + yawForce * impulse
  b.pitchV = b.pitchV * 0.17 + pitchForce * impulse
  b.depthV = -1.8 * impulse
  if (!stagger) return
  b.recoilX = Math.max(-1.65, Math.min(1.65, b.yaw + 0.115 * b.yawV))
  b.recoilY = Math.max(-1.23, Math.min(1.48, b.pitch + 0.115 * b.pitchV))
  b.striking = b.ready = false
  b.load = b.commit = f.dashTime = f.windup = 0
  f.stun = stagger
  f.mode = 'stagger'
}

function deflect({ a, b, point, rel, va, vb }, events) {
  if (a.blade.clang || b.blade.clang || a.stun || b.stun) return
  const guard = a.mode === 'guard' ? a : b.mode === 'guard' ? b : null
  const passive = a.mode === 'idle' ? a : b.mode === 'idle' ? b : null
  const speed = norm(rel)
  const power = clamp(speed / 15)
  const reverse = { x: -rel.x, y: -rel.y, z: -rel.z }
  a.blade.clang = b.blade.clang = 0.145
  let type = 'clash',
    from = a,
    to = b
  if (passive && !(guard && passive.windup > 0.2)) {
    // A loose blade is pushed aside. It cannot absorb the whole attack.
    const attacker = passive === a ? b : a
    rebound(passive, passive === a ? reverse : rel, 0.6, 0)
    attacker.blade.yawV *= 0.88
    attacker.blade.pitchV *= 0.88
    if (speed < (guard ? 2.4 : 5)) return
    from = attacker
    to = passive
  } else if (guard) {
    from = guard
    to = guard === a ? b : a
    const swat = clamp(guard.blade.push * 0.82 + norm(guard === a ? va : vb) / 16)
    const cost = (7 + 11 * power) * (1 - swat * 0.6)
    const broken = guard.stamina < cost
    guard.stamina = Math.max(0, guard.stamina - cost)
    guard.breath = 0.3
    if (swat > 0.32 && !broken) type = 'parry'
    rebound(guard, guard === a ? reverse : rel, broken ? 0.88 : 0.18, broken ? 0.46 : 0)
    if (!broken) {
      rebound(to, guard === a ? rel : reverse, 0.56 + 0.57 * swat, 0.18 + 0.36 * swat)
      push(to, guard, 0.43 + 1.94 * swat)
      to.hitStop = 0.037
    }
    push(guard, to, broken ? 2 : 0.85 * (1 - swat))
  } else {
    const weight = (norm(va) - norm(vb)) / (norm(va) + norm(vb))
    rebound(a, reverse, 0.64 - 0.23 * weight, 0.225 - 0.095 * weight)
    rebound(b, rel, 0.64 + 0.23 * weight, 0.225 + 0.095 * weight)
    push(a, b, 0.8 - 0.4 * weight)
    push(b, a, 0.8 + 0.4 * weight)
    a.hitStop = b.hitStop = 0.043
  }
  events.push({ type, from: from.id, to: to.id, ...point, power: passive ? power * 0.4 : power })
}

function injure({ a, b, va, point, zone, scale }, events) {
  if (!b.hp || a.blade.contacted) return
  const rel = sub(va, { x: b.vx, y: 0, z: b.vz })
  const speed = norm(rel)
  if (speed < 2.7) return
  const power = clamp((speed - 2.35) / 15.8) * (0.7 + 0.3 * Math.min(1, a.stamina / 27))
  const damage = Math.round(scale * (9 + 74 * power))
  a.blade.contacted = true
  a.blade.followX = a.blade.yawV
  a.blade.followY = a.blade.pitchV
  a.blade.rearm = 0.14
  a.blade.yawV *= 0.7
  a.blade.pitchV *= 0.7
  b.hp = Math.max(0, b.hp - damage)
  a.hitStop = b.hitStop = 0.012 + power * 0.034
  if (b.hp) {
    rebound(b, rel, 0.4, 0.079 + 0.2 * power)
    push(b, a, 0.46 + 1.28 * power)
  } else {
    b.mode = 'dead'
    b.death = zone
    b.stun = b.dashTime = b.windup = b.vx = b.vz = 0
    b.blade.striking = false
  }
  events.push({ type: b.hp ? 'hit' : 'kill', from: a.id, to: b.id, ...point, power, zone, damage })
}

export function resolveContacts(fighters, previous, dt, events) {
  const queue = []
  for (let i = 0; i < fighters.length; i++) {
    if (!fighters[i].hp) continue
    for (let j = i + 1; j < fighters.length; j++) {
      if (fighters[j].hp) sweep(fighters[i], fighters[j], previous[i], previous[j], dt, queue)
    }
  }
  queue.sort((a, b) => a.time - b.time)
  // Give blade contact precedence at each instant, then commit coincident
  // body impacts together. Mirrored hits must not favor the first client.
  for (let i = 0; i < queue.length;) {
    let j = i
    while (j < queue.length && queue[j].time === queue[i].time) {
      const hit = queue[j++]
      const { a, b } = hit
      if (!hit.zone && a.hp && b.hp && (hit.swat || a.blade.striking || b.blade.striking)) {
        deflect(hit, events)
      }
    }
    const hits = queue.slice(i, j).filter((h) => h.zone && h.a.blade.striking)
    for (const hit of hits) injure(hit, events)
    i = j
  }
}
