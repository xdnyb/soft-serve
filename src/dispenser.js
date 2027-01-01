import { MathUtils } from 'three'

// Approximate a hand turning around the body, relative to calibration.
// Leave wrist-sized motions alone. Fade out acceleration during a large
// turn so a braking impulse cannot pull the cup back under the stream.
export function servingOffset(point, yaw, out, phase = false) {
  const angle = Math.atan2(Math.sin(yaw),Math.cos(yaw))
  const degrees = Math.abs(MathUtils.radToDeg(angle))
  // Allow incidental wrist yaw before treating it as a whole-body turn.
  const turn = MathUtils.smoothstep(degrees,phase ? 24 : 14,44)
  // Clockwise (phone toward the right) gives negative yaw. The fixed
  // source is to the LEFT of the cone. Suppress the braking impulse
  // before it can reverse the stream during a large turn.
  const reach = 1.98+1.22*MathUtils.smoothstep(degrees,42,78)
  return out.set(
    MathUtils.lerp(point.x,reach*Math.sin(angle),turn),
    MathUtils.lerp(point.y,reach*(1-Math.cos(angle)),turn)
  )
}

// The group is in cone coordinates. A vertical world line intersects
// each local horizontal plane at a different X when the grip is tilted.
export const pourLevel = height => Math.max(1.404,height-.3)
// A tiny unintentional bank has a much larger lever on a tall serving.
// Keep deliberate tilts available even then.
export function gripRoll(bank, height) {
  const tall = MathUtils.smoothstep(height,2,6)
  return bank*(1-tall*(1-MathUtils.smoothstep(Math.abs(bank),.045,.19)))
}
export const gripY = -.72
export function localLanding(source, roll, y, out) {
  return out.set((source.x+Math.sin(roll)*(y-gripY))/Math.cos(roll),source.y)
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
  // Keep the silhouette in the space between the navigation and the gesture hint.
  return {centerY:rise*.5, distance:Math.max(workingDistance,(3.45+rise)/(1.37*half))}
}

// Coordinates are relative to the cone. Keep the source centered for
// small strokes. Beyond the rim the camera stays with the hand instead.
export function frameDispenser(camera, point, centerY, height, contact, yaw = 0, roll = 0, level = 1.404) {
  localLanding(point,roll,level,contact)
  const radius = contact.length()
  const angle = Math.abs(MathUtils.radToDeg(Math.atan2(Math.sin(yaw),Math.cos(yaw))))
  // Release the camera before the source clears the rim. The same path
  // runs backwards on return, without a timer trailing the hand.
  const hand = MathUtils.smoothstep(angle,18,51)
  // Limit camera travel continuously instead of reversing it at the rim.
  const travel = radius<=.65 ? radius : .65+.22*Math.tanh((radius-.65)/.22)
  const follow = (1-hand)*(radius ? travel/radius : 1)*(1-MathUtils.smoothstep(radius,1.65,2.85))
  const distance = Math.hypot(camera.position.y-centerY,camera.position.z)
  // Looking straight along the stream occludes the entire contact. Limit
  // only the working view, leaving inspection unrestricted.
  const pitch = MathUtils.clamp(camera.rotation.x,-1.18,.65)
  camera.rotation.x = pitch
  const axis = -Math.sin(roll)*(level-gripY)
  camera.position.set(MathUtils.lerp(axis,point.x,follow),centerY-distance*Math.sin(pitch),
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
  const fade = MathUtils.lerp(spill,MathUtils.smoothstep(angle,46,71),MathUtils.smoothstep(angle,18,40))
  return {top, visibility:1-fade, roll, sourceX:point.x}
}
