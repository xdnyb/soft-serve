import { showWorkingView, towerFrame } from './lab/working-view.js'
import { createTrail } from './trail.js'
import { createRecording } from './recording.js'
import { servingDefaults } from './serve.js'
import { milkControls } from './lab/milk-controls.js'

// Loaded only for the development server and local phone builds.
export function setupPlaytest(search,draw) {
  // Skip the entire recorder and UI so the phone can preview the player flow.
  if (new URLSearchParams(search).get('preview') === '1') return null
  import('./playtest.css')

  document.querySelector('h1').insertAdjacentHTML('afterend',`
  <button id="debug" aria-label="调试模式" aria-haspopup="dialog" aria-controls="experiments" title="调试模式">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 3h8M10 3v6L4 19a1.4 1.4 0 0 0 1.25 2h13.5A1.4 1.4 0 0 0 20 19L14 9V3M8 14h8"/>
    </svg>
  </button>
  <div id="working-view" role="group" aria-label="制作视角" hidden>
    <button aria-pressed="true">A 原视角</button>
    <button aria-pressed="false">B 斜俯视</button>
    <button aria-pressed="false">C 正俯视</button>
    <button aria-pressed="false">D 高塔</button>
  </div>
  <button id="trace" hidden aria-label="落点俯视图">
    <svg viewBox="-70 -70 140 140" aria-hidden="true">
      <circle class="rim" stroke="#bb875a" fill="#fff8ef" stroke-width="3"/>
      <circle class="guide" stroke="#d2af8d" stroke-dasharray="3 5"/>
      <path stroke="#b68b69" d="M-4 0H4 M0 -4V4"/>
      <path class="line" stroke="#3779cc" stroke-width="3.5"/>
      <circle class="dot" r="6" stroke="white"/>
    </svg>
    <span>喷口投影</span><small></small>
  </button>
  `)
  document.body.insertAdjacentHTML('beforeend',`
    <a id="snapshot" hidden aria-label="保存当前轨迹" title="保存当前轨迹">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
      </svg>
    </a>
    <details id="playtest-tools" hidden>
      <summary title="成品调试" aria-label="成品调试"></summary>
      <div>
        <div id="surface-tools"></div>
        <span id="summary"></span>
        <div class="record-actions">
          <a id="download">保存文件 ↓</a>
          <button id="copy">复制轨迹</button>
        </div>
        <button id="turn-review" hidden>转向回看</button>
      </div>
    </details>
    <dialog id="experiments" aria-labelledby="experiment-title">
      <header><strong id="experiment-title">制作设置</strong><button id="settings-done">完成</button></header>
      <h3>制作手感</h3>
      <div id="hand-mode" role="group" aria-label="制作手感">
        <button data-algorithm="follow">连续跟手</button>
        <button data-algorithm="axis">上版大小圈</button>
      </div>
      <label>落点俯视图<input id="trace-toggle" type="checkbox" role="switch" aria-controls="trace" autocomplete="off"></label>
      <h3>独立实验</h3>
      <section>
        <button id="circles-open">标准圆</button>
        <button id="motion-open">减法实验</button>
        <button id="wafer-open">威化实验</button>
        <button id="camera-open">摄像头实验</button>
        <button id="lab-open">奶油实验室</button>
      </section>
      <details><summary>其他手感与奶油设置</summary>
    <div id="tracking" role="group" aria-label="制作时的体感算法">

      <button data-algorithm="size">原大小圈</button>
      <button data-algorithm="direct">自由转向</button>
      <button data-algorithm="depth" aria-pressed="false">前后 ×1.25</button>
      <button data-algorithm="aim" aria-pressed="false">纯旋转</button>
      <button data-algorithm="light" aria-pressed="false">轻起步</button>
      <button data-algorithm="smooth" aria-pressed="false">柔和换向</button>
      <button data-algorithm="natural" aria-pressed="false">自然跟手</button>
      <button data-algorithm="steady" aria-pressed="false">稳圈实验</button>
      <button data-algorithm="phase" aria-pressed="false">落点实验</button>
      <button data-algorithm="free" aria-pressed="false">自由轨迹</button>
      <button data-algorithm="classic" aria-pressed="false">原版</button>
    </div>
  <div id="cream-mode" role="group" aria-label="制作时的奶油模型">
    <button data-cream="physical" aria-pressed="true">新奶油</button>
    <button data-cream="classic" aria-pressed="false">旧奶油</button>
  </div>
    <div id="flow-mode" role="group" aria-label="新奶油出料速度">
      <button data-flow="fixed10-pack" aria-pressed="true">10 mL/s · 原地挤压</button>
      <button data-flow="fixed10" aria-pressed="false">10 mL/s · 原版</button>
      <button data-flow="fixed11" aria-pressed="false">固定 11 mL/s</button>
      <button data-flow="fixed" aria-pressed="false">固定 12 mL/s</button>
      <button data-flow="original" aria-pressed="false">原速 14 mL/s</button>
    </div>
      </details>
    </dialog>
  `)
  document.querySelector('body').insertAdjacentHTML('beforeend',`
  <dialog id="fallback">
    <label for="log">长按下方记录，全选并复制</label>
    <textarea id="log" readonly></textarea>
    <form method="dialog"><button>关闭</button></form>
  </dialog>
  `)

  document.querySelector('#motion-open').onclick = async () => {
    const { openMotionLab } = await import('./lab/motion-view.js')
    openMotionLab()
  }
  if (import.meta.env.MODE==='phone') {
    fetch('./assets/aim-sample.js',{method:'HEAD'}).then(r=>{
      if (!r.ok) return
      const button=document.createElement('button')
      button.id='aim-open'
      button.textContent='成品对照'
      button.onclick=()=>{
        history.replaceState({aim:true},'','./')
        location.reload()
      }
      document.querySelector('#motion-open').after(button)
    }).catch(()=>{})
  }
  document.querySelector("#camera-open").onclick = async () => {
    const { openCameraLab } = await import("./lab/camera-view.js")
    openCameraLab()
  }
  const trail = createTrail()
  const traceToggle = document.querySelector('#trace-toggle')
  const views = document.querySelector('#working-view')
  let mode = 'A'
  for (const [i,button] of Array.from(views.children).entries()) {
    button.onclick = () => {
      mode = 'ABCD'[i]
      for (const b of views.children) b.setAttribute('aria-pressed',String(b===button))
      activeRecording?.mark('view-'+mode,performance.now())
      draw()
    }
  }
  let showTrace, activeRecording
  document.querySelector('#trace').onclick = () => {
    showTrace = traceToggle.checked = !showTrace
    activeRecording?.mark(showTrace ? 'trace-on' : 'trace-off',performance.now())
    trail.reset(true,showTrace)
  }
  const tray = document.querySelector('#playtest-tools')
  const surfaceTools = document.querySelector('#surface-tools')
  const debug = document.querySelector('#debug')
  tray.querySelector('summary').append(debug.firstElementChild.cloneNode(true))
  document.addEventListener('pointerdown',event=>{
    if (tray.open && !tray.contains(event.target)) tray.open = false
  })
  tray.onkeydown = event => {
    if (event.key==='Escape') tray.open = false
  }
  const snapshot = document.querySelector('#snapshot')
  const copy = document.querySelector('#copy')
  const download = document.querySelector('#download')
  const summary = document.querySelector('#summary')
  const fallback = document.querySelector('#fallback')
  const log = document.querySelector('#log')
  function clearFile(link) {
    if (link.protocol==='blob:') URL.revokeObjectURL(link.href)
    link.removeAttribute('href')
  }
  function setFile(link,text) {
    clearFile(link)
    link.download = 'soft-serve-v2-'+Date.now()+'.txt'
    link.href = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  }
  // Capture an empty-cone motion test without ending the current recording.
  snapshot.onclick = () => {
    if (!activeRecording) return false
    setFile(snapshot,activeRecording.exportText(performance.now()))
  }
  const review=document.querySelector('#turn-review')
  review.onclick=async ()=>{
    const text=report
    const { reviewTurns }=await import('./lab/turn-review.js')
    if (text && text===report) reviewTurns(text)
  }
  let report
  copy.onclick = async () => {
    const text = report
    try {
      await navigator.clipboard.writeText(text)
      if (text === report) copy.textContent = '轨迹已复制'
    } catch {
      if (text !== report) return
      log.value = text
      fallback.showModal()
      log.focus()
      log.select()
    }
  }
  fallback.onclose = () => { log.value = '' }
  const choices = document.querySelectorAll('[data-algorithm]')
  const recipes = document.querySelectorAll('#cream-mode button')
  const flowPanel = document.querySelector('#flow-mode')
  const flows = flowPanel.querySelectorAll('button')
  let flowMode, physical = true
  function selectFlow(button) {
    flowMode = button.dataset.flow
    for (const choice of flows) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of flows) button.onclick = () => selectFlow(button)
  selectFlow(flowPanel.querySelector(`[data-flow="${servingDefaults.flowMode}"]`))
  function selectCream(button) {
    physical = button.dataset.cream === 'physical'
    flowPanel.hidden = !physical
    for (const choice of recipes) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of recipes) button.onclick = () => selectCream(button)
  const defaultAlgorithm = document.querySelector(`#hand-mode [data-algorithm="${servingDefaults.algorithm}"]`)
  let selected
  function selectAlgorithm(button) {
    selected = button
    for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button))
  }
  for (const button of choices) button.onclick = () => selectAlgorithm(button)
  selectAlgorithm(defaultAlgorithm)
  const settings = document.querySelector('#experiments')
  debug.onclick = () => settings.showModal()
  settings.querySelector('#settings-done').onclick = () => settings.close()
  settings.querySelector('section').addEventListener('click',event=>{
    if (event.target.closest('button')) settings.close()
  },true)

  document.querySelector('#circles-open').onclick = ()=>{
    history.replaceState({circles:true},'','./')
    location.reload()
  }
  document.querySelector('#wafer-open').onclick = ()=>{
    history.replaceState({wafer:true},'','./')
    location.reload()
  }

  const lab = document.querySelector('#lab-open')
  lab.onclick = async () => {
    lab.disabled = true
    try {
      const { openLab } = await import('./lab/index.js')
      if (!debug.hidden) openLab()
    } finally {
      lab.disabled = false
    }
  }

  function begin(options,recipe,look) {
    const started = performance.now()
    const recording = createRecording(started)
    recording.mark(physical ? 'cream-physical' : 'cream-classic',started)
    if (physical) {
      recording.mark('flow-'+recipe,started)
      recording.mark('short-start',started)
      if (look) recording.mark('petal-middle',started)
    }
    if (options.free) recording.mark(selected.dataset.algorithm,started)
    views.hidden = false
    snapshot.href = '#'
    snapshot.hidden = false
    recording.mark('view-'+mode,started)
    activeRecording = recording
    showTrace = traceToggle.checked
    recording.mark(showTrace ? 'trace-on' : 'trace-off',started)
    trail.reset(showTrace,showTrace)
    return recording
  }
  function stopRecording() {
    views.hidden = true
    snapshot.hidden = true
    clearFile(snapshot)
    activeRecording = null
    trail.reset(false)
  }
  function finish(recording,manual) {
    stopRecording()
    report = recording.exportText(performance.now())
    const label = manual ? '手动模拟' : selected.textContent+' · '+recording.samples+' 点'
    summary.textContent = '轨迹 v2 · '+(showTrace ? '有图' : '无图')+' · '+label+(recording.skipped ? ' · 超限截断' : '')
    setFile(download,report)
    review.hidden = manual || !!recording.skipped || !report.includes(",down\n")
    copy.textContent = '复制轨迹'
    surfaceTools.append(...document.querySelectorAll('#live-milk, #finish-edges'))
    tray.hidden = false
  }
  function reset() {
    stopRecording()
    clearFile(download)
    tray.open = false
    tray.hidden = true
    document.body.append(...surfaceTools.children)
    report = null
    flowPanel.hidden = !physical
    debug.hidden = false
  }
  return {
    begin, finish, reset, milkControls,
    get extendStream() { return mode==='A' || mode==='D' },
    framing(focus) { return mode==='D' ? towerFrame(focus) : undefined },
    showView(camera,focus) { showWorkingView(camera,focus,mode) },
    hide() { debug.hidden = true },
    recenter() { trail.reset(showTrace,showTrace) },
    update(point,time,held,volume) { if (showTrace) trail.update(point,time,held,volume) },
    get algorithm() { return selected.dataset.algorithm },
    get physical() { return physical },
    get flowMode() { return flowMode }
  }
}
