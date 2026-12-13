import * as THREE from 'three'

// A single repeatable wash used at different scales for granulation on solid
// surfaces and the slow banks of mist below the trees.
function makeWash(noise) {
  const size = 256,
    data = new Uint8Array(size * size)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const n = (f) => noise((i / size) * f, (j / size) * f, f)
      data[j * size + i] = 255 * (0.37 * n(4) + 0.21 * n(8) + 0.15 * n(16) + 0.12 * n(32) + 0.15 * n(128))
    }
  const map = new THREE.DataTexture(data, size, size, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const air = `
  #include <fog_fragment>
  vec3 ray = vPlace - cameraPosition;
  float r = max(.01,length(ray));
  vec3 eye = ray / r;
  float sun = max(0., dot(eye, normalize(vec3(.185,.25,-1.))));
  float height = vPlace.y;
  float d = smoothstep(6., 39., r);
  float breeze = texture2D(wash, vPlace.xz*.026 + vec2(-.006*timeOfDay, .03*height)).r;
  float haze = d * (1.-smoothstep(-.5, 4.9, height + 4.*(breeze-.5)));
  vec3 tint = mix(vec3(.59,.714,.773),vec3(1.,.849,.674), pow(sun,5.));
  vec3 ink = gl_FragColor.rgb;
  // Keep the foreground silhouettes cool against the warm valley.
  ink = ink * vec3(.97,.994,1.035) + vec3(-.022,.002,.024);
  float shafts = smoothstep(.33,.68,breeze);
  float backlight = (.115 + d * .28) * smoothstep(2.,10.,r);
  vec3 rays = vec3(1.,.739,.429);
  if (theme == 1.) {
    tint = mix(vec3(.182,.318,.436),vec3(.403,.545,.698),pow(sun,4.));
    rays = vec3(.387,.546,.67);
    #ifdef LAMBERT
      ink *= vec3(.679,.713,.844);
    #else
      ink = ink * vec3(.576,.606,.669) + vec3(.008,.055,.108);
    #endif
  } else if (theme == 2.) {
    tint = mix(vec3(.798,.561,.394),vec3(1.,.829,.54),pow(sun,4.));
    rays = vec3(1.,.859,.576);
    ink = ink * vec3(1.113,.969,.851) + vec3(.026,.017,.042);
    backlight *= 1.34;
  }
  ink = mix(ink, tint, haze*.58 + d*.063);
  ink += rays * pow(sun,29.) * backlight * (.54+shafts*.46);
  gl_FragColor.rgb = ink;
`

const grain = `
  #include <color_fragment>
  vec2 st = vPlace.xz * vec2(.27,.213) + vPlace.y * vec2(.014,.155);
  float coarse = texture2D(wash, st).r;
  float fine = texture2D(wash, st*4.5).r;
  diffuseColor.rgb *= .49 + coarse * .568 + fine * .44;
`

export function atmosphere(parent, clock, noise, antialias, theme) {
  const wash = makeWash(noise)
  const surfaces = new Set()
  parent.traverse(({ material }) => {
    if (material && !material.isShaderMaterial && !material.transparent && !material.userData.luminous) {
      surfaces.add(material)
    }
  })
  for (const surface of surfaces) {
    if (surface.alphaTest && antialias && !surface.userData.sharp) surface.alphaToCoverage = true
    const compile = surface.onBeforeCompile
    const key = surface.customProgramCacheKey()
    surface.customProgramCacheKey = () => 'valley-' + key
    surface.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      shader.uniforms.wash = { value: wash }
      shader.uniforms.timeOfDay = clock
      shader.uniforms.theme = theme
      shader.vertexShader =
        'varying vec3 vPlace;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvPlace = transformed;'
        )
      // Far ridges already have their own baked haze.
      const shading = surface.fog
        ? air
        : `
        vec2 coord = vec2(vPlace.x+.55*vPlace.z, vPlace.y);
        float paper = texture2D(wash, coord*vec2(.021,.103)).r;
        float streak = texture2D(wash, coord*.257).r;
        gl_FragColor.rgb *= .936 + .105*paper + .026*streak;
        if (theme == 1.) {
          gl_FragColor.rgb = gl_FragColor.rgb * vec3(.37,.464,.583) + vec3(.006,.093,.134);
        } else if (theme == 2.) {
          gl_FragColor.rgb = gl_FragColor.rgb * vec3(1.19,.91,.756) + vec3(.021,.018,.036);
        }`
      shader.fragmentShader =
        'uniform sampler2D wash;\nuniform float timeOfDay,theme;\nvarying vec3 vPlace;\n' +
        shader.fragmentShader.replace('#include <fog_fragment>', shading)
      if (surface.isMeshLambertMaterial && !surface.map) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', grain)
      }
    }
  }
  return wash
}
