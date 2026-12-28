import { createTrail } from './trail.js'
import { createRecording } from './recording.js'

// Loaded only for the development server and local phone builds.
export function setupPlaytest(search) {
  // Skip the entire recorder and UI so the phone can preview the player flow.
  if (new URLSearchParams(search).get('preview') === '1') return null

  document.querySelector('h1').insertAdjacentHTML('afterend',`
  <button id="debug" aria-label="调试模式" aria-pressed="false" aria-controls="tracking flow-mode cream-mode lab-open" title="调试模式">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 3h8M10 3v6L4 19a1.4 1.4 0 0 0 1.25 2h13.5A1.4 1.4 0 0 0 20 19L14 9V3M8 14h8"/>
    </svg>
  </button>
  <button id="lab-open" aria-haspopup="dialog">奶油实验室 ›</button>
  <div id="cream-mode" role="group" aria-label="制作时的奶油模型">
    <button data-cream="physical" aria-pressed="true">新奶油</button>
    <button data-cream="classic" aria-pressed="false">旧奶油</button>
  </div>
  <div id="trace" hidden>
    <svg viewBox="-70 -70 140 140" aria-label="相对筒口的落点轨迹">
      <circle r="51.7" stroke="#e4e4e8" fill="#fafafa"/>
      <circle r="33" stroke="#b6b6be" stroke-dasharray="3 4"/>
      <path stroke="#0071e3" stroke-width="2.6"/>
      <circle class="dot" r="4" fill="#0071e3" stroke="white"/>
    </svg>
    落点俯视图
  </div>
  `)
  document.querySelector('footer').insertAdjacentHTML('afterbegin',`
    <a id="download" hidden><b id="summary"></b>　保存文件 ↓</a>
    <div id="flow-mode" role="group" aria-label="新奶油出料速度" hidden>
      <button data-flow="adaptive" aria-pressed="true">自适应出料</button>
      <button data-flow="low" aria-pressed="false">固定 10 mL/s</button>
      <button data-flow="original" aria-pressed="false">原速 14 mL/s</button>
    </div>
    <div id="tracking" role="group" aria-label="制作时的体感算法" hidden>
      <button data-algorithm="size" aria-pressed="true">大小圈</button>
      <button data-algorithm="light" aria-pressed="false">轻起步</button>
      <button data-algorithm="smooth" aria-pressed="false">柔和换向</button>
      <button data-algorithm="natural" aria-pressed="false">自然跟手</button>
      <button data-algorithm="steady" aria-pressed="false">稳圈实验</button>
      <button data-algorithm="phase" aria-pressed="false">落点实验</button>
      <button data-algorithm="free" aria-pressed="false">自由轨迹</button>
      <button data-algorithm="classic" aria-pressed="false">原版</button>
    </div>
  `)
  document.querySelector('#finish').insertAdjacentHTML('beforebegin',`
      <button id="copy" hidden>复制轨迹</button>
  `)
  document.querySelector('.home-options').insertAdjacentHTML('beforeend',`
      <button id="wafer-open">威化实验</button>
  `)
  document.querySelector('#home').insertAdjacentHTML('beforeend',`
    <div class="actions home-options">
      <label>跟手铺料<input id="follow-toggle" type="checkbox" role="switch" autocomplete="off"></label>
      <label>落点俯视图<input id="trace-toggle" type="checkbox" role="switch" aria-controls="trace" autocomplete="off"></label>
    </div>
  `)
  document.querySelector('body').insertAdjacentHTML('beforeend',`
  <dialog id="fallback">
    <label for="log">长按下方记录，全选并复制</label>
    <textarea id="log" readonly></textarea>
    <form method="dialog"><button>关闭</button></form>
  </dialog>
  `)

  const status = document.querySelector('#status')
  const trail = createTrail()
  const followToggle = document.querySelector('#follow-toggle')
  const traceToggle = document.querySelector('#trace-toggle')
  let showTrace
  const copy = document.querySelector('#copy')
  const download = document.querySelector('#download')
  const summary = document.querySelector('#summary')
  const fallback = document.querySelector('#fallback')
  const log = document.querySelector('#log')
  let report
  copy.onclick = async () => {
    const text = report
    try {
      await navigator.clipboard.writeText(text)
      if (text === report) status.textContent = '轨迹已复制，可粘贴到聊天中'
    } catch {
      if (text !== report) return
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
    followToggle.disabled = !physical || flowMode!=='adaptive'
    for (const choice of flows) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of flows) button.onclick = () => selectFlow(button)
  selectFlow(flows[0])
  function selectCream(button) {
    physical = button.dataset.cream === 'physical'
    flowPanel.hidden = !debugging || !physical
    followToggle.disabled = !physical || flowMode!=='adaptive'
    for (const choice of recipes) choice.setAttribute('aria-pressed', String(choice===button))
  }
  for (const button of recipes) button.onclick = () => selectCream(button)
  const defaultAlgorithm = tracking.querySelector('[aria-pressed="true"]')
  let selected
  function selectAlgorithm(button) {
    selected = button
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
    showTrace = traceToggle.checked
    recording.mark(showTrace ? 'trace-on' : 'trace-off',started)
    trail.reset(true,showTrace)
    return recording
  }
  function finish(recording,manual) {
    trail.reset(false)
    report = recording.exportText(performance.now())
    const label = manual ? '手动模拟' : selected.textContent+' · '+recording.samples+' 点'
    summary.textContent = '轨迹 v2 · '+(showTrace ? '有图' : '无图')+' · '+label+(recording.skipped ? ' · 超限截断' : '')
    download.download = 'soft-serve-v2-'+Date.now()+'.txt'
    download.href = URL.createObjectURL(new Blob([report],{type:'text/plain;charset=utf-8'}))
    download.hidden = false
    copy.hidden = false
  }
  function reset() {
    if (download.hasAttribute('href')) URL.revokeObjectURL(download.href)
    download.removeAttribute('href')
    download.hidden = true
    report = null
    copy.hidden = true
    tracking.hidden = !debugging
    flowPanel.hidden = !debugging || !physical
    debug.hidden = false
  }
  return {
    begin, finish, reset,
    hide() { debug.hidden = tracking.hidden = flowPanel.hidden = true },
    recenter() { trail.reset(true,showTrace) },
    update(point,time) { if (showTrace) trail.update(point,time) },
    get algorithm() { return selected.dataset.algorithm },
    get physical() { return physical },
    get flowMode() { return !followToggle.disabled && followToggle.checked ? 'follow' : flowMode }
  }
}
