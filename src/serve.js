import { revealMs } from './replay.js'
import { setupResult } from './result.js'
import { t } from './i18n.js'
import { createFreeTracker, trackingOptions } from './free.js'
import { advanceGesture, createGestureTracker, createOrbitFilter } from './gesture.js'
import { followHeight, frameDispenser, overview, gripY, gripRoll, pourLevel, servingOffset, workingDistance } from './dispenser.js'
import { createWindowTracker } from './motion.js'
import { MathUtils, Vector2, Vector3, Quaternion } from 'three'
import { createCream } from './cream.js'
import { createPhysicalCream } from './physical-cream.js'

const straightenMs = 720
export const servingDefaults = {algorithm:'follow',flowMode:'fixed10-pack'}

export function setupServing(cup, controls, draw, reset, ball, tools, take, look, updateMilk) {
  const start = document.querySelector('#trial')
  const title = document.querySelector('h1')
  const footer = document.querySelector('footer')
  let recording, orientationSample, options, physical, aimStarted
  const newTracker = () => options.free ? createFreeTracker(options) : createGestureTracker({frameFiltered:true})
  const home = document.querySelector('#home')
  const status = document.querySelector('#status')
  const panel = document.querySelector('#pour')
  const dispense = document.querySelector('#dispense')
  const finish = document.querySelector('#finish')
  const canvas = document.querySelector('canvas')
  const recenter = document.querySelector('#recenter')
  const result = setupResult(canvas)
  const view = createWindowTracker(draw)
  function orient(event) {
    recording?.orient(performance.now(),event)
    orientationSample = event
    const first = !view.active
    view.receive(event)
    if (first && view.active) recenter.hidden = false
  }
  recenter.onclick = () => {
    view.calibrate()
    recording?.mark('reset',performance.now())
    tools?.recenter()
    if (!manual) {
      release()
      ready = false
      dispense.disabled = true
      status.textContent = t('steady')
      display.set(0,0)
      point.set(0,0)
      track = newTracker()
    }
  }
  let cream, track, timeout, last, owner, manual, ready, finished
  function setFinishAction(action) {
    if (finish.textContent===t(action)) return
    finish.dataset.action = action
    finish.textContent = t(action)
  }
  function refreshActions() {
    // The first drop can still be falling. Never discard it with a Back tap.
    const caught = cream.hasDeposit ?? cream.started
    const falling = !caught && cream.hasStrands
    setFinishAction(caught ? 'finish' : 'back')
    const blocked = owner!==undefined || !!falling
    if (finish.disabled!==blocked) finish.disabled = blocked
    if (!ready) return
    const label = t(owner!==undefined ? 'release' : caught ? 'resume' : 'hold')
    if (dispense.textContent!==label) dispense.textContent = label
    const hint = blocked || caught ? ''
      : cream.started ? t('missed')
      : t(manual ? 'manual' : options.aim ? 'aimRotation' : 'aim')
    if (status.textContent!==hint) status.textContent = hint
  }
  function enableDispensing() {
    dispense.disabled = false
    refreshActions()
  }
  const point = new Vector2()
  const display = new Vector2()
  const orbit = createOrbitFilter()
  let lastFrame, focus, reveal, finalRoll, finishedAt
  function lean(roll) {
    cup.rotation.z = roll
    cup.position.set(gripY*Math.sin(roll),gripY*(1-Math.cos(roll)),0)
  }
  const fromPosition = new Vector3()
  const fromRotation = new Quaternion()
  const vertical = new Vector3(0,1,0)
  const orbitRotation = new Quaternion()
  const defaultMaxDistance = controls.maxDistance
  function frameResult(camera, elapsed) {
    const full = overview(cream.height,camera.fov)
    controls.target.y = full.centerY
    controls.maxDistance = Math.max(defaultMaxDistance,full.distance*1.25)
    // Pull back and orbit on the same clock. Apply yaw after the pullback
    // so interpolation can't dilute the turn or take the shorter arc.
    const remaining = 1-Math.min(1,elapsed/revealMs)
    const blend = remaining*remaining
    // A short serving is still inside the cup. Look into it instead of at the wafer wall.
    const tilt = MathUtils.lerp(1.25,.16,MathUtils.smoothstep(cream.height,.75,1.65))
    camera.rotation.set(-tilt,0,0,'YXZ')
    camera.position.set(0,0,full.distance).applyQuaternion(camera.quaternion).add(controls.target)
    camera.position.lerp(fromPosition,blend)
    camera.quaternion.slerp(fromRotation,blend)
    const turn = MathUtils.smoothstep(elapsed,0,revealMs)
    orbitRotation.setFromAxisAngle(vertical,turn*2*Math.PI)
    camera.position.applyQuaternion(orbitRotation)
    camera.quaternion.premultiply(orbitRotation)
  }
  const contact = new Vector2()
  const offset = new Vector2()
  const origin = new Vector2()

  function release() {
    if (owner !== undefined) recording?.mark('up',performance.now())
    cream?.pause()
    take?.pause()
    owner = undefined
    delete dispense.dataset.held
    if (cream && !finished) refreshActions()
    draw()
  }
  function press(id) {
    if (!ready || finished || owner !== undefined) return
    if (!manual && options.aim && !aimStarted && view.pose) {
      track.center(view.pose)
      point.set(0,0)
      display.set(0,0)
      aimStarted=true
    }
    owner = id
    recording?.mark("down",performance.now())
    last = performance.now()
    dispense.dataset.held = ''
    refreshActions()
    draw()
  }
  dispense.onpointerdown = event => {
    if (event.button !== 0) return
    dispense.setPointerCapture(event.pointerId)
    origin.set(event.clientX,event.clientY)
    press(event.pointerId)
  }
  dispense.oncontextmenu = e => e.preventDefault()
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    dispense.addEventListener(name, e => { if (owner === e.pointerId) release() })
  }
  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', () => { if (document.hidden) release() })
  window.addEventListener('keydown', e => {
    if (e.code === 'Space' && !e.repeat && ready && !finished) {
      e.preventDefault()
      press('space')
    }
  })
  window.addEventListener('keyup', e => { if (e.code === 'Space' && owner === 'space') release() })

  // Pointer simulation on desktops or devices without motion data.
  window.addEventListener('pointermove', e => {
    if (!manual || !ready || finished) return
    if (e.pointerId === owner) point.set(e.clientX,e.clientY).sub(origin)
    else if (e.target === canvas) point.set(e.clientX-innerWidth/2,e.clientY-innerHeight/2)
    else return
    point.multiplyScalar(-.012).clampLength(0,1.62)
    draw()
  })
  function useManual() {
    window.removeEventListener('devicemotion', receive)
    clearTimeout(timeout)
    release()
    recording?.mark("manual",performance.now())
    manual = ready = true
    point.set(0,0)
    enableDispensing()
  }
  function receive(event) {
    const now = performance.now()
    const preview = !cream.started && owner === undefined
    const previousRoll = track.roll
    const previousYaw = track.yaw
    const reading = track(event,now,view.pose,preview)
    if (reading && options.aim && !aimStarted) reading.set(0,0)
    recording?.sample(now,event,preview,reading ? track.mode : '校准',track.circling,reading ?? point)
    if (!reading) {
      if (track.mode === '校准' && view.pose) {
        // Keep waiting while valid samples arrive, even if the hand is moving.
        clearTimeout(timeout)
        timeout = setTimeout(useManual,2500)
        if (ready) {
          release()
          ready = false
          dispense.disabled = true
          display.set(0,0)
          point.set(0,0)
          draw()
        }
        const hint = !options.free && Math.abs(orientationSample.beta)<20 ? t('upright') : t('steady')
        if (status.textContent !== hint) status.textContent = hint
      }
      return
    }
    if (!point.equals(reading) || previousYaw !== track.yaw || previousRoll !== track.roll) draw()
    point.copy(reading)
    clearTimeout(timeout)
    timeout = setTimeout(useManual,2500)
    if (ready) return
    recording?.mark('ready',now)
    draw()
    ready = true
    enableDispensing()
  }
  function stopInput() {
    release()
    clearTimeout(timeout)
    window.removeEventListener('devicemotion',receive)
    window.removeEventListener('deviceorientation',orient)
    orientationSample = null
    view.clear()
    ready = false
    ball.visible = false
    recenter.hidden = dispense.hidden = panel.hidden = true
    status.textContent = ''
  }
  function clearCone() {
    recording = null
    tools?.reset()
    result.clear()
    lean(0)
    take?.reset()
    cream.dispose()
    cream = null
    updateMilk?.(null)
    controls.maxDistance = defaultMaxDistance
    controls.target.set(0,0,0)
    controls.enabled = false
    reset()
    draw()
  }
  function returnHome() {
    clearCone()
    home.hidden = false
    title.hidden = false
  }
  finish.onclick = () => {
    if (!cream || finished || finish.disabled) return
    stopInput()
    if (!(cream.hasDeposit ?? cream.started)) return returnHome()
    if (recording) tools.finish(recording,manual)
    recording = null
    finished = true
    finishedAt = new Date()
    finalRoll = cup.rotation.z
    reveal = 0
    title.hidden = false
    footer.hidden = true
  }
  document.querySelector('#go-home').onclick = returnHome
  document.querySelector('#fit-result').onclick = () => {
    // Flush any rotation still damping from the previous swipe.
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    frameResult(controls.object,revealMs)
    result.fitted()
    draw()
  }
  let permissions
  document.querySelector('#again').onclick = () => {
    clearCone()
    tools?.hide()
    beginRound(...permissions)
  }
  start.onclick = async () => {
    tools?.hide()
    // Returning to the language menu shouldn't cause another permission prompt.
    if (permissions?.every(Boolean)) return beginRound(...permissions)
    const api = window.DeviceMotionEvent
    const desktop = !navigator.maxTouchPoints
    start.disabled = true
    start.textContent = t('wait')
    const allowed = !desktop && isSecureContext && !!api
    const orientation = window.DeviceOrientationEvent
    const canObserve = !desktop && isSecureContext && !!orientation
    // Both permission prompts must be initiated by the same tap on iOS.
    const request = async (api, enabled) => {
      if (!enabled) return false
      try {
        return typeof api.requestPermission !== 'function' || await api.requestPermission() === 'granted'
      } catch { return false }
    }
    permissions = await Promise.all([request(api,allowed),request(orientation,canObserve)])
    start.disabled = false
    start.textContent = t('start')
    beginRound(...permissions)
  }
  function beginRound(allowed,canObserve) {
    home.hidden = true
    panel.hidden = dispense.hidden = false
    dispense.disabled = true
    setFinishAction('back')
    finish.disabled = false
    title.hidden = true
    options = trackingOptions(tools?.algorithm ?? servingDefaults.algorithm)
    physical = tools?.physical ?? true
    contact.set(0,0)
    aimStarted = manual = ready = finished = false
    recenter.hidden = true
    if (canObserve) window.addEventListener('deviceorientation',orient)
    point.set(0,0)
    display.set(0,0)
    focus = 0
    reveal = undefined
    lastFrame = undefined
    dispense.textContent = t('hold')
    const flowMode = tools?.flowMode ?? servingDefaults.flowMode
    recording = tools?.begin(options,flowMode,look)
    take?.reset(physical,flowMode,look)
    cream = physical ? createPhysicalCream(flowMode,{look}) : createCream({meshInterval:1/30})
    cup.add(cream.mesh)
    controls.enabled = false
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    draw()
    if (!allowed || !canObserve) return useManual()
    status.textContent = t('initial')
    track = newTracker()
    window.addEventListener('devicemotion',receive)
    timeout = setTimeout(useManual,5000)
  }
  function updateResult(camera,dt) {
    if (reveal === 0) {
      fromPosition.copy(camera.position)
      fromRotation.copy(camera.quaternion)
    }
    if (reveal !== undefined) {
      reveal += MathUtils.clamp(dt,0,50)
      lean(finalRoll*(1-MathUtils.smoothstep(reveal,0,straightenMs)))
    }
    const settleTime = cream.moving ? dt/1000 : null
    if (settleTime!==null) {
      cream.settle(settleTime,cup.rotation.z)
      if (cream.moving) draw()
    }
    if (reveal === undefined) return true
    frameResult(camera,reveal)
    take?.reveal(reveal,settleTime,cup.rotation.z)
    if (reveal >= revealMs) {
      reveal = undefined
      take?.complete(cream.receipt,finishedAt)
      title.hidden = true
      footer.hidden = false
      result.show()
      return true
    }
    draw()
    return false
  }

  // Only manual inspection of a revealed result allows drag and zoom.
  return function update(camera,time) {
    if (!cream) return false
    const dt = lastFrame === undefined ? 16 : time-lastFrame
    lastFrame = time
    if (finished) {
      const inspect = updateResult(camera,dt)
      if (physical) updateMilk?.(cream,time,false,inspect)
      return inspect
    }
    const circling = !manual && ready && track?.circling
    focus = followHeight(focus,cream.contactY,dt)
    const framing = tools?.framing?.(focus)
    const distance = framing?.distance ?? workingDistance
    controls.target.y = framing?.centerY ?? focus
    if (view.active) {
      view.update(camera,time,distance,controls.target.y,true,circling)
    } else {
      camera.rotation.set(-.43,0,0)
      camera.position.set(0,0,distance).applyQuaternion(camera.quaternion).add(controls.target)
    }
    const follow = !manual
    const target = options.free ? point : orbit(point,dt,circling)
    if (follow && options.aim) display.copy(target)
    else if (follow && advanceGesture(display,target,dt,20)) draw()
    const yaw = follow && view.active ? (options.free ? track.yaw : view.yaw) : 0
    servingOffset(follow ? display : point,yaw,offset,options.phase)
    const roll = follow && options.free && ready ? gripRoll(track.roll,cream.height) : 0
    lean(roll)
    const frame = frameDispenser(camera,offset,controls.target.y,cream.height,contact,yaw,roll,pourLevel(cream.height))
    // Only show the landing marker when the stream is off centre.
    ball.visible = ready && !(cream.hasStrands ?? cream.started) && owner === undefined && contact.length()>.16
    if (ball.visible) ball.position.set(contact.x,1.55,contact.y)
    const held = owner !== undefined
    if (physical || held) {
      const seconds = (held ? time-last : dt)/1000
      cream.step(contact,seconds,held,frame,tools?.extendStream)
      take?.pour(contact,seconds,held,frame,cream.height)
      last = time
      if (physical && held && !cream.pouring) release()
      if (cream.moving || owner !== undefined) draw()
    }
    refreshActions()
    tools?.update(contact,time,held,cream.volume)
    if (physical) updateMilk?.(cream,time,held)
    tools?.showView(camera,focus)
    recording?.frame(time,manual,ready,owner !== undefined,point,follow ? display : point,
      yaw,camera.rotation.x,contact,cream.height)
    return false
  }
}
