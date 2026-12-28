import { smoothFinish } from './finish-edge.js'
import { milkShader } from './milk-shader.js'
import { livePetals } from './petal-shape.js'
import { enableModelShadow } from './model-shadow.js'

export function milkLook(refine,mode) {
  return {...livePetals(refine),finishShader:shader=>milkShader(shader,mode()),finishKey:mode}
}

export function liveMilk(view,tools,refine,draw) {
  const {renderer,lights,cone,shadow} = view
  shadow.visible = false
  const fit = enableModelShadow(renderer,lights,cone)
  let mode = 'C', button, rate, current, start, frames
  let edges, applyEdge, highResolution = false
  function selectEdge(index) {
    applyEdge(index!==0)
    Array.from(edges.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
    highResolution = index===2
    view.resize()
  }
  if (tools) {
    edges = document.createElement('div')
    edges.id = 'finish-edges'
    edges.hidden = true
    edges.setAttribute('role','group')
    edges.setAttribute('aria-label','成品边缘对照')
    edges.innerHTML = '<button>原边</button><button>平滑</button><button>平滑＋高清</button>'
    Array.from(edges.children).forEach((b,i)=>{ b.onclick = ()=>selectEdge(i) })
    document.body.append(edges)
    button = document.createElement('button')
    button.id = 'live-milk'
    button.hidden = true
    button.innerHTML = '<span>乳脂</span><small></small>'
    button.setAttribute('aria-label','切换乳脂与原版材质')
    button.setAttribute('aria-pressed','true')
    document.body.append(button)
    rate = button.lastElementChild
    button.onclick = ()=>{
      mode = mode==='C' ? 'A' : 'C'
      button.firstElementChild.textContent = mode==='C' ? '乳脂' : '原版'
      button.setAttribute('aria-pressed',String(mode==='C'))
      current.material.needsUpdate = true
      start = undefined
      rate.textContent = ''
      draw()
    }
  }
  return {
    look:()=>milkLook(refine,()=>mode),
    get highResolution() { return highResolution },
    update(cream,time,held,inspect=false) {
      fit(cream?.height ?? 0)
      if (!button) return
      current = cream
      if (button.hidden!==!cream) button.hidden = !cream
      if (!cream) {
        rate.textContent = ''
        edges.hidden = true
        applyEdge = null
        if (highResolution) {
          highResolution = false
          view.resize()
        }
      } else if (inspect && !applyEdge && cream.settledSurface) {
        applyEdge = smoothFinish(cream.settledSurface)
        edges.hidden = false
        selectEdge(1)
      }
      if (!held) {
        start = undefined
      } else if (start===undefined) {
        start = time
        frames = 0
        rate.textContent = ''
      } else {
        frames++
        if (time-start<500) return
        rate.textContent = Math.round(1000*frames/(time-start))+' FPS'
        start = time
        frames = 0
      }
    }
  }
}
