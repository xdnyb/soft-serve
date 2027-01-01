import { softRoughness } from './milk-shader.js'

// The playtest entry owns the material switch, edge comparison and frame counter.
export function milkControls(view,draw) {
  let mode = 'warm', current, start, frames
  let applyEdge, highResolution = false
  function selectEdge(index) {
    applyEdge(index!==0)
    Array.from(edges.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
    highResolution = index===2
    view.resize()
  }
  const edges = document.createElement('div')
  edges.id = 'finish-edges'
  edges.hidden = true
  edges.setAttribute('role','group')
  edges.setAttribute('aria-label','成品边缘对照')
  edges.innerHTML = '<button>原边</button><button>平滑</button><button>平滑＋高清</button>'
  Array.from(edges.children).forEach((b,i)=>{ b.onclick = ()=>selectEdge(i) })
  document.body.append(edges)
  const button = document.createElement('button')
  button.id = 'live-milk'
  button.hidden = true
  button.innerHTML = '<span>暖影</span><small></small>'
  button.setAttribute('aria-label','切换暖影与原版材质')
  button.setAttribute('aria-pressed','true')
  document.body.append(button)
  const rate = button.lastElementChild
  button.onclick = ()=>{
    mode = mode==='warm' ? 'A' : 'warm'
    button.firstElementChild.textContent = mode==='warm' ? '暖影' : '原版'
    button.setAttribute('aria-pressed',String(mode==='warm'))
    current.material.roughness = softRoughness(mode==='warm'?'D':mode)
    current.material.needsUpdate = true
    start = undefined
    rate.textContent = ''
    draw()
  }
  return {
    get mode() { return mode },
    get highResolution() { return highResolution },
    showEdges(apply) {
      applyEdge = apply
      edges.hidden = false
      selectEdge(1)
    },
    update(cream,time,held) {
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
