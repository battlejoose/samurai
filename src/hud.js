import './hud.css'
import { Vector3 } from 'three'
import { distance, province, rank, CAPTURE_RADIUS, RESPAWN } from '../shared/realm.js'
import { icon } from './art.js'
const $ = (s) => document.getElementById(s)
const set = (el, text) => {
  if (el.textContent !== text) el.textContent = text
}
const point = new Vector3()
export function createHUD(s, { settings, online }) {
  const labels = new Map(),
    root = $('labels')
  root.replaceChildren()
  set($('myName'), settings.name)
  $('keys').innerHTML = (online ? '<kbd>M</kbd> Provinces' : '<kbd>R</kbd> Restart') + ' <kbd>Esc</kbd> Menu'
  let notice = 0,
    flash = 0,
    hints = 13
  function announce(text, t = 1.6) {
    set($('notice'), text)
    notice = t
  }
  function event(e) {
    const name = s.roster.get(e.from)?.name
    if (e.type === 'capture')
      announce(name + ' took ' + s.sites[e.site].name + (e.from === s.id ? '  +35' : ''))
    if (e.type === 'full') announce('Province full')
    if (e.type === 'parry' && e.from === s.id) announce('Deflected', 0.64)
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
    $('hint').style.opacity = hints > 0 && me.hp && (online || s.fighters[1]?.hp) ? 1 : 0
    $('guard').hidden = me.mode !== 'guard'
    if (me.mode === 'guard') {
      // Read the solved blade back in shoulder space, so this cue shows
      // current guard position even when the grip passes behind the hat.
      const right = (v) => (v.x - me.x) * Math.cos(me.yaw) - (v.z - me.z) * Math.sin(me.yaw)
      const offset = (right(me.hilt) - 0.285) * 41,
        lift = (0.895 - me.hilt.y) * 38
      const angle = (Math.atan2(right(me.tip) - right(me.hilt), me.tip.y - me.hilt.y) * 180) / Math.PI
      $('guardPose').setAttribute('transform', 'translate(' + offset + ' ' + lift + ') rotate(' + angle + ')')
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
    set($('objective'), obj)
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
