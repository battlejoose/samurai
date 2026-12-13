const paths = {
  fight:
    '<path d="M2 2 Q6 4 10 9 L24 23 22 25 8 11 Q3 6 2 2 M19 26l7-7 M23 24l6 6m-4-7 5 5 M5 24l-3 4 2 2 5-6M7 23l7-7m4-5L29 2q-1 4-9 11m-9 7 4-4M6 20l6 6" fill="currentColor" stroke-width="1.5"/>',
  gate: '<path d="M2 3q14 4 28 0l-1 4Q16 10 3 7ZM7 7h3L9 29H5Zm15 0h3l2 22h-4ZM3 13h26v2H3Zm12-5h2v6h-2Z" fill="currentColor" stroke-width="1"/><path d="M4 29h6m12 0h6"/>',
  helmet:
    '<path d="M7 16Q6 4 16 4q10 0 9 12 M5 17q11-4 22 0L16 13ZM6 18l-3 6 6 2m17-8 3 6-6 2M10 19v6l6 4 6-4v-6M10 19l5 2m7-2-5 2m-3 3h4" stroke-width="2.1"/><path d="M2 2q7 9 14 9T30 2q-1 8-14 13Q3 10 2 2Z" fill="currentColor" stroke-width="1"/>',
  settings:
    '<path d="M13 3h6l.8 3.7 2.1.9 3.3-2 4.1 4.6-2.2 3 .9 2.3L31 16v5.7l-3.8.9-.9 2.2 2 3.1-4.1 4.3-3.3-2-2.1.8-.8 3.5h-6l-.9-3.6-2-.9-3.3 2L1.6 28l2-3.2-.8-2.2-3.5-.8v-5.9l3.7-.8.8-2.2-2-3.1 4.3-4.2 3.1 2 2.5-.9Z" transform="translate(3 -0.15) scale(.85)" stroke-width="2.8"/><circle cx="16" cy="16" r="5"/>',
  sound: '<path d="M3 12h5l7-6v20l-7-6H3z" fill="currentColor"/><path d="M20 11q5 5 0 10M24 7q9 9 0 18"/>',
  mute: '<path d="M3 12h5l7-6v20l-7-6H3z" fill="currentColor"/><path d="m21 13 7 7m0-7-7 7"/>',
  expand: '<path d="M5 12V5h7m8 0h7v7m0 8v7h-7m-8 0H5v-7" stroke-width="2.6"/>',
  shrink: '<path d="M12 5v7H5m15-7v7h7M5 20h7v7m8 0v-7h7" stroke-width="2.5"/>',
  bars: '<path d="M5 25v-2m7 2v-8m7 8V11m7 14V5" stroke-width="4" />',
  controls:
    '<rect x="2" y="6" width="28" height="20" rx="2"/><path d="M7 11h1m5 0h1m5 0h1m5 0h.1M7 16h1m5 0h1m5 0h1m5 0h.1M10 21h12"/>',
  close: '<path d="M7 7l18 18M25 7 7 25"/>',
  arrow: '<path d="M4 16h23M18 7l9 9-9 9"/>',
  back: '<path d="M28 16H5M14 7l-9 9 9 9"/>',
  left: '<rect x="7" y="2" width="18" height="28" rx="9"/><path d="M16 2v12H7m9 0h9"/><path fill="currentColor" d="M16 3Q7 3 7 13h9z"/>',
  right:
    '<rect x="7" y="2" width="18" height="28" rx="9"/><path d="M16 2v12H7m9 0h9"/><path fill="currentColor" d="M16 3Q25 3 25 13h-9z"/>',
}
export function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 32 32" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round">' +
    paths[name] +
    '</svg>'
  )
}

// Thousands of bristles, each leaving slightly less pigment at the end.
export function paintMenu() {
  const ink = document.createElement('canvas')
  ink.width = 1000
  ink.height = 200
  const c = ink.getContext('2d')
  let seed = 803
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 2600; i++) {
    const y = (random() - 0.5) * 155
    const fray = Math.pow(Math.abs(y / 80), 5)
    const start =
      42 + random() * (25 + fray * 185) + Math.sin(y * 0.3) * 11 + Math.cos(y * 0.5) * 5 - y * 0.35
    const end = 870 + random() * 110 - fray * 320 + Math.sin(y * 0.16) * 36 - 75 * Math.cos(y * 0.04)
    c.strokeStyle = 'rgba(' + Math.floor(149 + random() * 42) + ',26,15,' + (0.08 + 0.41 * random()) + ')'
    c.lineWidth = 0.6 + random() * 3
    c.beginPath()
    c.moveTo(start, 110 + y + random() * 9)
    c.bezierCurveTo(250, 89 + y, 570, 108 + y, end, 86 + y * 0.92 + random() * 19)
    c.stroke()
  }
  for (let i = 0; i < 180; i++) {
    c.fillStyle = '#a92115'
    c.beginPath()
    c.arc(random() * 940 + 25, random() * 184 + 8, random() ** 4 * 5, 0, 7)
    c.fill()
  }
  document.documentElement.style.setProperty('--stroke', 'url(' + ink.toDataURL() + ')')
}

export function fallingLeaves(el) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (let i = 0; i < 18; i++) {
    const leaf = document.createElement('i')
    leaf.style.cssText =
      'left:' +
      (4 + Math.random() * 115) +
      '%;animation-duration:' +
      (12 + Math.random() * 22) +
      's;animation-delay:-' +
      Math.random() * 32 +
      's;width:' +
      (6 + Math.random() * 20) +
      'px;opacity:' +
      (i % 4 === 0 ? 0.42 : 0.8)
    leaf.innerHTML =
      '<svg viewBox="0 0 45 43"><path fill="#b02211" d="M22 35 9 37l5-7L0 23l13-1L6 10l12 8 4-18 5 18 11-9-6 13 13-1-14 9 4 6-11-3 2 10Z"/></svg>'
    el.append(leaf)
  }
}
