import { Vector2 } from 'three'

// During a level circle the acceleration points inward, toward the fixed
// dispenser. Use that direction directly instead of integrating sensor drift.
export function createTracker({ freeform = false } = {}) {
  const bias = new Vector2()
  const point = new Vector2()
  const smooth = new Vector2()
  const previous = new Vector2()
  const older = new Vector2()
  const median = (a,b,c) => Math.max(Math.min(a,b), Math.min(Math.max(a,b),c))
  // Only amplify small inputs when their direction turns consistently.
  const turns = []
  let assist = 0
  let active = false
  let start, last, count = 0, raw
  return function track(event, time) {
    const valid = a => Number.isFinite(a?.x) && Number.isFinite(a?.z)
    const fallback = !valid(event.acceleration)
    const a = fallback ? event.accelerationIncludingGravity : event.acceleration
    if (!valid(a)) return null
    if (raw !== fallback || time - last > 600) {
      raw = fallback
      start = time
      count = 0
      point.set(0, 0)
      smooth.set(0, 0)
      active = false
      turns.length = 0
      assist = 0
      previous.set(a.x, a.z)
      older.copy(previous)
    }
    const dt = Math.min(100, time - last)
    last = time
    // Reject single-sample impulses before estimating the resting offset.
    const input = new Vector2(median(a.x, previous.x, older.x), median(a.z, previous.y, older.y))
    older.copy(previous)
    previous.set(a.x, a.z)
    if (time - start < 650 || count < 5) {
      bias.lerp(input, 1 / ++count)
      return null
    }
    bias.lerp(input, 1 - Math.exp(-dt / (raw ? 850 : 2200)))
    input.sub(bias).clampLength(0, 5)
    smooth.lerp(input, 1 - Math.exp(-dt / 65))

    // Separate start/stop thresholds prevent chattering around rest.
    const noise = raw ? .32 : .22
    const strength = smooth.length()
    active = strength > noise * (active ? 1 : 1.75)
    const base = active ? .80 * Math.tanh((strength - noise) / 1.35) : 0
    const floor = raw ? .2 : .125
    if (strength < floor) turns.length = 0
    else {
      turns.push({time, vector: smooth.clone()})
      while (time - turns[0].time > 340) turns.shift()
    }
    let net = 0, total = 0
    for (let i = 1; i < turns.length; i++) {
      const u = turns[i-1].vector, v = turns[i].vector
      const angle = Math.atan2(u.cross(v), u.dot(v))
      net += angle
      total += Math.abs(angle)
    }
    const duration = turns.length ? time - turns[0].time : 0
    const circling = duration >= 160 && Math.abs(net) > .68 &&
      Math.abs(net) > total * .65 && total < duration * .014
    const gain = 1 - Math.exp(-dt / (circling ? 85 : 180))
    assist += ((circling ? 1 : 0) - assist) * gain
    if (freeform) {
      // Boost only weak, sustained turns. Preserve the measured direction,
      // unequal radii and the full range of stronger throws past the lip.
      const lower = raw ? .27 : .17
      if (strength > lower || (strength > floor && assist > .25)) {
        const boost = .34*assist*Math.max(0,1-strength/1.7)
        const extent = Math.min(1.64, .82*Math.sqrt(strength-lower*.7)+boost)
        input.copy(smooth).setLength(extent)
        point.lerp(input, 1 - Math.exp(-dt / 60))
      }
      return point
    }
    // Keep the angle sensor-driven. Support the radius through weaker parts
    // of an ellipse, tapering off when the hand comes to rest.
    const supported = (.64 + .08 * Math.tanh(strength)) * Math.min(1, strength / floor)
    const radius = base + assist * (supported - base)
    input.copy(smooth).setLength(radius)
    point.lerp(input, 1 - Math.exp(-dt / 60))
    if (!active && assist < .01 && point.lengthSq() < .00001) point.set(0, 0)
    return point
  }
}
