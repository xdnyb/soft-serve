import { orientation } from '../motion.js'
import { createComparison } from './bare-motion.js'
import './motion-view.css'

export function openMotionLab() {
  if (document.querySelector('#motion-lab')) return
  const lab=document.createElement('dialog')
  lab.id='motion-lab'
  lab.innerHTML=`
    <header><button>‹ 返回</button><strong>减法实验 02</strong><button id="again">重试</button></header>
    <p>像接甜筒一样握住手机，先静止。<br>看到「开始」后，向右平移一小段并停住。</p>
    <canvas width="640" height="640" aria-label="俯视手机移动对照"></canvas>
    <div><b style="color:#008365">绿 · 精简</b>　<b style="color:#195fc0">蓝 · 静止清零</b>　<label><input type="checkbox">橙 · 大小圈</label></div>
    <p role="status">只用体感 · 不开摄像头</p>
    <input type="range" aria-label="回看本次动作" min="0" max="0" hidden>
    <button id="measure">开启体感</button>
    <small>俯视方向 · 上方是远离身体 · 每轮 4 秒</small>`
  document.body.append(lab)
  lab.showModal()
  const get=s=>lab.querySelector(s)
  const status=get('[role=status]'), slider=get('[type=range]'), measure=get('#measure')
  const ctx=get('canvas').getContext('2d')
  let pose, tracker, start, last, raf, timeout, running=false, granted=false
  const rows=[], orange=get('[type=checkbox]')
  orange.onchange=()=>draw(running || !rows.length ? rows.length-1 : Number(slider.value))
  const state=row=>row.still?'蓝线判定静止':'蓝线判定移动'
  function draw(end) {
    // Zoom out by powers of two, without changing either trajectory.
    const lines=orange.checked?[2,0,4]:[0,4]
    let span=4
    for (let i=0;i<=end;i++) {
      for (const axis of lines) {
        const p=rows[i].points
        const radius=Math.max(Math.abs(p[axis]),Math.abs(p[axis+1]))
        while (Number.isFinite(radius) && radius>span) span*=2
      }
    }
    const pixel=v=>320+v*300/span
    ctx.clearRect(0,0,640,640)
    ctx.fillStyle='#83756c'
    ctx.font='22px system-ui'
    ctx.fillText('×'+(4/span).toFixed(2),18,36)
    ctx.beginPath()
    ctx.arc(320,320,5,0,Math.PI*2)
    ctx.fill()
    if (!rows[end]) return
    for (const i of lines) {
      ctx.fillStyle=ctx.strokeStyle=i===4?'#195fc0':i===2?'#b65025':'#008365'
      ctx.lineWidth=i===4?5:i===2?13:9
      ctx.lineJoin='round'
      ctx.beginPath()
      for (let k=0;k<=end;k++) {
        const p=rows[k].points
        ctx.lineTo(pixel(p[i]),pixel(p[i+1]))
      }
      ctx.stroke()
      const p=rows[end].points
      ctx.beginPath()
      ctx.arc(pixel(p[i]),pixel(p[i+1]),i===4?9:i===2?19:14,0,Math.PI*2)
      ctx.fill()
    }
  }
  function orient(e) { pose=orientation(e) }
  function stop(message) {
    running=false
    clearTimeout(timeout)
    cancelAnimationFrame(raf)
    window.removeEventListener('deviceorientation',orient)
    window.removeEventListener('devicemotion',receive)
    slider.hidden=rows.length<2
    slider.max=String(Math.max(0,rows.length-1))
    slider.value=slider.max
    measure.textContent='再试一次'
    status.textContent=message
    draw(rows.length-1)
  }
  function frame(now) {
    if (!running) return
    if (now-last>300) return stop('体感中断，请重试')
    const ms=Math.max(0,now-start)
    const points=tracker.frame(now)
    rows.push({ms,points,still:tracker.still})
    draw(rows.length-1)
    if (ms>=4000) return stop(state(rows.at(-1))+' · 拖动回看')
    status.textContent='开始 · '+(ms/1000).toFixed(1)+' 秒 · '+state(rows.at(-1))
    raf=requestAnimationFrame(frame)
  }
  function receive(e) {
    const time=performance.now()
    const state=tracker.receive(e,time,pose)
    if (state==='gap') return stop('体感中断，请重试')
    if (state!=='ready') return
    last=time
    if (start!==undefined) return
    clearTimeout(timeout)
    start=time
    raf=requestAnimationFrame(frame)
  }
  async function begin() {
    if (measure.disabled) return
    stop('等待授权…')
    if (!granted) {
      measure.disabled=true
      const request=async api=>{
        try { return !!api && (!api.requestPermission || await api.requestPermission()==='granted') }
        catch { return false }
      }
      const results=await Promise.all([window.DeviceMotionEvent,window.DeviceOrientationEvent].map(request))
      measure.disabled=false
      if (!lab.open || document.hidden) return
      if (!results.every(Boolean)) return stop('请在支持体感的手机浏览器中允许动作与方向权限')
      granted=true
    }
    rows.length=0
    pose=start=undefined
    tracker=createComparison()
    slider.hidden=true
    running=true
    draw(-1)
    measure.textContent='停止'
    status.textContent='校准中 · 保持静止'
    window.addEventListener('deviceorientation',orient)
    window.addEventListener('devicemotion',receive)
    timeout=setTimeout(()=>stop(pose?'未能校准，请静止重试':'未收到方向数据，请检查体感权限'),6500)
  }
  slider.oninput=()=>{
    const i=Number(slider.value)
    draw(i)
    status.textContent=state(rows[i])+' · '+(rows[i].ms/1000).toFixed(2)+' 秒'
  }
  measure.onclick=()=>running?stop('已停 · 可拖动回看'):begin()
  get('#again').onclick=begin
  function hide() { if (document.hidden && running) stop('已暂停，请重试') }
  document.addEventListener('visibilitychange',hide)
  get('header button').onclick=()=>lab.close()
  lab.onclose=()=>{
    stop('')
    document.removeEventListener('visibilitychange',hide)
    lab.remove()
  }
  draw(-1)
}
