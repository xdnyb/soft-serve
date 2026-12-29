import { createCircleRun, lapTicks, circles } from './standard-circle.js'
import { milkLook } from './live-milk.js'
import { enableModelShadow } from './model-shadow.js'
import { applyGoldenWafer } from './wafer.js'
import { lipY } from './cone-contact.js'
import './petal.css'

export function showCircles(cup,controls,draw,{renderer,lights,cone,shadow}) {
  const canvas=controls.domElement
  document.body.classList.add('petals','circle-lab')
  canvas.insertAdjacentHTML('beforebegin',`
    <header class="petal-head"><a href="./">‹ 返回</a><strong>标准圆实验</strong><button>看正面</button></header>`)
  canvas.insertAdjacentHTML('afterend',`
    <section class="petal-panel">
      <p id="circle-result"></p>
      <div class="petal-modes" aria-label="半径"></div>
      <div class="petal-modes" aria-label="出料圈数"></div>
      <div class="petal-actions">
        <button id="winding"></button><button id="start-side"></button><button id="pour-again">看过程</button>
      </div>
      <small>每圈 2 秒 · 10 mL/s · 可旋转缩放</small>
    </section>`)
  const get=s=>document.querySelector(s)
  get('.petal-head a').onclick=e=>{
    e.preventDefault()
    history.replaceState(null,'','./')
    location.reload()
  }
  shadow.visible=false
  applyGoldenWafer(cone)
  const fit=enableModelShadow(renderer,lights,cone)
  controls.minDistance=3
  controls.enableDamping=false
  controls.minPolarAngle=.0001
  const camera=controls.object
  let top=true
  function view() {
    controls.target.set(0,top?lipY:1.55,0)
    camera.position.set(0,top?lipY+10.8:2.45,top?.001:12.8)
    controls.update()
    get('.petal-head button').textContent=top?'看正面':'看俯视'
    draw()
  }
  get('.petal-head button').onclick=()=>{ top=!top; view() }
  view()
  let pattern='large',laps=1,sign=1,start=0,run,raf
  const result=get('#circle-result')
  const [patterns,turns]=document.querySelectorAll('.petal-modes')
  function options(group,choices,select) {
    for (const [value,label] of Object.entries(choices)) {
      const button=document.createElement('button')
      button.textContent=label
      button.dataset.value=value
      button.onclick=()=>{ select(value); begin() }
      group.append(button)
    }
  }
  options(patterns,{small:'小圈',medium:'中圈',large:'大圈',alternate:'大 ⇄ 小'},v=>pattern=v)
  options(turns,{1:'一圈',2:'两圈',3:'三圈',4:'四圈',5:'五圈'},v=>laps=Number(v))
  get('#winding').onclick=()=>{ sign=-sign; begin() }
  get('#start-side').onclick=()=>{ start=start?0:Math.PI/2; begin() }
  get('#pour-again').onclick=()=>begin(true)

  function begin(play=false) {
    cancelAnimationFrame(raf)
    run?.cream.dispose()
    run=createCircleRun(pattern,sign,laps,()=>milkLook(true,()=> 'D'),start)
    cup.add(run.cream.mesh)
    for (const group of [patterns,turns]) for (const button of group.children) {
      button.setAttribute('aria-pressed',String(button.dataset.value===(group===patterns?pattern:String(laps))))
    }
    get('#winding').textContent=sign===1?'顺时针 ↻':'逆时针 ↺'
    get('#start-side').textContent=start?'起点 6 点':'起点 3 点'
    get('#pour-again').textContent=play?'重新播放':'看过程'
    const radius=circles[pattern].join(' ⇄ ')+' cm'
    result.textContent='半径 '+radius+' · 正在铺料…'
    let last
    function frame(now) {
      const until=performance.now()+10
      const ticks=play?Math.max(1,Math.min(8,Math.round((now-(last??now-16))*lapTicks/2000))):Infinity
      last=now
      let done=false
      for (let i=0;i<ticks && performance.now()<until;i++) {
        if (run.advance()) { done=true; break }
      }
      if (done) {
        const m=run.finish()
        result.textContent='半径 '+radius+' · '+(m?.width?
          '左右 '+m.width.toFixed(1)+' / 前后 '+m.depth.toFixed(1)+' cm':'筒口以上暂无奶油')
        get('#pour-again').textContent='看过程'
      } else {
        const progress=Math.min(100,Math.floor(run.tick*100/run.end))
        result.textContent='半径 '+radius+' · '+(progress===100?'收尾中…':'铺料 '+progress+'%')
        if (play) run.cream.fuse()
        raf=requestAnimationFrame(frame)
      }
      if (play || done) {
        fit(run.cream.height)
        draw()
      }
    }
    draw()
    raf=requestAnimationFrame(frame)
  }
  begin()
}
