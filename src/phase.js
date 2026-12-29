import { MathUtils, Vector2 } from 'three'

const blend = (dt,tau) => 1-Math.exp(-dt/tau)

// Track a sustained turn in polar coordinates. A short, noisy chord can
// cross the centre even when the neighbouring samples clearly trace an arc.
// Estimate angular speed from recent signed travel, limiting the vote of
// any single sample. Radius is measured independently, never prescribed.
function createTurnFilter(smoothTurns,directTurn) {
  const previous = new Vector2(), result = new Vector2()
  const lastAccel = new Vector2()
  let brake, recovery, retreat
  let speed, arc, phase, radius, direction, opposing, turning
  function reset() {
    lastAccel.set(0,0)
    brake = recovery = retreat = 0
    previous.set(0,0)
    arc = speed = 0
    turning = false
  }
  function update(point,dt,confidence,accel) {
    // A braking impulse in a turn can sweep the acceleration vector
    // ahead of the actual hand. Track that vector separately from the
    // integrated stroke, which may still be winding in the old direction.
    if (accel) {
      const sweep = Math.atan2(lastAccel.cross(accel),lastAccel.dot(accel))
      const rising = accel.lengthSq()>lastAccel.lengthSq()
      const valid = confidence>.15 && lastAccel.length()>.22 && accel.length()>.22
      lastAccel.copy(accel)
      if (!turning || !valid) brake = recovery = retreat = 0
      else if (recovery>0) {
        recovery -= dt
        if (direction*sweep>0) phase += direction*Math.min(direction*sweep,6.5*dt)
        previous.copy(point)
        return result.set(Math.cos(phase)*radius,Math.sin(phase)*radius)
      } else if (brake>0 || (rising && direction*sweep>dt*Math.max(6,1.6*Math.abs(speed)))) {
        if (!brake) retreat = 0
        brake += dt
        retreat = Math.max(0,retreat-direction*sweep)
        // Require a sustained reverse sweep (~23 degrees) before flipping.
        // Time out on ordinary speed changes without forcing a reversal.
        if (retreat>.40) {
          direction = -direction
          speed = direction*Math.abs(speed)
          recovery = .34
          opposing = brake = 0
        } else if (brake>.62) brake = 0
        else phase += speed*dt*Math.max(0,1-brake/.16)
        previous.copy(point)
        return result.set(Math.cos(phase)*radius,Math.sin(phase)*radius)
      }
    }
    const length = point.length()
    const change = Math.atan2(previous.cross(point),previous.dot(point))
    // A straight pass across the origin can flip the angle by pi. Require
    // about 3/8 of a turn away from the centre before trusting a direction.
    const reliable = length>.16 && previous.length()>.16
    const rate = reliable ? MathUtils.clamp(change/dt,-10,10) : 0
    speed += (rate-speed)*blend(dt,.34)
    arc = reliable ? MathUtils.clamp(arc+rate*dt,-3,3) : 0
    previous.copy(point)
    // Brief dips in two-axis energy are common mid-circle. Once engaged,
    // keep filtering through those dips, but let a sustained line take over.
    const entering = confidence>.38 && Math.abs(speed)>1.85 && Math.abs(arc)>2.35
    if (turning ? confidence<.075 : !entering) {
      turning = false
      return point
    }
    if (!turning) {
      turning = true
      direction = Math.sign(speed)
      opposing = 0
      phase = point.angle()
      radius = length
    } else if (directTurn) {
      // Keep the radius response, but let the current estimate set the angle.
      phase = point.angle()
      radius += (length-radius)*blend(dt,.09)
    } else {
      const predicted = phase+speed*dt
      const delta = point.angle()-predicted
      const error = Math.atan2(Math.sin(delta),Math.cos(delta))
      opposing = Math.max(0,opposing-direction*rate*dt)
      // A short reverse impulse may slow the turn to a stop. Release
      // when the disagreement persists; never advance on a timer alone.
      if (smoothTurns) {
        // Change winding in place. Snapping to the raw point here skips
        // the intervening arc and makes the display sprint across the cup.
        if ((opposing>.65 && direction*error<-.65) || direction*speed < -1.5) {
          direction = -direction
          opposing = 0
          speed = direction*Math.max(0,direction*rate)*.15
        }
      } else if (opposing>.9 || (opposing>.4 && direction*error < -1) || direction*speed < -1.5) {
        reset()
        return point
      }
      const step = speed*dt+MathUtils.clamp(error,-1,1)*blend(dt,.12)
      if (direction*step>=0) phase += step
      radius += (length-radius)*blend(dt,.09)
    }
    return result.set(Math.cos(phase)*radius,Math.sin(phase)*radius)
  }
  return {reset,update,get turning(){return turning},get rate(){return Math.abs(speed)}}
}

// For uniform circular motion a = -ω² p, so the relative landing (-p) points
// along acceleration. Apply the same filters to X and Z. No prescribed
// circle, frequency, winding direction or future sample is needed.
export function createPhaseResponse(steady=false,natural=false,smoothTurns=false,lightStart=false,sizeControl=false,brakeAssist=false,directTurn=false) {
  const turn = steady ? createTurnFilter(smoothTurns,directTurn) : null
  const baseline = new Vector2(), smooth = new Vector2(), output = new Vector2()
  const goal = new Vector2(), arcPoint = new Vector2()
  let variation, sustained, turnAge, radiusScale
  let xx, zz, xz, weight, recentOrbit, orbitTime
  let quiet, armed, direction, velocity, age, held, mix, braking, tracking
  function reset() {
    turn?.reset()
    baseline.set(0,0)
    smooth.set(0,0)
    output.set(0,0)
    arcPoint.set(0,0)
    sustained = variation = turnAge = 0
    radiusScale = 1
    xx = zz = xz = weight = recentOrbit = orbitTime = 0
    quiet = direction = velocity = age = held = mix = 0
    armed = braking = tracking = false
  }
  reset()

  // If heading never changes, the old reach filter cannot see the brake.
  // Integrate a single isolated impulse for at most 1.5 s. Stop at zero
  // velocity and retain that relative displacement across the next rest.
  function translation(dt,reach) {
    const strength = smooth.length()
    quiet = strength < .115 ? quiet+dt : 0
    if (quiet > .20) {
      armed = true
      direction = 0
    }
    if (armed && strength > .22) {
      armed = false
      if (Math.abs(smooth.x)>3*Math.abs(smooth.y)) {
        if (!tracking) held = 0
        tracking = true
        direction = Math.sign(smooth.x)
        age = velocity = 0
        braking = false
      }
    }
    if (direction) {
      const a = direction*smooth.x
      age += dt
      if (a < -.12) braking = true
      if (age > 1.5 || (braking && a>.18)) direction = 0
      else {
        velocity = Math.max(0,velocity+a*dt)
        held = MathUtils.clamp(held-direction*velocity*dt*6,-1.55,1.55)
      }
    }
    if (reach>.05 || Math.abs(smooth.y)>.18 || (!direction && !armed)) {
      direction = 0
      armed = tracking = false
    }
    // Keep even a zero displacement on return. Otherwise the residual
    // braking motion of the short integrator would pull it off centre.
    mix += ((tracking ? 1 : 0)-mix)*blend(dt,tracking ? .055 : .08)
    if (!tracking && mix<.01) held = mix = 0
  }

  function update(accel,stroke,dt,reach,active) {
    // Only blend in on sustained motion spanning two axes. A single
    // diagonal or a braking pulse also has energy on X and Z, but its
    // second moment matrix is nearly rank one.
    smooth.lerp(accel,blend(dt,.055))
    if (natural) {
      arcPoint.lerp(stroke,blend(dt,.16))
      variation = Math.max(variation*Math.exp(-dt/.5),Math.abs(accel.length()-smooth.length()))
    }
    translation(dt,reach)
    baseline.lerp(smooth,blend(dt,.45))
    const k = blend(dt,.25)
    const {x,y:z} = smooth
    xx += (x*x-xx)*k
    zz += (z*z-zz)*k
    xz += (x*z-xz)*k
    const energy = xx+zz
    const spread = 4*(xx*zz-xz*xz)/(energy*energy+.0001)
    const strength = MathUtils.smoothstep(energy,.025,.065)
    // Let a pause drain the old path before the next stroke.
    if (natural) sustained += (strength-sustained)*blend(dt,.20)
    const target = (1-reach)*MathUtils.smoothstep(spread,.30,.60)*strength
    // The first push is mostly tangential. Wait for sustained two-axis
    // movement before relying on acceleration for the landing direction.
    // Keep this progress across stops, button presses and reversals.
    orbitTime += dt*MathUtils.smoothstep(weight,.12,.60)*strength
    const handoff = MathUtils.smoothstep(orbitTime,0,.65)
    const startup = 1-MathUtils.smoothstep(orbitTime,1,2.1)
    // Avoid switching back to the stroke estimate on every brief dip
    // in spread, but release normally when motion actually stops.
    const responseTime = target<weight ? .095+.225*startup*strength+(natural ? .155*strength : 0) : .095
    weight += (target-weight)*blend(dt,responseTime)
    recentOrbit = Math.max(weight*Math.sqrt(energy),recentOrbit*Math.exp(-dt/1.5))
    // Let the filters forget the last turn without exposing the old
    // integrator's position when the hand is already at rest.
    if (!active && !reach && !mix) {
      turn?.reset()
      turnAge = 0
      radiusScale = 1
      return output
    }
    const gain = .80/Math.sqrt(.18+energy)
    goal.copy(smooth).sub(baseline).multiplyScalar(gain).clampLength(0,1.65)
    if (natural) {
      // Rapid changes in acceleration magnitude make it a poor proxy
      // for landing. Mix in the recent integrated path only on turns.
      // On tight arcs, averaging positions alone can collapse the radius.
      const pathWeight = .48+.28*MathUtils.smoothstep(arcPoint.length(),.12,.30)
      const irregular = MathUtils.smoothstep(variation,.08,.22)
      goal.lerp(arcPoint,pathWeight*irregular*MathUtils.smoothstep(sustained,.55,.9))
      goal.lerp(stroke,1-handoff*weight)
    } else {
      goal.lerp(stroke,1-handoff*weight*(1-.14*MathUtils.smoothstep(energy,.5,1.6)))
    }
    goal.x = MathUtils.lerp(goal.x,held,mix)
    // During a pause the orbit weight can outlast the actual acceleration.
    // Dampen small braking pulses and the handoff to the stroke estimate.
    // Release on renewed motion, regardless of its direction.
    const pause = MathUtils.smoothstep(recentOrbit,.31,.47)
      * (1-MathUtils.smoothstep(smooth.length(),.16,.40)) * (1-mix) * (1-reach)
    const settling = startup*MathUtils.smoothstep(energy,.025,.1)*MathUtils.smoothstep(spread,.12,.4)
    const confidence = active && reach<.1 && mix<.1 ? handoff*weight : 0
    const targetPoint = turn ? turn.update(goal,dt,confidence,brakeAssist ? accel : null) : goal
    if (sizeControl && turn) {
      // Compare the gain for r = |a| / ω² with the existing acceleration
      // gain. Map 5 cm of hand radius to ~0.65 scene units, compensating
      // for the two ~50 ms acceleration filters. Only trim, never expand.
      // Scale the existing path so ellipses and the winding survive.
      let scale = 1
      if (turn.turning && turn.rate>2 && confidence>.25) {
        const omega2 = turn.rate**2
        const radiusGain = 13*(1/omega2 + .05**2)
        // Weak motion near the orbit threshold can give a noisy rate.
        // The original gain already separates small slow circles well.
        const reliable = MathUtils.smoothstep(energy,.065,.12)
        scale = MathUtils.lerp(1,MathUtils.clamp(radiusGain/gain,.45,1),reliable)
      }
      radiusScale += (scale-radiusScale)*blend(dt,.14)
      targetPoint.multiplyScalar(radiusScale)
    }
    // The turn filter already smooths angle and radius. Ease out the
    // extra startup lag only on a confirmed arc. Keep braking independent.
    turnAge = lightStart && turn?.turning ? turnAge+dt : 0
    const startLag = .06-.03*MathUtils.smoothstep(turnAge,0,.10)
    const tau = Math.max((natural ? .22 : .18)*pause,startLag*settling)
    return tau > 0 ? output.lerp(targetPoint,blend(dt,tau)) : output.copy(targetPoint)
  }
  return {reset,update,get circling(){return turn?.turning ?? false}}
}
