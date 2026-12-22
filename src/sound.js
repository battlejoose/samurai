// A small synthesized sound bank. No media is loaded from the network.
let ctx, out, noise
const notes = [146.83, 196, 220, 293.66, 349.23, 392, 440, 587.33]
let phrase = 0,
  volume = 0.5
export function unlock() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume()
    return
  }
  if (!window.AudioContext) return
  ctx = new AudioContext()
  out = ctx.createGain()
  out.gain.value = volume
  out.connect(ctx.destination)
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  function wind() {
    if (!document.hidden && volume) {
      rustle(320 + Math.random() * 160, 2.8, 0.13, 0, 0.8)
      if (phrase % 5 === 0) {
        const n = notes[Math.floor(Math.random() * 5)]
        tone(n, n, 3, 0.046, 0, 0.34)
        tone(n * 2, n * 2.007, 2.4, 0.022, 0.2, 0.34)
        tone(n * 1.5, n * 1.5, 2.3, 0.021, 1, 0.41)
      }
      phrase++
    }
  }
  wind()
  setInterval(wind, 1900)
}
export function setVolume(v) {
  volume = v
  if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05)
}
function play(source, through, length, gain, delay, attack) {
  const t = ctx.currentTime + delay
  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, t)
  envelope.gain.linearRampToValueAtTime(gain, t + attack)
  envelope.gain.exponentialRampToValueAtTime(0.00001, t + length)
  through.connect(envelope).connect(out)
  source.start(t)
  source.stop(t + length)
}
function tone(hz, end, length, gain, delay = 0, attack = 0.003) {
  const o = ctx.createOscillator()
  o.frequency.setValueAtTime(hz, ctx.currentTime + delay)
  o.frequency.exponentialRampToValueAtTime(end, ctx.currentTime + delay + length)
  play(o, o, length, gain, delay, attack)
}
function rustle(hz, length, gain, delay = 0, attack = 0.02) {
  const n = ctx.createBufferSource()
  n.buffer = noise
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(hz, ctx.currentTime + delay)
  filter.frequency.exponentialRampToValueAtTime(hz * 0.35, ctx.currentTime + delay + length)
  n.connect(filter)
  play(n, filter, length, gain, delay, attack)
}
export function sound(type, p = 1) {
  if (!ctx || !volume || p < 0.02) return
  if (type === 'hover') {
    tone(440, 401, 0.18, 0.06)
    rustle(430, 0.15, 0.15)
  }
  if (type === 'select' || type === 'capture') {
    tone(154, 48, 0.68, 0.32)
    tone(587, 580, 1, 0.08)
    tone(880, 877, 1.3, 0.034, 0.04)
    rustle(900, 0.31, 0.13)
  }
  if (type === 'swing' || type === 'dash') {
    rustle(940, 0.37, 0.65 * p, 0, 0.079)
    rustle(305, 0.32, 0.83 * p, 0, 0.054)
  }
  if (type === 'foot') rustle(500, 0.16, 0.21 * p)
  if (type === 'parry' || type === 'clash') {
    const f = (type === 'parry' ? 855 : 655) + Math.random() * 62
    for (const m of [1, 1.49, 2.18, 3.14, 4.23, 5.6])
      tone(f * m, f * m * 0.993, 1.6 / m, (0.19 * p) / Math.sqrt(m))
    rustle(3800, 0.22, 0.75 * p, 0, 0.002)
    tone(288, 80, 0.14, 0.35 * p)
  }
  if (type === 'counter') {
    // A low pulse under the existing contact and a bright two-note ring.
    tone(148, 49, 0.27, 0.26 * p, 0.018, 0.006)
    tone(1175, 1171, 0.54, 0.105 * p, 0.04)
    tone(1760, 1756, 0.39, 0.072 * p, 0.079)
  }
  if (type === 'hit' || type === 'kill') {
    tone(157, 28, 0.46, 0.63 * p)
    rustle(340, 0.36, 0.85 * p)
    for (let i = 0; i < 9; i++)
      rustle(900 + Math.random() * 1400, 0.09, 0.4 * p, Math.random() * 0.145, 0.004)
    if (type === 'kill') {
      tone(96, 35, 1.3, 0.42 * p, 0.08)
      rustle(390, 0.95, 0.67 * p, 0.47)
    }
  }
}
