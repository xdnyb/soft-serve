import { CreamLab, defaults } from './rod.js'
import { createScene } from './scene.js'
import { comparisonSample } from './fusion.js'
import './style.css'

const settings = [
  ['flow','出料速度',6,26,1,' mL/s'],
  ['gap','出料距离',2,9,.5,' cm'],
  ['stiffness','硬度',0,100,1,'%'],
  ['adhesion','黏附程度',0,100,1,'%']
]
const modes = [
  ['original','原版','保留每一段奶油的独立表面。'],
  ['light','光影','只柔化接缝的明暗，轮廓保持原样。'],
  ['shape','形变','把接触面压平，让边缘稍微向外铺开。'],
  ['both','组合','同时调整接触形状和明暗过渡。'],
  ['shell','外壳','将各层合成一个表面，留意外侧的棱线。']
]
const dialog = document.createElement('dialog')
dialog.id = 'cream-lab'
dialog.setAttribute('aria-labelledby','lab-title')
dialog.innerHTML = `
  <header>
    <button class="back" aria-label="返回首页">
      <svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>
    </button>
    <strong id="lab-title">奶油实验室</strong>
    <button class="defaults">恢复默认</button>
  </header>
  <div class="stage">
    <canvas aria-label="拖动平台，观察奶油下落和折叠"></canvas>
    <div class="meter"><small>累计出料</small><div><b>0.0</b> mL</div><time>0.0 s</time><small class="fps"></small></div>
    <div class="options">
      <label class="bonding">临时黏结<input type="checkbox" role="switch" name="bonding"></label>
      <label>实时融合<input type="checkbox" role="switch" name="fusion"></label>
      <small class="fallback" hidden>暂用原版</small>
    </div>
    <div class="help"></div>
    <div class="samples comparison" role="group" aria-label="静态样本">
      <button data-sample="layers">两层交叠</button>
      <button data-sample="swirl">连续三圈</button>
      <button data-sample="edge">盘沿悬垂</button>
    </div>
  </div>
  <section class="live">
    <div class="vessels">
      <div role="group" aria-label="接料容器">
        <button data-container="cone" aria-pressed="true">甜筒</button>
        <button data-container="plate" aria-pressed="false">托盘</button>
      </div>
      <button class="cutaway" aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-3 15H7L4 5Zm8-3v20M5 10h7"/></svg>
        剖视
      </button>
    </div>
    <div class="sliders">${settings.map(([key,label,min,max,step])=>`
      <label>${label}<output></output>
        <input aria-label="${label}" type="range" name="${key}" min="${min}" max="${max}" step="${step}">
      </label>`).join('')}
    </div>
    <div class="buttons">
      <button class="feed" autofocus>按住出料</button>
      <button class="compare">融合对比</button>
      <button class="clear">清空</button>
    </div>
  </section>
  <section class="comparison">
    <div class="modes" role="group" aria-label="融合方案">
      ${modes.map(([key,label],i)=>`<button data-mode="${key}"><small>${['—','A','B','B+A','C'][i]}</small>${label}</button>`).join('')}
    </div>
    <p class="description" aria-live="polite"></p>
    <label class="earlier">先挤的一侧多融合一点<input type="checkbox" role="switch"></label>
    <div class="buttons">
      <button class="peek">按住看原版</button>
      <button class="resume">返回出料</button>
    </div>
  </section>`
document.body.append(dialog)
const get = selector => dialog.querySelector(selector)
const canvas = get('canvas'), feed = get('.feed')
const containers = {cone:new CreamLab('cone'),plate:new CreamLab()}
let model = containers.cone
const scene = createScene(canvas)
const pointer = matchMedia('(pointer: fine)')
const cutaway = get('.cutaway')
const containerButtons = dialog.querySelectorAll('[data-container]')
let frame, last, owner, drag
let sample, sampleName, mode, peeking
const earlier = get('.earlier input')
const fusion = get('input[name=fusion]')
const fps = get('.fps')
let started, frames
const peek = get('.peek')

function showComparison() {
  for (const button of dialog.querySelectorAll('[data-sample]')) {
    button.setAttribute('aria-pressed',button.dataset.sample===sampleName)
  }
  for (const button of dialog.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed',button.dataset.mode===mode)
  }
  earlier.disabled = !['shape','both'].includes(mode)
  peek.disabled = mode==='original'
  get('.description').textContent = peeking ? '正在查看原版，松开恢复。' : modes.find(m=>m[0]===mode)[2]
  scene.preview(sample,sample.geometry(peeking ? 'original' : mode,earlier.checked))
}
function chooseSample(name) {
  sample?.dispose()
  sampleName = name
  sample = comparisonSample(name)
  showComparison()
}
get('.compare').onclick = () => {
  cancel()
  cancelAnimationFrame(frame)
  frame = last = undefined
  dialog.classList.add('comparing')
  get('#lab-title').textContent = '融合对比'
  get('.back').setAttribute('aria-label','返回奶油实验室')
  get('.defaults').textContent = '重置视角'
  get('.help').textContent = '静态样本 · 拖动旋转，双指或滚轮缩放'
  canvas.setAttribute('aria-label','旋转和缩放奶油样本')
  mode = 'shell'
  scene.resize()
  chooseSample('swirl')
  get(`[data-mode="${mode}"]`).focus()
}
function resume() {
  if (!sample) return
  scene.stopPreview()
  sample.dispose()
  sample = peeking = undefined
  dialog.classList.remove('comparing')
  get('#lab-title').textContent = '奶油实验室'
  get('.back').setAttribute('aria-label','返回首页')
  get('.defaults').textContent = '恢复默认'
  refresh()
  resize()
  if (dialog.open) get('.compare').focus()
}
get('.resume').onclick = resume
for (const button of dialog.querySelectorAll('[data-sample]')) {
  button.onclick = () => chooseSample(button.dataset.sample)
}
for (const button of dialog.querySelectorAll('[data-mode]')) {
  button.onclick = () => { mode = button.dataset.mode; showComparison() }
}
earlier.onchange = showComparison
function setPeek(on) {
  if (!sample || !!peeking===on) return
  peeking = on
  showComparison()
}
peek.onpointerdown = event => {
  if (event.button!==0 || peek.disabled) return
  peek.setPointerCapture(event.pointerId)
  setPeek(true)
}
peek.onpointerup = peek.onpointercancel = peek.onlostpointercapture = peek.onblur = () => setPeek(false)
peek.onkeydown = peek.onkeyup = event => {
  if (event.code==='Space' || event.code==='Enter') {
    event.preventDefault()
    setPeek(event.type==='keydown')
  }
}

function refresh() {
  const vessel = model.container==='cone' ? '甜筒' : '托盘'
  canvas.setAttribute('aria-label','拖动'+vessel+'，观察奶油下落和折叠')
  const hint = pointer.matches ? '按住空格出料，拖动画面移动'+vessel : '按住出料键并拖动，或用另一指移动'+vessel
  feed.disabled = model.full
  feed.toggleAttribute('data-held',!!model.active)
  feed.textContent = model.full ? '已达上限' : model.active ? '松开停止' : '按住出料'
  const showHint = !model.active && model.volume === 0
  get('.help').textContent = model.full ? '奶油已达上限，等多余的掉落或清空' : showHint ? hint : ''
}

function advance() {
  const now = performance.now()
  if (last !== undefined) model.advance(Math.min((now-last)/1000,.1))
  last = now
  // One frame can both reach the cap and recycle a spill. A stopped
  // pour needs a fresh press even if capacity is already available.
  if (feed.disabled !== model.full || (owner !== undefined && !model.active)) {
    owner = undefined
    refresh()
  }
}
function resetRate() {
  started = undefined
  frames = 0
  fps.textContent = ''
}
function draw(now) {
  advance()
  get('.fallback').hidden = !scene.draw(model,fusion.checked,cutaway.getAttribute('aria-pressed')==='true')
  if (started===undefined) started = now
  else frames++
  if (now-started>=500) {
    fps.textContent = Math.round(1000*frames/(now-started))+' 帧/秒'
    started = now
    frames = 0
  }
  get('.meter b').textContent = model.volume.toFixed(1)
  get('time').textContent = model.seconds.toFixed(1)+' s'
  if (model.moving) frame = requestAnimationFrame(draw)
  else frame = last = undefined
}
function wake() {
  if (!dialog.open || sample) return
  if (frame === undefined) {
    resetRate()
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }
}
function press(id) {
  if (owner !== undefined || model.full) return
  advance()
  owner = id
  model.press()
  refresh()
  wake()
}
function stop() {
  if (owner === undefined) return
  advance()
  model.release()
  owner = undefined
  refresh()
  wake()
}
function clear() {
  stop()
  drag = undefined
  model.clear()
  resetRate()
  refresh()
  wake()
}
for (const element of [feed,canvas]) {
  element.oncontextmenu = event => event.preventDefault()
  element.onpointerdown = event => {
    if (sample || event.button !== 0) return
    element.setPointerCapture(event.pointerId)
    if (element === feed) press(event.pointerId)
    if (!drag || element === canvas) {
      drag = {id:event.pointerId,x:event.clientX,y:event.clientY,start:model.target.clone()}
    }
  }
  element.onpointermove = event => {
    if (drag?.id !== event.pointerId) return
    const {x,y,start} = drag
    model.target.set(start.x+(event.clientX-x)/scene.scale,0,start.z+(event.clientY-y)/scene.scale)
      .clampLength(0,model.container==='cone' ? 4.8 : 6.4)
    wake()
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    element.addEventListener(type,event => {
      if (owner === event.pointerId) stop()
      if (drag?.id === event.pointerId) drag = undefined
    })
  }
}
dialog.onkeydown = event => {
  if (sample || event.code !== 'Space' || event.target.matches('button:not(.feed),input[type=checkbox]')) return
  event.preventDefault()
  if (!event.repeat) press('space')
}
dialog.onkeyup = event => {
  if (event.code === 'Space' && owner==='space') stop()
}
function cancel() {
  setPeek(false)
  drag = undefined
  stop()
}
// Each container keeps its own pour while inactive. Share the controls
// so the two experiments can be compared with identical settings.
function selectContainer(name) {
  cancel()
  cancelAnimationFrame(frame)
  frame = last = undefined
  const settings = model.settings
  model = containers[name]
  Object.assign(model.settings,settings)
  if (!model.volume) model.nozzle = settings.gap
  for (const button of containerButtons) button.setAttribute('aria-pressed',button.dataset.container===name)
  cutaway.hidden = name!=='cone'
  refresh()
  wake()
}
for (const button of containerButtons) {
  button.onclick = () => {
    if (model.container!==button.dataset.container) selectContainer(button.dataset.container)
    feed.focus({preventScroll:true})
  }
}
cutaway.onclick = () => {
  cutaway.setAttribute('aria-pressed',cutaway.getAttribute('aria-pressed')!=='true')
  feed.focus({preventScroll:true})
  wake()
}
window.addEventListener('blur',cancel)
document.addEventListener('visibilitychange',()=> {
  if (document.hidden) cancel()
  else if (dialog.open) resize()
})
function resize() {
  if (!dialog.open) return
  scene.resize()
  wake()
}
new ResizeObserver(resize).observe(canvas)
canvas.addEventListener('webglcontextrestored',resize)
get('.back').onclick = () => sample ? resume() : dialog.close()
dialog.oncancel = event => {
  if (sample) { event.preventDefault(); resume() }
}
dialog.onclose = () => {
  cancel()
  resume()
  cancelAnimationFrame(frame)
  frame = last = undefined
}
get('.clear').onclick = () => {
  clear()
  feed.focus()
}
const bonding = get('input[name=bonding]')
fusion.onchange = () => {
  resetRate()
  wake()
}
bonding.onchange = () => {
  advance()
  model.settings.bonding = bonding.checked
  wake()
}
function resetSettings() {
  cutaway.setAttribute('aria-pressed','false')
  fusion.checked = true
  resetRate()
  bonding.checked = defaults.bonding
  bonding.onchange()
  for (const [key,,,,,unit] of settings) {
    const input = get('input[name='+key+']')
    input.value = defaults[key]
    input.oninput = () => {
      advance()
      model.settings[key] = input.valueAsNumber
      const value = input.value+unit
      input.previousElementSibling.value = value
      input.setAttribute('aria-valuetext',value)
      wake()
    }
    input.oninput()
  }
}
get('.defaults').onclick = () => sample ? scene.resetView() : resetSettings()
resetSettings()
export function openLab() {
  dialog.showModal()
  for (const container of Object.values(containers)) container.clear()
  cutaway.setAttribute('aria-pressed','false')
  selectContainer('cone')
  resize()
}
