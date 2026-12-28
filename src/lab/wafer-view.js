import { Mesh } from 'three'
import { coneScale, lipY } from './cone-contact.js'
import { petalGeometry } from './petal-sample.js'
import { creamFinish, creamTemperature } from './cream-finish.js'
import { enableModelShadow } from './model-shadow.js'
import { setupBenchmark } from './shadow-trial.js'
import { waferModes, shapeModes, crustModes } from './wafer.js'
import './petal.css'

export function showWafer(cup,controls,draw,view,sample) {
  const crust = sample==='crust'
  const shapes = crust || sample==='12'
  const {cone,lights,renderer,shadow} = view
  shadow.visible = false
  const cream = new Mesh(petalGeometry('middle',true),creamFinish('C'))
  cream.position.y = lipY
  cream.scale.setScalar(1/coneScale)
  cream.castShadow = cream.receiveShadow = true
  cup.add(cream)
  enableModelShadow(renderer,lights,cone)
  let select
  if (crust) {
    crustModes(cone,{colors:true})('D')
    const finishes = {A:cream.material,B:creamTemperature('B'),C:creamTemperature('C'),D:creamTemperature('D')}
    select = mode=>{ cream.material = finishes[mode] }
  } else select = shapes ? shapeModes(cone) : waferModes(cone)
  const version = crust ? 'N16.13' : shapes ? 'N16.12b' : 'N16.11b'
  const labels = crust ? ['A 上版','B 冷暗部','C 暖交界','D 冷暖'] : shapes ? ['A 细边','B 厚边','C 粗菱格'] : ['A 原版','B 素底','C 淡烤','D 气孔']
  const trial = shapes && !crust
    ? {modes:['A','B','C'],selected:'C',label:'测三档帧率'}
    : {modes:['A','B','C','D'],selected:'D',label:'测四档帧率'}
  const canvas = controls.domElement
  document.documentElement.lang = 'zh-CN'
  document.title = version+' · 威化实验'
  document.body.classList.add('petals','wafer')
  canvas.insertAdjacentHTML('beforebegin',`
    <header class="petal-head">
      <a href="./"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>返回</a>
      <strong>威化实验 <small>${version}</small></strong>
      <button>重置视角</button>
    </header>`)
  canvas.insertAdjacentHTML('afterend',`
    <section class="petal-panel" aria-label="${crust ? '奶油冷暖对照' : '威化材质对照'}">
      <p aria-live="polite"></p>
      <div class="petal-modes" role="group" aria-label="选择方案">
        ${labels.map(label=>`<button>${label}</button>`).join('')}
      </div>
      <div class="petal-actions">
        <button id="petal-detail">${crust ? '看奶油' : '看筒身'}</button>
        ${crust ? '<button id="wafer-bottom">看筒底</button>' : ''}
        <button id="petal-compare">${shapes && !crust ? '按住看细边' : '按住看上版'}</button>
      </div>
      <small>单指旋转 · 双指缩放<button id="shadow-run">${trial.label}</button></small>
    </section>`)
  document.querySelector('.petal-head a').onclick = event=>{
    event.preventDefault()
    history.replaceState(null,'','./')
    location.reload()
  }
  const notes = crust ? {
    A:'乳脂原色 · 四档共用上版 D 甜筒',
    B:'冷暗部 · 背光面加一点蓝',
    C:'暖交界 · 向光面转入阴影时略偏暖',
    D:'冷暖 · 奶油暗部微冷，明暗交界微暖'
  } : shapes ? {
    A:'细边 · 原来的碗口、碗底和细菱格',
    B:'厚边 · 加厚碗口、碗底收边和底座',
    C:'粗菱格 · 保留斜纹，加宽凸起的格边',
  } : {
    A:'原版 · 留意筒口下方横向的亮带',
    B:'素底 · 只去掉碗身预设的深浅色带',
    C:'淡烤 · 看筒身颜色是否均匀自然',
    D:'气孔 · 转动看看细孔和碎屑的受光',
    oldC:'上版烘烤 · 松手回到淡烤',
    oldD:'上版气孔 · 松手回到新版'
  }
  const buttons = document.querySelectorAll('.petal-modes button')
  const hint = document.querySelector('.petal-panel p')
  const peek = document.querySelector('#petal-compare')
  const detail = document.querySelector('#petal-detail')
  let close = false, comparing = false
  function show(mode) {
    select(mode)
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(mode===trial.modes[i])))
    hint.textContent = notes[mode]
    draw()
  }
  buttons.forEach((b,i)=>{
    b.onclick = ()=>{
      trial.selected = trial.modes[i]
      if (crust) peek.textContent = i===0 ? '按住看冷暖' : '按住看上版'
      else if (shapes) peek.textContent = i===0 ? '按住看粗菱格' : '按住看细边'
      else peek.textContent = i<2 ? '按住看气孔' : '按住看上版'
      show(trial.selected)
    }
  })
  function restore() {
    if (!comparing) return
    comparing = false
    show(trial.selected)
  }
  peek.onpointerdown = event=>{
    if (!event.isPrimary || event.button!==0) return
    peek.setPointerCapture(event.pointerId)
    comparing = true
    show(shapes ? (trial.selected==='A' ? (crust ? 'D' : 'C') : 'A') : ['C','D'].includes(trial.selected) ? 'old'+trial.selected : 'D')
  }
  peek.onpointerup = peek.onpointercancel = peek.onlostpointercapture = restore
  window.addEventListener('blur',restore)
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) restore() })
  controls.minDistance = 2.8
  controls.enableDamping = false
  function frame(zoom,reset=false) {
    close = zoom
    detail.textContent = zoom ? '看全貌' : crust ? '看奶油' : '看筒身'
    const direction = controls.object.position.sub(controls.target)
    if (reset) direction.set(.12,.12,1)
    controls.target.set(0,zoom ? (crust ? 2.12 : shapes ? 0 : .61) : .87,0)
    direction.setLength(zoom ? (shapes ? 6.45 : 5.1) : 9.2).add(controls.target)
    controls.update()
    draw()
  }
  let bottom = false
  detail.onclick = ()=>{
    frame(!close || bottom,bottom)
    bottom = false
  }
  if (crust) document.querySelector('#wafer-bottom').onclick = ()=>{
    bottom = true
    close = false
    detail.textContent = '看奶油'
    controls.target.set(0,-1.408,0)
    controls.object.position.set(0,-5.5,.38)
    controls.update()
    draw()
  }
  document.querySelector('.petal-head button').onclick = ()=>{ bottom = false; frame(false,true) }
  setupBenchmark(document.querySelector('#shadow-run'),controls,view,draw,hint,show,()=>trial)
  show(trial.selected)
  frame(false,true)
}
