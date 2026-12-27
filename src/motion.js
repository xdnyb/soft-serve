import { Euler, Quaternion, MathUtils, Vector3 } from 'three'

// Device Orientation uses intrinsic Z-X'-Y'' rotations in portrait.
export function orientation({alpha, beta, gamma}) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null
  const rad = MathUtils.degToRad
  return new Quaternion().setFromEuler(new Euler(rad(beta), rad(gamma),
    Number.isFinite(alpha) ? rad(alpha) : 0, 'ZXY'))
}

// Ignore small grip changes and gradually restore full response by 45 degrees.
function steady(angle) {
  const magnitude = Math.abs(angle)
  const margin = MathUtils.degToRad(4)
  const gain = MathUtils.smoothstep(magnitude, margin, Math.PI / 4)
  return Math.sign(angle) * Math.max(0, magnitude - margin * (1 - gain))
}

// The screen normal determines the view. Rotation around that normal has no effect.
export function windowView(reference, sample, target = new Euler(0, 0, 0, 'YXZ')) {
  const normal = new Vector3(0, 0, 1).applyQuaternion(sample).applyQuaternion(reference)
  const horizontal = Math.hypot(normal.x, normal.z)
  if (horizontal > .08) target.y = steady(Math.atan2(normal.x, normal.z))
  target.x = MathUtils.clamp(steady(-Math.atan2(normal.y, horizontal)) - .075, -1.49, 1.49)
  return target
}

// A horizontal turn moves the viewpoint sideways and back along an arc.
// Keep the camera parallel to the original heading so the cone leaves center.
export function applyWindowView(camera, view, distance = 10.75, centerY = 0) {
  const halfWidth = distance * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect
  const travel = Math.min(1.32, halfWidth * .76)
  const sideways = -travel * Math.sin(view.y)
  const retreat = distance * .72 * (1 - Math.cos(view.y))
  camera.rotation.set(view.x, 0, 0, 'YXZ')
  camera.position.set(sideways, 0, distance + retreat).applyQuaternion(camera.quaternion)
  camera.position.y += centerY
}

export function createWindowTracker(draw) {
  const reference = new Quaternion()
  const target = new Euler(0, 0, 0, 'YXZ')
  const filtered = target.clone()
  let sample, lastTime
  function calibrate() {
    if (!sample) return
    reference.copy(sample).invert()
    windowView(reference, sample, target)
    filtered.copy(target)
    lastTime = undefined
    draw()
  }
  function receive(event) {
    const next = orientation(event)
    if (!next) return
    const first = !sample
    sample = next
    if (first) calibrate()
    const {x, y} = target
    windowView(reference, sample, target)
    if (x !== target.x || y !== target.y) draw()
  }
  function update(camera,time,distance,centerY,serving = false,circling = false) {
    if (!sample) return false
    const dt = lastTime === undefined ? 16 : Math.min(50, time - lastTime)
    lastTime = time
    // Smooth pitch and yaw independently to keep the horizon level through turns.
    // Ignore the small wrist nod accompanying each orbit. Large tilts
    // retain the normal response and inspection stays unrestricted.
    const delta = target.x - filtered.x
    const pitch = circling ? delta*MathUtils.smoothstep(Math.abs(delta),.04,.15) : delta
    const yaw = MathUtils.euclideanModulo(target.y - filtered.y + Math.PI, 2 * Math.PI) - Math.PI
    if (Math.hypot(pitch, yaw) > .002) {
      const blend = 1 - Math.exp(-dt / 100)
      filtered.x += pitch * blend
      filtered.y += yaw * blend
      draw()
    } else {
      if (!circling) filtered.x = target.x
      filtered.y = target.y
    }
    applyWindowView(camera,{x:filtered.x,y:serving ? 0 : filtered.y},distance,centerY)
    return true
  }
  function clear() {
    sample = undefined
    lastTime = undefined
  }
  return {receive, calibrate, update, clear, get pose() { return sample }, get yaw() { return filtered.y }, get active() { return !!sample }}
}
