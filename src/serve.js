import { createFreeTracker, trackingOptions } from './free.js'
import { advanceGesture, createGestureTracker, createOrbitFilter } from './gesture.js'
import { followHeight, frameDispenser, overview, gripY, gripRoll, pourLevel, servingOffset, workingDistance } from './dispenser.js'
import { createWindowTracker } from './motion.js'
import { MathUtils, Vector2, Vector3, Quaternion } from 'three'
import { createTrail } from './trail.js'
import { createRecording } from './recording.js'
import { createCream } from './cream.js'
import { createPhysicalCream } from './physical-cream.js'

export function setupServing(cup, controls, draw, reset, leavePreview, ball) {
  const start = document.querySelector('#trial')
  const trail = createTrail()
  const traceToggle = document.querySelector('#trace-toggle')
  let showTrace
  const copy = document.querySelector('#copy')
  const download = document.querySelector('#download')
  const summary = document.querySelector('#summary')
  const fallback = document.querySelector('#fallback')
  const log = document.querySelector('#log')
  let recording, report, orientationSample
  copy.onclick = async () => {
    const text = report
    try {
      await navigator.clipboard.writeText(text)
      if (finished && text === report) status.textContent = '轨迹已复制，可粘贴到聊天中'
    } catch {
      if (!finished || text !== report) return
      log.value = text
      fallback.showModal()
      log.focus()
      log.select()
    }
  }
  fallback.onclose = () => { log.value = '' }
  const debug = document.querySelector('#debug')
  const tracking = document.querySelector('#tracking')
  const choices = tracking.querySelectorAll('button')
  const recipes = document.querySelectorAll('#cream-mode button')
  const flowPanel = document.querySelector('#flow-mode')
  const flows = flowPanel.querySelectorAll('button')
  let flowMode, debugging = false, physical = true
  function selectFlow(button) {
    flowMode = button.dataset.flow
    for (const choice of flows) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of flows) button.onclick = () => selectFlow(button)
  selectFlow(flows[0])
  function selectCream(button) {
    physical = button.dataset.cream === 'physical'
    flowPanel.hidden = !debugging || !physical
    for (const choice of recipes) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of recipes) button.onclick = () => selectCream(button)
  const defaultAlgorithm = tracking.querySelector('[aria-pressed="true"]')
  let selected, options
  function selectAlgorithm(button) {
    selected = button
    options = trackingOptions(button.dataset.algorithm)
    for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button))
  }
  for (const button of choices) button.onclick = () => selectAlgorithm(button)
  selectAlgorithm(defaultAlgorithm)
  debug.onclick = () => {
    debugging = !debugging
    debug.setAttribute('aria-pressed',String(debugging))
    tracking.hidden = !debugging
    flowPanel.hidden = !debugging || !physical
    if (!debugging) {
      selectAlgorithm(defaultAlgorithm)
      selectCream(recipes[0])
      selectFlow(flows[0])
    }
  }
  const newTracker = () => options.free ? createFreeTracker(options) : createGestureTracker({frameFiltered:true})
  const observe = document.querySelector('#motion')
  const status = document.querySelector('#status')
  const hint = document.querySelector('footer span')
  const panel = document.querySelector('#pour')
  const dispense = document.querySelector('#dispense')
  const finish = document.querySelector('#finish')
  const canvas = document.querySelector('canvas')
  const recenter = document.querySelector('#recenter')
  const viewMode = document.querySelector('#view-mode')
  const view = createWindowTracker(draw)
  let useView = true
  function updateViewUI() {
    recenter.hidden = !view.active || !useView
    viewMode.hidden = !finished || !view.active
    viewMode.textContent = useView ? '手动' : '体感'
    if (finished) status.textContent = view.active && useView ? '转动手机查看成品' : '拖动查看成品'
  }
  function orient(event) {
    recording?.orient(performance.now(),event)
    orientationSample = event
    const first = !view.active
    if (first || useView) view.receive(event)
    if (first && view.active) updateViewUI()
  }
  recenter.onclick = () => {
    view.calibrate()
    if (!finished) {
      recording?.mark('reset',performance.now())
      trail.reset(true,showTrace)
    }
    if (!finished && !manual) {
      release()
      ready = false
      dispense.disabled = true
      status.textContent = '握稳手机，正在校准'
      display.set(0,0)
      point.set(0,0)
      track = newTracker()
    }
  }
  viewMode.onclick = () => {
    useView = !useView
    updateViewUI()
    draw()
  }
  let cream, track, timeout, last, owner, manual, ready, finished
  let capped = false
  function showCapacity() {
    if (!ready) return
    capped = !!cream.full
    dispense.disabled = capped
    dispense.textContent = capped ? '已达上限' : '按住出料'
    status.textContent = capped ? '已达上限，可完成制作或等掉落后再试' :
      manual ? '模拟模式 · 按住出料键并拖动画圈' : '按住出料，在身前轻轻移动手机'
  }
  const point = new Vector2()
  const display = new Vector2()
  const orbit = createOrbitFilter()
  let lastFrame, focus, reveal, finalRoll
  function lean(roll) {
    cup.rotation.z = roll
    cup.position.set(gripY*Math.sin(roll),gripY*(1-Math.cos(roll)),0)
  }
  const fromPosition = new Vector3()
  const fromRotation = new Quaternion()
  const defaultMaxDistance = controls.maxDistance
  const contact = new Vector2()
  const offset = new Vector2()
  const origin = new Vector2()

  function release() {
    if (owner !== undefined) recording?.mark('up',performance.now())
    cream?.pause()
    owner = undefined
    delete dispense.dataset.held
    dispense.textContent = capped ? '已达上限' : '按住出料'
    draw()
  }
  function press(id) {
    if (!ready || capped || finished || owner !== undefined) return
    owner = id
    recording?.mark("down",performance.now())
    last = performance.now()
    dispense.dataset.held = ''
    dispense.textContent = '松开停止'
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
    showCapacity()
  }
  function receive(event) {
    const now = performance.now()
    const preview = !cream.started && owner === undefined
    const previousRoll = track.roll
    const previousYaw = track.yaw
    const reading = track(event,now,view.pose,preview)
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
        const hint = !options.free && Math.abs(orientationSample.beta)<20 ? '请竖起手机再握稳' : '握稳手机，正在校准'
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
    showCapacity()
  }
  function exit() {
    release()
    clearTimeout(timeout)
    window.removeEventListener('devicemotion', receive)
    ready = false
    if (recording) {
      report = recording.exportText(performance.now())
      const label = manual ? '手动模拟' : selected.textContent+' · '+recording.samples+' 点'
      summary.textContent = '轨迹 v2 · '+(showTrace ? '有图' : '无图')+' · '+label+(recording.skipped ? ' · 超限截断' : '')
      download.download = 'soft-serve-v2-'+Date.now()+'.txt'
      download.href = URL.createObjectURL(new Blob([report],{type:'text/plain;charset=utf-8'}))
      download.hidden = false
      recording = null
      copy.hidden = false
    }
    if (!finished) {
      trail.reset(false)
      ball.visible = false
      finished = true
      finalRoll = cup.rotation.z
      reveal = 0
      updateViewUI()
      dispense.hidden = true
      finish.textContent = '重新制作'
      return
    }
    if (download.hasAttribute('href')) URL.revokeObjectURL(download.href)
    download.removeAttribute('href')
    download.hidden = true
    report = orientationSample = null
    copy.hidden = true
    window.removeEventListener('deviceorientation',orient)
    view.clear()
    lean(0)
    cream.dispose()
    cream = null
    panel.hidden = true
    controls.maxDistance = defaultMaxDistance
    tracking.hidden = !debugging
    flowPanel.hidden = !debugging || !physical
    debug.hidden = start.parentElement.hidden = hint.hidden = false
    status.textContent = '竖直握手机，开启后静止一秒'
    controls.target.set(0,0,0)
    reset()
  }
  finish.onclick = exit
  start.onclick = async () => {
    debug.hidden = tracking.hidden = flowPanel.hidden = true
    leavePreview()
    const api = window.DeviceMotionEvent
    const desktop = !navigator.maxTouchPoints
    start.disabled = observe.disabled = true
    let allowed = !desktop && isSecureContext && !!api
    const orientation = window.DeviceOrientationEvent
    let canObserve = !desktop && isSecureContext && !!orientation
    // Both permission prompts must be initiated by the same tap on iOS.
    const request = async (api, enabled) => {
      if (!enabled) return false
      try {
        return typeof api.requestPermission !== 'function' || await api.requestPermission() === 'granted'
      } catch { return false }
    }
    const permissions = await Promise.all([request(api,allowed),request(orientation,canObserve)])
    allowed = permissions[0]
    canObserve = permissions[1]
    start.disabled = observe.disabled = false
    start.parentElement.hidden = hint.hidden = true
    panel.hidden = dispense.hidden = false
    dispense.disabled = true
    finish.textContent = '完成'
    const started = performance.now()
    recording = createRecording(started)
    recording.mark(physical ? 'cream-physical' : 'cream-classic',started)
    if (physical) {
      recording.mark('flow-'+flowMode,started)
      recording.mark('short-start',started)
    }
    if (options.free) recording.mark(selected.dataset.algorithm,started)
    showTrace = traceToggle.checked
    recording.mark(showTrace ? 'trace-on' : 'trace-off',started)
    trail.reset(true,showTrace)
    contact.set(0,0)
    manual = ready = finished = false
    useView = true
    updateViewUI()
    if (canObserve) window.addEventListener('deviceorientation',orient)
    point.set(0,0)
    display.set(0,0)
    focus = 0
    reveal = undefined
    lastFrame = undefined
    capped = false
    dispense.textContent = '按住出料'
    cream = physical ? createPhysicalCream(flowMode) : createCream({meshInterval:1/30})
    cup.add(cream.mesh)
    controls.enabled = false
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    draw()
    if (!allowed || !canObserve) return useManual()
    status.textContent = '竖直握好手机，静止一秒'
    track = newTracker()
    window.addEventListener('devicemotion',receive)
    timeout = setTimeout(useManual,5000)
  }
  return function update(camera,time) {
    if (!cream) return false
    const observing = view.active && useView
    const circling = !finished && !manual && ready && track?.circling
    const dt = lastFrame === undefined ? 16 : time-lastFrame
    lastFrame = time
    if (reveal === 0) {
      fromPosition.copy(camera.position)
      fromRotation.copy(camera.quaternion)
    }
    if (reveal !== undefined) {
      reveal += MathUtils.clamp(dt,1,50)
      lean(finalRoll*(1-MathUtils.smoothstep(reveal,0,720)))
    }
    if (finished && cream.moving) {
      cream.settle(dt/1000,cup.rotation.z)
      if (cream.moving) draw()
    }
    if (finished && reveal === undefined && !observing) return false
    let distance = workingDistance
    if (finished) {
      const full = overview(cream.height,camera.fov)
      controls.target.y = full.centerY
      distance = full.distance
      controls.maxDistance = Math.max(defaultMaxDistance,distance*1.25)
    } else {
      focus = followHeight(focus,cream.contactY,dt)
      controls.target.y = focus
    }
    if (observing) {
      view.update(camera,time,distance,controls.target.y,!finished,circling)
    } else {
      camera.rotation.set(finished ? -.16 : -.43,0,0)
      camera.position.set(0,0,distance).applyQuaternion(camera.quaternion).add(controls.target)
    }
    if (reveal !== undefined) {
      const ease = MathUtils.smoothstep(reveal,0,720)
      camera.position.lerp(fromPosition,1-ease)
      camera.quaternion.slerp(fromRotation,1-ease)
      if (ease===1) reveal = undefined
      draw()
    }
    if (!finished) {
      const follow = !manual
      const target = options.free ? point : orbit(point,dt,circling)
      if (follow && advanceGesture(display,target,dt,20)) draw()
      const yaw = follow && view.active ? (options.free ? track.yaw : view.yaw) : 0
      servingOffset(follow ? display : point,yaw,offset,options.phase)
      const roll = follow && options.free && ready ? gripRoll(track.roll,cream.height) : 0
      lean(roll)
      const frame = frameDispenser(camera,offset,controls.target.y,cream.height,contact,yaw,roll,pourLevel(cream.height))
      trail.update(contact,time)
      ball.visible = ready && !cream.started && owner === undefined
      if (ball.visible) ball.position.set(contact.x,1.55,contact.y)
      const held = owner !== undefined
      if (physical || held) {
        cream.step(contact,(held ? time-last : dt)/1000,held,frame)
        last = time
        if (physical && held && !cream.pouring) release()
        if (!!cream.full !== capped) showCapacity()
        if (cream.moving || owner !== undefined) draw()
      }
      recording?.frame(time,manual,ready,owner !== undefined,point,follow ? display : point,
        yaw,camera.rotation.x,contact,cream.height)
    }
    return true
  }
}
