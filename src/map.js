import { maples, stones } from '../shared/terrain.js'
import { CAPACITY, province, rank } from '../shared/realm.js'
import { icon } from './art.js'

const svgNS = 'http://www.w3.org/2000/svg'
function mark(svg, type, attributes, text = '') {
  const e = document.createElementNS(svgNS, type)
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v)
  e.textContent = text
  svg.append(e)
  return e
}
function drawRegion({ me, sites }, canvas) {
  const svg = mark(canvas, 'svg', {
    viewBox: '-36 -36 72 72',
    role: 'img',
    'aria-label': 'North-facing province map with your position and the three shrines',
  })
  mark(svg, 'circle', { r: 32, stroke: '#6d503e', 'stroke-width': 0.3, fill: '#cda66a26' })
  mark(svg, 'circle', { r: 33, stroke: '#6d503e', 'stroke-width': 0.1, fill: 'none' })
  mark(svg, 'path', {
    d: 'M-29 5 Q-5 3 0 0 T28 3 M0 -32 Q-2 -4 0 0 T2 28',
    stroke: '#b9925b64',
    'stroke-width': 2,
    fill: 'none',
  })
  for (const { x, z } of maples) {
    for (const [dx, dz] of [
      [0, 0],
      [1.3, 0.7],
      [-1, 0.66],
    ]) {
      mark(svg, 'circle', { cx: x + dx, cy: z + dz, r: 1.6, fill: '#b838223a' })
    }
  }
  for (const [x, z, r] of stones) mark(svg, 'circle', { cx: x, cy: z, r, fill: '#634d425a' })
  const text = { fill: '#3f3025', 'font-size': 3, 'font-family': 'Cinzel, serif', 'text-anchor': 'middle' }
  mark(svg, 'text', { ...text, y: -28 }, 'N')
  for (const site of sites) {
    const g = mark(svg, 'g', { transform: 'translate(' + site.x + ' ' + site.z + ')' })
    mark(g, 'circle', { r: 3.6, stroke: '#422f23', 'stroke-width': 0.15, fill: '#fbf4e1' })
    mark(g, 'path', {
      d: 'M-2.7 -2 Q0 -1.5 2.7 -2 M-2.3 -.4H2.3 M-1.4 -2 L-1.8 2.3 M1.4 -2 L1.8 2.3',
      fill: 'none',
      stroke: site.color || '#553524',
      'stroke-width': 0.76,
    })
    mark(g, 'text', { ...text, y: -5.1, 'font-size': 2.68 }, site.name)
    mark(g, 'text', { ...text, y: 7, 'font-size': 2.41 }, site.owner || 'Unclaimed')
  }
  if (me)
    mark(svg, 'path', {
      d: 'M0 -2.8 L1.95 1.8 L0 1.1 L-1.95 1.8Z',
      fill: '#c22414',
      stroke: '#fff',
      'stroke-width': 0.38,
      transform: 'translate(' + me.x + ' ' + me.z + ') rotate(' + (-me.yaw * 180) / Math.PI + ')',
    })
}
export function showRegion(el, game, { counts, leaders }) {
  el.className = 'atlas'
  const { stats } = game.map
  el.innerHTML =
    '<section><div id="map"></div><p>Stand alone at a shrine for three seconds to claim it. Your banner will fly there until another player takes it.</p></section>' +
    '<section><strong>Travel</strong>' +
    counts
      .map(
        (n, i) =>
          '<div class="row"><span>' +
          province(i) +
          ' <small> · ' +
          ['Sunset', 'Moonlight', 'Dawn'][i % 3] +
          '</small></span><small>' +
          n +
          ' / ' +
          CAPACITY +
          '</small>' +
          (i === game.index
            ? '<strong>Here</strong>'
            : n >= CAPACITY
              ? 'Full'
              : '<button data-travel="' +
                i +
                '" aria-label="Travel to ' +
                province(i) +
                '">Go ' +
                icon('arrow') +
                '</button>') +
          '</div>'
      )
      .join('') +
    '<hr><strong>Renown</strong><ol></ol><p>' +
    stats.xp +
    ' renown · ' +
    stats.kills +
    ' wins · ' +
    stats.deaths +
    ' deaths</p></section>'
  drawRegion(game.map, el.querySelector('#map'))
  for (const p of leaders) {
    const li = document.createElement('li')
    li.textContent = p.name + ' · ' + rank(p.xp)
    const span = document.createElement('span')
    span.textContent = p.xp
    li.append(span)
    el.querySelector('ol').append(li)
  }
  if (!leaders.length) el.querySelector('ol').textContent = 'No victories yet'
}
