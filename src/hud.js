import './hud.css'
import { Vector3 } from 'three'
import { distance, province, rank, CAPTURE_RADIUS, RESPAWN } from '../shared/realm.js'
import { icon } from './art.js'
import { sound } from './sound.js'
const $ = (s) => document.getElementById(s)
const set = (el, text) => {
  if (el.textContent !== text) el.textContent = text
}
const point = new Vector3()
export function createHUD(s, { settings, online }) {
  const labels = new Map(),
    root = $('labels'),
    backswing = $('backswing'),
    objective = $('objective')
  root.replaceChildren()
  set($('myName'), settings.name)
  $('keys').innerHTML = (online ? '<kbd>M</kbd> Provinces' : '<kbd>R</kbd> Restart') + ' <kbd>Esc</kbd> Menu'
  let notice = 0,
    flash = 0,
    hints = 13,
    fullyDrawn = false,
    opening = null
  function announce(text, t = 1.6) {
    set($('notice'), text)
    notice = t
  }
  function event(e) {
    const name = s.roster.get(e.from)?.name
    if (e.type === 'capture')
      announce(name + ' took ' + s.sites[e.site].name + (e.from === s.id ? '  +35' : ''))
    if (e.type === 'full') announce('Province full')
    if ((e.type === 'parry' || e.type === 'clash') && e.opening > 0) {
      if (e.from === s.id || e.to === s.id) opening = { id: e.to, duration: e.opening }
      if (e.type === 'parry' && e.from === s.id) sound('counter', 0.65 + 0.35 * e.power)
    } else if (e.type === 'parry' && e.from === s.id) announce('Deflected', 0.64)
    if (e.type === 'kill' && online && e.from === s.id)
      announce(s.roster.get(e.to)?.name + ' defeated  +' + e.award)
    if ((e.type === 'hit' || e.type === 'kill') && e.to === s.id) flash = 1
  }
  function update(dt, camera, me, target) {
    if (!s.waiting) hints -= dt
    flash = Math.max(0, flash - dt * 2.2)
    notice -= dt
    $('notice').style.opacity = notice > 0 ? 1 : 0
    $('damage').style.opacity = flash
    const fighting = me.hp > 0 && (online || s.fighters[1]?.hp > 0)
    const attacking = fighting && me.mode === 'attack'
    $('hint').style.opacity = hints > 0 && fighting && !attacking ? 1 : 0
    // A committed swing returns to zero while the button can still be held.
    // Wait for a fresh pull before asking the player to draw again.
    const ready = me.windup === 1
    fullyDrawn = attacking && (fullyDrawn || ready)
    backswing.hidden = !attacking || (fullyDrawn && me.windup === 0)
    if (!backswing.hidden) {
      backswing.classList.toggle('ready', ready)
      set($('swingCue'), ready ? 'Swing through' : 'Draw back')
      $('drawFill').style.transform = 'scaleX(' + me.windup + ')'
    }
    $('guard').hidden = !fighting || me.mode !== 'guard'
    if (!$('guard').hidden) {
      // Project both solved endpoints onto the shoulder plane. SVG's Y axis
      // points down and the dial's origin is the center of the torso.
      const cosYaw = Math.cos(me.yaw),
        sinYaw = Math.sin(me.yaw)
      const right = (p) => (p.x - me.x) * cosYaw - (p.z - me.z) * sinYaw
      const hx = right(me.hilt),
        hy = 1.21 - me.hilt.y,
        tx = right(me.tip),
        ty = 1.21 - me.tip.y
      // Fit large recovery poses without distorting the angle or clipping the grip.
      const scale = 29 / Math.max(1, Math.hypot(hx, hy), Math.hypot(tx, ty))
      const angle = (Math.atan2(ty - hy, tx - hx) * 180) / Math.PI
      $('guardPose').setAttribute('transform', `translate(${hx * scale} ${hy * scale}) rotate(${angle})`)
      $('guardBlade').setAttribute('x2', Math.hypot(tx - hx, ty - hy) * scale)
    }
    $('health').style.transform = 'scaleX(' + me.hp * 0.01 + ')'
    $('stamina').style.transform = 'scaleX(' + me.stamina * 0.01 + ')'
    set($('rank'), online ? rank(s.stats.xp) + ' · ' + s.stats.xp : 'Training')
    const used = new Set()
    function position(id, obj, y, cls) {
      point.set(obj.x, y, obj.z).project(camera)
      if (point.z > 1 || point.z < 0 || Math.abs(point.x) > 1 || Math.abs(point.y) > 0.94) return
      if (!labels.has(id)) {
        const tag = document.createElement('div')
        tag.className = cls
        tag.innerHTML = cls === 'rival' ? '<span></span><i><b></b></i>' : icon('gate') + '<span></span>'
        root.append(tag)
        labels.set(id, tag)
      }
      const tag = labels.get(id)
      tag.style.left = (point.x + 1) * 50 + '%'
      tag.style.top = (1 - point.y) * 50 + '%'
      used.add(id)
      return tag
    }
    for (const f of s.fighters) {
      if (f === me || !f.hp || distance(f, me) > 10.5) continue
      const tag = position(f.id, f, 2.06, 'rival')
      if (!tag) continue
      const meta = s.roster.get(f.id)
      set(tag.querySelector('span'), meta?.name || 'Ronin')
      tag.classList.toggle('live', !meta?.bot)
      tag.classList.toggle('target', target?.id === f.id)
      tag.classList.toggle('alert', f.windup > 0.3)
      tag.querySelector('b').style.transform = 'scaleX(' + f.hp * 0.01 + ')'
    }
    let obj = ''
    if (online) {
      const nearest = [...s.sites].sort((a, b) => distance(a, me) - distance(b, me))[0]
      const d = distance(nearest, me)
      set($('place'), province(s.index) + ' Valley')
      obj =
        d > CAPTURE_RADIUS
          ? nearest.name + '  ·  ' + Math.round(d) + ' m'
          : nearest.challenger === s.id
            ? 'Claiming ' + nearest.name + '  ·  ' + Math.floor(nearest.progress * 100) + '%'
            : nearest.name + '  ·  ' + (nearest.owner ? 'Held by ' + nearest.owner : 'Contested')
      for (const site of s.sites) {
        if (distance(site, me) < 4 || target) continue
        const tag = position(site.name, site, 3.25, 'shrine')
        if (tag) set(tag.querySelector('span'), site.name + ' · ' + Math.round(distance(site, me)) + ' m')
      }
    } else {
      set($('place'), 'Training Grounds')
      obj = s.waiting
        ? 'Move or drag to begin'
        : 'You   ' + s.stats.kills + '   —   ' + s.stats.deaths + '   Takeshi'
    }
    // A recovering fighter can still guard. Read recovery from the current
    // simulation snapshot so this cue ends as soon as attacks are available.
    if (!opening && me.recovery > 0) opening = { id: me.id, duration: me.recovery }
    if (opening) {
      const blocked = s.fighters.find((f) => f.id === opening.id)
      if (fighting && blocked?.hp && blocked.recovery > 0) {
        obj = blocked.id === s.id ? 'Attack delayed' : 'Counter'
        objective.style.setProperty('--remaining', Math.min(1, blocked.recovery / opening.duration))
      } else opening = null
    }
    objective.classList.toggle('opening', !!opening)
    objective.classList.toggle('delayed', opening?.id === me.id)
    set(objective, obj)
    for (const [id, tag] of labels)
      if (!used.has(id)) {
        tag.remove()
        labels.delete(id)
      }
    const fallen = me.hp === 0 ? me : online ? null : s.fighters.find((f) => !f.hp)
    $('end').hidden = !fallen || fallen.deadTime < 0.86
    if (fallen) {
      set($('end').firstElementChild, fallen === me ? 'Defeat' : 'Victory')
      set(
        $('end').lastElementChild,
        (online ? 'Returning in ' : 'Next duel in ') + Math.ceil(RESPAWN - fallen.deadTime)
      )
    }
  }
  return { event, update }
}
