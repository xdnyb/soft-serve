import { createPhysicalCream } from '../physical-cream.js'
import { step } from './rod.js'
import { coneScale } from './cone-contact.js'
import { livePetals } from './petal-shape.js'
import { smoothFinish } from './finish-edge.js'

export const circles={
  small:[.8], medium:[1.3], large:[1.8], alternate:[1.8,.8]
}
export const lapTicks=Math.round(2/step)

// Top view of the nozzle relative to the cup. Start at three o'clock.
// Keep a common clock and connect concentric laps during the first 0.2 s.
export function circlePoint(pattern,sign,tick,start=0) {
  const radii=circles[pattern]
  const lap=Math.floor(tick/lapTicks)
  const phase=tick%lapTicks/lapTicks
  const from=radii[Math.max(0,lap-1)%radii.length]
  const to=radii[lap%radii.length]
  const u=Math.min(1,phase*10)
  const r=(from+(to-from)*u*u*(3-2*u))/coneScale
  const a=sign*2*Math.PI*phase+start
  return {x:r*Math.cos(a),y:r*Math.sin(a)}
}

// Independent of display frame rate. Snapshots and animated pours use
// identical ticks; rendering the shell never advances the physics clock.
export function createCircleRun(pattern,sign,laps,look=()=>livePetals(true),start=0) {
  const cream=createPhysicalCream('fixed10',{deferFusion:true,look})
  const end=laps*lapTicks
  let tick=0
  function advance() {
    if (tick<end) {
      const p=circlePoint(pattern,sign,tick,start)
      cream.step(p,step,true,{sourceX:p.x,roll:0,top:0,visibility:1})
    } else {
      if (tick===end) cream.pause()
      cream.settle(step,0)
    }
    tick++
    return tick>end && (!cream.moving || tick>=end+2*lapTicks)
  }
  function finish() {
    cream.fuse()
    if (cream.settledSurface) smoothFinish(cream.settledSurface)(true)
    const mesh=cream.mesh.children.find(m=>m.visible)
    if (!cream.mesh.visible || !mesh) return null
    return footprint(mesh.geometry)
  }
  return {cream,advance,finish,get tick(){return tick},end}
}

// Only the exposed cream, measured on indexed vertices in solver cm.
function footprint(g) {
  const pos=g.attributes.position, indices=g.index.array
  let left=Infinity,right=-Infinity,front=-Infinity,back=Infinity,high=-Infinity
  for(let i=0;i<g.drawRange.count;i++) {
    const k=indices[i], y=pos.getY(k)
    high=Math.max(y,high)
    if (y<0) continue
    const x=pos.getX(k), z=pos.getZ(k)
    left=Math.min(left,x)
    right=Math.max(right,x)
    back=Math.min(back,z)
    front=Math.max(front,z)
  }
  return {width:right>left?right-left:0,depth:front>back?front-back:0,high}
}
