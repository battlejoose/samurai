export const shrines = [
  { name: 'Dawn Gate', x: 0, z: -13 },
  { name: 'West Passage', x: -22, z: 5 },
  { name: 'Pine Temple', x: 20, z: 2 },
]
export const dyes = [
  ['Vermilion', '#c12719'],
  ['Indigo', '#38539c'],
  ['Jade', '#168374'],
  ['Gold', '#dd9125'],
  ['Plum', '#863675'],
  ['Ivory', '#e2d6b6'],
]
export const CAPACITY = 64
export const CAPTURE_RADIUS = 3.4
export const RESPAWN = 4
export const rank = (xp) =>
  ['Wanderer', 'Retainer', 'Samurai', 'Captain', 'Daimyo', 'Shogun'][
    [50, 180, 400, 800, 1600].filter((n) => xp >= n).length
  ]
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const bearing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z)
export const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
export const cleanName = (name) =>
  String(name || '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 16) || 'Wanderer'
export const neutral = (yaw) => ({
  moveX: 0,
  moveZ: 0,
  yaw,
  attack: false,
  guard: false,
  dx: 0,
  dy: 0,
  dash: false,
})
export function province(i) {
  const names = ['Akane', 'Kasumi', 'Yamato', 'Asahi', 'Aki', 'Izumo', 'Izu', 'Noto']
  return names[i % names.length] + (i >= names.length ? ' ' + (Math.floor(i / names.length) + 1) : '')
}
