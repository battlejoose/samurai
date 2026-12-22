import { icon, paintMenu, fallingLeaves } from './art.js'
import { cleanName, dyes } from '../shared/realm.js'
import { showRegion } from './map.js'
import { sound, unlock, setVolume } from './sound.js'

const $ = (s) => document.querySelector(s)
const dialog = $('dialog'),
  panel = $('#panel'),
  menu = [...document.querySelectorAll('nav button')]
const names = [
  'Akira',
  'Ren',
  'Kaede',
  'Riku',
  'Itsuki',
  'Mio',
  'Nao',
  'Rei',
  'Hana',
  'Haru',
  'Yuki',
  'Aoi',
  'Daichi',
  'Sora',
  'Nobu',
  'Rin',
]
const settings = {
  name: names[Math.floor(Math.random() * names.length)],
  hat: 'kasa',
  color: dyes[0][1],
  volume: 55,
  muted: false,
  sensitivity: 100,
  quality: 'High',
  gore: true,
  shake: true,
  focus: true,
  difficulty: 1,
}
try {
  Object.assign(settings, JSON.parse(localStorage.ronin || '{}'))
} catch {}
if (!settings.token)
  settings.token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) =>
    v.toString(16).padStart(2, '0')
  ).join('')
let game,
  preview,
  selected = 0,
  screen,
  request = 0
function save() {
  try {
    localStorage.ronin = JSON.stringify(settings)
  } catch {}
  setVolume(settings.muted ? 0 : settings.volume / 100)
  const el = $('[data-action=audio]')
  el.innerHTML = icon(settings.muted ? 'mute' : 'sound')
  el.title = settings.muted ? 'Enable sound' : 'Mute sound'
  el.setAttribute('aria-label', el.title)
}
paintMenu()
fallingLeaves($('#leaves'))
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
save()
async function checkStatus() {
  if (game || document.hidden) return
  const start = performance.now()
  const status = $('#status')
  try {
    const response = await fetch('/api/realm', { signal: AbortSignal.timeout(3000) })
    const count = (await response.json()).counts.reduce((a, b) => a + b, 0)
    status.classList.add('online')
    status.querySelector('span').textContent = count ? count + ' online' : 'Server online'
    status.querySelector('small').innerHTML =
      icon('bars') + Math.max(1, Math.round(performance.now() - start)) + ' ms'
  } catch {
    status.classList.remove('online')
    status.querySelector('span').textContent = 'Offline'
  }
}
checkStatus()
setInterval(checkStatus, 10000)
function select(n) {
  menu[selected].classList.remove('active')
  if (selected !== n) sound('hover')
  menu[n].classList.add('active')
  selected = n
}
menu.forEach((el, i) => {
  el.addEventListener('pointerenter', () => select(i))
  el.addEventListener('focus', () => select(i))
})
document.addEventListener('pointerdown', unlock, { once: true })
document.addEventListener('keydown', unlock, { once: true })
document.addEventListener('fullscreenchange', () => {
  const el = $('[data-action=fullscreen]')
  el.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand')
  el.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
  el.setAttribute('aria-label', el.title)
})
const button = (id, text, primary = false) =>
  '<button class="big ' + (primary ? 'primary' : '') + '" data-action="' + id + '">' + text + '</button>'
function show(key, title, body) {
  preview?.dispose()
  preview = null
  screen = key
  panel.innerHTML =
    '<header><h2 id="heading">' +
    title +
    '</h2><button aria-label="Close" data-action="back">' +
    icon('close') +
    '</button></header>' +
    body
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function dismiss() {
  screen = ''
  preview?.dispose()
  preview = null
  dialog.close()
}
function back() {
  if (game && screen !== 'pause') pause()
  else {
    dismiss()
    game?.resume()
  }
}
function controls() {
  show(
    'controls',
    'Controls',
    [
      ['Swing', 'Hold left, pull back, reverse'],
      ['Guard & deflect', 'Hold right mouse + drag'],
      ['Move', 'W A S D'],
      ['Quickstep', 'Space + direction'],
      ['Turn', 'Move mouse'],
      ['Switch focus', 'Q'],
      ['Release focus', 'E'],
      ['Provinces & ranks', 'M · Online'],
      ['Restart duel', 'R · Training'],
      ['Menu', 'Esc'],
    ]
      .map(([a, b]) => '<div class="row"><span>' + a + '</span><span>' + b + '</span></div>')
      .join('') +
      '<p>Hold left and pull back until the gold meter fills. Reverse to swing or release to cancel. A full, fast swing can win in one hit.</p>' +
      '<p>Hold right and drag toward the incoming swing. Every block gives you a chance to counter. A timed parry gives you longer. If blocked, you can guard immediately.</p>'
  )
}
function options() {
  const slider = (k, n, min, max) =>
    '<label class="row">' +
    n +
    '<output>' +
    settings[k] +
    '%</output><input data-option="' +
    k +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    settings[k] +
    '"></label>'
  const toggle = (k, n) =>
    '<label class="row">' +
    n +
    '<input data-option="' +
    k +
    '" type="checkbox" ' +
    (settings[k] ? 'checked' : '') +
    '></label>'
  show(
    'settings',
    'Settings',
    slider('volume', 'Sound', 0, 100) +
      slider('sensitivity', 'Drag sensitivity', 30, 200) +
      '<label class="row">Graphics<select data-option="quality"><option>High</option><option>Balanced</option><option>Low</option></select></label>' +
      toggle('focus', 'Auto-focus nearby opponents') +
      toggle('shake', 'Camera shake') +
      toggle('gore', 'Blood & dismemberment') +
      button('back', 'Done', true)
  )
  panel.querySelector('select').value = settings.quality
}
async function armory() {
  show(
    'armory',
    'Armory',
    '<canvas id="dummy" aria-label="Drag to rotate your warrior"></canvas>' +
      '<label class="row">Name<input type="text" data-option="name" maxlength="16" autocomplete="off" spellcheck="false"></label>' +
      '<label class="row">Headwear<select data-option="hat"><option value="kasa">Straw kasa</option><option value="kabuto">Crested kabuto</option></select></label>' +
      '<div class="row">Scarf dye<div>' +
      dyes
        .map(
          ([n, c]) =>
            '<button class="swatch ' +
            (c === settings.color ? 'selected' : '') +
            '" title="' +
            n +
            '" aria-label="' +
            n +
            '" style="--dye:' +
            c +
            '" data-color="' +
            c +
            '"></button>'
        )
        .join('') +
      '</div></div>' +
      button('back', 'Done', true)
  )
  panel.querySelector('input').value = settings.name
  panel.querySelector('select').value = settings.hat
  const canvas = $('#dummy')
  try {
    const { createPreview } = await import('./preview.js')
    if (canvas.isConnected) preview = createPreview(canvas, settings)
  } catch {
    if (canvas.isConnected) canvas.replaceWith('Preview requires WebGL 2.')
  }
}
panel.addEventListener('input', (e) => {
  const k = e.target.dataset.option
  if (!k) return
  const el = e.target
  if (el.type === 'range') {
    settings[k] = Number(el.value)
    el.previousElementSibling.textContent = el.value + '%'
    if (k === 'volume') settings.muted = false
  } else if (el.type === 'checkbox') settings[k] = el.checked
  else if (k === 'name') settings.name = cleanName(el.value)
  else settings[k] = el.value
  if (k === 'hat') preview?.dress()
  save()
})
function pause() {
  if (!game) return
  game.pause()
  show(
    'pause',
    game.online ? 'World menu' : 'Paused',
    (game.online ? '<p>The world stays live while this menu is open.</p>' : '') +
      button('back', 'Resume', true) +
      (game.online
        ? button('realms', 'Provinces & ranks')
        : button('restart', 'Restart duel') +
          '<label class="row">Opponent<select id="difficulty">' +
          ['Apprentice', 'Ronin', 'Master']
            .map((n, i) => '<option ' + (i === settings.difficulty ? 'selected' : '') + '>' + n + '</option>')
            .join('') +
          '</select></label>') +
      button('controls', 'Controls') +
      button('settings', 'Settings') +
      button('quit', 'Return to title')
  )
  $('#difficulty')?.addEventListener('change', (e) => {
    settings.difficulty = e.target.selectedIndex
    save()
  })
}
function realms() {
  if (!game?.online) return
  game.pause()
  show('realms', 'Provinces', '<div id="destinations">Loading…</div>')
  game.list((info) => {
    const el = $('#destinations')
    if (el?.isConnected && screen === 'realms') showRegion(el, game, info)
  })
}
function quit() {
  request++
  game?.dispose()
  game = null
  dismiss()
  $('#home').hidden = false
  $('#loading').hidden = $('#world').hidden = $('#hud').hidden = true
  checkStatus()
}
async function play(online) {
  dismiss()
  const id = ++request
  $('#loading').hidden = false
  $('#home').hidden = true
  $('#loading p').textContent = online ? 'Entering the valley' : 'Training grounds'
  try {
    const { createGame } = await import('./game.js')
    if (request !== id) return
    game = createGame({
      settings,
      online,
      pause,
      realms,
      fail: (msg) => {
        if (id !== request) return
        quit()
        show(
          'offline',
          'Connection lost',
          '<p>' + msg + '</p>' + button('online', 'Reconnect', true) + button('training', 'Train offline')
        )
      },
    })
    await game.ready
    if (request !== id) return
    $('#world').hidden = $('#hud').hidden = false
    $('#loading').hidden = true
    game.start()
  } catch (e) {
    if (id !== request) return
    console.error(e)
    quit()
    show(
      'error',
      'Unable to start',
      '<p>Check that WebGL 2 and hardware acceleration are enabled in your browser.</p>' +
        button('back', 'Back')
    )
  }
}
const actions = {
  online: () => play(true),
  training: () => play(false),
  controls,
  settings: options,
  armory,
  pause,
  realms,
  back,
  quit,
  restart: () => {
    game.restart()
    back()
  },
  audio: () => {
    settings.muted = !settings.muted
    if (!settings.volume) settings.volume = 55
    save()
  },
  fullscreen: () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => {})
  },
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button')
  if (!el) return
  if (el.dataset.color) {
    settings.color = el.dataset.color
    for (const s of panel.querySelectorAll('.swatch')) s.classList.toggle('selected', s === el)
    preview?.dress()
    save()
  }
  if (el.dataset.travel) {
    game.travel(Number(el.dataset.travel))
    dismiss()
    game.resume()
  }
  actions[el.dataset.action]?.()
  sound('select')
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  back()
})
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) back()
})
document.addEventListener('keydown', (e) => {
  if (dialog.open) {
    if (e.code === 'KeyM' && screen === 'realms') {
      e.stopPropagation()
      dismiss()
      game.resume()
    }
    return
  }
  if (game || !$('#loading').hidden) {
    if (e.key === 'Escape' && !game) quit()
    return
  }
  if (['ArrowDown', 'ArrowUp', 'w', 's'].includes(e.key)) {
    e.preventDefault()
    menu[(selected + (['ArrowDown', 's'].includes(e.key) ? 1 : -1) + menu.length) % menu.length].focus()
  } else if (e.key === 'Enter' && !e.target.closest('button')) {
    e.preventDefault()
    menu[selected].click()
  }
})
