import * as THREE from 'three'
import { Batch, C, TAU, V, paintTexture } from './brush.js'

function cloudNoise(random) {
  const data = Uint8Array.from({ length: 256 * 256 }, () => random(0, 255))
  const texture = new THREE.DataTexture(data, 256, 256, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function makeSky(group, clock, random, theme) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { t: clock, field: { value: cloudNoise(random) }, theme },
      vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
      fragmentShader: `
      varying vec3 direction;
      uniform sampler2D field;
      uniform float t, theme;
      float cloud(vec2 p) {
        return .54 * texture2D(field,p).r + .29 * texture2D(field,2.1*p).r
             + .12 * texture2D(field,4.5*p).r + .05 * texture2D(field,9.*p).r;
      }
      void main() {
        vec3 d = normalize(direction);
        float h = max(d.y, 0.);
        float r = length(d - normalize(vec3(.187, .267, -1.)));
        float altitude = smoothstep(.064,.69,h);
        vec3 color = mix(vec3(1.,.914,.774),vec3(.275,.424,.51),altitude);
        color = mix(color, vec3(1.,.916,.747), .96 * exp(-2.4 * r));
        // Shallow streaks of cloud and a vermilion disc shining through them.
        vec2 p = d.xz * (.027 / (h + .012));
        p.x += t * .00018;
        float n = cloud(p);
        float coverage = smoothstep(.39,.77,n);
        color += (.53 - coverage) * vec3(.137,.148,.16) * smoothstep(.035,.294,h);
        color += vec3(.072,.014,-.018) * exp(-5. * r);
        vec3 sun = mix(vec3(1.,.461,.199),vec3(.95,.194,.113),smoothstep(.14,.41,h));
        vec3 cloudTint = vec3(1.,.91,.809);
        float disk = 1. - smoothstep(.086,.09,r);
        if (theme == 1.) {
          color = mix(vec3(.344,.481,.609),vec3(.035,.058,.149),altitude);
          color += vec3(.43,.532,.553) * exp(-7.2*r);
          color += .11 * (coverage-.5);
          sun = vec3(.943,.984,1.) - .117 * cloud(d.xy * .279);
          cloudTint = vec3(.492,.638,.74);
          disk = 1. - smoothstep(.067,.069,r);
          vec2 grid = 96. * d.xz / (h + .036);
          float star = texture2D(field,(floor(grid)+.5)/256.).r;
          color += smoothstep(.982,.999,star) * (1.-smoothstep(0.,.12,length(fract(grid)-.5)))
            * (1.-coverage) * smoothstep(.194,.6,h);
        } else if (theme == 2.) {
          color = mix(vec3(1.,.768,.508),vec3(.586,.381,.441),altitude);
          color += vec3(.205,.196,.156) * exp(-4.2*r) + .155 * (.69-coverage);
          sun = vec3(1.,.991,.847);
          cloudTint = vec3(1.,.869,.676);
        }
        color = mix(color, sun, disk);
        color = mix(color, cloudTint, smoothstep(.63,.84,n) * .55);
        gl_FragColor = vec4(pow(max(color,vec3(0.)),vec3(2.2)), 1.);
        #include <colorspace_fragment>
      }`,
    })
  )
  sky.renderOrder = 10
  sky.frustumCulled = false
  group.add(sky)
}

// A range is a broken circular ridge. Its folds come closer to the player
// towards its foot, so walking across the clearing also changes the skyline.
function mountains(group, noise) {
  const mountains = new Batch()
  for (let layer = 0; layer < 3; layer++) {
    const mist = C([0xefdcc6, 0xeddac5, 0xc9c6b8][layer])
    const radius = [122, 84, 58][layer]
    const base = C([0xb3aa9d, 0x738489, 0x3a535f][layer])
    const detail = [768, 640, 512][layer]
    const rings = 4
    const first = mountains.p.length / 3
    for (let i = 0; i < detail; i++) {
      const a = (TAU * i) / detail
      const u = Math.sin(a),
        v = -Math.cos(a)
      const ridge = (freq) => noise(8 + u * freq, 21 + v * freq + 71.7 * layer) - 0.5
      // Leave an open valley behind the north gate.
      const valley = 0.227 * Math.exp(-5 * ((u - 0.125) ** 2 + (v + 1) ** 2))
      const slope =
        [0.345, 0.257, 0.168][layer] -
        valley * (1 - layer * 0.16) +
        0.154 * ridge(4) +
        0.089 * ridge(9) +
        0.04 * ridge(23) +
        0.015 * ridge(58)
      const height = Math.max(0.039, slope) * radius
      for (let j = 0; j < rings; j++) {
        const f = j / (rings - 1)
        const r = radius * (1 + 0.107 * ridge(8) - 0.25 * f)
        const y = j === rings - 1 ? -3 : height * (1 - f) * (1 + 0.025 * ridge(32))
        const shade = noise(11 + u * 7.25, v * 7.25 + f)
        const color = base.clone().multiplyScalar(0.868 + 0.235 * shade)
        color.lerp(mist, THREE.MathUtils.clamp(1 - (y * 3.94) / radius, 0, 1) * 0.964)
        mountains.vertex(V(u * r, y, v * r), color)
        if (j) {
          const left = first + i * rings + j
          const right = first + ((i + 1) % detail) * rings + j
          mountains.i.push(left, right, right - 1, left, right - 1, left - 1)
        }
      }
    }
  }
  mountains.finish(
    group,
    new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      vertexColors: true,
      fog: false,
    })
  )
}

function forest(group, noise, random) {
  const map = paintTexture(512, (ctx, size) => {
    ctx.fillStyle = 'white'
    // Japanese cedars with tiered, broken edges.
    for (let i = 0; i < 8; i++) {
      const x = (size * (i + 0.5)) / 8
      const h = random(220, 496)
      ctx.fillRect(x - 1.8, size - h, 3.6, h)
      for (let j = 0; j < h * 1.08; j++) {
        const y = random(0, 0.87)
        const dir = random() < 0.5 ? -1 : 1
        const w = Math.sqrt(y) * random(19, 46) * dir
        const top = size - h + y * h
        ctx.beginPath()
        ctx.moveTo(x, top)
        ctx.lineTo(x + w, top + random(3, 21))
        ctx.lineTo(x + 0.5 * w, top + 12)
        ctx.lineTo(x, top + 29)
        ctx.fill()
      }
    }
  })
  const forest = new Batch()
  for (let i = 0; i < 141; i++) {
    const a = i * 2.39996
    const r = random(38.4, 49)
    const x = Math.sin(a) * r,
      z = -Math.cos(a) * r
    if (z < -30 && Math.abs(x) < 9.91) continue
    const k = noise(x * 0.061, z * 0.061)
    const h = 3.8 + 9 * k * k + random(-0.83, 2.9)
    const color = C(0x1c3436).lerp(C(0x617372), 0.34 * k)
    forest.card(V(x, -0.1, z), random(8, 15), h, a, color, 0, 0, color.clone().multiplyScalar(0.37))
  }
  const conifers = new THREE.MeshBasicMaterial({
    map,
    side: THREE.DoubleSide,
    alphaTest: 0.29,
    vertexColors: true,
  })
  conifers.userData.sharp = true
  forest.finish(group, conifers)
}

export function horizon(group, clock, noise, random, theme) {
  makeSky(group, clock, random, theme)
  mountains(group, noise)
  forest(group, noise, random)
}
