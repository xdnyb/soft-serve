import { MathUtils } from 'three'

// Approximate a hand turning around the body, relative to calibration.
// Leave wrist-sized motions alone. Fade out acceleration during a large
// turn so a braking impulse cannot pull the cup back under the stream.
export function servingOffset(point, yaw, out) {
  const angle = Math.atan2(Math.sin(yaw),Math.cos(yaw))
  const degrees = Math.abs(MathUtils.radToDeg(angle))
  const turn = angle*MathUtils.smoothstep(degrees,15,48)
  // Clockwise (phone toward the right) gives negative yaw. The fixed
  // source is to the LEFT of the cone. Suppress the braking impulse
  // before it can reverse the stream during a large turn.
  const gesture = 1-MathUtils.smoothstep(degrees,12,44)
  const reach = 1.65+1.55*MathUtils.smoothstep(degrees,38,78)
  return out.set(
    point.x*gesture + reach*Math.sin(turn),
    point.y*gesture + reach*(1-Math.cos(turn))
  )
}

export const workingDistance = 10.75

// Follow the local contact, including when adding to a lower side. Ignore
// the bottom of a missed stream and hold the view between presses.
export function followHeight(current, contactY, dt) {
  if (contactY == null) return current
  const goal = Math.max(0,contactY-1.18)
  const delta = goal-current
  const ms = MathUtils.clamp(dt,0,50)
  const step = delta*(1-Math.exp(-ms/(delta>0 ? 165 : 330)))
  return current+MathUtils.clamp(step,-.003*ms,.005*ms)
}

export function overview(height, fov) {
  const rise = Math.max(0,height-1.45)
  const half = Math.tan(MathUtils.degToRad(fov/2))
  return {centerY:rise*.5, distance:Math.max(workingDistance,(3.45+rise)/(1.21*half))}
}

// Coordinates are relative to the cone. Keep the source centered for
// small strokes. Beyond the rim the camera stays with the hand instead.
export function frameDispenser(camera, point, centerY, height, contact, yaw = 0) {
  contact.copy(point)
  const radius = point.length()
  const angle = Math.abs(MathUtils.radToDeg(Math.atan2(Math.sin(yaw),Math.cos(yaw))))
  // Release the camera before the source clears the rim. The same path
  // runs backwards on return, without a timer trailing the hand.
  const hand = MathUtils.smoothstep(angle,16,49)
  const follow = (1-hand)*(1-MathUtils.smoothstep(radius,.65,1.92))
  const distance = Math.hypot(camera.position.y-centerY,camera.position.z)
  // Looking straight along the stream occludes the entire contact. Limit
  // only the working view, leaving inspection unrestricted.
  const pitch = MathUtils.clamp(camera.rotation.x,-1.18,.65)
  camera.rotation.x = pitch
  camera.position.set(point.x*follow,centerY-distance*Math.sin(pitch),
    distance*Math.cos(pitch)+point.y*follow)

  // Extend the straight vertical axis past the top frustum plane.
  const half = Math.tan(MathUtils.degToRad(camera.fov/2))
  const slope = Math.cos(pitch)-half*Math.sin(pitch)
  const lateral = Math.sin(pitch)+half*Math.cos(pitch)
  const clearance = distance*half-lateral*point.y*(1-follow)+Math.abs(lateral)*.46+.12
  const top = Math.max(centerY+5.2,height+1,centerY+clearance/slope)
  // On a turn, let the viewport crop the stream. Fade the remainder
  // on wide screens and prevent it reappearing behind the cone at 180°.
  const spill = MathUtils.smoothstep(radius,1.2,2.32)
  const fade = MathUtils.lerp(spill,MathUtils.smoothstep(angle,46,71),hand)
  return {top, visibility:1-fade}
}
