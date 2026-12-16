import { MathUtils } from 'three'

// Approximate a hand turning around the body, relative to calibration.
// Leave wrist-sized motions alone. Fade out acceleration during a large
// turn so a braking impulse cannot pull the cup back under the stream.
export function servingOffset(point, yaw, out) {
  const angle = Math.atan2(Math.sin(yaw),Math.cos(yaw))
  const degrees = Math.abs(MathUtils.radToDeg(angle))
  const turn = angle*MathUtils.smoothstep(degrees,8,40)
  const gesture = 1-MathUtils.smoothstep(degrees,25,60)
  return out.set(
    point.x*gesture - 1.65*Math.sin(turn),
    point.y*gesture + 1.65*(1-Math.cos(turn))
  )
}

// Work in cone-local coordinates. Translate the camera and the fall line
// together: the cone moves underneath while the stream stays at screen x=0.
// Camera pitch is around X only, so this holds at every depth.
export function frameDispenser(camera, point, centerY, height, contact) {
  camera.position.x += point.x
  camera.position.z += point.y
  contact.set(camera.position.x, point.y)

  // At steep viewing angles a vertical line can end inside the viewport.
  // Turn the free part of the stream towards screen-up, keeping the lower
  // section vertical through the lip. Leave room for the full top ring.
  const pitch = camera.rotation.x
  const bend = pitch - MathUtils.clamp(pitch,-.35,.35)
  const pivot = Math.max(1.42,centerY)
  const depth = Math.hypot(camera.position.y-centerY,camera.position.z-point.y)
  const half = Math.tan(MathUtils.degToRad(camera.fov/2))
  // Clearance above the top frustum plane per unit of strand length.
  // Allow one unit for the curved transition and .4 for the rim of the tube.
  const clearance = angle => Math.cos(angle)-half*Math.sin(angle)
  const slope = clearance(pitch-bend)
  const vertical = clearance(pitch)
  const start = vertical < slope ? Math.max(pivot,height) : pivot
  const remaining = depth*half-(start-centerY+1)*Math.min(vertical,slope)+.4
  const top = Math.max(5.2,height+1,start+1+remaining/slope)
  return {top,bend,pivot}
}
