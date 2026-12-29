import { createFollowResponse } from './follow.js'
import { createPhaseResponse } from './phase.js'
import { MathUtils, Vector2, Vector3 } from 'three'

const valid = a => [a?.x,a?.y,a?.z].every(Number.isFinite)
const blend = (dt,tau)=>1-Math.exp(-dt/tau)

// During a sideways reach the brake pulse reverses the short integrator.
// Use heading relative to the last steady grip only when an isolated
// horizontal stroke and a sustained turn agree on the initial direction.
function lateralReach(position,velocity) {
  const out = new Vector2()
  let base, direction, weight, still, depth, armed, peak, extent, heldX, onset, age
  function reset() {
    armed = false
    onset = age = heldX = peak = extent = 0
    base = undefined
    direction = weight = still = depth = 0
  }
  reset()
  function update(point,yaw,bank,dt,strength) {
    base ??= yaw
    const turn = Math.atan2(Math.sin(yaw-base),Math.cos(yaw-base))
    const axial = Math.abs(point.x)>.18 && Math.abs(point.y)<.11
    still = point.length()<.11 || (direction && Math.abs(turn)<.045 && strength<.12) ? still+dt : 0
    depth = Math.abs(point.y)>.27 ? depth+dt : 0
    // The visual blend may still be fading when the next reach starts.
    // Listen for that stroke as soon as the grip is steady.
    if (!direction && still>.18) {
      onset = age = 0
      base += turn*blend(dt,.22)
      armed = true
    }
    if (depth>.075 || Math.abs(bank)>.1 || Math.abs(yaw)>.65) {
      armed = false
      direction = 0
    }
    if (armed && !direction) {
      // Translation often leads yaw. Remember the first impulse, never
      // start a new reach from its opposite braking impulse.
      if (!onset && axial) onset = point.x
      if (onset) {
        age += dt
        if (Math.sign(onset)*point.x>Math.abs(onset)) onset = point.x
        if (age>.48) armed = false
        else if (Math.abs(turn)>(Math.abs(onset)>.35 ? .014 : .03) && turn*onset>0 &&
                 Math.abs(bank)<.07 && Math.abs(yaw)<.38) {
          direction = Math.sign(turn)
          peak = Math.abs(onset)
          extent = Math.abs(turn)
        }
      }
    }
    if (direction) {
      extent = Math.max(extent,Math.abs(turn))
      peak = Math.max(peak,direction*point.x)
      // Preserve the initial excursion through braking. On the way
      // back, let the hand cross the reference in either direction.
      const progress = Math.max(0,direction*turn)/extent
      heldX = direction*Math.max(peak*progress,1.2*Math.tanh(2.45*direction*turn))
      if (progress === 0) {
        // Ignore a few degrees of overshoot when coming back to centre.
        heldX = 1.2*Math.tanh(2.45*turn)*MathUtils.smoothstep(Math.abs(turn),.055,.16)
      }
      if (still>.22 && Math.abs(turn)<.045) {
        direction = 0
        // Discard the residual brake displacement before handing control
        // back to the integrator. Otherwise it becomes the next onset.
        point.x = position.x = velocity.x = 0
        base = yaw
        onset = age = 0
        armed = true
      }
    }
    weight += ((direction ? 1 : 0)-weight)*blend(dt,direction ? .05 : .09)
    if (weight<.001) weight=0
    return out.set(MathUtils.lerp(point.x,heldX,weight),point.y)
  }
  return {update,reset,get weight(){return weight}}
}

// The phone and offline replay must interpret the same recording tag.
export function trackingOptions(algorithm) {
  // Historical N16.19 recordings only. Braking falsely clipped steady arcs.
  const brakeAssist = algorithm==='brake'
  const aim = algorithm==='aim', depth = algorithm==='depth'
  const directTurn = algorithm==='direct'
  const follow = algorithm==='follow'
  const keepAxes = follow || algorithm==='axis'
  const sizeControl = keepAxes || directTurn || brakeAssist || depth || algorithm==='size'
  const lightStart = sizeControl || algorithm==='light'
  const smoothTurns = lightStart || algorithm==='smooth'
  const natural = smoothTurns || algorithm==='natural'
  const steady = natural || algorithm==='steady'
  const phase = steady || algorithm==='phase'
  return {aim,depth,follow,keepAxes,directTurn,brakeAssist,sizeControl,lightStart,smoothTurns,natural,steady,phase,free:aim || phase || algorithm==='free'}
}

export const depthGain = 1.25

// A stationary nozzle moves opposite the phone. No translation, orbit
// detection or speed limiter. The centre stays fixed until recalibration.
export function aimOffset(pose, inverse, out=new Vector2()) {
  const d = new Vector3(0,0,-1).applyQuaternion(pose).applyQuaternion(inverse)
  const gain=.06*180/Math.PI
  return out.set(-Math.atan2(d.x,-d.z)*gain,Math.atan2(d.y,-d.z)*gain)
}

function createAimTracker() {
  let inverse, start
  const out=new Vector2()
  function track(event,time,pose) {
    if (!pose) return null
    if (!inverse || (track.mode==='校准' && inverse.clone().invert().angleTo(pose)>.045)) {
      inverse=pose.clone().invert()
      start=time
    }
    if (time-start<550) return null
    track.mode='朝向'
    return aimOffset(pose,inverse,out)
  }
  // Centre once at the first press. Do not move the centre between pours.
  track.center=pose=>{ inverse=pose.clone().invert() }
  return Object.assign(track,{roll:0,yaw:0,circling:false,mode:'校准'})
}

// Rotate acceleration into the initial horizontal plane. The phone's right
// edge remains horizontal through a pitch to face-up, unlike its normal.
export function createFreeTracker({aim=false, depth=false, follow=false, keepAxes=false, directTurn=false, brakeAssist = false, sizeControl = false, lightStart = sizeControl, smoothTurns = lightStart, natural = smoothTurns, steady = natural, phase = steady} = {}, onCalibration) {
  if (aim) return createAimTracker()
  const scaled=new Vector2()
  const continuous = follow ? createFollowResponse() : null
  const response = phase ? createPhaseResponse(steady,natural,smoothTurns,lightStart,sizeControl,brakeAssist,directTurn) : null
  const right = new Vector3(), toward = new Vector3(), edge = new Vector3()
  const normal = new Vector3(), anchor = new Vector3(), world = new Vector3()
  const drift = new Vector2(), bias = new Vector2(), input = new Vector2(), filtered = new Vector2()
  const velocity = new Vector2(), position = new Vector2(), point = new Vector2()
  const reach = lateralReach(position,velocity)
  const gravity = new Vector3()
  let neutral, polarity, rocking, recentPeak
  let xx, zz, heading, raw, last, start, count, calibrated, quiet, pitch, active
  function estimate(dt,strength) {
    const stroke = reach.update(point,track.yaw,track.roll,dt,strength)
    const result = response ? response.update(filtered,stroke,dt,reach.weight,active) : stroke
    // Keep the previous circling cue for camera pitch only. No old
    // position, angle, or radius is mixed into the new nozzle position.
    if (continuous) return continuous.update(filtered,dt,active)
    return depth ? scaled.set(result.x,result.y*depthGain) : result
  }
  function track(event,time,pose,preview=false) {
    const fallback = !valid(event.acceleration)
    const accel = fallback ? event.accelerationIncludingGravity : event.acceleration
    if (!pose || !valid(accel)) return null
    normal.set(0,0,1).applyQuaternion(pose)
    edge.set(1,0,0).applyQuaternion(pose)
    const bank = Math.asin(MathUtils.clamp(edge.z,-1,1))
    edge.z = 0
    world.set(accel.x,accel.y,accel.z).applyQuaternion(pose)
    if (raw!==fallback || time-last>450) {
      continuous?.reset()
      response?.reset()
      reach.reset()
      raw=fallback
      last=start=time
      xx=zz=quiet=count=heading=recentPeak=rocking=track.yaw=track.roll=0
      calibrated=active=false
      track.mode='校准'
      anchor.copy(normal)
      for (const v of [velocity,position,filtered,point,drift,bias]) v.set(0,0)
    }
    const dt=MathUtils.clamp((time-last)/1000,.001,.05)
    last=time
    if (!calibrated) {
      if (edge.length()<.7 || normal.distanceTo(anchor)>.045 || (count && Math.abs(bank-neutral)>.045) ||
          Math.hypot(world.x,world.y)>(raw ? .55 : .38)) {
        anchor.copy(normal)
        start=time
        count=0
        return null
      }
      if (!count) {
        // Some phones report gravity down at rest, others report the
        // upward support force. Normalize both axes once per calibration.
        const g = event.accelerationIncludingGravity
        polarity = valid(g) && gravity.copy(g).applyQuaternion(pose).z < -6 ? -1 : 1
        right.copy(edge).normalize()
        toward.set(right.y,-right.x,0)
      }
      neutral = count ? neutral+(bank-neutral)/(count+1) : bank
      bias.lerp(input.set(world.dot(right),world.dot(toward)),1/++count)
      if (time-start<550 || count<6) return null
      if (bias.length()>(raw ? .24 : .135)) {
        count=0
        start=time
        return null
      }
      calibrated=true
      onCalibration?.({right,toward,bias:bias.clone(),polarity,raw})
      pitch=Math.asin(MathUtils.clamp(normal.z,-1,1))
    }
    // Elevation of the right edge is invariant under pure pitch or yaw.
    const deltaBank = bank-neutral
    const wrist = deltaBank*MathUtils.smoothstep(Math.abs(deltaBank),.12,.37)
    track.roll += ((phase ? .23 : .34)*Math.tanh(wrist/.45)-track.roll)*blend(dt,.065)
    if (Math.abs(track.roll)<1e-5) track.roll=0
    if (edge.length()>.65) {
      const yaw=Math.atan2(edge.dot(toward),edge.dot(right))
      const delta = Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))
      // Retain wrist jitter filtering, but catch up quickly on a broad sweep.
      const sweep = MathUtils.smoothstep(Math.abs(yaw),.22,.56)
      // A quick wrist rock also swings the projected edge. Only sustained
      // heading changes should move the whole hand during that gesture.
      rocking = Math.max(rocking*Math.exp(-dt/.45),MathUtils.smoothstep(Math.abs(deltaBank),.16,.38))
      heading += delta*blend(dt,.11-.08*sweep+.42*rocking)
      heading=Math.atan2(Math.sin(heading),Math.cos(heading))
      track.yaw=-heading
    }
    input.set(world.dot(right),world.dot(toward)).sub(bias).multiplyScalar(polarity).clampLength(0,6)
    const tilt=Math.asin(MathUtils.clamp(normal.z,-1,1))
    pitch+=(tilt-pitch)*blend(dt,.18)
    if (natural) {
      // A wrist can pitch while drawing. Carry evidence of translation
      // across the brief low-acceleration part of a stroke.
      recentPeak=Math.max(recentPeak*Math.exp(-dt/.35),input.length())
      if (preview) {
        const pitching=MathUtils.smoothstep(Math.abs(tilt-pitch),.012,.04)
        const moving=MathUtils.smoothstep(recentPeak,.25,.60)
        input.multiplyScalar(1-.9*pitching*(1-moving))
      }
    } else if (preview && Math.abs(tilt-pitch)>.03) input.set(0,0)
    filtered.lerp(input,blend(dt,.045))
    const strength=filtered.length()
    quiet=strength<(raw ? .16 : .075)?quiet+dt:0
    if (!active && strength>(raw ? .25 : .14)) active=true
    if (quiet>.13) active=false
    track.mode=active?'自由':'静止'
    if (!active) {
      velocity.set(0,0)
      drift.set(0,0)
      xx=zz=0
      if (quiet>.3) bias.addScaledVector(input,blend(dt,1.5))
      return estimate(dt,strength)
    }
    // Separate sustained sensor bias from the oscillating movement. Detect
    // rest upstream so the residual estimate cannot move a stationary cup.
    drift.lerp(filtered,blend(dt,1.2))
    const weight=blend(dt,.24)
    xx+=(filtered.x**2-xx)*weight
    zz+=(filtered.y**2-zz)*weight
    // Two leaky integrators. Cup movement is opposite to the landing
    // point in cone coordinates. Both axes keep integrating through turns.
    const damp=Math.exp(-4.4*dt)
    velocity.addScaledVector(filtered,-dt).addScaledVector(drift,dt).multiplyScalar(damp)
    position.addScaledVector(velocity,dt).multiplyScalar(damp)
    point.copy(position).multiplyScalar(50)
    // Reduce cross-axis noise only for strongly directional motion.
    // Energy fades continuously, with no lock to a line or orbit.
    const ratio=(xx-zz)/(xx+zz+.002)
    const strengthAlongAxis=MathUtils.smoothstep(Math.abs(ratio),.70,.94)
    // Phone comparison: retain the common gain, vary only weak-axis rejection.
    if (!keepAxes) {
      if (ratio>0) point.y*=1-.9*strengthAlongAxis
      else point.x*=1-.9*strengthAlongAxis
    }
    point.multiplyScalar(1-.39*strengthAlongAxis)
    const r=point.length()
    if(r>0) point.setLength(Math.min(1.65,.88*Math.tanh(r/.92)+.14*r))
    return estimate(dt,strength)
  }
  track.roll=track.yaw=0
  Object.defineProperty(track,'circling',{get:()=>response?.circling ?? false})
  return track
}
