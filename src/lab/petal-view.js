import { Mesh } from 'three'
import { coneScale, lipY } from './cone-contact.js'
import { petalGeometry, petalMaterial } from './petal-sample.js'
import { setupTrial } from './shadow-trial.js'
import './petal.css'

const firstPair = [
  {mode:'base',label:'原版截面',hint:'观察原来每条棱的宽度和凹槽的深浅'},
  {mode:'petal',label:'A 薄边宽面',hint:'看薄薄的棱边如何过渡到饱满的弧面'},
  {mode:'bend',label:'B 转弯受压',hint:'看转弯处的内侧挤压和外侧舒展'}
]

const shoulders = [
  {mode:'bend',label:'B 薄棱',hint:'观察亮边与圆润主体之间的转折'},
  {mode:'middle',label:'中间版',hint:'看正面转弯处的棱边，还像贴上去的薄片吗？'},
  {mode:'broad',label:'C 宽棱',hint:'看棱边是否自然地连进了主体'}
]

export function showPetals(cup,controls,draw,compareWidth=false,lighting=null) {
  const variants = compareWidth ? shoulders : firstPair
  const version = compareWidth ? 'N16.8' : 'N16.2'
  let folded = compareWidth
  const canvas = controls.domElement
  document.documentElement.lang = 'zh-CN'
  document.title = version+' · 奶油造型'
  document.body.classList.add('petals')
  canvas.insertAdjacentHTML('beforebegin',`
    <header class="petal-head">
      <a href="./"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>返回</a>
      <strong>奶油造型 <small>${version}</small></strong>
      <button>重置视角</button>
    </header>`)
  canvas.insertAdjacentHTML('afterend',`
    <section class="petal-panel" aria-label="奶油造型对照">
      ${lighting ? `<div class="petal-modes petal-light" role="group" aria-label="光照对照">
        <button>新版光照</button><button>旧版光照</button>
        <button id="shadow-run">测四档帧率</button>
      </div>
      <div class="petal-modes finish-modes" role="group" aria-label="材质对照">
        <button>A 原版</button><button>B 柔光</button><button>C 乳脂</button><button>D 湿润</button>
      </div>
      <div class="petal-modes shadow-modes" role="group" aria-label="阴影对照" hidden>
        <button>A 模拟</button><button>B 地面</button><button>C 地面＋自阴影</button>
      </div>` : ''}
      <p aria-live="polite"></p>
      <div class="petal-modes petal-shapes" role="group" aria-label="选择造型">
        ${variants.map(v=>`<button>${v.label}</button>`).join('')}
      </div>
      <div class="petal-actions">
        <button id="petal-detail"></button>
        <button id="petal-compare"></button>
      </div>
      <small>${lighting ? '<button id="trial-switch">阴影实验</button>' : '单指旋转 · 双指缩放'}${compareWidth ? '<button id="petal-path">换成三圈</button>' : ''}</small>
    </section>`)

  const buttons = document.querySelectorAll('.petal-shapes button')
  const hint = document.querySelector('.petal-panel p')
  const detail = document.querySelector('#petal-detail')
  const peek = document.querySelector('#petal-compare')
  const shapes = new Map()
  function geometry(mode) {
    const key = mode+folded
    if (!shapes.has(key)) shapes.set(key,petalGeometry(mode,folded))
    return shapes.get(key)
  }
  let selected = compareWidth ? 1 : variants.length-1, comparing = false, close = false
  const cream = new Mesh(geometry(variants[selected].mode),petalMaterial())
  cream.scale.setScalar(1/coneScale)
  cream.position.y = lipY
  cup.add(cream)
  const trialHint = lighting && setupTrial(cup,cream,controls,lighting,draw,hint)

  function display() {
    // Both endpoints compare against the middle option.
    const adjacent = selected===1 ? 0 : 1
    const active = comparing ? adjacent : selected
    cream.geometry = geometry(variants[active].mode)
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===active)))
    hint.textContent = lighting ? trialHint() : variants[active].hint
    const label = variants[adjacent].label.split(' ')[0]
    peek.textContent = comparing ? '松开返回' : '按住看 '+label
    draw()
  }
  buttons.forEach((button,i)=>{
    button.onclick = ()=>{
      comparing = false
      selected = i
      display()
    }
  })
  function compare(active) {
    if (comparing===active) return
    comparing = active
    display()
  }
  peek.onpointerdown = event=>{
    if (!event.isPrimary || event.button!==0) return
    peek.setPointerCapture(event.pointerId)
    compare(true)
  }
  peek.onkeydown = event=>{
    if (event.key===' ' || event.key==='Enter') compare(true)
  }
  function restore() { compare(false) }
  peek.onpointerup = peek.onpointercancel = peek.onlostpointercapture = restore
  peek.onkeyup = peek.onblur = restore
  window.addEventListener('blur',restore)
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) restore() })

  controls.minDistance = 3.4
  controls.enableDamping = false
  function frame(zoom,reset=false) {
    close = zoom
    detail.textContent = close ? '看全貌' : '看细节'
    const direction = controls.object.position.sub(controls.target)
    if (reset) direction.set(.16,.21,1)
    controls.target.set(0,folded ? (close ? 2.14 : .89) : (close ? 2.58 : 1.34),0)
    direction.setLength(close ? 5.7 : folded ? 9.15 : 10.85).add(controls.target)
    controls.update()
    draw()
  }
  detail.onclick = ()=>frame(!close)
  if (compareWidth) {
    const path = document.querySelector('#petal-path')
    path.onclick = ()=>{
      folded = !folded
      path.textContent = folded ? '换成三圈' : '换成折叠'
      display()
      frame(close)
    }
  }
  document.querySelector('.petal-head button').onclick = ()=>frame(false,true)
  display()
  frame(false,true)
}
