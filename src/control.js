import { bearing, distance, angleDiff, neutral } from '../shared/realm.js'

export function controller(canvas, options, onRestart) {
  const { pause, settings, online, realms } = options
  const keys = new Set(),
    touches = new Map()
  const source = new AbortController()
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: source.signal })
  let dx = 0,
    dy = 0,
    dash = false,
    buttons = 0,
    dragMode = 0,
    active = false,
    cycle = false,
    manual = false,
    targetId = null,
    auto = settings.focus,
    x = 0,
    z = 0,
    freePitch = 0
  const state = {
    yaw: 0,
    target: null,
    pitch: 0,
    reset(yaw) {
      state.yaw = yaw
      state.target = null
      targetId = null
      manual = false
      freePitch = 0
      clear()
    },
    enable() {
      active = true
      if (settings.focus !== auto) {
        manual = false
        auto = settings.focus
        targetId = null
      }
      canvas.focus({ preventScroll: true })
    },
    disable() {
      active = false
      clear()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    dispose() {
      state.disable()
      source.abort()
    },
    read(fighters, me, dt) {
      if (!active || !me || !me.hp) return neutral(state.yaw)
      const others = fighters
        .filter((f) => f.hp > 0 && f !== me && distance(f, me) < 14)
        .sort((a, b) => distance(a, me) - distance(b, me))
      if (cycle) {
        targetId = others[(others.findIndex((f) => f.id === targetId) + 1) % others.length]?.id
        manual = false
        cycle = false
      }
      let target = others.find((t) => t.id === targetId)
      if (!target && !manual && settings.focus) {
        target = others.find(
          (t) =>
            distance(t, me) < 6.2 &&
            (Math.abs(angleDiff(bearing(me, t), state.yaw)) < 1.68 || distance(t, me) < 2.6)
        )
      }
      targetId = target?.id
      state.target = target
      if (target) {
        const a = angleDiff(bearing(me, target), state.yaw)
        state.yaw += a * (1 - Math.exp(-dt * 20))
      }
      state.pitch = target ? 0 : freePitch
      state.yaw = angleDiff(state.yaw, 0)
      const mode = dragMode || buttons
      const control = {
        moveX: x + Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
        moveZ: z + Number(keys.has('KeyW')) - Number(keys.has('KeyS')),
        attack: !!(mode & 1) && !(mode & 2),
        guard: !!(mode & 2),
        dash,
        dx: (dx * settings.sensitivity) / 100,
        dy: (dy * settings.sensitivity) / 100,
        yaw: state.yaw,
      }
      dragMode = dx = dy = 0
      dash = false
      return control
    },
  }
  function clear() {
    keys.clear()
    touches.clear()
    cycle = dash = false
    x = z = buttons = dx = dy = dragMode = 0
  }
  listen(window, 'keydown', (e) => {
    if (!active || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    keys.add(e.code)
    if (e.code === 'Space') {
      dash = true
      e.preventDefault()
    }
    if (e.code === 'KeyR' && !online) onRestart()
    if (e.code === 'KeyQ') cycle = true
    if (e.code === 'KeyE') {
      if (state.target) {
        targetId = null
        manual = true
        state.target = null
      } else cycle = true
    }
    if (e.code === 'KeyM' && online) realms()
    if (e.code === 'Escape') {
      // Don't let the same key dismiss the newly opened native dialog.
      e.preventDefault()
      pause()
    }
  })
  listen(window, 'keyup', (e) => keys.delete(e.code))
  listen(canvas, 'contextmenu', (e) => e.preventDefault())
  function press(mask) {
    // A new guard must not inherit the last few pixels of the attack.
    if (dragMode && (mask ^ dragMode) & 2) dragMode = dx = dy = 0
    buttons = mask
  }
  // Pointerdown only fires for the first mouse button. Pick up a right
  // press during a left drag even when the mouse has stopped moving.
  listen(canvas, 'mousedown', (e) => {
    if (active && !e.sourceCapabilities?.firesTouchEvents) press(e.buttons)
  })
  listen(canvas, 'pointerdown', (e) => {
    if (!active) return
    if (e.pointerType === 'touch') {
      const at = e.clientX / innerWidth
      const mode = at < 0.34 ? 'move' : e.clientY < innerHeight * 0.38 ? 'look' : at < 0.69 ? 1 : 2
      touches.set(e.pointerId, { mode, x: e.clientX, y: e.clientY })
      if (typeof mode === 'number') press(buttons | mode)
      canvas.setPointerCapture(e.pointerId)
      return
    }
    press(e.buttons)
    if (!document.pointerLockElement) {
      canvas.setPointerCapture?.(e.pointerId)
      canvas.requestPointerLock?.()?.catch(() => {})
    }
  })
  function look(mx, my) {
    if (state.target) return
    state.yaw -= mx * 0.0037
    freePitch = Math.max(-0.38, Math.min(0.31, freePitch - my * 0.0022))
  }
  function drag(mx, my) {
    dx += mx
    dy += my
    dragMode = buttons
  }
  listen(window, 'mousemove', (e) => {
    if (!active || (!e.buttons && !document.pointerLockElement && e.target !== canvas)) return
    if (e.sourceCapabilities?.firesTouchEvents) return
    if (e.buttons & 3) {
      press(e.buttons)
      drag(e.movementX, e.movementY)
    } else look(e.movementX, e.movementY)
  })
  listen(canvas, 'pointermove', (e) => {
    const t = touches.get(e.pointerId)
    if (!t) return
    const mx = e.clientX - t.x,
      my = e.clientY - t.y
    if (t.mode === 'move') {
      x = Math.max(-1, Math.min(1, mx / 36))
      z = Math.max(-1, Math.min(1, -my / 36))
    } else {
      if (t.mode === 'look') look(mx * 1.4, my * 1.4)
      else drag(mx * 1.6, my * 1.6)
      t.x = e.clientX
      t.y = e.clientY
    }
  })
  function release(e) {
    if (e.pointerType === 'touch') {
      const t = touches.get(e.pointerId)
      if (t?.mode === 'move') x = z = 0
      else if (t) buttons &= ~t.mode
      touches.delete(e.pointerId)
    } else buttons = e.buttons
  }
  listen(window, 'pointerup', release)
  listen(window, 'pointercancel', release)
  listen(window, 'mouseup', (e) => {
    if (!touches.size) buttons = e.buttons
  })
  listen(document, 'pointerlockchange', () => {
    if (active && !document.pointerLockElement) pause()
  })
  listen(window, 'blur', () => {
    clear()
    if (active && !online) pause()
  })
  return state
}
