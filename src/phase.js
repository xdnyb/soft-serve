import { MathUtils, Vector2 } from 'three'

const blend = (dt,tau) => 1-Math.exp(-dt/tau)

// For uniform circular motion a = -ω² p, so the relative landing (-p) points
// along acceleration. Apply the same filters to X and Z. No prescribed
// circle, frequency, winding direction or future sample is needed.
export function createPhaseResponse() {
  const baseline = new Vector2(), smooth = new Vector2(), output = new Vector2()
  const goal = new Vector2()
  let xx, zz, xz, weight, recentOrbit, orbitTime
  let quiet, armed, direction, velocity, age, held, mix, braking, tracking
  function reset() {
    baseline.set(0,0)
    smooth.set(0,0)
    output.set(0,0)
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
    const target = (1-reach)*MathUtils.smoothstep(spread,.30,.60)*strength
    // The first push is mostly tangential. Wait for sustained two-axis
    // movement before relying on acceleration for the landing direction.
    // Keep this progress across stops, button presses and reversals.
    orbitTime += dt*MathUtils.smoothstep(weight,.12,.60)*strength
    const handoff = MathUtils.smoothstep(orbitTime,0,.65)
    const startup = 1-MathUtils.smoothstep(orbitTime,1,2.1)
    // Avoid switching back to the stroke estimate on every brief dip
    // in spread, but release normally when motion actually stops.
    const responseTime = target<weight ? .095+.225*startup*strength : .095
    weight += (target-weight)*blend(dt,responseTime)
    recentOrbit = Math.max(weight*Math.sqrt(energy),recentOrbit*Math.exp(-dt/1.5))
    // Let the filters forget the last turn without exposing the old
    // integrator's position when the hand is already at rest.
    if (!active && !reach && !mix) return output
    const gain = .80/Math.sqrt(.18+energy)
    goal.copy(smooth).sub(baseline).multiplyScalar(gain).clampLength(0,1.65)
    goal.lerp(stroke,1-handoff*weight*(1-.14*MathUtils.smoothstep(energy,.5,1.6)))
    goal.x = MathUtils.lerp(goal.x,held,mix)
    // During a pause the orbit weight can outlast the actual acceleration.
    // Dampen small braking pulses and the handoff to the stroke estimate.
    // Release on renewed motion, regardless of its direction.
    const pause = MathUtils.smoothstep(recentOrbit,.31,.47)
      * (1-MathUtils.smoothstep(smooth.length(),.16,.40)) * (1-mix) * (1-reach)
    const settling = startup*MathUtils.smoothstep(energy,.025,.1)*MathUtils.smoothstep(spread,.12,.4)
    const tau = Math.max(.18*pause,.06*settling)
    return tau > 0 ? output.lerp(goal,blend(dt,tau)) : output.copy(goal)
  }
  return {reset,update}
}
