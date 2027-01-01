// Counterfactual pours on exactly the same upper layers. No sensor estimator,
// easing of the hand or change of flow. Positions are relative to the rim.
import { ServingModel } from '../src/physical-cream.js'
import { servingDefaults } from '../src/serve.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'
import { circlePoint, circles, lapTicks } from '../src/lab/standard-circle.js'

export const hz=60, startFrame=1400, endFrame=30*hz
const band=5 // cm above the rim
const length=2*hz, ramp=.3*hz
const smallScale=circles.small[0]/circles.medium[0]
const height=m=>(m.height-lipY)*coneScale

// Tag the existing upper layer once, then follow those same nodes across
// link splits. This is a position sample, not an exact centre of mass.
export function markTop(m) {
  const top=[]
  for (const s of m.strands) for (const n of s.nodes) {
    if (n.inBore || n.overhang>=1 || n.p.y<band) continue
    if (s===m.active && !n.contact && !n.neighbors.size && n.imprint<.01) continue
    top.push(n)
  }
  if (!top.length) throw Error('No upper layer at this time')
  const x=top.reduce((v,n)=>v+n.p.x-m.plate.x,0)/top.length
  const z=top.reduce((v,n)=>v+n.p.z-m.plate.z,0)/top.length
  const offset=Math.hypot(x,z)
  if (!(offset>1e-6)) throw Error('No measurable lean')
  return {top,offset,axis:{x:x/offset,z:z/offset}}
}

// Move the centre OR contract about the rim centre, keeping the angular
// clock. Positive shift moves the landing point toward the lean.
export function pointAt(frame,at,axis,shift=0,tuck) {
  const p=circlePoint('medium',1,frame*lapTicks/length)
  const elapsed=frame-at+1
  const hold=tuck==='hold'
  if ((!shift && !tuck) || elapsed<=0 || (!hold && elapsed>=length)) return p
  const u=Math.min(1,elapsed/ramp,hold ? 1 : (length-elapsed)/ramp)
  if (tuck) {
    const scale=1+(smallScale-1)*u*u*(3-2*u)
    return {x:p.x*scale,y:p.y*scale}
  }
  const move=shift*u*u*(3-2*u)/coneScale
  return {x:p.x+axis.x*move,y:p.y+axis.z*move}
}

export function balanceRun({at=startFrame,shift=0,tuck,finishLap=false,observe}={}) {
  if (!Number.isInteger(at) || at<=0 || at+length>endFrame || !Number.isFinite(shift)) throw Error('Invalid intervention')
  if (tuck!==undefined && (shift!==0 || !['lap','hold'].includes(tuck))) throw Error('Choose either a shift or a smaller circle')
  const m=new ServingModel(servingDefaults.flowMode)
  const stop=finishLap ? at+length : endFrame
  let mark,initial,halfAt=null,below=0,minimum=Infinity,maxOffset=0
  for (let i=0;i<stop;i++) {
    const p=pointAt(i,at,mark?.axis,shift,tuck)
    m.move(p,0)
    m.press()
    m.advance(1/hz)
    if (!m.active || !Number.isFinite(height(m)) || Math.abs(m.volume-10*(i+1)/hz)>1e-6) throw Error('Invalid pour')
    if (i+1<at) continue
    if (i+1===at) {
      mark=markTop(m)
      initial=height(m)
    }
    const t=(i+1)/hz, h=height(m)
    minimum=Math.min(minimum,h)
    maxOffset=Math.max(maxOffset,Math.hypot(p.x,p.y)*coneScale)
    // Date the start of a sustained drop. Ignore momentary height dips.
    below=h<initial/2 ? below+1 : 0
    if (halfAt===null && below>=hz/4) halfAt=(i+2-below)/hz
    observe?.({t,h,discarded:m.discardedVolume,top:mark.top,plate:m.plate})
  }
  const retained=()=>mark.top.filter(n=>n.p.y>=band).length
  const snapshot=()=>({height:height(m),above:retained(),
    aboveRim:mark.top.filter(n=>n.p.y>=0).length,discarded:m.discardedVolume})
  const held=snapshot()
  m.release()
  for (let i=0;i<4*hz && m.moving;i++) m.advance(1/hz)
  const after=snapshot(), settled=!m.moving
  // A tall stack can keep sliding even after the ordinary 4 s observation.
  // Keep the early reading and check the final-lap cases again at 12 s.
  let followUp
  if (finishLap) {
    for (let i=0;i<8*hz && m.moving;i++) m.advance(1/hz)
    followUp={...snapshot(),settled:!m.moving}
  }
  return {at:at/hz,shift,tuck,stop:stop/hz,initial,offset:mark.offset,axis:mark.axis,count:mark.top.length,maxOffset,
    halfAt,minimum,ml:m.volume,held,after,settled,followUp}
}

if (import.meta.main) {
  const times=process.argv.slice(2)
  const finishLap=times[0]==='--finish', inward=times[0]==='--inward'
  if (inward || finishLap) times.shift()
  // For a final lap keep the circle small right through release.
  const moves=finishLap ? [{},{tuck:'hold'}]
    : inward ? [{},{shift:-.85},{tuck:'lap'},{tuck:'hold'}] : [{},{shift:.85},{shift:-.85}]
  for (const at of times.length ? times.map(v=>Math.round(Number(v)*hz)) : [startFrame]) {
    for (const move of moves) {
      const result=balanceRun({at,...move,finishLap})
      console.log(JSON.stringify(result,(k,v)=>typeof v==='number'?+v.toFixed(4):v))
    }
  }
}
