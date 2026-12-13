import * as T from 'three'
import { shrines, distance, CAPTURE_RADIUS } from '../shared/realm.js'

// Vertical cloth banners show ownership even with the HUD out of sight.
function weave(dye) {
  const sheet = document.createElement('canvas')
  sheet.width = 128
  sheet.height = 448
  const c = sheet.getContext('2d')
  c.fillStyle = dye
  c.fillRect(0, 0, 128, 448)
  c.globalCompositeOperation = 'destination-out'
  c.strokeStyle = c.fillStyle = '#ffffff'
  c.lineWidth = 5
  c.strokeRect(10, 10, 108, 428)
  c.beginPath()
  c.arc(64, 105, 39, 0, Math.PI * 2)
  c.stroke()
  for (let i = 0; i < 3; i++) {
    c.save()
    c.translate(64, 105)
    c.rotate((i * Math.PI * 2) / 3)
    c.beginPath()
    c.moveTo(0, -4)
    c.bezierCurveTo(-28, -34, 28, -34, 0, -4)
    c.fill()
    c.restore()
  }
  c.fillRect(62, 166, 4, 203)
  for (let i = 0; i < 3; i++) c.fillRect(22, 389 + i * 9, 84, 4)
  c.globalCompositeOperation = 'destination-over'
  c.fillStyle = '#ffdd9c'
  c.fillRect(0, 0, 128, 448)
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  return map
}
export function standards(scene) {
  const group = new T.Group()
  scene.add(group)
  const post = new T.MeshLambertMaterial({ color: 0x402d21 })
  const wood = new T.CylinderGeometry(0.032, 0.047, 3.4, 8)
  const cross = new T.CylinderGeometry(0.024, 0.03, 0.91, 8)
  const hem = new T.RingGeometry(CAPTURE_RADIUS - 0.055, CAPTURE_RADIUS, 100)
  const flags = shrines.map(({ x, z }, i) => {
    const ring = new T.Mesh(
      hem,
      new T.MeshBasicMaterial({ color: 0xffe3a4, transparent: true, depthWrite: false })
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.set(x, 0.022, z)
    const mast = new T.Group()
    mast.rotation.y = [0, Math.PI / 2, -Math.PI / 2][i]
    mast.position.set(x, 0, z)
    mast.translateX(i === 0 ? 3.5 : -3.65)
    const pole = new T.Mesh(wood, post)
    pole.position.y = 1.7
    const rod = new T.Mesh(cross, post)
    rod.position.set(-0.29, 3.22, 0)
    rod.rotation.z = Math.PI / 2
    const cloth = new T.Mesh(
      new T.PlaneGeometry(0.63, 2.2, 8, 20),
      new T.MeshLambertMaterial({ map: weave('#403e3b'), side: T.DoubleSide })
    )
    cloth.userData.tint = '#403e3b'
    cloth.position.set(-0.369, 2.09, 0)
    const positions = cloth.geometry.attributes.position
    const original = positions.clone()
    mast.add(pole, rod, cloth)
    group.add(mast, ring)
    return { cloth, ring, positions, original }
  })
  return {
    update(time, sites, me) {
      for (const [i, site] of sites.entries()) {
        const { cloth, ring, positions, original } = flags[i]
        const d = distance(site, me)
        ring.visible = d < 8
        ring.material.opacity =
          Math.min(0.55, Math.max(0, (8 - d) * 0.15)) * (0.78 + 0.22 * Math.sin(time * 4))
        ring.material.color.set(site.challenger ? '#ffcb65' : '#fff4d0')
        const tint = site.color || '#403e3b'
        if (cloth.userData.tint !== tint) {
          cloth.material.map.dispose()
          cloth.material.map = weave(tint)
          cloth.userData.tint = tint
        }
        for (let j = 0; j < positions.count; j++) {
          const a = original.getX(j),
            b = original.getY(j)
          const v = 0.5 - b / 2.2,
            w = 0.5 - a / 0.63
          const fold = Math.sin(7 * a + 4 * b + time * 3 + i)
          positions.setXYZ(
            j,
            a - 0.055 * v * w,
            b + 0.06 * fold * v * w,
            0.19 * fold * v * w + 0.04 * Math.sin(time * 5 + 10 * b) * v
          )
        }
        positions.needsUpdate = true
        cloth.geometry.computeVertexNormals()
      }
    },
    dispose() {
      scene.remove(group)
      for (const { cloth, ring } of flags) {
        cloth.geometry.dispose()
        cloth.material.dispose()
        cloth.material.map.dispose()
        ring.material.dispose()
      }
      post.dispose()
      wood.dispose()
      cross.dispose()
      hem.dispose()
    },
  }
}
