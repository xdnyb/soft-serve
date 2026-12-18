import { CreamLab, defaults } from './rod.js'
import { createScene } from './scene.js'
import './style.css'

const settings = [
  ['flow','出料速度',6,26,1,' mL/s'],
  ['gap','出料距离',2,9,.5,' cm'],
  ['stiffness','硬度',0,100,1,'%'],
  ['adhesion','黏附程度',0,100,1,'%']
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
    <div class="meter"><small>累计出料</small><div><b>0.0</b> mL</div><time>0.0 s</time></div>
    <label class="bonding">临时黏结<input type="checkbox" role="switch" name="bonding"></label>
    <div class="help"></div>
  </div>
  <section>
    <div class="sliders">${settings.map(([key,label,min,max,step])=>`
      <label>${label}<output></output>
        <input aria-label="${label}" type="range" name="${key}" min="${min}" max="${max}" step="${step}">
      </label>`).join('')}
    </div>
    <div class="buttons">
      <button class="feed" autofocus>按住出料</button>
      <button class="clear">清空</button>
    </div>
  </section>`
document.body.append(dialog)
const get = selector => dialog.querySelector(selector)
const canvas = get('canvas'), feed = get('.feed')
const model = new CreamLab()
const scene = createScene(canvas)
const hint = matchMedia('(pointer: fine)').matches ? '按住空格出料，拖动画面移动平台' : '按住出料键并拖动，或用另一指移动平台'
let frame, last, owner, drag

function refresh() {
  feed.disabled = model.full
  feed.toggleAttribute('data-held',!!model.active)
  feed.textContent = model.full ? '已达上限' : model.active ? '松开停止' : '按住出料'
  const showHint = !model.active && model.volume === 0
  get('.help').textContent = model.full ? '本轮实验已满，清空后可以继续' : showHint ? hint : ''
}

function advance() {
  const now = performance.now()
  if (last !== undefined) model.advance(Math.min((now-last)/1000,.1))
  last = now
  if (model.full && owner !== undefined) {
    owner = undefined
    refresh()
  }
}
function draw() {
  advance()
  scene.draw(model)
  get('.meter b').textContent = model.volume.toFixed(1)
  get('time').textContent = model.seconds.toFixed(1)+' s'
  if (model.moving) frame = requestAnimationFrame(draw)
  else frame = last = undefined
}
function wake() {
  if (!dialog.open) return
  if (frame === undefined) {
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
  refresh()
  wake()
}
for (const element of [feed,canvas]) {
  element.oncontextmenu = event => event.preventDefault()
  element.onpointerdown = event => {
    if (event.button !== 0) return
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
      .clampLength(0,6.4)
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
  if (event.code !== 'Space' || event.target.matches('button:not(.feed)')) return
  event.preventDefault()
  if (!event.repeat) press('space')
}
dialog.onkeyup = event => {
  if (event.code === 'Space' && owner==='space') stop()
}
function cancel() {
  drag = undefined
  stop()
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
get('.back').onclick = () => dialog.close()
dialog.onclose = () => {
  cancel()
  cancelAnimationFrame(frame)
  frame = last = undefined
}
get('.clear').onclick = () => {
  clear()
  feed.focus()
}
const bonding = get('input[name=bonding]')
bonding.onchange = () => {
  advance()
  model.settings.bonding = bonding.checked
  wake()
}
function resetSettings() {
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
get('.defaults').onclick = resetSettings
resetSettings()
export function openLab() {
  dialog.showModal()
  clear()
  resize()
}
