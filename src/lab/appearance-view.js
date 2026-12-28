import { Mesh } from 'three'
import { coneScale, lipY } from './cone-contact.js'
import { sampleGeometry, sampleMaterial } from './appearance.js'
import './appearance.css'

export function showAppearance(cup,controls,draw) {
  const canvas = controls.domElement
  document.documentElement.lang = 'zh-CN'
  document.title = 'N16 · 奶油对照'
  document.body.classList.add('n16')
  canvas.insertAdjacentHTML('beforebegin',`
    <header class="appearance-header">
      <a href="./">‹ 返回</a>
      <strong>奶油对照 <small>N16</small></strong>
      <button type="button" id="reset-view">重置视角</button>
    </header>`)
  canvas.insertAdjacentHTML('afterend',`
    <section class="appearance-panel" aria-label="奶油外观">
      <p id="appearance-tip" aria-live="polite">轻点开关，可叠加效果 · 拖动旋转，双指缩放</p>
      <div class="appearance-options">
        <button aria-pressed="true">
          <svg viewBox="0 0 24 24"><path d="M12 2 Q14 8 21 7 Q16 12 21 17 Q14 16 12 22 Q10 16 3 17 Q8 12 3 7 Q10 8 12 2Z"/></svg>
          六角星
        </button>
        <button aria-pressed="true">
          <svg viewBox="0 0 24 24"><path d="M4 4v16M20 4v16M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3"/></svg>
          加粗
        </button>
        <button aria-pressed="true">
          <svg viewBox="0 0 24 24"><path d="M10 4Q11 12 18 13Q11 14 10 22Q9 14 2 13Q9 12 10 4ZM19 2v6m-3-3h6"/></svg>
          柔光
        </button>
        <button aria-pressed="true">
          <svg viewBox="0 0 24 24" stroke-width="2.8"><path d="M5 5h.1M12 5h.1M19 5h.1M8.5 12h.1M15.5 12h.1M5 19h.1M12 19h.1M19 19h.1"/></svg>
          细纹
        </button>
      </div>
      <div class="appearance-actions">
        <button id="close-up" aria-pressed="false">看细节</button>
        <button id="original-view">按住看原版</button>
      </div>
    </section>`)
  const panel = document.querySelector('.appearance-panel')
  const buttons = [...panel.querySelectorAll('.appearance-options button')]
  const hints = ['六条棱之间的凹槽更深，截面积保持一致','直径增加 18%，观察层与层会不会挤成一团',
    '观察亮面的光泽和接缝处的暖色阴影','点「看细节」观察表面的细小颗粒']
  const tip = panel.querySelector('p')
  const peek = panel.querySelector('#original-view')
  const closeUp = panel.querySelector('#close-up')
  const shapes = new Map(), finishes = new Map()
  let cream, comparing = false, close = false
  function display() {
    const [star,thick,soft,grain] = buttons.map(b=>!comparing && b.getAttribute('aria-pressed')==='true')
    const shape = Number(star)+2*thick, finish = Number(soft)+2*grain
    if (!shapes.has(shape)) shapes.set(shape,sampleGeometry(star,thick))
    if (!finishes.has(finish)) finishes.set(finish,sampleMaterial(soft,grain))
    if (!cream) {
      cream = new Mesh(shapes.get(shape),finishes.get(finish))
      cream.scale.setScalar(1/coneScale)
      cream.position.y = lipY
      cup.add(cream)
    } else {
      cream.geometry = shapes.get(shape)
      cream.material = finishes.get(finish)
    }
    peek.disabled = !(comparing || shape || finish)
    draw()
  }
  buttons.forEach((button,i)=>{
    button.onclick = ()=>{
      const on = button.getAttribute('aria-pressed')!=='true'
      button.setAttribute('aria-pressed',String(on))
      display()
      tip.textContent = peek.disabled ? '当前为原版，轻点任一项开始对照' :
        on ? hints[i] : '已关闭'+button.textContent.trim()+'，其余选项保持不变'
    }
  })
  function compare(active) {
    if (active===comparing) return
    comparing = active
    peek.textContent = active ? '原版 · 松开返回' : '按住看原版'
    display()
  }
  peek.onpointerdown = event=>{
    if (!event.isPrimary || event.button!==0) return
    peek.setPointerCapture(event.pointerId)
    compare(true)
  }
  peek.onkeydown = e=>{ if (e.key===' ' || e.key==='Enter') compare(true) }
  peek.onkeyup = peek.onlostpointercapture = peek.onpointercancel = peek.onblur = ()=>compare(false)
  window.addEventListener('blur',()=>compare(false))
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) compare(false) })

  controls.minDistance = 3.4
  controls.enableDamping = false
  function frame(detail,reset=false) {
    close = detail
    closeUp.setAttribute('aria-pressed',String(close))
    closeUp.textContent = close ? '看全貌' : '看细节'
    const camera = controls.object
    const direction = camera.position.sub(controls.target)
    if (reset) direction.set(.16,.21,1)
    // Keep the viewing direction when switching between cream and full cone.
    controls.target.set(0,close ? 2.58 : 1.34,0)
    direction.setLength(close ? 5.7 : 10.85).add(controls.target)
    controls.update()
    draw()
  }
  closeUp.onclick = ()=>frame(!close)
  document.querySelector('#reset-view').onclick = ()=>frame(false,true)
  display()
  frame(false,true)
}
