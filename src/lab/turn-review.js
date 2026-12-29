import { replay } from '../../scripts/motion-replay.mjs'
import { coneRadius, coneScale } from './cone-contact.js'

// Keep frame clock, pour state and observed height identical in both views.
export function reviewTurns(text) {
  if (document.querySelector('#turn-lab')) return
  const compareFollow = text.includes(',follow\n') || text.includes(',axis\n')
  const modes = compareFollow ? ['axis','follow'] : ['size',text.includes(',size\n') ? 'axis' : 'direct']
  const labels = {size:'原大小圈',axis:'上版大小圈',follow:'连续跟手',direct:'自由转向'}
  const paths=modes.map(mode=>replay(text,mode).frames)
  const frames=paths[0]
  const first=frames.findIndex(f=>f.held), last=frames.findLastIndex(f=>f.held)
  const lab=document.createElement('dialog')
  lab.id='turn-lab'
  lab.innerHTML=`
    <header><button>‹ 返回</button><strong>同一次动作</strong><button>暂停</button></header>
    <p>俯视筒口 · 圆点是喷口投影<br>线条保留最近一秒，松手断开</p>
    <section>
      <figure style="color:#af5027"><canvas width="480" height="480"></canvas>${labels[modes[0]]}</figure>
      <figure style="color:#146ab8"><canvas width="480" height="480"></canvas>${labels[modes[1]]}</figure>
    </section>
    <input type="range" aria-label="回放时间">
    <div></div><p>拖动看细节 · 两边共用原成品高度</p>`
  document.body.append(lab)
  lab.showModal()
  const [back,play]=lab.querySelectorAll('button')
  back.onclick=()=>lab.close()
  const slider=lab.querySelector('input'), label=lab.querySelector('div')
  if (first<0) {
    lab.querySelector('p').textContent='这次没有持续出料的画面'
    play.hidden=slider.hidden=true
    lab.onclose=()=>lab.remove()
    return
  }
  const contexts=[...lab.querySelectorAll('canvas')].map(c=>c.getContext('2d'))
  slider.min=first
  slider.max=last
  let index=first, raf, origin
  const scale=168*coneScale/coneRadius
  function draw(i) {
    index=i
    slider.value=i
    const now=frames[i].ms
    label.textContent=((now-frames[first].ms)/1000).toFixed(2)+' 秒 · '+(frames[i].held?'出料':'松手')
    for (const [j,ctx] of contexts.entries()) {
      ctx.clearRect(0,0,480,480)
      ctx.strokeStyle='#eadcd1'
      ctx.lineWidth=4
      ctx.beginPath()
      ctx.arc(240,240,168,0,2*Math.PI)
      ctx.moveTo(224,240)
      ctx.lineTo(256,240)
      ctx.moveTo(240,224)
      ctx.lineTo(240,256)
      ctx.stroke()
      ctx.strokeStyle=ctx.fillStyle=j?'#146ab8':'#af5027'
      ctx.lineWidth=7
      ctx.lineJoin='round'
      ctx.beginPath()
      for (let k=i;k>=first && now-frames[k].ms<=1000;k--) {
        const f=paths[j][k]
        const x=240+scale*f.replayX, y=240+scale*f.replayZ
        if (k===i && f.held) {
          ctx.arc(x,y,14,0,Math.PI*2)
          ctx.fill()
          ctx.beginPath()
        }
        if (k===i || !f.held || !frames[k+1].held) ctx.moveTo(x,y)
        else ctx.lineTo(x,y)
      }
      ctx.stroke()
    }
  }
  function pause() {
    cancelAnimationFrame(raf)
    raf=undefined
    play.textContent=index===last?'重播':'播放'
  }
  function run(now) {
    while(index<last && frames[index+1].ms<=now-origin) index++
    draw(index)
    if(index===last) pause()
    else raf=requestAnimationFrame(run)
  }
  play.onclick=()=>{
    if (raf!==undefined) return pause()
    if (index===last) index=first
    origin=performance.now()-frames[index].ms
    play.textContent='暂停'
    raf=requestAnimationFrame(run)
  }
  slider.oninput=()=>{ draw(Number(slider.value)); pause() }
  lab.onclose=()=>{ pause(); lab.remove() }
  play.click()
}
