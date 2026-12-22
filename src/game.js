import * as T from 'three'
import { createWarrior } from './warrior.js'
import { createLandscape } from './landscape.js'
import { connect, training } from './session.js'
import { controller } from './control.js'
import { effects } from './effects.js'
import { standards } from './shrines.js'
import { createHUD } from './hud.js'
import { sound } from './sound.js'
import { obstacles } from '../shared/terrain.js'
import { distance, angleDiff, neutral, bearing } from '../shared/realm.js'

function follow(camera, me, yaw, pitch, close, wide, shake, time) {
  const dead = !me.hp
  const progress = dead ? Math.min(1, me.deadTime * 0.82) : 0
  const portrait = camera.aspect < 1.05
  const back =
    (portrait ? 2.04 : 1.49) - 0.23 * close + 1.65 * progress + (portrait ? 1.1 : 0.96 - 0.39 * close) * wide
  const side = (portrait ? 0.75 : 1.02) + 0.39 * close + (portrait ? 0.18 : 0.36 + 0.25 * close) * wide
  yaw += progress * 1.36
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const dx = c * side + s * back,
    dz = c * back - s * side
  let scale = 1
  for (const o of obstacles) {
    const x = o.x - me.x,
      z = o.z - me.z
    const along = (x * dx + z * dz) / (dx * dx + dz * dz)
    const gap = o.r + 0.17,
      cross = x * dz - z * dx
    const d = gap * gap * (dx * dx + dz * dz) - cross * cross
    if (along > 0 && d > 0)
      scale = Math.min(scale, Math.max(0.16, along - Math.sqrt(d) / (dx * dx + dz * dz)))
  }
  const sway = dead ? 0 : Math.min(1, Math.hypot(me.vx, me.vz) / 3) * 0.018 * Math.sin(time * 15)
  camera.position.set(
    me.x + dx * scale,
    1.68 + 0.34 * close + 0.8 * progress + sway + Math.random() * shake,
    me.z + dz * scale
  )
  camera.rotation.set(
    -0.12 -
      0.18 * close +
      (0.04 + 0.09 * close) * wide -
      0.32 * progress +
      pitch +
      shake * (Math.random() - 0.5),
    yaw +
      (portrait ? 0.214 : 0.187 + 0.056 * wide) +
      close * (portrait ? 0.167 : 0.289) +
      shake * (Math.random() - 0.5),
    shake * (Math.random() - 0.5),
    'YXZ'
  )
  camera.updateMatrixWorld()
  return scale
}
export function createGame(options) {
  const { settings, online } = options
  const canvas = document.getElementById('world')
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: settings.quality !== 'Low',
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(55, innerWidth / innerHeight, 0.038, 360)
  const world = createLandscape(scene, renderer)
  const fx = effects(scene, settings)
  const banners = online ? standards(scene) : null
  const actors = new Map()
  let last = 0,
    time = 0,
    paused = false,
    shake = 0,
    yaw = 0,
    steps = 0,
    frame = 0,
    closeness = 0,
    wide = 0,
    realm = 0
  let finishing = null,
    focusDown = 0
  const control = controller(canvas, options, () => s.restart())
  function spawn(angle) {
    yaw = angle
    closeness = focusDown = wide = 0
    finishing = null
    control.reset(angle)
    fx.clear()
  }
  const s = (online ? connect : training)(options, spawn)
  const hud = createHUD(s, options)
  let maxScale = 1,
    scale = 1,
    elapsed = 0,
    samples = 0
  function resize() {
    maxScale = Math.min(
      devicePixelRatio,
      settings.quality === 'High' ? 1.4 : settings.quality === 'Balanced' ? 0.84 : 0.65,
      Math.sqrt(2100000 / (innerWidth * innerHeight))
    )
    scale = maxScale
    elapsed = samples = 0
    renderer.setPixelRatio(scale)
    renderer.setSize(innerWidth, innerHeight, false)
    renderer.shadowMap.enabled = settings.quality !== 'Low'
    camera.aspect = innerWidth / innerHeight
    camera.fov = camera.aspect < 1 ? 68 : 55
    camera.updateProjectionMatrix()
  }
  function adjustResolution(dt) {
    if (document.hidden || !dt) return
    elapsed += dt
    samples++
    if (elapsed < 2.5) return
    const fps = samples / elapsed
    const candidate = fps < 37 ? scale * 0.86 : fps > 57 ? scale * 1.08 : scale
    const next = Math.min(maxScale, Math.max(0.58, candidate))
    if (Math.abs(next - scale) > 0.025) {
      scale = next
      renderer.setPixelRatio(scale)
    }
    samples = elapsed = 0
  }
  resize()
  window.addEventListener('resize', resize)
  function draw(now) {
    let dt = last ? Math.max(0.001, Math.min((now - last) / 1000, 0.095)) : 1 / 60
    last = now
    if (paused && !online) return
    adjustResolution(dt)
    if (!online && s.fighters.some((f) => !f.hp && f.deadTime < 0.35)) dt *= 0.48
    time += dt
    const player = s.fighters.find((f) => f.id === s.id)
    const input = paused ? neutral(control.yaw) : control.read(s.fighters, player, dt)
    s.tick(dt, input)
    const me = s.fighters.find((f) => f.id === s.id)
    if (!me) return
    if (online && realm !== s.index) {
      realm = s.index
      world.season(realm % 3)
    }
    if (me.hp && !paused) {
      steps += Math.hypot(me.vx, me.vz) * dt
      if (steps > 0.99) {
        steps = 0
        sound('foot', 0.66)
      }
    }
    shake = Math.max(0, shake - dt * 0.28)
    for (const e of s.events) {
      hud.event(e)
      if (e.type === 'capture') {
        sound('capture', 0.68)
        continue
      }
      const d = distance(me, e)
      if (!Number.isFinite(d) || d > 16) continue
      const local = e.from === s.id || e.to === s.id
      if (e.type === 'kill' && e.from === s.id) finishing = e.to
      if (local && settings.shake && ['hit', 'kill', 'parry', 'clash'].includes(e.type))
        shake = Math.max(shake, (e.type === 'kill' ? 0.065 : 0.032) * e.power)
      sound(e.type, (0.38 + 0.62 * e.power) * (local ? 1 : Math.max(0, 1 - d / 14) * 0.55))
      fx.burst(e)
    }
    s.events.length = 0
    const victim = finishing && s.fighters.find((f) => f.id === finishing)
    if (
      !victim ||
      victim.hp ||
      !me.hp ||
      (online && (control.target?.hp || input.moveX || input.moveZ || victim.deadTime > 1.3))
    )
      finishing = null
    const watch = finishing ? bearing(me, victim) : control.yaw
    yaw += angleDiff(watch, yaw) * (1 - Math.exp(-dt * 17))
    const range = finishing ? distance(me, victim) : control.target ? distance(me, control.target) : 5
    closeness += (T.MathUtils.clamp((4.2 - range) * 0.41, 0, 1) - closeness) * (1 - Math.exp(-dt * 9))
    focusDown +=
      ((finishing ? Math.min(0.29, victim.deadTime * 0.56) : 0) - focusDown) * (1 - Math.exp(-dt * 8))
    // Give the backswing room, keeping the framing steady through the return.
    const space = me.mode === 'attack' ? Math.max(wide, me.windup) : me.mode === 'guard' ? 0.5 : 0
    wide += (space - wide) * (1 - Math.exp(-dt * (space > wide ? 13 : 5)))
    const scale = follow(camera, me, yaw, control.pitch - focusDown, closeness, wide, shake, time)
    const visible = s.fighters
      .filter((f) => f === me || distance(me, f) < 26)
      .sort((a, b) => distance(me, a) - distance(me, b))
    for (const [id, a] of actors)
      if (!visible.some((f) => f.id === id)) {
        scene.remove(a.root)
        a.dispose()
        actors.delete(id)
      }
    for (let i = 0; i < visible.length; i++) {
      const f = visible[i]
      const near = i < 7 && distance(me, f) < 10
      let actor = actors.get(f.id)
      if (!actor) {
        const meta = s.roster.get(f.id)
        actor = createWarrior({ hat: meta?.hat, color: meta?.color, near })
        actors.set(f.id, actor)
        scene.add(actor.root)
      }
      actor.root.visible = f !== me || scale > 0.41
      actor.setDetail(near)
      actor.update(f.death && !settings.gore ? { ...f, death: 'body' } : f, dt, time)
    }
    fx.update(dt, visible)
    banners?.update(time, s.sites, me)
    hud.update(dt, camera, me, control.target)
    world.update(dt, time, camera)
    renderer.render(scene, camera)
  }
  function run(now) {
    frame = requestAnimationFrame(run)
    draw(now)
  }
  return {
    online,
    ready: s.ready,
    list: s.list,
    travel: s.travel,
    get index() {
      return s.index
    },
    get map() {
      return { me: s.fighters.find((f) => f.id === s.id), sites: s.sites, stats: s.stats }
    },
    restart: () => s.restart(),
    start() {
      control.enable()
      run(performance.now())
    },
    pause() {
      paused = true
      control.disable()
    },
    resume() {
      paused = false
      last = 0
      resize()
      control.enable()
    },
    dispose() {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      control.dispose()
      s.dispose()
      banners?.dispose()
      fx.dispose()
      for (const a of actors.values()) a.dispose()
      world.dispose()
      renderer.dispose()
      // A new game can switch MSAA modes. A WebGL canvas retains its original
      // context attributes and pixel-store state until it is replaced.
      canvas.replaceWith(canvas.cloneNode(false))
      renderer.forceContextLoss()
    },
  }
}
