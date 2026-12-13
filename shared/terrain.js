// All positions are in metres in the x,z plane. These are the solid parts
// of the scenery only. Both the simulation and the renderer import this file.
export const gates = [
  { x: 0, z: -14, yaw: 0, scale: 1 },
  { x: -23, z: 5, yaw: Math.PI * 0.55, scale: 0.8 },
]

export const maples = [
  { x: -8.3, z: -6.5, size: 1.13, yaw: -0.35 },
  { x: 8.9, z: -6.1, size: 1.23, yaw: Math.PI },
  { x: -18.6, z: -17, size: 1.3, yaw: 1.1 },
  { x: 14.5, z: -22, size: 0.95, yaw: -0.9 },
  { x: 24.6, z: -8.3, size: 1.15, yaw: 0.2 },
  { x: -13.7, z: 10.5, size: 0.94, yaw: -2.1 },
  { x: -19.8, z: 18.1, size: 1.23, yaw: 1.6 },
  { x: 1.2, z: 21.5, size: 1.54, yaw: 0.6 },
  { x: 15.3, z: 13, size: 0.92, yaw: 2.9 },
]

export const lanterns = [
  [-4.25, -10.9],
  [4.25, -10.9],
  [-3.18, -20],
  [3.18, -20],
  [-20, 1],
  [-18.8, 7.5],
  [-7.2, 20.7],
  [8.5, 21.5],
  [21, -2.8],
  [21, 7.4],
]

export const stones = [
  [-10.6, -7.6, 1.1],
  [11.1, -5.6, 0.94],
  [-11.5, -20, 1.46],
  [-9.5, -21.5, 0.84],
  [10.2, -19.1, 1.42],
  [18.4, 12.5, 1.26],
  [21.5, -11.6, 1.52],
  [6.4, 14.3, 0.79],
  [-1.4, 22.6, 1.26],
  [-11.7, 9.8, 0.81],
  [-24.8, -5.1, 1.61],
]

export const obstacles = [
  ...gates.flatMap(({ x, z, yaw, scale }) =>
    [-2.48, 2.48].map((offset) => ({
      x: x + Math.cos(yaw) * scale * offset,
      z: z - Math.sin(yaw) * scale * offset,
      r: 0.31 * scale,
    }))
  ),
  ...maples.map(({ x, z, size }) => ({ x, z, r: 0.52 * size })),
  ...lanterns.map(([x, z]) => ({ x, z, r: 0.34 })),
  ...stones.map(([x, z, r]) => ({ x, z, r: 0.89 * r })),
]
