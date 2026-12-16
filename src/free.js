import { MathUtils, Vector2, Vector3 } from 'three'

const valid = a => [a?.x,a?.y,a?.z].every(Number.isFinite)
const blend = (dt,tau)=>1-Math.exp(-dt/tau)

// Rotate acceleration into the initial horizontal plane. The phone's right
// edge remains horizontal through a pitch to face-up, unlike its normal.
export function createFreeTracker() {
  const right = new Vector3(), toward = new Vector3(), edge = new Vector3()
  const normal = new Vector3(), anchor = new Vector3(), world = new Vector3()
  const drift = new Vector2(), bias = new Vector2(), input = new Vector2(), filtered = new Vector2()
  const velocity = new Vector2(), position = new Vector2(), point = new Vector2()
  let xx, zz, heading, raw, last, start, count, calibrated, quiet, pitch, active
  function track(event,time,pose,preview=false) {
    const fallback = !valid(event.acceleration)
    const accel = fallback ? event.accelerationIncludingGravity : event.acceleration
    if (!pose || !valid(accel)) return null
    normal.set(0,0,1).applyQuaternion(pose)
    edge.set(1,0,0).applyQuaternion(pose).setZ(0)
    world.set(accel.x,accel.y,accel.z).applyQuaternion(pose)
    if (raw!==fallback || time-last>450) {
      raw=fallback
      last=start=time
      xx=zz=quiet=count=heading=track.yaw=0
      calibrated=active=false
      track.mode='校准'
      anchor.copy(normal)
      for (const v of [velocity,position,filtered,point,drift,bias]) v.set(0,0)
    }
    const dt=MathUtils.clamp((time-last)/1000,.001,.05)
    last=time
    if (!calibrated) {
      if (edge.length()<.7 || normal.distanceTo(anchor)>.045 ||
          Math.hypot(world.x,world.y)>(raw ? .55 : .38)) {
        anchor.copy(normal)
        start=time
        count=0
        return null
      }
      if (!count) {
        right.copy(edge).normalize()
        toward.set(right.y,-right.x,0)
      }
      bias.lerp(input.set(world.dot(right),world.dot(toward)),1/++count)
      if (time-start<550 || count<6) return null
      if (bias.length()>(raw ? .24 : .135)) {
        count=0
        start=time
        return null
      }
      calibrated=true
      pitch=Math.asin(MathUtils.clamp(normal.z,-1,1))
    }
    if (edge.length()>.65) {
      const yaw=Math.atan2(edge.dot(toward),edge.dot(right))
      const delta = Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))
      // Retain wrist jitter filtering, but catch up quickly on a broad sweep.
      const sweep = MathUtils.smoothstep(Math.abs(yaw),.22,.56)
      heading += delta*blend(dt,.11-.08*sweep)
      heading=Math.atan2(Math.sin(heading),Math.cos(heading))
      track.yaw=-heading
    }
    input.set(world.dot(right),world.dot(toward)).sub(bias).clampLength(0,6)
    const tilt=Math.asin(MathUtils.clamp(normal.z,-1,1))
    pitch+=(tilt-pitch)*blend(dt,.18)
    if(preview && Math.abs(tilt-pitch)>.03) input.set(0,0)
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
      return point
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
    if (ratio>0) point.y*=1-.9*strengthAlongAxis
    else point.x*=1-.9*strengthAlongAxis
    point.multiplyScalar(1-.39*strengthAlongAxis)
    const r=point.length()
    if(r>0) point.setLength(Math.min(1.65,.88*Math.tanh(r/.92)+.14*r))
    return point
  }
  track.yaw=0
  track.circling=false
  return track
}
