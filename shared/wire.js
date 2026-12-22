// Binary WebSocket messages are independent snapshots. The ordered JSON
// roster immediately preceding a membership change defines the slot numbers.
// Header: version, visible count. Records: 31 bytes, little endian. Optional
// trailing UTF-8 JSON carries events, sites and the viewer's own statistics.
const version = 1,
  header = 2,
  stride = 31,
  recovering = 0x80
const modes = ['idle', 'attack', 'guard', 'stagger', 'dead']
const finishes = ['', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'gut', 'body']
const encoder = new TextEncoder(),
  decoder = new TextDecoder()
const json = (value) => encoder.encode(JSON.stringify(value))
const mm = (value) => Math.round(value * 1000)

function writeFighter(f, index) {
  const bytes = new Uint8Array(stride)
  const view = new DataView(bytes.buffer)
  const x = mm(f.x),
    z = mm(f.z)
  bytes[0] = index
  bytes[1] = modes.indexOf(f.mode) | (finishes.indexOf(f.death) << 3) | (f.recovery ? recovering : 0)
  bytes[2] = Math.ceil(f.hp)
  bytes[3] = Math.round(f.stamina)
  view.setInt16(4, x, true)
  view.setInt16(6, z, true)
  // The simulation accumulates turns. Wrap only the presentation angle.
  view.setInt16(8, Math.round(Math.atan2(Math.sin(f.yaw), Math.cos(f.yaw)) * 10000), true)
  view.setInt16(10, mm(f.vx), true)
  view.setInt16(12, mm(f.vz), true)
  view.setUint16(14, mm(f.deadTime), true)
  // Blade endpoints can extend beyond the +/-32 m play area.
  view.setInt16(16, mm(f.hilt.x) - x, true)
  view.setInt16(18, mm(f.hilt.y), true)
  view.setInt16(20, mm(f.hilt.z) - z, true)
  view.setInt16(22, mm(f.tip.x) - x, true)
  view.setInt16(24, mm(f.tip.y), true)
  view.setInt16(26, mm(f.tip.z) - z, true)
  // Attack recovery and windup are mutually exclusive. Share their byte
  // so guarding during recovery requires no larger multiplayer snapshots.
  bytes[28] = f.recovery
    ? Math.max(1, Math.min(255, Math.round(f.recovery * 250)))
    : f.windup === 1
      ? 255
      : Math.min(254, Math.round(f.windup * 255))
  bytes[29] = Math.min(255, Math.round(f.stun * 250))
  bytes[30] = Math.min(255, mm(f.dashTime))
  return bytes
}

// Encode each fighter once per province. Filtering for a viewer must retain
// the original slot even when players between two visible slots are culled.
export function prepareSnapshot(fighters, events = [], sites) {
  if (fighters.length > 255) throw RangeError('Roster exceeds snapshot capacity')
  const records = fighters.map(writeFighter)
  const common = !sites && events.length ? json({ events }) : new Uint8Array()
  return (viewer, stats) => {
    const tail = sites ? json({ events, sites, stats }) : common
    const out = new Uint8Array(header + records.length * stride + tail.length)
    out[0] = version
    let offset = header
    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i]
      if (Math.abs(f.x - viewer.x) >= 27 || Math.abs(f.z - viewer.z) >= 27) continue
      out.set(records[i], offset)
      offset += stride
      out[1]++
    }
    out.set(tail, offset)
    return out.subarray(0, offset + tail.length)
  }
}

export function decodeSnapshot(data, roster) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  const count = bytes[1],
    end = header + count * stride
  if (bytes[0] !== version || bytes.length < header || bytes.length < end || count > roster.length) {
    throw Error('Invalid snapshot header')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fighters = new Array(count)
  for (let i = 0, o = header; i < count; i++, o += stride) {
    const id = roster[bytes[o]]?.id
    const mode = modes[bytes[o + 1] & 7],
      death = finishes[(bytes[o + 1] & ~recovering) >> 3]
    const blocked = bytes[o + 1] & recovering
    if (id === undefined || !mode || death === undefined) throw Error('Invalid fighter record')
    const x = view.getInt16(o + 4, true),
      z = view.getInt16(o + 6, true)
    fighters[i] = {
      id,
      x: x / 1000,
      z: z / 1000,
      yaw: view.getInt16(o + 8, true) / 10000,
      vx: view.getInt16(o + 10, true) / 1000,
      vz: view.getInt16(o + 12, true) / 1000,
      hp: bytes[o + 2],
      stamina: bytes[o + 3],
      mode,
      death,
      deadTime: view.getUint16(o + 14, true) / 1000,
      hilt: {
        x: (x + view.getInt16(o + 16, true)) / 1000,
        y: view.getInt16(o + 18, true) / 1000,
        z: (z + view.getInt16(o + 20, true)) / 1000,
      },
      tip: {
        x: (x + view.getInt16(o + 22, true)) / 1000,
        y: view.getInt16(o + 24, true) / 1000,
        z: (z + view.getInt16(o + 26, true)) / 1000,
      },
      windup: blocked ? 0 : bytes[o + 28] / 255,
      recovery: blocked ? bytes[o + 28] / 250 : 0,
      stun: bytes[o + 29] / 250,
      dashTime: bytes[o + 30] / 1000,
    }
  }
  const extra = bytes.length > end ? JSON.parse(decoder.decode(bytes.subarray(end))) : {}
  return { type: 'frame', fighters, events: extra.events || [], sites: extra.sites, stats: extra.stats }
}
