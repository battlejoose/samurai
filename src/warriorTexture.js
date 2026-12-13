import * as THREE from 'three'

// One shared, opaque atlas for the entire cast. UVs run from the top down.
export const straw = [2, 2, 1404, 436]
export const silk = [2, 444, 636, 578]
export const lacquer = [644, 444, 762, 578]
export const crest = [1412, 2, 632, 508]
export const streamer = [1412, 516, 632, 506]

export function paintCostumes() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  let seed = 84137
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  const tau = Math.PI * 2

  function panel([x, y, w, h], base, paint) {
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = base
    ctx.fillRect(-2, -2, w + 4, h + 4)
    ctx.beginPath()
    ctx.rect(-2, -2, w + 4, h + 4)
    ctx.clip()
    paint(w, h)
    ctx.restore()
  }

  function stroke(color, width, x0, y0, x1, y1) {
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.lineWidth = width
    ctx.stroke()
  }

  function mottled(w, h, strength) {
    ctx.fillStyle = '#241710'
    for (let i = 0; i < 1600; ++i) {
      const radius = rand() ** 4 * 42 + 1
      ctx.globalAlpha = strength * rand() * (1 - radius / 46)
      ctx.beginPath()
      ctx.ellipse(rand() * w, rand() * h, radius, radius * 0.68, 0, 0, tau)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  panel(straw, '#f8e3bd', (w, h) => {
    // Individual split reeds, joined in small bundles with darker raised ribs.
    for (let i = -2; i <= 320; ++i) {
      const x = (w * i) / 320
      const phase = rand() * 7
      const shade = rand()
      for (let j = 0; j < 18; ++j) {
        const y = (j * h) / 18
        const dx = Math.sin(phase + j * 0.2) * 3
        const dy = h / 18
        ctx.globalAlpha = 0.12 + shade * 0.3 + 0.13 * rand()
        stroke('#642e11', 4, x + dx, y - 2, x + dx, y + dy + 1)
        ctx.globalAlpha = 0.32
        stroke('#3a1606', 0.8, x + dx, y, x + dx, y + dy)
        stroke('#fffcec', 1.2, x + dx + 1, y, x + dx + 1, y + dy)
      }
    }
    ctx.globalAlpha = 1
    for (let i = 0; i < 40; ++i) {
      const x = (w * i) / 40
      stroke('#38140163', 5, x, 0, x, h)
      stroke('#ffecc48c', 2, x + 3, 0, x + 3, h)
    }
    for (const v of [0.08, 0.12, 0.2, 0.28, 0.39, 0.52, 0.65, 0.79, 0.9, 0.95]) {
      const y = v * h
      stroke('#391f0b91', 3, 0, y, w, y)
      stroke('#ffffe769', 1, 0, y + 2, w, y + 2)
      for (let i = 0; i < 160; ++i) {
        const x = (w * i) / 160
        stroke('#351408b0', 2, x, y - 2, x + 4, y + 2)
        stroke('#fff6c897', 1, x + 1, y - 2, x + 5, y + 2)
      }
    }
    mottled(w, h, 0.18)
    for (let i = 0; i < 700; ++i) {
      const x = rand() * w,
        y = rand() * h
      stroke(rand() < 0.6 ? '#3a140952' : '#fffade57', rand() * 2 + 0.5, x, y, x + 2, y + rand() ** 2 * 100)
    }
  })

  panel(silk, '#eaebf0', (w, h) => {
    ctx.strokeStyle = '#0a253328'
    ctx.fillStyle = '#eaebf0'
    for (let row = 0; row < 21; ++row) {
      for (let col = -1; col < 10; ++col) {
        const x = (w / 8) * (col + (row % 2) / 2)
        const y = (h / 19) * (row + 1)
        for (let i = 0; i < 6; ++i) {
          ctx.beginPath()
          ctx.arc(x, y, 39 - i * 6, Math.PI, tau)
          ctx.lineWidth = 3
          if (i === 0) ctx.fill()
          ctx.stroke()
        }
      }
    }
    for (let x = 0; x < w; x += 3) stroke('#05192f25', 1, x, 0, x, h)
    for (let y = 0; y < h; y += 3) stroke('#15070c11', 1, 0, y, w, y)
    mottled(w, h, 0.095)
  })

  panel(lacquer, '#f7f7fc', (w, h) => {
    for (let i = 0; i < 280; ++i) {
      const x = w * rand(),
        y = h * rand()
      stroke('#210f1042', 1, x, y, x + rand() ** 2 * 70, y + rand() ** 3 * 90)
    }
    mottled(w, h, 0.12)
  })

  panel(crest, '#1f242d', (w, h) => {
    // Open moon encircling three white willow leaves.
    ctx.save()
    ctx.translate(w * 0.5, h * 0.5)
    ctx.strokeStyle = '#eadcbe'
    ctx.fillStyle = '#f7ead0'
    ctx.lineWidth = 19
    ctx.beginPath()
    ctx.arc(0, 0, 214, -1.28, Math.PI * 1.41)
    ctx.stroke()
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(0, 0, 188, -1.05, Math.PI * 1.34)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -206, 27, 0, tau)
    ctx.fill()
    for (const direction of [-1, 1, 0]) {
      ctx.save()
      ctx.translate(0, direction ? 148 : 112)
      ctx.rotate(direction * 0.67)
      const l = direction ? 225 : 274
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(-83, -l * 0.4, -46, -l * 0.74, 0, -l)
      ctx.bezierCurveTo(48, -l * 0.74, 88, -l * 0.48, 3, 0)
      ctx.lineTo(-1, -l * 0.83)
      ctx.lineTo(-8, -l * 0.2)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
    for (let i = 0; i < 320; ++i) {
      const x = rand() * w,
        y = rand() * h
      stroke('#14191f88', rand() ** 2 * 3 + 0.2, x, y, x + rand() * 17, y - rand() * 6)
    }
    mottled(w, h, 0.16)
  })

  panel(streamer, '#fff0e7', (w, h) => {
    for (let y = 0; y < h; ++y) {
      const x = w * rand()
      stroke('#5d000335', rand() ** 3 * 4 + 0.4, x, y, x + rand() * 400, y + 0.6)
    }
    for (const edge of [22, 35, h - 22, h - 35]) {
      stroke('#5716187d', 5, 0, edge, w, edge)
      stroke('#fff8cab5', 2, 0, edge - 3, w, edge - 3)
    }
    mottled(w, h, 0.11)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}
