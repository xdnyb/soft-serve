// Run with node scripts/stress-pour.mjs [case ...]. No device recordings needed.
import { Vector2 } from 'three'
import { servingDefaults } from '../src/serve.js'
import { createPhysicalCream } from '../src/physical-cream.js'
import { livePetals } from '../src/lab/petal-shape.js'
import { smoothFinish } from '../src/lab/finish-edge.js'
import { coneScale, coneRadius, lipY } from '../src/lab/cone-contact.js'
import { circlePoint } from '../src/lab/standard-circle.js'
import { step } from '../src/lab/rod.js'
import { trackHand } from './compare-hand.mjs'

const ease=u=>u<=0?0:u>=1?1:u**3*(10-15*u+6*u*u)
const circle=(a,r)=>new Vector2(r*Math.cos(a),r*Math.sin(a))
const lap=(r,period)=>t=>circle(2*Math.PI*t/period,r*ease(t/period))
// Reverse over 240 ms without an infinite jump in velocity.
function turn(t) {
  const d=Math.abs(t-4), half=.12
  const phase=4-(d<half ? (half+d*d/half)/2 : d)
  return circle(Math.PI*phase,.05*ease(t/2))
}

// Hand positions are metres. Direct tests prescribe the nozzle position at
// the rim in cm, bypassing estimation to isolate the material response.
export const scenarios={
  circle:{name:'正常画圈',hand:lap(.05,2)},
  fast:{name:'快速画圈',hand:lap(.05,.75)},
  reverse:{name:'中途反向',hand:turn},
  eight:{name:'横向八字',hand:t=>{
    const a=2*Math.PI*t/3
    return new Vector2(.06*Math.sin(a),.035*Math.sin(2*a)).multiplyScalar(ease(t/1.5))
  }},
  sweep:{name:'左右横扫',hand:t=>new Vector2(.1*Math.sin(2*Math.PI*t)*ease(t),0)},
  small:{name:'慢速小圈',hand:lap(.03,3)},
  tiny:{name:'极小慢圈',hand:lap(.02,3)},
  still:{name:'停在中心',hand:()=>new Vector2()},
  taps:{name:'短促连按',hand:lap(.05,2),seconds:16,held:t=>t%0.5<.25},
  edge:{name:'沿筒口绕',nozzle:t=>circle(t*Math.PI,coneRadius-.15)},
  back:{name:'移出再接',nozzle:t=>{
    const offset=3.6*(ease((t-2.5)/.5)-ease((t-4)/.5))
    return circle(t*Math.PI,1.3).add(new Vector2(offset,0))
  }},
  lean:{name:'偏向一侧',nozzle:t=>circle(t*Math.PI,.92).add(new Vector2(1.55*ease(t/6),0))},
  widen:{name:'下细上宽',nozzle:t=>circle(t*Math.PI,.55+1.35*ease((t-3)/2))},
  taper:{name:'大圈收尖',nozzle:t=>circle(t*Math.PI,1.7-1.55*ease((t-3)/5))},
  resume:{name:'打底再绕',nozzle:t=>circle(t*Math.PI,1.3*ease((t-3)/.65))},
  tower:{name:'连续堆高',seconds:30,standard:true}
}

export function stroke(id,hz=60) {
  const {hand,nozzle,standard,seconds=8,held=()=>true}=scenarios[id]
  const count=Math.round(seconds*hz)
  const path=hand ? trackHand(servingDefaults.algorithm,hand,count,hz)
    : Array.from({length:count},(_,i)=>({p:standard
        ? new Vector2().copy(circlePoint('medium',1,Math.round(i/(hz*step))))
        : nozzle(i/hz).divideScalar(coneScale)}))
  return path.map((sample,i)=>({...sample,held:held(i/hz),t:i/hz}))
}

export function measurePath(path) {
  const points=path.filter(s=>s.held).map(s=>s.p)
  const span=key=>{
    const values=points.map(p=>p[key])
    return (Math.max(...values)-Math.min(...values))*coneScale
  }
  return {width:span('x'),depth:span('y'),outside:points.filter(p=>p.length()*coneScale>coneRadius).length/points.length}
}

// Preserve frame-by-frame surface transport but fuse only the final frame.
// Discarded volume counts fully fallen pieces removed from the solver.
export function runPour(id,{hz=60,capture}={}) {
  const path=stroke(id,hz)
  const cream=createPhysicalCream(servingDefaults.flowMode,{look:()=>livePetals(true),deferFusion:true})
  let presses=0, heldFrames=0, peak=0, peakAt=0
  try {
    for (const [i,{p,held}] of path.entries()) {
      if (held) {
        heldFrames++
        if (!path[i-1]?.held) presses++
      }
      cream.step(p,1/hz,held,{sourceX:p.x,roll:0,top:5.2,visibility:1})
      if (held && !cream.pouring) throw Error(id+' unexpected cutoff')
      const high=(cream.height-lipY)*coneScale
      if (!Number.isFinite(high)) throw Error(id+' invalid height')
      if (held && high>peak) { peak=high; peakAt=(i+1)/hz }
    }
    cream.pause()
    for (let i=0;i<4*hz && cream.moving;i++) cream.settle(1/hz,0)
    cream.fuse()
    if (cream.settledSurface) smoothFinish(cream.settledSurface)(true)
    const mesh=cream.mesh.visible && cream.mesh.children.find(m=>m.visible)
    let height=0
    if (mesh) {
      const g=mesh.geometry, {position,normal}=g.attributes
      for(let i=0;i<g.drawRange.count;i++){
        const k=g.index.getX(i)
        for (const attr of [position,normal]) {
          if(!Number.isFinite(attr.getX(k)+attr.getY(k)+attr.getZ(k))) throw Error(id+' non-finite geometry')
        }
        height=Math.max(height,position.getY(k))
      }
    }
    const result={id,name:scenarios[id].name,presses,ml:cream.volume,discarded:cream.discardedVolume,
      peak,peakAt,height,settled:!cream.moving,...measurePath(path)}
    if (!Object.values(result).filter(x=>typeof x==='number').every(Number.isFinite) ||
        Math.abs(result.ml-heldFrames*10/hz)>1e-5 || result.discarded>result.ml+1e-5)
      throw Error(id+' invalid metrics '+JSON.stringify(result))
    capture?.({result,path,mesh,group:cream.mesh})
    return result
  } finally { cream.dispose() }
}

if (import.meta.main) {
  const args=process.argv.slice(2)
  for (const id of args.length ? args : Object.keys(scenarios)) {
    if (!Object.hasOwn(scenarios,id)) throw Error('未知动作 '+id)
    const r=runPour(id)
    console.log(id,r.name,r.ml.toFixed(1)+' mL','已掉落',r.discarded.toFixed(2)+' mL',
      '筒口以上',r.height.toFixed(2)+' cm','喷口跨度',r.width.toFixed(2)+' × '+r.depth.toFixed(2)+' cm',
      '越界帧',(r.outside*100).toFixed(1)+'%',r.settled?'已停稳':'松手 4 秒仍在动')
    if (id==='reverse' || id==='circle') {
      for (const hz of [30,60,120]) {
        const samples=stroke(id,hz).filter(s=>s.t>=4 && s.t<4.8)
        const nearest=samples.reduce((a,b)=>a.p.lengthSq()<b.p.lengthSq()?a:b)
        console.log('  ',hz+' Hz',nearest.t.toFixed(3)+' s','手半径',(nearest.hand.length()*100).toFixed(2),
          'cm','喷口最小半径',(nearest.p.length()*coneScale).toFixed(3),'cm')
      }
    }
    if (id==='tower') console.log('  出料期间最高支撑',r.peak.toFixed(2)+' cm',r.peakAt.toFixed(2)+' s')
  }
}
