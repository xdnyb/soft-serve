import { createTrail } from './trail.js'
import { Vector2 } from 'three'

// During a level circle the acceleration points inward, toward the fixed
// dispenser. Use that direction directly instead of integrating sensor drift.
export function createTracker() {
  const bias = new Vector2()
  const point = new Vector2()
  const smooth = new Vector2()
  const previous = new Vector2()
  const older = new Vector2()
  const median = (a,b,c) => Math.max(Math.min(a,b), Math.min(Math.max(a,b),c))
  // Only amplify small inputs when their direction turns consistently.
  const turns = []
  let assist = 0
  let active = false
  let start, last, count = 0, raw
  return function track(event, time) {
    const valid = a => Number.isFinite(a?.x) && Number.isFinite(a?.z)
    const fallback = !valid(event.acceleration)
    const a = fallback ? event.accelerationIncludingGravity : event.acceleration
    if (!valid(a)) return null
    if (raw !== fallback || time - last > 600) {
      raw = fallback
      start = time
      count = 0
      point.set(0, 0)
      smooth.set(0, 0)
      active = false
      turns.length = 0
      assist = 0
      previous.set(a.x, a.z)
      older.copy(previous)
    }
    const dt = Math.min(100, time - last)
    last = time
    // Reject single-sample impulses before estimating the resting offset.
    const input = new Vector2(median(a.x, previous.x, older.x), median(a.z, previous.y, older.y))
    older.copy(previous)
    previous.set(a.x, a.z)
    if (time - start < 650 || count < 5) {
      bias.lerp(input, 1 / ++count)
      return null
    }
    bias.lerp(input, 1 - Math.exp(-dt / (raw ? 850 : 2200)))
    input.sub(bias).clampLength(0, 5)
    smooth.lerp(input, 1 - Math.exp(-dt / 65))

    // Separate start/stop thresholds prevent chattering around rest.
    const noise = raw ? .32 : .22
    const strength = smooth.length()
    active = strength > noise * (active ? 1 : 1.75)
    const base = active ? .80 * Math.tanh((strength - noise) / 1.35) : 0
    const floor = raw ? .2 : .125
    if (strength < floor) turns.length = 0
    else {
      turns.push({time, vector: smooth.clone()})
      while (time - turns[0].time > 340) turns.shift()
    }
    let net = 0, total = 0
    for (let i = 1; i < turns.length; i++) {
      const u = turns[i-1].vector, v = turns[i].vector
      const angle = Math.atan2(u.cross(v), u.dot(v))
      net += angle
      total += Math.abs(angle)
    }
    const duration = turns.length ? time - turns[0].time : 0
    const circling = duration >= 160 && Math.abs(net) > .68 &&
      Math.abs(net) > total * .65 && total < duration * .014
    const gain = 1 - Math.exp(-dt / (circling ? 85 : 180))
    assist += ((circling ? 1 : 0) - assist) * gain
    // Keep the angle sensor-driven. Support the radius through weaker parts
    // of an ellipse, tapering off when the hand comes to rest.
    const supported = (.64 + .08 * Math.tanh(strength)) * Math.min(1, strength / floor)
    const radius = base + assist * (supported - base)
    input.copy(smooth).setLength(radius)
    point.lerp(input, 1 - Math.exp(-dt / 60))
    if (!active && assist < .01 && point.lengthSq() < .00001) point.set(0, 0)
    return point
  }
}

export function circleTrial(ball, draw, manualReset, status, reset, observe, hint) {
  const button = document.querySelector('#trial')
  const trail = createTrail(ball)
  let track, timeout, lastFrame
  const goal = new Vector2()
  const display = new Vector2()
  function animate(time) {
    const dt = lastFrame === undefined ? 16 : Math.min(32, time - lastFrame)
    lastFrame = time
    const distance = goal.distanceTo(display)
    if (distance < .002) {
      display.copy(goal)
    } else {
      // Sensor events can arrive in bursts. Limit travel per frame, even on reversal.
      display.lerp(goal, Math.min(1 - Math.exp(-dt / 32), .006 * dt / distance))
      draw()
    }
    ball.position.set(display.x, 1.55, display.y)
    if (trail.update(display, time)) draw()
  }
  function finish(message = '') {
    window.removeEventListener('devicemotion', receive)
    clearTimeout(timeout)
    track = null
    trail.reset(false)
    ball.visible = false
    button.disabled = observe.disabled = reset.disabled = false
    button.textContent = '画圈实验'
    observe.hidden = hint.hidden = false
    reset.title = reset.ariaLabel = '复位视角'
    status.textContent = message
    manualReset()
    draw()
  }
  function calibrate() {
    trail.reset(true)
    track = createTracker()
    goal.set(0, 0)
    display.copy(goal)
    lastFrame = undefined
    status.textContent = '竖直握好手机，静止一秒'
    ball.position.set(0, 1.55, 0)
    ball.visible = true
    clearTimeout(timeout)
    timeout = setTimeout(() => finish('未收到有效加速度，请检查动作权限'), 5000)
    draw()
  }
  function receive(event) {
    const p = track(event, performance.now())
    if (!p) return
    clearTimeout(timeout)
    timeout = setTimeout(() => finish('动作数据中断，请重新开始'), 2500)
    const guide = '沿水平面轻轻绕小圈，不用追线'
    if (status.textContent !== guide) status.textContent = guide
    if (goal.distanceTo(p) < .002) return
    goal.copy(p)
    draw()
  }
  button.onclick = async () => {
    if (track) return finish()
    if (!isSecureContext) return finish('画圈实验需要 HTTPS')
    const api = window.DeviceMotionEvent
    if (!api) return finish('此浏览器不支持动作感应')
    button.disabled = observe.disabled = reset.disabled = true
    try {
      if (typeof api.requestPermission === 'function' && await api.requestPermission() !== 'granted') {
        return finish('请允许浏览器访问动作与方向')
      }
      button.disabled = reset.disabled = false
      hint.hidden = observe.hidden = true
      button.textContent = '退出实验'
      reset.title = reset.ariaLabel = '重新校准'
      calibrate()
      window.addEventListener('devicemotion', receive)
    } catch {
      finish('无法开启画圈实验，请检查动作权限')
    }
  }
  return { calibrate, animate }
}
