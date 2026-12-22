import * as THREE from 'three'
import { crest, lacquer, paintCostumes, silk, straw, streamer } from './warriorTexture.js'
import { addFootprint } from './warriorShadow.js'

const PI = Math.PI
const TAU = PI * 2
const { sin, cos, max, min, abs } = Math
const V = THREE.Vector3
const UP = new V(0, 1, 0),
  DOWN = new V(0, -1, 0)
const clamp = THREE.MathUtils.clamp
const mix = THREE.MathUtils.lerp
const smooth = THREE.MathUtils.smoothstep
const midnight = 0x212330,
  indigo = 0x353849,
  steel = 0x383d46,
  black = 0x15151a
const gold = 0xdcb67b,
  bronze = 0x87613c,
  cord = 0x584332
const scarlet = 0x8a1019
const sides = [-1, 1]
const upperArm = 0.339,
  lowerArm = 0.31

// Bake each articulated part to one indexed mesh. All costume variants share
// a single material, so details like the silk knots never add draw calls.
let material,
  users = 0
const cache = new Map()
class Part {
  p = []
  uv = []
  rgb = []
  tri = []

  point(p, tint, shade = 1, tex = lacquer, u = 0.5, v = 0.5) {
    this.p.push(p.x, p.y, p.z)
    this.rgb.push(tint.r * shade, tint.g * shade, tint.b * shade)
    this.uv.push((tex[0] + u * tex[2]) / 2048, (tex[1] + v * tex[3]) / 1024)
  }
  strip(i, n) {
    this.tri.push(i, i + 1, i + n, i + n, i + 1, i + n + 1)
  }
  // Profile rows are [height, width radius, depth radius, z, light, x].
  loft(color, rows, { n = 20, from = -PI, to = PI, tex = lacquer, folds = 0, warp } = {}) {
    const tint = new THREE.Color(color)
    const p = new V()
    rows.forEach(([y, w, d = w, z = 0, light = 1, x = 0], i) => {
      const v = 1 - i / (rows.length - 1)
      for (let j = 0; j <= n; ++j) {
        const u = j / n,
          a = mix(from, to, u)
        const pleat = folds && sin(folds * a + 1.3 * v) * cos(a * 3 + v * 2)
        const r = 1 + pleat * 0.1
        p.set(x + w * sin(a) * r, y, z + d * cos(a) * r)
        if (warp) warp(p, a, u, v)
        this.point(p, tint, light * (1 + pleat * 0.36), tex, u, v)
        if (i && j) this.strip(this.p.length / 3 - n - 3, n + 1)
      }
    })
  }
  blob(color, x, y, z, w, h = w, d = w, n = 10) {
    this.loft(
      color,
      [
        [y - h, 0, 0, z, 0.45, x],
        [y - h * 0.6, w * 0.8, d * 0.8, z, 0.72, x],
        [y, w, d, z, 1, x],
        [y + h * 0.72, w * 0.72, d * 0.72, z, 1, x],
        [y + h, 0, 0, z, 1.12, x],
      ],
      { n }
    )
  }
  thread(color, r, path, n = 5) {
    const tint = new THREE.Color(color)
    const points = path.map((p) => new V(...p))
    let axis = new V(0, 1, 0)
    for (let i = 0; i < points.length; ++i) {
      const tangent = new V()
        .subVectors(points[min(points.length - 1, i + 1)], points[max(0, i - 1)])
        .normalize()
      if (abs(tangent.dot(axis)) > 0.94) axis.set(1, 0, 0)
      const b = new V().crossVectors(tangent, axis).normalize()
      axis.crossVectors(b, tangent)
      const radius = Array.isArray(r) ? r[i] : r
      for (let j = 0; j <= n; ++j) {
        const a = (TAU * j) / n
        const p = points[i]
          .clone()
          .addScaledVector(axis, radius * cos(a))
          .addScaledVector(b, radius * sin(a))
        this.point(p, tint, 0.9 + cos(a) * 0.2)
        if (i && j) this.strip(this.p.length / 3 - n - 3, n + 1)
      }
    }
  }
  bake() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.tri)
    if (this.poses) {
      g.morphTargetsRelative = true
      g.morphAttributes.position = this.poses.map((p) => new THREE.BufferAttribute(p, 3))
    }
    g.computeVertexNormals()
    return g
  }
}

function group(parent) {
  const obj = new THREE.Group()
  parent.add(obj)
  return obj
}

function makeFace(shape, accent, helmet) {
  shape.loft(black, [
    [-0.045, 0.063, 0.07],
    [0.018, 0.075, 0.104, -0.018],
    [0.092, 0.098, 0.12, -0.016],
    [0.174, 0.101, 0.115],
    [0.218, 0.078, 0.084],
    [0.253, 0, 0],
  ])
  // Half mask, eye slit and angular guards under the brow.
  shape.loft(
    steel,
    [
      [0.002, 0.04, 0.045, -0.071],
      [0.047, 0.077, 0.077, -0.075, 0.6],
      [0.092, 0.097, 0.072, -0.076],
      [0.115, 0.096, 0.069, -0.072, 0.65],
    ],
    { n: 12 }
  )
  shape.thread(
    black,
    [0.006, 0.021, 0.012],
    [
      [0, 0.141, -0.132],
      [0, 0.1, -0.148],
      [0, 0.086, -0.143],
    ]
  )
  for (const s of sides) {
    shape.thread(
      0xb78460,
      [0.002, 0.008, 0.001],
      [
        [0.011 * s, 0.133, -0.135],
        [0.039 * s, 0.14, -0.128],
        [0.068 * s, 0.146, -0.11],
      ]
    )
    shape.thread(
      black,
      [0.018, 0.019, 0.013],
      [
        [0.005 * s, 0.155, -0.135],
        [0.049 * s, 0.166, -0.12],
        [0.081 * s, 0.17, -0.093],
      ]
    )
    shape.thread(
      0xffe3a9,
      [0.001, 0.005, 0.001],
      [
        [0.018 * s, 0.135, -0.142],
        [0.042 * s, 0.141, -0.136],
        [0.057 * s, 0.144, -0.124],
      ]
    )
    shape.blob(black, 0.039 * s, 0.14, -0.138, 0.003, 0.005, 0.002, 6)
    shape.thread(
      gold,
      [0.002, 0.006, 0.002],
      [
        [0.011 * s, 0.094, -0.15],
        [0.057 * s, 0.106, -0.136],
        [0.086 * s, 0.11, -0.104],
      ]
    )
    shape.blob(bronze, 0.074 * s, 0.081, -0.121, 0.009)
    shape.thread(cord, 0.006, [
      [0.093 * s, 0.189, -0.058],
      [0.098 * s, 0.088, -0.056],
      [0.056 * s, -0.012, -0.092],
    ])
    for (let i = 0; i < 4; ++i) {
      const x = s * (0.009 + i * 0.013)
      shape.thread(black, 0.0048, [
        [x, 0.045, -0.152 + i * 0.005],
        [x, 0.068, -0.152 + i * 0.005],
      ])
    }
  }
  if (helmet) makeKabuto(shape, accent)
  else {
    makeHair(shape)
    makeKasa(shape)
  }
}

function makeHair(shape) {
  // Curved tufts of hair swept out from beneath the brim. The handful of
  // lighter flyaways catch the backlight at the over-the-shoulder camera.
  for (let i = 0; i <= 42; ++i) {
    const a = (i / 42 - 0.5) * 4.16,
      x = sin(a),
      z = cos(a)
    const thick = 0.012 + 0.006 * sin(i * 2.454)
    const tint = [0x1d191c, 0x131319, 0x28232a, 0x19151a][i % 4]
    const tip = 0.015 + 0.057 * sin(i * 1.712)
    shape.thread(
      tint,
      [thick, thick * 1.54, thick * 1.24, thick * 0.66, 0],
      [
        [x * 0.094, 0.21, z * 0.124],
        [x * 0.11, 0.163, z * 0.129],
        [x * 0.104 - 0.013, 0.112, z * 0.129 + 0.023],
        [x * 0.107 - 0.032, 0.077, z * 0.118 + 0.049],
        [x * 0.122 - 0.044, tip, z * 0.111 + 0.063],
      ],
      4
    )
  }
  shape.blob(0x19161c, -0.049, 0.109, 0.137, 0.079, 0.066, 0.074)
  shape.thread(
    cord,
    0.046,
    [
      [-0.079, 0.108, 0.163],
      [-0.117, 0.112, 0.186],
    ],
    9
  )
  for (let i = 0; i < 26; ++i) {
    const y = sin(i * 8.41),
      z = cos(i * 6.81)
    const r = i % 4 === 0 ? 0.003 : 0.012 + 0.006 * y
    shape.thread(
      i % 4 === 0 ? 0x473636 : i % 2 ? 0x121318 : 0x231f23,
      [r * 0.86, r, r * 0.78, r * 0.51, 0],
      [
        [-0.104, 0.113 + y * 0.017, 0.174 + z * 0.016],
        [-0.158, 0.12 + y * 0.045, 0.208 + z * 0.035],
        [-0.191, 0.107 + y * 0.047, 0.221 + z * 0.052],
        [-0.227, 0.091 + y * 0.05 - z * 0.026, 0.249 + z * 0.061],
        [-0.261 - 0.057 * sin(i * 1.41), 0.087 + y * 0.053 + cos(i * 3.72) * 0.035, 0.268 + z * 0.072],
      ],
      4
    )
  }
}

function makeKasa(shape) {
  const warp = (p, a) => {
    const r = Math.hypot(p.x, p.z)
    p.y += p.z * 0.091 + p.x * 0.046 + (sin(a * 6) * 0.004 + sin(a * 17) * 0.0025) * r * 2.8
  }
  // Reeds are tangent to the cone. Irregular edges catch sunlight in silhouette.
  shape.loft(
    0x655034,
    [
      [0.147, 0.404],
      [0.185, 0.254],
      [0.258, 0.044],
    ],
    { n: 72, warp, tex: straw }
  )
  shape.loft(
    0xc6a97c,
    [
      [0.152, 0.412, 0.412, 0, 0.77],
      [0.171, 0.344],
      [0.201, 0.259],
      [0.235, 0.164],
      [0.267, 0.08],
      [0.277, 0.03],
      [0.28, 0],
    ],
    { tex: straw, n: 96, warp }
  )
  shape.loft(
    0x38261b,
    [
      [0.145, 0.396],
      [0.15, 0.415],
      [0.159, 0.411],
      [0.162, 0.399],
      [0.153, 0.389],
    ],
    { n: 96, warp }
  )
  shape.loft(
    0xb48650,
    [
      [0.152, 0.416],
      [0.155, 0.414],
    ],
    { n: 96, warp }
  )
  shape.loft(
    0x503222,
    [
      [0.265, 0.087],
      [0.273, 0.082],
      [0.279, 0.055],
      [0.283, 0.01],
      [0.283, 0],
    ],
    { n: 36, warp }
  )
  shape.loft(
    bronze,
    [
      [0.275, 0.06],
      [0.279, 0.054],
    ],
    { warp }
  )
  for (let i = 0; i < 40; ++i) {
    const a = (i * TAU) / 40
    function at(r, y) {
      const v = new V(sin(a) * r, y, cos(a) * r)
      warp(v, a)
      return v.toArray()
    }
    shape.thread(0x47311e, 0.004, [at(0.099, 0.235), at(0.394, 0.146)], 3)
    shape.thread(
      i % 2 ? 0x46311f : 0x84623f,
      0.0028,
      [at(0.071, 0.268), at(0.217, 0.217), at(0.399, 0.158)],
      4
    )
    shape.thread(0xae7a45, 0.003, [at(0.398, 0.164), at(0.415, 0.157), at(0.414, 0.148), at(0.392, 0.145)], 3)
    shape.thread(
      0xa97744,
      [0.003, 0.001],
      [at(0.405, 0.15), at(0.42 + 0.016 * sin(i), 0.141 + cos(i) * 0.034)],
      3
    )
    if (i % 3 === 0)
      shape.thread(
        0x392c22,
        [0.003, 0.001],
        [at(0.387, 0.15), at(0.385 + 0.018 * cos(i), 0.089 + sin(i) * 0.021)],
        3
      )
  }
}

function makeKabuto(shape, accent) {
  shape.loft(
    0x272731,
    [
      [0.15, 0.147, 0.159],
      [0.19, 0.14, 0.154],
      [0.242, 0.113, 0.13],
      [0.281, 0.061, 0.071],
      [0.29, 0],
    ],
    { n: 32 }
  )
  for (let j = 0; j < 18; ++j) {
    const x = sin((j * TAU) / 18),
      z = cos((j * TAU) / 18)
    shape.thread(
      j % 3 ? steel : bronze,
      [0.004, 0.006, 0.006, 0.003],
      [
        [x * 0.146, 0.15, z * 0.159],
        [x * 0.14, 0.192, z * 0.154],
        [x * 0.099, 0.259, z * 0.113],
        [0, 0.29, 0],
      ]
    )
  }
  shape.loft(
    gold,
    [
      [0.282, 0.052],
      [0.296, 0.043],
      [0.302, 0],
    ],
    { n: 18 }
  )
  for (let i = 0; i < 4; ++i) {
    const h = 0.135 - i * 0.039,
      r = 0.16 + i * 0.017
    const opt = { from: -2.15, to: 2.15, n: 20 }
    shape.loft(
      midnight,
      [
        [h - 0.043, r + 0.017],
        [h - 0.03, r + 0.013],
        [h + 0.016, r - 0.008, r - 0.008, 0, 0.6],
      ],
      opt
    )
    shape.loft(
      i === 3 ? gold : accent,
      [
        [h - 0.044, r + 0.019],
        [h - 0.037, r + 0.019],
      ],
      opt
    )
  }
  shape.loft(
    black,
    [
      [0.153, 0.157, 0.232],
      [0.184, 0.145, 0.154],
    ],
    { from: 1.5, to: 4.78 }
  )
  shape.loft(
    bronze,
    [
      [0.146, 0.158, 0.233],
      [0.154, 0.158, 0.234],
    ],
    { from: 1.5, to: 4.78 }
  )
  for (const s of sides) {
    const warp = (p) => {
      p.y += (p.x * s - 0.1) * 0.26
    }
    shape.loft(
      gold,
      [
        [0.154, 0.018, 0.009, -0.231, 0.7, 0.019 * s],
        [0.202, 0.043, 0.023, -0.215, 1, 0.069 * s],
        [0.238, 0.046, 0.018, -0.193, 1, 0.151 * s],
        [0.3, 0.035, 0.014, -0.167, 1, 0.203 * s],
        [0.455, 0, 0, -0.146, 1.3, 0.269 * s],
      ],
      { n: 5, warp }
    )
    shape.blob(steel, 0.157 * s, 0.119, -0.105, 0.046, 0.076, 0.035)
    shape.blob(gold, 0.158 * s, 0.127, -0.136, 0.019, 0.021, 0.008)
  }
  shape.blob(bronze, 0, 0.212, -0.201, 0.051, 0.052, 0.038)
  shape.blob(accent, 0, 0.214, -0.232, 0.035, 0.036, 0.016)
}

function tassel(shape, x, y, z, length, sign) {
  const tip = y - length
  shape.thread(bronze, 0.007, [
    [x, y, z],
    [x + 0.017 * sign, y - 0.037, z + 0.022],
    [x, tip + 0.04, z + 0.04],
  ])
  shape.blob(gold, x, tip + 0.051, z + 0.04, 0.012, 0.014, 0.013, 7)
  for (let j = -3; j <= 3; ++j) {
    shape.thread(
      j % 2 ? 0xbd9763 : 0x80522e,
      [0.004, 0.005, 0.001],
      [
        [x + 0.002 * j, tip + 0.04, z + 0.04],
        [x + 0.004 * j, tip + 0.021, z + 0.045],
        [x + 0.006 * j - 0.009, tip - 0.015 + cos(j * 3) * 0.005, z + 0.044 + 0.008 * sin(j)],
      ],
      4
    )
  }
}

function makeChest(shape, accent) {
  // Jacket, tapered cuirass, shoulder ties and braided waist sash.
  shape.loft(
    indigo,
    [
      [-0.04, 0.19, 0.139],
      [0.112, 0.145, 0.13],
      [0.271, 0.202, 0.144],
      [0.425, 0.242, 0.153],
      [0.511, 0.232, 0.137],
      [0.557, 0.142, 0.104],
      [0.636, 0.083, 0.088],
      [0.651, 0, 0],
    ],
    { n: 32, tex: silk, folds: 8 }
  )
  for (const s of sides) {
    shape.thread(midnight, 0.034, [
      [0.105 * s, 0.557, -0.066],
      [0.023 * s, 0.49, -0.138],
      [-0.099 * s, 0.4, -0.143],
    ])
    shape.thread(0xb9a581, 0.006, [
      [0.101 * s, 0.569, -0.081],
      [0.031 * s, 0.51, -0.158],
      [-0.079 * s, 0.428, -0.158],
    ])
  }
  for (let j = 0; j < 7; ++j) {
    const y = j * 0.05 + 0.112,
      w = 0.186 + 0.011 * j,
      d = 0.149 + 0.004 * j
    const opt = {
      n: 26,
      warp: (p, a) => {
        p.y += 0.025 * sin(a) ** 2
      },
    }
    shape.loft(
      j % 2 ? 0x282c35 : 0x222831,
      [
        [y, w, d, 0, 0.5],
        [y + 0.008, w + 0.012, d + 0.007, 0, 1.4],
        [y + 0.056, w, d, 0, 0.72],
      ],
      opt
    )
    shape.loft(
      j === 6 ? gold : steel,
      [
        [y + 0.005, w + 0.013, d + 0.008],
        [y + 0.009, w + 0.013, d + 0.008],
      ],
      opt
    )
    for (const s of sides) {
      for (const f of sides) {
        const x = 0.755 * s * w,
          z = 0.696 * d * f
        shape.thread(
          accent,
          0.0045,
          [
            [x, y + 0.009, z],
            [x, y + 0.036, z + 0.007 * f],
            [x + 0.003 * s, y + 0.058, z],
          ],
          4
        )
        shape.thread(
          bronze,
          0.004,
          [
            [x + s * 0.013, y + 0.018, z - 0.014 * f],
            [x + s * 0.014, y + 0.057, z - 0.01 * f],
          ],
          4
        )
      }
    }
  }
  for (const s of sides) {
    const path = [
      [0.125 * s, 0.404, 0.153],
      [0.154 * s, 0.485, 0.127],
      [0.157 * s, 0.56, 0],
      [0.156 * s, 0.485, -0.131],
      [0.13 * s, 0.399, -0.154],
    ]
    shape.thread(black, 0.037, path, 8)
    shape.thread(
      bronze,
      0.005,
      path.map(([x, y, z]) => [x + s * 0.025, y + 0.015, z * 1.16])
    )
    for (const f of sides) {
      shape.blob(gold, 0.138 * s, 0.434, 0.182 * f, 0.012, 0.012, 0.007)
      shape.blob(bronze, 0.159 * s, 0.501, 0.152 * f, 0.017, 0.017, 0.008)
    }
  }
  // Paint the clan device on a raised dark panel with a stitched border.
  const patch = { from: -0.555, to: 0.555, n: 20 }
  shape.loft(
    0xffffff,
    [
      [0.196, 0.236, 0.179],
      [0.396, 0.236, 0.19],
    ],
    { ...patch, tex: crest }
  )
  shape.loft(
    bronze,
    [
      [0.192, 0.236, 0.179],
      [0.196, 0.236, 0.179],
    ],
    patch
  )
  shape.loft(
    bronze,
    [
      [0.396, 0.236, 0.19],
      [0.4, 0.236, 0.19],
    ],
    patch
  )
  shape.loft(
    black,
    [
      [-0.027, 0.204, 0.156],
      [0.02, 0.219, 0.178],
      [0.092, 0.197, 0.162],
      [0.139, 0.201, 0.165],
      [0.145, 0.158, 0.136],
    ],
    { tex: silk, n: 26 }
  )
  for (let j = 0; j < 4; ++j) {
    const h = 0.027 + 0.025 * j
    shape.loft(
      j === 2 ? accent : j === 1 ? bronze : midnight,
      [
        [h, 0.227 - j * 0.006, 0.182 - j * 0.004],
        [h + 0.018, 0.224 - j * 0.006, 0.181 - j * 0.004],
      ],
      {
        n: 26,
        warp: (p, a) => {
          p.y += 0.023 * sin(a + j)
        },
      }
    )
  }
  shape.blob(midnight, -0.057, 0.054, 0.176, 0.081, 0.066, 0.053)
  shape.thread(accent, 0.011, [
    [-0.089, 0.086, 0.187],
    [-0.073, 0.078, 0.225],
    [-0.051, 0.027, 0.23],
    [-0.033, 0.01, 0.191],
  ])
  for (const s of sides) tassel(shape, s * 0.152, 0.442, 0.164, 0.131, s)
  tassel(shape, -0.111, 0.046, 0.204, 0.257, 1)
  tassel(shape, -0.063, 0.032, 0.213, 0.182, -1)
  // Empty sheath follows hip turns.
  shape.thread(
    black,
    0.031,
    [
      [-0.185, 0.17, -0.292],
      [-0.227, 0.092, -0.022],
      [-0.278, -0.016, 0.341],
      [-0.332, -0.09, 0.727],
    ],
    9
  )
  shape.thread(
    bronze,
    0.035,
    [
      [-0.182, 0.175, -0.3],
      [-0.191, 0.162, -0.258],
    ],
    9
  )
  shape.thread(
    gold,
    0.036,
    [
      [-0.182, 0.175, -0.302],
      [-0.183, 0.171, -0.293],
    ],
    9
  )
  shape.thread(
    gold,
    0.034,
    [
      [-0.326, -0.082, 0.69],
      [-0.334, -0.092, 0.742],
    ],
    9
  )
  shape.blob(bronze, -0.334, -0.092, 0.742, 0.034, 0.034, 0.022)
  for (let j = 0; j < 7; ++j) {
    const z = -0.132 + 0.027 * j
    shape.thread(
      j % 2 ? cord : accent,
      0.036,
      [
        [-0.23 - z * 0.14, 0.093 - z * 0.29, z - 0.013],
        [-0.23 - z * 0.14, 0.087 - z * 0.29, z + 0.013],
      ],
      8
    )
  }
  // Folded collar.
  shape.loft(
    accent,
    [
      [0.495, 0.154],
      [0.552, 0.164],
      [0.608, 0.123],
      [0.619, 0.077],
    ],
    { n: 26, tex: streamer }
  )
  for (let j = 0; j < 3; ++j) {
    const h = 0.48 + j * 0.036,
      r = 0.186 - 0.013 * j
    shape.loft(
      accent,
      [
        [h, r - 0.04, r - 0.04, 0, 0.39],
        [h + 0.022, r, r, 0, 1.08],
        [h + 0.051, r + 0.009, r - 0.014, 0, 1.26],
        [h + 0.082, r - 0.042, r - 0.04, 0, 0.56],
      ],
      {
        n: 32,
        tex: streamer,
        warp: (p, a) => {
          p.y += 0.026 * sin(a + j) - 0.016 * cos(a * 2.2)
        },
      }
    )
  }
  shape.blob(accent, -0.077, 0.539, 0.143, 0.081, 0.061, 0.05)
}

function makeShoulder(shape, accent, s) {
  const warp = (p, a) => {
    p.y -= 0.018 * cos(a) ** 2
  }
  const arc = { from: (s * PI) / 2 - 1.61, to: (s * PI) / 2 + 1.61, n: 12, warp }
  shape.loft(
    black,
    [
      [-0.11, 0.162, 0.168],
      [0.033, 0.124, 0.145],
      [0.082, 0.079, 0.092],
      [0.094, 0, 0],
    ],
    arc
  )
  for (let j = 0; j < 5; ++j) {
    const y = -0.009 - 0.053 * j
    const w = 0.156 + 0.009 * j,
      d = 0.165 - j * 0.003
    shape.loft(
      j % 2 ? 0x242934 : 0x2d3440,
      [
        [y, w - 0.018, d - 0.012, 0, 0.52],
        [y + 0.005, w, d, 0, 1.36],
        [y + 0.047, w - 0.018, d - 0.017, 0, 0.76],
        [y + 0.063, w - 0.041, d - 0.037, 0, 0.56],
      ],
      arc
    )
    shape.loft(
      j === 4 || j === 0 ? gold : bronze,
      [
        [y + 0.002, w + 0.001, d + 0.001],
        [y + (j === 4 ? 0.011 : 0.006), w, d],
      ],
      arc
    )
    for (let i = -3; i <= 3; ++i) {
      const a = (s * PI) / 2 + i * 0.462
      const p = (offset, h, r) => [
        sin(a + offset) * (w + r),
        y + h - 0.018 * cos(a) ** 2,
        cos(a + offset) * (d + r),
      ]
      if (!j) shape.blob(gold, ...p(0, 0.039, -0.01), 0.009, 0.009, 0.009, 6)
      else {
        shape.thread(accent, 0.0052, [p(-0.055, 0.008, 0.002), p(0.055, 0.048, -0.004)], 4)
        shape.thread(bronze, 0.0048, [p(0.055, 0.008, 0.002), p(-0.055, 0.048, -0.004)], 4)
      }
      if ((i + j) % 2)
        shape.thread(gold, [0.0012, 0.0002], [p(0.12, 0.009, 0.001), p(0.216, 0.011, 0.001)], 3)
    }
  }
  tassel(shape, s * 0.021, -0.033, 0.161, 0.145, s)
}

function makeSleeve(shape) {
  shape.loft(
    indigo,
    [
      [-0.379, 0.068, 0.081],
      [-0.346, 0.112, 0.113],
      [-0.309, 0.089, 0.092],
      [-0.281, 0.108, 0.112],
      [-0.183, 0.119, 0.116],
      [-0.117, 0.126, 0.119],
      [0.024, 0.105, 0.098],
      [0.068, 0.05, 0.05],
      [0.084, 0, 0],
    ],
    { tex: silk, folds: 7, n: 22 }
  )
}

function makeBracer(shape, accent) {
  shape.loft(
    midnight,
    [
      [-0.307, 0.042],
      [-0.25, 0.051],
      [-0.112, 0.076],
      [-0.077, 0.069],
      [-0.041, 0.084],
      [0.015, 0.079],
      [0.069, 0.032],
      [0.072, 0],
    ],
    { folds: 5, tex: silk, n: 14 }
  )
  shape.loft(
    steel,
    [
      [-0.26, 0.057],
      [-0.111, 0.081],
      [-0.069, 0.084],
    ],
    { n: 10 }
  )
  for (let i = 0; i < 6; ++i) {
    const y = -0.258 + 0.033 * i,
      w = 0.061 + 0.005 * i
    shape.loft(
      i === 0 || i === 5 ? bronze : i === 2 ? accent : black,
      [
        [y, w - 0.005],
        [y + 0.004, w],
        [y + 0.016, w],
        [y + 0.022, w - 0.005],
      ],
      { n: 12 }
    )
  }
}

function makeHands(shape, s) {
  shape.blob(black, 0, 0, 0, 0.064, 0.071, 0.052)
  for (let i = 0; i < 4; ++i) {
    shape.blob(i % 2 ? midnight : steel, -s * 0.015, 0.036 - i * 0.026, -0.021, 0.046, 0.016, 0.035, 7)
  }
  shape.blob(steel, 0.031 * s, 0.029, -0.033, 0.024, 0.046, 0.029)
  shape.thread(bronze, 0.007, [
    [s * 0.048, 0.035, 0.014],
    [s * 0.063, 0.003, 0.006],
    [s * 0.048, -0.035, 0.014],
  ])
}

function makeThigh(shape, accent, s) {
  shape.loft(
    indigo,
    [
      [-0.517, 0.083, 0.092],
      [-0.469, 0.104, 0.109],
      [-0.442, 0.141, 0.144, 0, 1.15],
      [-0.423, 0.134, 0.127, 0, 0.44],
      [-0.375, 0.164, 0.151],
      [-0.248, 0.154, 0.148],
      [-0.13, 0.149, 0.156],
      [0.01, 0.115, 0.138],
      [0.075, 0.07, 0.086],
    ],
    { n: 28, folds: 10, tex: silk }
  )
  shape.loft(
    midnight,
    [
      [-0.394, 0.177, 0.188],
      [-0.174, 0.167, 0.17],
      [0.031, 0.125, 0.136],
    ],
    {
      n: 26,
      folds: 9,
      tex: silk,
      warp: (p, a) => {
        p.y += cos(a * 4) * 0.012
      },
    }
  )
  // Segmented skirt guards overlap the folds on the outside of each thigh.
  for (let panel = -1; panel <= 1; ++panel) {
    const a = (PI / 2) * s + panel * 1.29
    const arc = { from: a - 0.603, to: a + 0.603, n: 8 }
    for (let i = 0; i < 5; ++i) {
      const y = -i * 0.057 - 0.058 + 0.019 * abs(panel)
      const w = 0.144 + i * 0.014
      const d = 0.174 + i * 0.013
      shape.loft(
        i % 2 ? 0x212631 : 0x2b313e,
        [
          [y, w, d],
          [y + 0.011, w + 0.005, d + 0.004, 0, 1.31],
          [y + 0.072, w - 0.019, d - 0.023, 0, 0.62],
        ],
        arc
      )
      shape.loft(
        i === 4 ? gold : bronze,
        [
          [y - 0.002, w + 0.001, d + 0.001],
          [y + 0.004, w + 0.003, d + 0.003],
        ],
        arc
      )
    }
    for (const side of sides) {
      const x = sin(a + side * 0.416),
        z = cos(a + side * 0.416)
      shape.thread(
        accent,
        0.0058,
        [
          [0.127 * x, 0.005, 0.157 * z],
          [0.206 * x, -0.271 + 0.017 * abs(panel), 0.232 * z],
        ],
        4
      )
    }
  }
}

function makeShin(shape, accent) {
  shape.loft(
    black,
    [
      [-0.449, 0.05],
      [-0.38, 0.063],
      [-0.235, 0.078, 0.09, 0.02],
      [-0.143, 0.097, 0.09, 0.02],
      [-0.047, 0.079],
      [0.061, 0.065],
    ],
    { tex: silk, n: 15, folds: 5 }
  )
  shape.loft(
    steel,
    [
      [-0.369, 0.076, 0.092],
      [-0.127, 0.105, 0.106],
      [-0.046, 0.085, 0.09],
    ],
    { from: 1.1, to: 5.18, n: 9 }
  )
  for (let j = 0; j < 6; ++j) {
    const y = -0.361 + j * 0.044,
      r = 0.077 + j * 0.0058
    shape.loft(
      j === 0 || j === 5 ? bronze : j === 2 ? accent : midnight,
      [
        [y - 0.003, r, r + 0.016],
        [y, r + 0.006, r + 0.023],
        [y + 0.016, r + 0.004, r + 0.02],
      ],
      { n: 12 }
    )
  }
  shape.blob(steel, 0, -0.022, -0.07, 0.087, 0.097, 0.045)
}

function makeSandal(shape) {
  shape.loft(
    midnight,
    [
      [0.024, 0.071, 0.151, -0.055],
      [0.068, 0.076, 0.155, -0.055],
      [0.104, 0.066, 0.126, -0.034],
      [0.164, 0.059, 0.067],
    ],
    { n: 12 }
  )
  shape.loft(
    cord,
    [
      [0, 0, 0],
      [0.006, 0.075, 0.154, -0.058],
      [0.023, 0.08, 0.159, -0.058],
      [0.03, 0.076, 0.155, -0.058],
    ],
    { n: 12 }
  )
  for (const s of sides)
    shape.thread(0xa4855f, 0.01, [
      [0, 0.075, -0.207],
      [s * 0.042, 0.103, -0.121],
      [s * 0.077, 0.033, -0.035],
    ])
}

function makeSword(shape, detailed) {
  shape.loft(
    black,
    [
      [-0.286, 0],
      [-0.284, 0.021],
      [0.078, 0.021],
    ],
    { n: 9 }
  )
  shape.loft(
    gold,
    [
      [-0.297, 0],
      [-0.296, 0.023],
      [-0.277, 0.023],
    ],
    { n: 9 }
  )
  shape.loft(
    bronze,
    [
      [0.061, 0.039],
      [0.07, 0.077],
      [0.081, 0.077],
      [0.085, 0.038],
    ],
    { n: 12 }
  )
  shape.loft(
    gold,
    [
      [0.082, 0.026],
      [0.116, 0.021],
    ],
    { n: 8 }
  )
  if (detailed) {
    for (let i = 0; i < 12; ++i) {
      const h = -0.266 + i * 0.027
      shape.loft(
        i % 3 ? 0x615247 : gold,
        [
          [h, 0.023],
          [h + 0.009, 0.023],
        ],
        {
          n: 8,
          warp: (p, a) => {
            p.y += 0.012 * sin(a * 2)
          },
        }
      )
    }
    shape.loft(
      gold,
      [
        [0.073, 0.078],
        [0.077, 0.078],
      ],
      { n: 12 }
    )
  }
  const steps = detailed ? 30 : 9
  const profile = [
    [-1, 0, 0xd8f0ff, 1.2],
    [-0.63, 1, 0x54677a, 1],
    [0.24, 0.66, 0xc5d5e1, 1.15],
    [0.36, 0.6, 0xffffff, 2.35],
    [1, 0, 0xfff9ef, 2.72],
    [0.36, -0.6, 0xffffff, 2.26],
    [0.24, -0.66, 0xd3e2e8, 1.18],
    [-0.63, -1, 0x718093, 1],
    [-1, 0, 0xd8f0ff, 1.2],
  ]
  for (let i = 0; i <= steps; ++i) {
    const t = i / steps
    const width = 0.023 * (1 - 0.18 * t) * (1 - smooth(t, 0.938, 1))
    for (const [j, [x, z, c, l]] of profile.entries()) {
      const waviness = abs(x) === 0.36 ? sin(t * 47) * 0.09 : 0
      shape.point(
        new V((x + waviness) * width + 0.04 * sin(PI * t), mix(0.11, 1.05, t), z * width * 0.32),
        new THREE.Color(c),
        l
      )
      if (i && j) shape.strip(shape.p.length / 3 - profile.length - 2, profile.length)
    }
  }
}

function makeWound(shape) {
  shape.blob(0x540209, 0, 0, 0, 0.091, 0.084, 0.096)
  shape.blob(0xc49168, -0.011, 0.041, -0.017, 0.025, 0.071, 0.021)
  for (let i = 0; i < 12; ++i) {
    const x = sin(i * 2.41) * 0.063,
      z = cos(i * 2.41) * 0.067
    shape.thread(
      i % 2 ? 0x740510 : scarlet,
      [0.013, 0.034, 0.012, 0],
      [
        [x * 0.58, 0.076, z * 0.78],
        [x, 0.016, z],
        [x, -0.061, z],
        [x - 0.017, -0.088 - 0.044 * sin(i), z + 0.012],
      ]
    )
  }
}

function makeViscera(shape) {
  shape.blob(0x4c0308, 0, 0, -0.018, 0.183, 0.084, 0.083)
  for (let j = 0; j < 7; ++j) {
    const pts = []
    const x = -0.085 + 0.031 * j
    for (let i = 0; i <= 31; ++i) {
      const a = (i / 31) * PI
      pts.push([
        x + 0.065 * cos(a) + 0.053 * sin(6 * a + j),
        0.031 - sin(a) * (0.162 + 0.06 * j),
        -0.035 - sin(a) * 0.078 + 0.038 * cos(a * 7 + j),
      ])
    }
    shape.thread([0x690716, 0x9a141e, 0x962d27][j % 3], 0.021, pts, 7)
  }
}

// The streamer is a pair of open, double-sided ribbons. Each thread has a
// different end length, giving the scarf split tips that flutter independently.
function makeStreamers(parent, accent) {
  const shape = new Part()
  const tint = new THREE.Color(accent)
  const rows = 23,
    cols = 9
  for (let k = 0; k < 2; ++k) {
    for (let i = 0; i <= rows; ++i) {
      for (let j = 0; j <= cols; ++j) {
        const shade = 1.23 + sin(j * 1.1) * 0.34 - 0.23 * k
        shape.point(new V(), tint, shade, streamer, i / rows, j / cols)
        if (i && j) shape.strip(shape.p.length / 3 - cols - 3, cols + 1)
      }
    }
  }
  const geometry = shape.bake()
  const pos = geometry.getAttribute('position')
  pos.setUsage(THREE.DynamicDrawUsage)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.castShadow = true
  parent.add(mesh)
  return {
    geometry,
    update(time, speed, fall) {
      let vertex = 0
      for (let k = 0; k < 2; ++k) {
        for (let i = 0; i <= rows; ++i) {
          const u = i / rows
          const phase = 5.7 * time - 11 * u - k * 1.24
          const length = 1.07 - k * 0.26
          const wave = 0.094 * sin(phase) + 0.043 * sin(phase * 0.62)
          const twist = sin(phase * 0.61) * 1.04 - 0.45 + 0.36 * k
          const dy = cos(twist),
            dz = sin(twist)
          for (let j = 0; j <= cols; ++j) {
            const v = j / cols - 0.5
            const width = (0.133 - k * 0.055) * (0.95 + 0.23 * sin(PI * u))
            const tear = (0.042 * sin(j * 7.8 + k) + 0.135 * v) * u ** 5
            const t = (u + tear) * length
            const w = v * width
            const ridge = 0.008 * sin(j * 1.45 + phase)
            pos.setXYZ(
              vertex++,
              -0.079 - t * (0.87 - 0.36 * speed) + u * 0.061 * sin(phase),
              0.546 + (dy * w + dz * ridge) + t * (wave - 0.24 - k * 0.25 + 0.16 * speed),
              mix(
                0.181 + (dz * w - dy * ridge) + (0.24 + speed * 0.62) * t + sin(PI * u) * 0.073,
                0.166 + 0.024 * sin(PI * u),
                fall
              )
            )
          }
        }
      }
      pos.needsUpdate = true
      geometry.computeVertexNormals()
    },
  }
}

function makeDistant(shape, accent, helmet) {
  const armSpans = [],
    legSpans = []
  shape.loft(
    midnight,
    [
      [0.58, 0.324, 0.263],
      [0.932, 0.219, 0.19],
      [1.03, 0.194, 0.177],
      [1.35, 0.286, 0.185],
      [1.44, 0.217, 0.141],
    ],
    { n: 10 }
  )
  shape.loft(
    accent,
    [
      [1.39, 0.183],
      [1.456, 0.176],
      [1.496, 0.094],
    ],
    { n: 10 }
  )
  shape.loft(
    accent,
    [
      [0.956, 0.231, 0.197],
      [0.986, 0.218, 0.192],
    ],
    { n: 10 }
  )
  shape.loft(
    0xffffff,
    [
      [1.087, 0.257, 0.19],
      [1.29, 0.262, 0.202],
    ],
    { n: 5, tex: crest, from: -0.5, to: 0.5 }
  )
  shape.thread(
    accent,
    [0.054, 0.06, 0.01],
    [
      [0, 1.442, 0.118],
      [-0.42, 1.24, 0.31],
      [-0.836, 1.279, 0.49],
    ],
    3
  )
  shape.blob(black, 0, 1.592, -0.042, 0.117, 0.156, 0.142, 8)
  if (helmet) {
    shape.loft(
      steel,
      [
        [1.478, 0.214],
        [1.679, 0.163],
        [1.752, 0.135],
        [1.78, 0],
      ],
      { n: 10 }
    )
  } else {
    shape.loft(
      0xc7a16c,
      [
        [1.597, 0.407],
        [1.747, 0.061],
        [1.762, 0],
      ],
      { tex: straw, n: 16 }
    )
    shape.loft(
      cord,
      [
        [1.578, 0.407],
        [1.603, 0.408],
      ],
      { n: 16 }
    )
  }
  for (const s of sides) {
    if (helmet)
      shape.thread(
        gold,
        [0.028, 0.046, 0],
        [
          [0, 1.662, -0.221],
          [s * 0.173, 1.741, -0.193],
          [s * 0.265, 1.912, -0.132],
        ]
      )
    shape.blob(steel, s * 0.244, 1.311, -0.031, 0.156, 0.158, 0.161, 7)
    const armStart = shape.p.length
    shape.thread(
      indigo,
      [0.119, 0.11, 0.068],
      [
        [s * 0.232, 1.37, 0],
        [s * 0.332, 1.11, -0.146],
        [s * 0.065, 1.113, -0.364],
      ],
      6
    )
    shape.blob(black, s * 0.065, 1.113, -0.364, 0.08, 0.073, 0.079, 6)
    const legStart = shape.p.length
    armSpans.push([armStart, legStart])
    shape.thread(
      midnight,
      [0.146, 0.14, 0.071],
      [
        [s * 0.117, 0.714, 0],
        [s * 0.19, 0.438, -0.109 * s],
        [s * 0.268, 0.038, -0.117 * s],
      ],
      7
    )
    shape.blob(black, s * 0.264, 0.063, -0.117 * s - 0.071, 0.081, 0.064, 0.161, 6)
    legSpans.push([legStart, shape.p.length, s])
  }
  // Five inexpensive blend shapes let distant fighters stride and move
  // their wrists with the grip while keeping the whole body in one draw.
  shape.poses = Array.from({ length: 5 }, () => new Float32Array(shape.p.length))
  for (const [begin, end] of armSpans) {
    for (let i = begin; i < end; i += 3) {
      const reach = smooth(-shape.p[i + 2], 0.02, 0.31)
      for (let j = 0; j < 3; ++j) shape.poses[j][i + j] = reach
    }
  }
  for (const [begin, end, sign] of legSpans) {
    for (let i = begin; i < end; i += 3) {
      const step = sign * smooth(0.721 - shape.p[i + 1], 0, 0.701)
      shape.poses[3][i] = step
      shape.poses[4][i + 2] = step
    }
  }
}

function localPoint(out, point, state, c, s) {
  const dx = point.x - state.x,
    dz = point.z - state.z
  return out.set(c * dx - s * dz, point.y, s * dx + c * dz)
}

// Analytic two-link IK. Moving the bend pole changes the pose but never pulls
// the hands away from the authoritative grip or the feet off their targets.
const line = new V(),
  pole = new V(),
  mid = new V(),
  axis = new V()
function link(mesh, from, to, rest) {
  axis.subVectors(to, from)
  mesh.position.copy(from)
  mesh.scale.y = axis.length() / rest
  mesh.quaternion.setFromUnitVectors(DOWN, axis.normalize())
}

function solve(upper, lower, start, end, px, py, pz, a, b) {
  line.subVectors(end, start)
  const d = max(0.001, line.length())
  line.multiplyScalar(1 / d)
  const joint = d >= a + b ? (d * a) / (a + b) : clamp((a * a - b * b + d * d) / (2 * d), 0, a)
  const bend = Math.sqrt(max(0, a * a - joint * joint))
  pole.set(px, py, pz)
  pole.addScaledVector(line, -pole.dot(line)).normalize()
  mid.copy(start).addScaledVector(line, joint).addScaledVector(pole, bend)
  link(upper, start, mid, a)
  link(lower, mid, end, b)
}

function thrown(out, time, x, y, z, vx, vy, vz, radius) {
  const impact = (vy + Math.sqrt(vy ** 2 + 19.62 * (y - radius))) / 9.81
  const bounce = max(0, time - impact)
  const travel = min(impact, time) + 0.28 * (1 - Math.exp(-3 * bounce))
  const height =
    time < impact
      ? y + vy * time - 4.905 * time * time
      : radius + 0.15 * abs(sin(bounce * 13)) * Math.exp(-5 * bounce)
  out.set(x + vx * travel, height, z + vz * travel)
}

/**
 * Coordinates are metres. Yaw zero looks down -Z. Hilt and tip come from the
 * simulation in world space. The camera can inspect this model from any angle.
 */
export function createWarrior({ color = '#b52820', hat = 'kasa', near = true } = {}) {
  ++users
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: paintCostumes(),
      side: THREE.DoubleSide,
      metalness: 0.12,
      roughness: 0.75,
    })
  }
  const accent = new THREE.Color(color).multiplyScalar(1.34)
  const key = new THREE.Color(color).getHexString()
  const helmet = hat === 'kabuto'
  const root = new THREE.Group()
  const assets = []
  function part(parent, id, draw) {
    let entry = cache.get(id)
    if (!entry) {
      const shape = new Part()
      draw(shape)
      entry = { g: shape.bake(), refs: 0 }
      cache.set(id, entry)
    }
    ++entry.refs
    assets.push(id)
    const obj = new THREE.Mesh(entry.g, material)
    obj.name = id
    obj.castShadow = true
    obj.receiveShadow = true
    parent.add(obj)
    return obj
  }

  const close = group(root),
    far = group(root)
  const sword = part(root, 'sword', (p) => makeSword(p, true))
  let body, head, scarf, limbs, distant, injury, fragment, spill, shadow
  function setDetail(isNear) {
    near = !!isNear
    close.visible = near
    far.visible = !near
    if (!near && !distant) distant = part(far, 'distant' + key + hat, (p) => makeDistant(p, accent, helmet))
    if (!near || body) return
    body = part(close, 'chest' + key, (p) => makeChest(p, accent))
    head = part(close, helmet ? 'kabuto' + key : 'kasa', (p) => makeFace(p, accent, helmet))
    scarf = makeStreamers(body, accent)
    limbs = sides.map((s) => ({
      s,
      shoulder: part(body, 'sode' + s + key, (p) => makeShoulder(p, accent, s)),
      arm: part(close, 'arm', makeSleeve),
      forearm: part(close, 'bracer' + key, (p) => makeBracer(p, accent)),
      hand: part(close, 'hand' + s, (p) => makeHands(p, s)),
      thigh: part(close, 'thigh' + s + key, (p) => makeThigh(p, accent, s)),
      shin: part(close, 'shin' + key, (p) => makeShin(p, accent)),
      foot: part(close, 'foot', makeSandal),
    }))
  }
  setDetail(near)

  const hilt = new V(),
    direction = new V()
  const start = new V(),
    end = new V(),
    rest = new V()
  const reach = new V(),
    toBody = new THREE.Quaternion()
  const fallen = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.62, -1.58))
  const fallingHand = new THREE.Quaternion()
  let gait = 0,
    sway = 0,
    stagger = 0,
    guard = 0,
    strike = 0,
    dash = 0
  let actorId,
    phase = 0
  let disposed = false

  function update(f, dt, time) {
    if (f.id !== actorId) {
      actorId = f.id
      let hash = 0
      for (const ch of String(actorId)) hash = (31 * hash + ch.charCodeAt(0)) | 0
      phase = ((hash * 0.382) % 1) * TAU
      gait = phase
    }
    const yaw = f.yaw,
      c = cos(yaw),
      s = sin(yaw)
    const speedX = c * f.vx - s * f.vz,
      speedZ = s * f.vx + c * f.vz
    const speed = Math.hypot(speedX, speedZ)
    const dead = f.mode === 'dead' || f.hp <= 0
    const cut = dead ? f.death : ''
    const elapsed = dead ? f.deadTime || 0 : 0
    const tilt = smooth(elapsed, 0.08, 0.714)
    const fall = smooth(elapsed, 0.012, 0.65)
    if (root.parent !== (shadow?.parent ?? null)) {
      shadow?.dispose()
      shadow = root.parent && addFootprint(root.parent)
    }
    root.position.set(f.x, 0, f.z)
    root.rotation.y = yaw
    localPoint(hilt, f.hilt, f, c, s)
    localPoint(direction, f.tip, f, c, s).sub(hilt)
    sword.position.copy(hilt)
    sword.scale.y = direction.length() / 1.05
    sword.quaternion.setFromUnitVectors(UP, direction.normalize())
    if (dead) {
      const drop = smooth(elapsed, 0.03, 0.48)
      sword.position.lerp(rest.set(0.463, 0.058, -0.371), drop)
      sword.quaternion.slerp(fallen, drop)
    }
    const step = min(dt, 0.1)
    const weight = 1 - Math.exp(-17 * step)
    gait += step * min(3.75, speed) * 4.91
    sway = mix(sway, min(1, speed / 1.55), weight)
    const bounce = sin(gait) * sway * (1 - fall)
    if (!near) {
      const weights = distant.morphTargetInfluences
      weights[0] = (hilt.x - 0.09 * direction.x) * (1 - fall)
      weights[1] = (hilt.y - 0.09 * direction.y - 1.113) * (1 - fall)
      weights[2] = (hilt.z - 0.09 * direction.z + 0.364) * (1 - fall)
      weights[3] = -0.07 * speedX * bounce
      weights[4] = -0.073 * speedZ * bounce
      distant.position.set(0.021 * bounce, 0.017 * abs(bounce) + 0.21 * fall, -0.62 * fall)
      distant.rotation.set(tilt * 1.56, 0, 0.026 * bounce)
      shadow?.update(f, null, null, fall)
      return
    }
    guard = mix(guard, f.mode === 'guard' ? 1 : 0, weight)
    stagger = mix(stagger, f.mode === 'stagger' ? 1 : 0, weight)
    strike = mix(strike, f.mode === 'attack' ? 1 : f.windup || 0, weight)
    dash = mix(dash, f.dashTime > 0 ? 1 : 0, weight)
    const breathing = (1.45 - clamp(f.stamina / 100, 0, 1) * 0.68) * sin(time * 2.76 + phase)
    const stretch = max(0, abs(hilt.x) - 0.25)
    const low = max(0, 1 - hilt.y)
    const lowGuard = guard * smooth(low, 0.08, 0.38)
    // Let the shoulders follow a deflection without changing the fighter's
    // position or the simulated path of the blade.
    const recoil = dead ? 0 : stagger * smooth(f.recovery || 0, 0, 0.18)
    const kick = recoil * clamp(1.8 * hilt.x + 0.26 * direction.x, -1, 1)
    // Make room for a high, tucked grip, especially as it passes the brim.
    const active = f.mode === 'attack' || f.mode === 'guard' || f.mode === 'stagger'
    const reaching = dead ? 0 : active ? 1 : max(strike, guard, stagger)
    const raise = clamp((hilt.y - 1.08) * 1.03, 0, 0.71)
    // A rolling guard can put the rear hand above the grip. Follow it with
    // the shoulders, and sink into the knees as the guard sweeps low.
    const highGuard = guard * smooth(hilt.y - 0.18 * direction.y, 1.58, 1.93)
    // Stay tall on a sidestep when both hands have to reach overhead.
    const crouch = dash * (1 - highGuard)
    const tuck = reaching * (1 - smooth(abs(hilt.x), 0.08, 0.4)) * smooth(hilt.z, -0.4 - 0.17 * raise, -0.2)
    // Keep a dash from throwing the shoulders past the hands mid-swing.
    const leanX = mix(speedX, clamp(speedX, -1.2, 1.2), reaching)
    const leanZ = mix(speedZ, clamp(speedZ, -1.7, 1.7), reaching)
    const x = 0.032 * bounce + 0.027 * leanX + hilt.x * (0.11 + 0.23 * guard)
    const y =
      0.898 +
      0.007 * breathing +
      0.029 * abs(bounce) -
      0.017 * sway -
      0.078 * crouch -
      0.049 * guard +
      0.015 * highGuard -
      (0.205 + 0.17 * guard) * low -
      0.04 * lowGuard * max(0, direction.y) -
      0.056 * stagger
    const z = 0.012 + 0.02 * leanZ - 0.052 * strike - 0.114 * stretch + 0.14 * tuck + 0.02 * recoil
    const twist = -0.77 * hilt.x + 0.19 * bounce + 0.18 * (stagger - recoil) - 0.34 * kick
    const lean =
      -0.122 +
      0.009 * breathing +
      0.034 * leanZ -
      0.096 * strike +
      0.065 * guard -
      0.38 * low -
      0.226 * crouch +
      0.34 * stagger +
      0.055 * recoil +
      0.28 * tuck
    const roll = -0.051 * bounce - 0.034 * leanX - hilt.x * (0.075 + 0.257 * guard) - 0.105 * kick
    const knock = 0.095 * sin(PI * fall) - 0.031 * sin(PI * tilt)
    body.position.set(mix(x, 0.041, fall), mix(y, 0.194, fall) - knock, mix(z, 0.21, fall))
    body.rotation.set(
      mix(lean, 1.54, tilt),
      mix(twist, 0.071 + sin(phase) * 0.27, tilt),
      mix(roll, -0.139, tilt),
      'YXZ'
    )
    // First shift weight into the stroke, then let each clavicle follow its
    // hand by a few centimetres. The grip itself always stays on the blade.
    toBody.copy(body.quaternion).invert()
    for (const { s: sign, hand, shoulder } of limbs) {
      shoulder.position.set(sign * 0.221, 0.465 + 0.033 * raise + 0.07 * highGuard, 0.006)
      hand.position.copy(hilt).addScaledVector(direction, sign === 1 ? 0 : -0.18 * sword.scale.y)
      if (reaching < 0.001) continue
      start.copy(shoulder.position).applyQuaternion(body.quaternion).add(body.position)
      reach.subVectors(hand.position, start)
      const distance = reach.length()
      const excess = distance - upperArm - lowerArm + 0.014
      if (excess <= 0) continue
      reach.multiplyScalar(reaching / distance)
      const slide = min(0.05 + 0.02 * guard, excess * 0.4)
      shoulder.position.addScaledVector(rest.copy(reach).applyQuaternion(toBody), slide)
      reach.multiplyScalar(min(0.16 + 0.025 * lowGuard, excess - slide))
      reach.y = min(reach.y, 0.041 + 0.055 * highGuard)
      body.position.add(reach)
    }
    // Clear the brim as the hands rise, then duck under a level high guard.
    const lookUp = guard * smooth(hilt.y, 0.92, 1.54)
    const overhead = lookUp * smooth(hilt.y, 1.56, 1.76)
    head.position.set(0, 0.603, -0.012).applyQuaternion(body.quaternion).add(body.position)
    head.position.z += 0.035 * guard + 0.045 * lookUp
    head.position.y -= 0.035 * overhead
    head.rotation.set(
      mix(
        0.006 * breathing + lean * 0.31 + 0.13 * guard + (helmet ? 0.26 : 0.48) * (lookUp - overhead),
        1.471,
        tilt
      ),
      mix(twist * 0.28, 0.581, tilt),
      roll * 0.51,
      'YXZ'
    )
    scarf.update(time - 0.85 * elapsed + phase * 0.14, min(1, speed / 4.5), tilt)
    if (injury) injury.visible = fragment.visible = false
    if (spill) spill.visible = false
    function wound(location, size, side) {
      if (!injury) {
        injury = part(close, 'wound', makeWound)
        fragment = part(close, 'wound', makeWound)
      }
      injury.visible = fragment.visible = true
      injury.position.copy(location)
      injury.scale.setScalar(size)
      injury.rotation.set(tilt * 1.51, 0, -side * 1.38)
      fragment.scale.setScalar(size)
    }
    if (cut === 'head') {
      wound(head.position, 1.1, 0)
      thrown(head.position, elapsed, 0, 1.54, -0.058, -1.23, 2.12, -0.742, 0.183)
      head.rotation.set(-min(elapsed, 1.43) * 4.53, 2.6 * min(elapsed, 1.23), 1.95 * min(elapsed, 0.96))
      fragment.position.copy(head.position)
      fragment.rotation.copy(head.rotation)
    } else if (cut === 'gut') {
      if (!spill) spill = part(body, 'spill', makeViscera)
      spill.visible = true
      const spillTime = smooth(elapsed, 0, 0.43)
      spill.scale.set(1, spillTime, 0.35 + 0.65 * spillTime)
      spill.position.set(0.132 * tilt, 0.207, -0.172)
      spill.rotation.set(-0.972 * tilt, 0, 1.28 * tilt, 'ZXY')
    }

    for (const { s: sign, arm, forearm, shoulder, hand, thigh, shin, foot } of limbs) {
      const lostArm = cut === (sign === -1 ? 'leftArm' : 'rightArm')
      const lostLeg = cut === (sign === -1 ? 'leftLeg' : 'rightLeg')
      shoulder.rotation.set(
        0.12 + raise * 0.42,
        0,
        sign * (0.121 + 0.24 * raise + 0.16 * strike + 0.17 * recoil)
      )
      shoulder.visible = !lostArm
      start.copy(shoulder.position).applyQuaternion(body.quaternion).add(body.position)
      hand.quaternion.setFromUnitVectors(UP, direction)
      if (dead) {
        const drop = smooth(elapsed, 0.06, 0.61)
        hand.position.lerp(rest.set(sign * 0.664, 0.067, 0.245 + 0.13 * sign), drop)
        fallingHand.setFromAxisAngle(UP, sign * 1.13)
        hand.quaternion.slerp(fallingHand, drop)
      }
      if (lostArm) {
        wound(start, 1.42, sign)
        thrown(start, elapsed, sign * 0.232, 1.35, 0, sign * 1.2, 1.57, 0.313, 0.101)
        fragment.position.copy(start)
        const spin = min(1.1, elapsed) * 4.94
        hand.position.set(sign * 0.539 * cos(spin), -0.024, -0.521 * sin(spin)).add(start)
      }
      solve(
        arm,
        forearm,
        start,
        hand.position,
        sign * 0.86,
        -0.875,
        0.289 - 0.8 * raise * reaching,
        upperArm,
        lowerArm
      )

      const cycle = gait + (sign === 1 ? 0 : PI)
      const swing = (Math.asin(sin(cycle)) * 2) / PI
      const lift = max(0, cos(cycle))
      foot.position.set(
        sign * (0.245 - 0.042 * sway + 0.047 * dash) + clamp(speedX, -3, 3) * swing * 0.107,
        (0.081 * lift + 0.021 * lift * lift) * sway,
        -sign * (0.193 - sway * 0.143) + clamp(speedZ, -3, 3) * swing * 0.114 - strike * 0.067 * sign
      )
      foot.rotation.set(-0.24 * lift * sway, -sign * (0.29 - 0.21 * sway), 0, 'YXZ')
      start.set(sign * 0.112, 0.014, 0).add(body.position)
      if (dead) {
        foot.position.lerp(rest.set(sign * 0.329, 0.097, -0.581 - sign * 0.022), fall)
        foot.rotation.x = mix(foot.rotation.x, 1.196, tilt)
      }
      if (lostLeg) {
        wound(start, 1.62, sign)
        thrown(start, elapsed, sign * 0.11, 0.898, 0, sign * 1.32, 1.63, -0.387, 0.144)
        fragment.position.copy(start)
        foot.position.set(sign * 0.661, -0.054, -0.49).add(start)
        foot.rotation.x = 1.22
      }
      end.copy(foot.position).addScaledVector(UP, 0.084 * (1 - fall))
      solve(thigh, shin, start, end, sign * 0.355, tilt, -1, 0.434, 0.43)
    }
    shadow?.update(f, limbs, fragment, fall)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    shadow?.dispose()
    scarf?.geometry.dispose()
    for (const id of assets) {
      const entry = cache.get(id)
      if (!--entry.refs) {
        entry.g.dispose()
        cache.delete(id)
      }
    }
    // Dressing a new outfit immediately replaces the actor. Keep the atlas
    // across that swap, then release it when the last scene really exits.
    if (!--users)
      queueMicrotask(() => {
        if (users || !material) return
        material.map?.dispose()
        material.dispose()
        material = null
      })
  }
  return { root, update, setDetail, dispose }
}
