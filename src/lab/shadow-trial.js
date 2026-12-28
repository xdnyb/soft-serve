import { modelShadow } from './model-shadow.js'
import { creamFinish } from './cream-finish.js'
import { Mesh, PlaneGeometry, ShadowMaterial, Vector3 } from 'three'

export function shadowModes(cup,lighting) {
  const {renderer,lights,alternate,shadow,otherShadow,studio} = lighting
  const ground = new Mesh(new PlaneGeometry(40,40),
    new ShadowMaterial({color:0x30241a,opacity:.26,depthWrite:false,toneMapped:false}))
  ground.rotation.x = -Math.PI/2
  ground.position.y = shadow.position.y
  ground.receiveShadow = true
  cup.add(ground)

  // Only the first directional light (key) casts. Moving it along its
  // existing ray clears the tall sample without changing the illumination.
  const keys = [lights,alternate].map(group=>modelShadow(group).key)
  return (mode,useStudio)=>{
    const original = useStudio===studio
    const live = mode!=='A'
    shadow.visible = original && !live
    otherShadow.visible = !original && !live
    ground.visible = live && mode!=='model'
    renderer.shadowMap.enabled = live
    keys.forEach((key,i)=>{ key.castShadow = live && original===(i===0) })
    cup.traverse(part=>{
      if (!part.isMesh || part===ground || part===shadow || part===otherShadow) return
      part.castShadow = live
      part.receiveShadow = mode==='C' || mode==='model'
    })
  }
}

export function frameStats(intervals) {
  const ordered = [...intervals].sort((a,b)=>a-b)
  return {
    fps: Math.round(1000*ordered.length/ordered.reduce((sum,t)=>sum+t,0)),
    p95: Math.round(ordered[Math.ceil(.95*ordered.length)-1])
  }
}

export function setupTrial(cup,cream,controls,lighting,draw,hint) {
  const apply = shadowModes(cup,lighting)
  const finishes = {A:cream.material,B:creamFinish('B'),C:creamFinish('C'),D:creamFinish('D')}
  const lights = document.querySelectorAll('.petal-light button:not(#shadow-run)')
  const run = document.querySelector('#shadow-run')
  const toggle = document.querySelector('#trial-switch')
  const finishRow = document.querySelector('.finish-modes')
  const shadowRow = document.querySelector('.shadow-modes')
  const finish = {row:finishRow,modes:Object.keys(finishes),selected:'C',label:'测四档帧率'}
  const shadow = {row:shadowRow,modes:['A','B','C'],selected:'C',label:'测三档帧率'}
  let studio = lighting.studio, trial = finish
  function description() {
    return trial===finish ? '看奶油暗部的颜色、转弯处的亮带和光泽' : '对比筒底投影、奶油折缝和筒口暗部'
  }
  function show(mode) {
    cream.material = trial===finish ? finishes[mode] : finishes.A
    apply(trial===finish ? 'model' : mode,studio)
    Array.from(trial.row.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(mode===trial.modes[i])))
    draw()
  }
  function illuminate(value) {
    studio = value
    lighting.select(studio)
    lights.forEach((b,i)=>b.setAttribute('aria-pressed',String(studio===(i===0))))
    show(trial.selected)
    hint.textContent = description()
  }
  for (const item of [finish,shadow]) {
    Array.from(item.row.children).forEach((b,i)=>{
      b.onclick = ()=>{
        item.selected = item.modes[i]
        show(item.selected)
      }
    })
  }
  toggle.onclick = ()=>{
    trial = trial===finish ? shadow : finish
    finishRow.hidden = trial!==finish
    shadowRow.hidden = trial!==shadow
    toggle.textContent = trial===finish ? '阴影实验' : '材质实验'
    run.textContent = trial.label
    hint.textContent = description()
    show(trial.selected)
  }
  lights.forEach((b,i)=>{ b.onclick = ()=>illuminate(i===0) })
  illuminate(studio)

  setupBenchmark(run,controls,lighting,draw,hint,show,()=>trial)
  return description
}

export function setupBenchmark(run,controls,lighting,draw,hint,show,getTrial) {
  let stop
  run.onclick = ()=>{
    if (stop) return stop()
    const trial = getTrial()
    const {modes,selected} = trial
    const position = controls.object.position
    const start = position.clone(), axis = new Vector3(0,1,0)
    const results = [], intervals = []
    const locked = document.querySelectorAll('.petal-head button,.petal-panel button:not(#shadow-run),canvas')
    locked.forEach(el=>{ el.inert = true })
    run.textContent = '停止测试'
    let warmup, begin, previous
    function next() {
      const mode = modes[results.length]
      show(mode)
      hint.textContent = mode+' · 预热中'
      warmup = begin = undefined
      intervals.length = 0
      position.copy(start)
    }
    stop = ()=>{
      lighting.animate(null)
      position.copy(start)
      show(selected)
      locked.forEach(el=>{ el.inert = false })
      run.textContent = trial.label
      hint.textContent = results.length===modes.length
        ? 'FPS/P95ms '+results.join('  ') : '测试已停止'
      stop = null
    }
    next()
    lighting.animate(time=>{
      warmup ??= time
      if (time-warmup<700) return draw()
      if (begin===undefined) {
        begin = time
        hint.textContent = modes[results.length]+' · 匀速旋转测速中'
      } else intervals.push(time-previous)
      previous = time
      const turn = (time-begin)/3000
      if (turn>=1) {
        const {fps,p95} = frameStats(intervals)
        results.push(modes[results.length]+' '+fps+'/'+p95)
        return results.length===modes.length ? stop() : next()
      }
      position.copy(start).sub(controls.target).applyAxisAngle(axis,turn*2*Math.PI).add(controls.target)
      draw()
    })
  }
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop?.() })
  window.addEventListener('resize',()=>stop?.())
}
