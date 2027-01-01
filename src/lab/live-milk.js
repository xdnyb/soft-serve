import { applyGoldenWafer } from './wafer.js'
import { smoothFinish } from './finish-edge.js'
import { milkShader, softShader, softRoughness } from './milk-shader.js'
import { livePetals, petalFinish } from './petal-shape.js'
import { enableModelShadow } from './model-shadow.js'
import { litBiscuit, vanillaShader } from './warm-light.js'

export function milkLook(refine,mode) {
  return {
    ...livePetals(refine),
    roughness:mode()==='D' || mode()==='warm' ? softRoughness('D') : petalFinish.roughness,
    finishShader:shader=>{
      const finish = mode()
      if (finish==='warm') vanillaShader(shader,{live:true})
      else if (finish==='D') softShader(shader,'D')
      else milkShader(shader,finish)
    },
    finishKey:mode
  }
}

export function liveMilk(view,tools,refine,draw) {
  const {renderer,lights,cone,shadow} = view
  shadow.visible = false
  applyGoldenWafer(cone)
  const biscuits = new Map()
  for (const part of cone.children) {
    if (!part.isMesh) continue
    const original = part.material
    if (!biscuits.has(original)) biscuits.set(original,litBiscuit(original))
    part.material = biscuits.get(original)
  }
  const fit = enableModelShadow(renderer,lights,cone)
  const controls = tools?.milkControls(view,draw)
  let smoothed
  return {
    look:()=>milkLook(refine,()=>controls?.mode ?? 'warm'),
    get highResolution() { return controls?.highResolution ?? false },
    update(cream,time,held,inspect=false) {
      fit(cream?.height ?? 0)
      controls?.update(cream,time,held)
      if (!cream) smoothed = null
      const surface = inspect && cream?.settledSurface
      if (surface && surface!==smoothed) {
        smoothed = surface
        const apply = smoothFinish(surface)
        if (controls) controls.showEdges(apply)
        else apply(true)
      }
    }
  }
}
