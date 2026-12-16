import { MathUtils, Vector2, Vector3 } from 'three'

// Measure how much of the horizontal acceleration lies on one axis.
// Opposite impulses reinforce the same axis, regardless of the line's angle.
function strokeAxis(history, axis) {
  let xx=0, xy=0, yy=0
  for (const {v} of history) {
    xx += v.x*v.x
    xy += v.x*v.y
    yy += v.y*v.y
  }
  const theta = .5*Math.atan2(2*xy,xx-yy)
  axis.set(Math.cos(theta),Math.sin(theta))
  let lo=0, hi=0
  for (const {v} of history) {
    const a = axis.dot(v)
    lo = Math.min(lo,a)
    hi = Math.max(hi,a)
  }
  return {reversed:lo<-.18 && hi>.18, alignment:Math.hypot(xx-yy,2*xy)/(xx+yy || 1)}
}

// Coordinates are relative to the horizontal heading at calibration.
// The fixed dispenser moves opposite to the hand in cone coordinates.
export function createGestureTracker({ frameFiltered = false } = {}) {
  const right = new Vector3(), toward = new Vector3(), up = new Vector3(0,0,1)
  const bias = new Vector2(), filtered = new Vector2(), velocity = new Vector2()
  const offset = new Vector2(), display = new Vector2(), history = []
  const anchor = new Vector3()
  let calibrated = false, resting = true
  let direction = 0, lastTurn, radius, omega, turnStart, peak = 0
  let start, last, raw, count, quiet = 0, moving = 0, pitch, yaw, turning = false
  const axis = new Vector2(), line = new Vector2(), origin = new Vector2(), goal = new Vector2()
  let straight = false
  let slowPitch, adjustingView
  function track(event, time, pose, preview = false) {
    const valid = a => [a?.x,a?.y,a?.z].every(Number.isFinite)
    const fallback = !valid(event.acceleration)
    const a = fallback ? event.accelerationIncludingGravity : event.acceleration
    if (!pose || !valid(a)) return null
    track.circling = false
    track.mode = '校准'
    const normal = new Vector3(0,0,1).applyQuaternion(pose)
    const tilt = Math.asin(MathUtils.clamp(normal.z,-1,1))
    if (raw !== fallback || time-last > 450) {
      calibrated = false
      track.holdUntil = 0
      anchor.copy(normal)
      start = last = time
      resting = true
      raw = fallback
      pitch = tilt
      yaw = count = quiet = moving = peak = 0
      straight = turning = false
      history.length = 0
      for (const v of [bias,filtered,velocity,offset,display]) v.set(0,0)
    }
    const dt = MathUtils.clamp((time-last)/1000,.001,.12)
    last = time
    const world = new Vector3(a.x,a.y,a.z).applyQuaternion(pose)
    if (!calibrated) {
      // Restart the window while the phone is being picked up or tilted.
      if (Math.abs(normal.z)>.94 || normal.distanceTo(anchor)>.045 ||
          Math.hypot(world.x,world.y)>(raw ? .55 : .38)) {
        count = 0
        start = time
        anchor.copy(normal)
        return null
      }
      toward.copy(anchor).setZ(0).normalize()
      right.crossVectors(up,toward).normalize()
      bias.lerp(new Vector2(world.dot(right),world.dot(toward)),1/++count)
      if (time-start<550 || count<6) return null
      // A sustained horizontal force also invalidates a zero reference.
      if (bias.length() > (raw ? .24 : .135)) {
        count = 0
        start = time
        anchor.copy(normal)
        return null
      }
      calibrated = true
      adjustingView = false
      pitch = slowPitch = tilt
    }
    const input = new Vector2(world.dot(right),world.dot(toward))
    if (Math.abs(normal.z)<.97) yaw = Math.atan2(normal.dot(right),normal.dot(toward))
    const rate = Math.abs(tilt-pitch)/dt
    pitch = tilt
    // Slow changes of viewing angle can stay below the instantaneous
    // wrist-rate threshold for the entire preview.
    slowPitch += (tilt-slowPitch)*(1-Math.exp(-dt/.22))
    adjustingView = preview && Math.abs(tilt-slowPitch)>(adjustingView ? .009 : .026)
    input.sub(bias).clampLength(0,6)
    // Reject wrist motion during observation, including the braking pulse.
    if (adjustingView || rate > (turning ? 1.25 : .65) || Math.abs(yaw) > .55) {
      if (Math.abs(yaw) > .55) offset.set(0,0)
      track.holdUntil = time+130
    }
    const hold = time < track.holdUntil
    if (hold) input.set(0,0)
    filtered.lerp(input,1-Math.exp(-dt/.045))
    const strength = filtered.length()
    const noise = raw ? .16 : .075
    // Starting a move requires a stronger signal than continuing one.
    // Correct small residual bias only at rest, never pull the position home.
    const threshold = resting ? (raw ? .25 : .14) : noise
    quiet = strength < threshold ? quiet+dt : 0
    resting = hold || (resting ? strength < threshold : quiet > (turning ? .15 : .09))
    if (resting) {
      if (!hold && quiet > .2 && input.length() < threshold) {
        const correction = 1-Math.exp(-dt/.85)
        bias.addScaledVector(input,correction)
        filtered.multiplyScalar(1-correction)
      }
      velocity.set(0,0)
      if (hold) filtered.set(0,0)
      history.length = 0
      moving = peak = 0
      straight = turning = false
      track.mode = hold ? '观察' : '静止'
    } else {
      if (!moving && !turning && !straight) origin.copy(offset)
      moving += dt
      // Detect sustained rotation, excluding straight-line reversals.
      if (strength >= noise && (!history.length || time-history.at(-1).time>=45)) history.push({time,v:filtered.clone()})
      while (history.length && time-history[0].time>520) history.shift()
      let angle = 0, total = 0
      for (let i=1;i<history.length;i++) {
        const u = history[i-1].v, v = history[i].v
        const delta = Math.atan2(u.cross(v),u.dot(v))
        if (Math.abs(delta)>1.7) { angle = total = 0; continue }
        angle += delta
        total += Math.abs(delta)
      }
      const span = history.length ? (time-history[0].time)/1000 : 0
      // Enter on consistent rotation. A short hesitation or noisy arc
      // should not switch the estimator back to double integration.
      const consistent = span>.18 && Math.abs(angle)>.72 &&
        Math.abs(angle)>.62*total && total<span*12
      const {alignment,reversed} = strokeAxis(history,axis)
      if (straight && alignment<.68) {
        straight = false
        moving = peak = 0
        origin.copy(offset)
      }
      // A single braking impulse also changes sign. Wait for actual
      // reverse travel before leaving the ordinary translation integrator.
      const reversal = span>.28 && reversed && alignment>.88
      if (!straight && reversal && moving>.4 &&
          strength>.18 && velocity.dot(filtered)>.002) {
        straight = true
        line.copy(axis)
      }
      const enteringArc = consistent && !reversal && (turning || alignment<.94)
      const continuingArc = turning && span>.15 && direction*angle>.48
      if (straight) turning = false
      else if (enteringArc || continuingArc) {
        if (!turning) {
          turnStart = time
          radius = .58
          omega = 4
        }
        turning = true
        direction = Math.sign(angle)
        lastTurn = time
        const measured = MathUtils.clamp(Math.abs(angle)/span,2.6,8)
        omega += (measured-omega)*(1-Math.exp(-dt/.32))
      }
      if (turning && time-lastTurn>440) turning = false
      if (straight) {
        // During repeated sweeps acceleration points back towards the
        // centre. Follow the projected component without rotating it.
        if (axis.dot(line)<0) axis.negate()
        line.lerp(axis,1-Math.exp(-dt/.65)).normalize()
        const along = 1.65*Math.tanh(filtered.dot(line)*.32)
        goal.copy(origin).addScaledVector(line,along).clampLength(0,1.65)
        offset.lerp(goal,1-Math.exp(-dt/.085))
        velocity.set(0,0)
      } else if (turning) {
        moving = peak = 0
        // Follow direction promptly, but smooth radius separately. Compress
        // the effect of speed errors without forcing a fixed circle.
        const estimate = .62*Math.sqrt(strength/.32)*4/omega
        const desired = Math.min(1.65,estimate-.36*Math.max(0,estimate-.72))
        radius += MathUtils.clamp((desired-radius)*(1-Math.exp(-dt/.12)),-2*dt,2*dt)
        const circle = filtered.clone().setLength(radius)
        // The first reliable heading can be far from the integrated
        // position. Ease into it without slowing established circles.
        const gain = 1-Math.exp(-dt/(frameFiltered ? .022 : .065))
        const speed = 2.6 + 5*MathUtils.smoothstep(time-turnStart,0,180)
        offset.lerp(circle,Math.min(gain,speed*dt/Math.max(.001,offset.distanceTo(circle))))
        velocity.set(0,0)
      } else if (moving < 1.1) {
        velocity.addScaledVector(filtered,dt).clampLength(0,.8)
        // Until the arc is recognizable, avoid amplifying a gentle
        // launch into a fast translation. Sustained moves can still miss.
        peak = Math.max(peak,strength)
        // A long weak pulse is a poor velocity estimate. Discard the
        // accumulated momentum gradually so the next bend can steer.
        const weak = 1-MathUtils.smoothstep(peak,.32,.5)
        velocity.multiplyScalar(Math.exp(-dt*12*weak*MathUtils.smoothstep(moving,.18,.4)))
        const speed = 1.7 + 4.3*MathUtils.smoothstep(peak,.65,1.45)
        const scale = Math.min(28,speed/Math.max(.001,velocity.length()))
        offset.addScaledVector(velocity,-scale*dt).clampLength(0,1.65)
      } else velocity.set(0,0)
      // Leaving the rim changes catchability, not the gesture itself.
      track.circling = turning
      track.mode = offset.length()>1.1 ? '移出筒口' : turning ? '画圈' : '平移'
    }
    if (frameFiltered) return offset
    return display.lerp(offset,1-Math.exp(-dt/.04))
  }
  return track
}

// Use one display filter, driven by the render clock even when sensor
// events arrive in batches. Return true while another frame is needed.
export function advanceGesture(display, goal, dt, smoothing = 32) {
  const distance = goal.distanceTo(display)
  if (distance < .002) {
    display.copy(goal)
    return false
  }
  dt = MathUtils.clamp(dt,0,32)
  display.lerp(goal, Math.min(1-Math.exp(-dt/smoothing), .006*dt/distance))
  return true
}

// Follow the measured phase rather than normalizing each noisy acceleration
// vector independently. A brief reversal changes speed before it changes sign.
export function createOrbitFilter() {
  const result = new Vector2()
  let phase, speed, radius, divergent, opposing, direction
  return function follow(point, ms, circling) {
    const length = point.length()
    if (!circling || ms > 120 || length < .08) {
      phase = undefined
      return point
    }
    const dt = MathUtils.clamp(ms/1000,.001,.05)
    const measured = point.angle()
    if (phase === undefined) {
      phase = measured
      direction = opposing = divergent = 0
      speed = 0
      radius = length
    }
    const delta = measured - (phase + speed*dt)
    const error = Math.atan2(Math.sin(delta),Math.cos(delta))
    // Reacquire a deliberate change of direction instead of coasting
    // through another turn when the measured phase diverges.
    divergent = Math.abs(error)>1.2 ? divergent+dt : 0
    const changing = divergent>.1
    if (changing) speed *= Math.exp(-dt/.03)
    const gain = 1-Math.exp(-dt/(changing ? .035 : .055))
    // Once the direction is established, pause rather than following a
    // brief backtrack. Sustained reverse travel releases the direction.
    if (!direction && Math.abs(speed)>1.25) direction = Math.sign(speed)
    opposing = direction*error<-.12 ? opposing+dt : 0
    if (opposing>.19 || changing) direction = 0
    const limit = divergent>0 && divergent<.035 && speed*error<0 ? .16 : .48
    const correction = MathUtils.clamp(error,-limit,limit)
    const step = speed*dt + gain*correction
    if (direction*step<0) speed *= Math.exp(-dt/.045)
    else {
      phase += step
      speed = MathUtils.clamp(speed + gain*correction/.12,-7,7)
    }
    radius += (length-radius)*(1-Math.exp(-dt/.032))
    return result.set(Math.cos(phase)*radius,Math.sin(phase)*radius)
  }
}
