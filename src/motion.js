import { circleTrial } from './trial.js'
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
export function applyWindowView(camera, view) {
  const distance = 10.75
  const halfWidth = distance * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect
  const travel = Math.min(1.32, halfWidth * .76)
  const sideways = -travel * Math.sin(view.y)
  const retreat = distance * .72 * (1 - Math.cos(view.y))
  camera.rotation.set(view.x, 0, 0, 'YXZ')
  camera.position.set(sideways, 0, distance + retreat).applyQuaternion(camera.quaternion)
}

export function motionControl(draw, manualReset, ball) {
  const start = document.querySelector('#motion')
  const reset = document.querySelector('#reset')
  const status = document.querySelector('#status')
  const hint = document.querySelector('footer span')
  const trialButton = document.querySelector('#trial')
  const trial = circleTrial(ball, draw, manualReset, status, reset, start, hint)
  const reference = new Quaternion()
  const target = new Euler(0, 0, 0, 'YXZ')
  const filtered = target.clone()
  let sample, timeout, lastTime
  function calibrate() {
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
    if (first) {
      clearTimeout(timeout)
      calibrate()
      start.disabled = false
      start.textContent = '切换手动'
      reset.title = reset.ariaLabel = '重新校准'
      status.textContent = '转动手机观察 · 点 ↺ 重新校准'
    }
    const {x, y} = target
    windowView(reference, sample, target)
    if (x !== target.x || y !== target.y) draw()
  }
  function stop(message) {
    window.removeEventListener('deviceorientation', receive)
    clearTimeout(timeout)
    sample = null
    start.disabled = false
    start.textContent = '开启体感'
    reset.title = reset.ariaLabel = '复位视角'
    trialButton.hidden = false
    hint.hidden = false
    status.textContent = message
    manualReset()
  }
  start.onclick = async () => {
    if (sample) return stop('')
    if (!isSecureContext) return stop('体感需要 HTTPS，当前可拖动预览')
    const api = window.DeviceOrientationEvent
    if (!api) return stop('浏览器不支持姿态感应，可拖动预览')
    start.disabled = true
    trialButton.hidden = true
    hint.hidden = true
    status.textContent = '请竖直握手机，保持正面朝向自己'
    try {
      if (typeof api.requestPermission === 'function' && await api.requestPermission() !== 'granted') {
        return stop('未获授权，请检查浏览器的动作与方向权限')
      }
      window.addEventListener('deviceorientation', receive)
      timeout = setTimeout(() => stop('未收到姿态数据，请检查权限或拖动预览'), 5000)
    } catch {
      stop('无法开启体感，请检查浏览器权限')
    }
  }
  reset.onclick = () => ball.visible ? trial.calibrate() : sample ? calibrate() : manualReset()
  return function update(camera, time) {
    if (ball.visible) {
      trial.animate(time)
      // A slightly elevated view makes the front and back of the orbit visible.
      camera.rotation.set(-.62, 0, 0)
      camera.position.set(0, 0, 10.75).applyQuaternion(camera.quaternion)
      return true
    }
    if (!sample) return false
    const dt = lastTime === undefined ? 16 : Math.min(50, time - lastTime)
    lastTime = time
    // Smooth pitch and yaw independently to keep the horizon level through turns.
    const pitch = target.x - filtered.x
    const yaw = MathUtils.euclideanModulo(target.y - filtered.y + Math.PI, 2 * Math.PI) - Math.PI
    if (Math.hypot(pitch, yaw) > .002) {
      const blend = 1 - Math.exp(-dt / 100)
      filtered.x += pitch * blend
      filtered.y += yaw * blend
      draw()
    } else {
      filtered.copy(target)
    }
    applyWindowView(camera, filtered)
    return true
  }
}
