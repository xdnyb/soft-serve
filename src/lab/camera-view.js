import { track, integrate, fixedView } from './optical-flow.js'
import './camera.css'

export function openCameraLab() {
  if (document.querySelector('#camera-lab')) return
  const lab=document.createElement('dialog')
  lab.id='camera-lab'
  lab.innerHTML=`
    <header><button>‹ 返回</button><strong>画圈实验 04</strong><button id="origin">归中</button></header>
    <nav><button aria-pressed="true">定点对照</button><button aria-pressed="false">原双轨</button><button aria-pressed="false">实景</button></nav>
    <section hidden>
    <canvas width="480" height="640" aria-label="后摄画面及相邻帧匹配方向"></canvas>
    <div>绿点采用 · 粉点剔除 · 灰圈未匹配<br>箭头表示画面移动，手机向右时应朝左</div>
    </section>
    <section>
    <canvas width="640" height="640" aria-label="最近五秒手机移动轨迹"></canvas>
    <div id="fixed-hint">绿点跟随手机 · 先归中，再连续画三个小圈</div>
    <div id="old-hint" hidden><b style="color:#b65025">橙 · 摄像头</b>　　 <b style="color:#1761bd">蓝 · 陀螺仪校正</b></div>
    </section>
    <p role="status">开启后请允许体感和后置摄像头</p>
    <button id="camera-start">开启实验</button>
    <small>画面仅在本机计算，不保存、不上传。退出即关闭。</small>
    <video muted playsinline autoplay></video>`
  document.body.append(lab)
  lab.showModal()
  const get=s=>lab.querySelector(s)
  const video=get('video'), status=get('[role=status]'), button=get('#camera-start')
  const [live,trail]=lab.querySelectorAll('section')
  const tabs=lab.querySelectorAll('nav button')
  const grid=trail.querySelector('canvas').getContext('2d')
  const view=live.querySelector('canvas').getContext('2d')
  let mode=0, locate, lastStatus=[]
  tabs.forEach((tab,i)=>tab.onclick=()=>{
    mode=i
    live.hidden=i!==2
    trail.hidden=i===2
    get('#fixed-hint').hidden=i!==0
    get('#old-hint').hidden=i!==1
    tabs.forEach((t,j)=>t.setAttribute('aria-pressed',String(i===j)))
    if (active && lastStatus[i]) status.textContent=lastStatus[i]
    draw(performance.now())
  })
  const image=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  const samples=[]
  let stream, active=false, generation=0, callback, previous, lastTime, lastVideo
  let referenceStart, watchdog, lastFrame, lastDraw
  let paths, frames, since, fps, gyroAllowed
  function reset() {
    paths=[[],[],[]]
    locate=null
    lastStatus=[]
    previous=null
    samples.length=0
    frames=fps=0
    lastFrame=since=performance.now()
    referenceStart=since
    lastDraw=0
    draw(since)
  }
  function draw(now) {
    grid.clearRect(0,0,640,640)
    grid.fillStyle='#c2afa1'
    grid.beginPath()
    grid.arc(320,320,6,0,2*Math.PI)
    grid.fill()
    for (const [i,path] of paths.entries()) {
      while (path.length && path[0].t<now-5000) path.shift()
      if (!path.length || (mode===0)!==(i===2)) continue
      grid.strokeStyle=grid.fillStyle=i===2?'#00865e':i?'#1761bd':'#b65025'
      grid.lineWidth=i?5:11
      grid.lineJoin='round'
      grid.beginPath()
      for (const p of path) {
        if (p.move) grid.moveTo(p.x,p.y)
        else grid.lineTo(p.x,p.y)
      }
      grid.stroke()
      const p=path.at(-1)
      grid.beginPath()
      grid.arc(p.x,p.y,i?8:14,0,2*Math.PI)
      grid.fill()
    }
  }
  function clearView() {
    view.clearRect(0,0,view.canvas.width,view.canvas.height)
  }
  function preview(w,h,vectors) {
    if (live.hidden) return
    if (view.canvas.width!==4*w) view.canvas.width=4*w
    view.drawImage(image.canvas,0,0,4*w,4*h)
    view.lineCap='round'
    for (const {x,y,dx,dy,used} of vectors) {
      const matched=dx!==undefined
      const color=used?'#52ff92':matched?'#ff719d':'#ddd'
      const u=4*(x+.5+(dx??0)), v=4*(y+.5+(dy??0))
      const length=matched ? Math.hypot(dx,dy) : 0
      view.beginPath()
      // Keep dots on the current frame. Extend the tail for readability.
      if (length>.15) {
        const a=dx/length,b=dy/length,size=Math.min(50,14+length*6)
        view.moveTo(u-size*a,v-size*b)
        view.lineTo(u,v)
        view.lineTo(u-10*a+6*b,v-10*b-6*a)
        view.moveTo(u,v)
        view.lineTo(u-10*a-6*b,v-10*b+6*a)
      } else {
        view.arc(u,v,4,0,2*Math.PI)
      }
      view.strokeStyle='#000b'
      view.lineWidth=7
      view.stroke()
      view.strokeStyle=color
      view.lineWidth=3
      view.stroke()
      if (matched) {
        view.fillStyle=color
        view.beginPath()
        view.arc(u,v,4,0,2*Math.PI)
        view.fill()
      }
    }
  }
  function motion({rotationRate:r}) {
    if (!r) return
    samples.push({time:performance.now(),alpha:r.alpha,beta:r.beta,gamma:r.gamma})
    if (samples.length>120) samples.shift()
  }
  function stop(message) {
    generation++
    active=false
    clearInterval(watchdog)
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(callback)
    else cancelAnimationFrame(callback)
    window.removeEventListener('devicemotion',motion)
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    video.srcObject=null
    locate=null
    clearView()
    image.canvas.width=0
    previous=null
    samples.length=0
    button.textContent='重新开启'
    status.textContent=message
  }
  function schedule() {
    callback=video.requestVideoFrameCallback ? video.requestVideoFrameCallback(frame) : requestAnimationFrame(frame)
  }
  function frame(now,meta) {
    if (!active) return
    schedule()
    const stamp=meta?.presentedFrames ?? video.currentTime
    if (!video.videoWidth || stamp===lastVideo) return
    lastFrame=performance.now()
    lastVideo=stamp
    if (video.videoWidth>video.videoHeight) {
      clearView()
      status.textContent='请切回竖屏后归中'
      locate=null
      previous=null
      return
    }
    const h=160,w=Math.round(h*video.videoWidth/video.videoHeight)
    if (image.canvas.width!==w || image.canvas.height!==h) {
      image.canvas.width=w
      image.canvas.height=h
      locate=null
      previous=null
    }
    image.drawImage(video,0,0,w,h)
    const pixels=image.getImageData(0,0,w,h).data, gray=new Uint8Array(w*h)
    let low=255,high=0
    for (let i=0;i<gray.length;i++) {
      const k=4*i
      const value=gray[i]=(pixels[k]+2*pixels[k+1]+pixels[k+2])>>2
      low=Math.min(low,value)
      high=Math.max(high,value)
    }
    // Safari may omit captureTime. Approximate the camera pipeline delay.
    const capture=meta?.captureTime
    const time=capture>0 && capture<=now && now-capture<150 && capture>lastTime ? capture : now-50
    const rotation=integrate(samples,lastTime,time)
    const stats={}
    if (!previous) referenceStart=now
    const gap=now-lastDraw
    lastDraw=now
    // Visual tracking depends on fresh frames, not the gyro clock.
    const result=previous && gap<150 && track(previous,gray,w,h,rotation,stats)
    // Allow auto-exposure to settle before fixing the reference.
    if (!locate && now-referenceStart>500 && high-low>12 && stats.features>=5) {
      locate=fixedView(gray,w,h)
    }
    const position=locate?.(gray)
    const green=paths[2]
    if (position) {
      green.push({x:320+8*position[0],y:320+8*position[1],t:now,move:green.at(-1)?.gap || gap>=150})
    } else if (green.length) green.at(-1).gap=true
    preview(w,h,stats.vectors??[])
    previous=gray
    lastTime=time
    frames++
    if (now-since>=600) {
      fps=Math.round(frames*1000/(now-since))
      frames=0
      since=now
    }
    let outside=false
    for (const [i,d] of [result?.raw,result?.corrected].entries()) {
      const path=paths[i]
      if (!d) {
        if (path.length) path.at(-1).gap=true
        continue
      }
      const p=path.at(-1) ?? {x:320,y:320}
      const x=p.x+8*d[0], y=p.y+8*d[1]
      if (Math.max(Math.abs(x-320),Math.abs(y-320))>316) outside=true
      path.push({x,y,t:now,move:p.gap})
    }
    draw(now)
    const issue=high===low ? '画面无变化 · 灰度 '+high :
      gap>=150 ? '画面间隔过长' : stats.features<5 ? '可辨细节少' :
      stats.matches<5 ? '前后画面对不上' : '移动方向不一致'
    const rate=' · '+(fps||'…')+' 帧/秒'
    const original=!result ? issue+' · '+(stats.consistent??0)+'/'+(stats.features??0)+' 点'+rate :
      outside ? '轨迹超出范围，请点归中' :
      (rotation ? '双轨' : gyroAllowed ? '等待体感 · 仅橙线' : '未获体感 · 仅橙线')+
      ' · '+result.count+' 个追踪点'+rate
    const fixed=position ? '已对准起点画面' : !locate ? '正在找起点 · 请平拿静止片刻' : '与起点失配 · 回到原处或归中'
    lastStatus=[fixed+rate,original,original]
    status.textContent=lastStatus[mode]
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) return stop('摄像头不可用，请用 Safari 打开受信任的 HTTPS 页面')
    const id=++generation
    active=true
    reset()
    lastVideo=null
    button.textContent='停止'
    status.textContent='等待授权和画面…'
    try {
      const api=window.DeviceMotionEvent
      gyroAllowed=!!api && (!api.requestPermission || await api.requestPermission().catch(()=>null)==='granted')
      if (id!==generation) return
      if (gyroAllowed) window.addEventListener('devicemotion',motion)
      const media=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{facingMode:{exact:'environment'},width:{ideal:640},frameRate:{ideal:30}}
      })
      if (id!==generation) return media.getTracks().forEach(t=>t.stop())
      stream=media
      media.getVideoTracks()[0].onended=()=>{ if (id===generation) stop('摄像头已断开') }
      video.srcObject=media
      video.muted=true
      await video.play()
      if (id!==generation) return
      lastFrame=performance.now()
      watchdog=setInterval(()=>{
        if (performance.now()-lastFrame>1200) status.textContent='未收到连续画面 · 请停止后重新开启'
      },600)
      schedule()
    } catch (error) {
      if (id===generation) stop(error.name==='NotAllowedError' ? '请在 Safari 网站设置中允许摄像头，再试一次' :
        '后摄开启失败 · '+error.name)
    }
  }
  function hide() {
    if (document.hidden && active) stop('页面已隐藏，摄像头已关闭')
  }
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',close)
  function close() {
    stop('')
    document.removeEventListener('visibilitychange',hide)
    window.removeEventListener('pagehide',close)
    lab.remove()
  }
  lab.onclose=close
  get('header button').onclick=close
  get('#origin').onclick=reset
  button.onclick=()=>active ? stop('已停止 · 保留最后五秒轨迹') : start()
  reset()
}
