// Offline only. Use the same N5 controller, display clock and speed limit.
import { MathUtils, Vector2 } from 'three'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { replay } from './motion-replay.mjs'
import { summarize } from './compare-motion.mjs'

const {smoothstep,clamp}=MathUtils
const modes=['base','expand','balance','fast','reverse']

// Estimate typical radius from recent angular travel. Do not extrapolate
// a path or pull a point sideways. Repeated samples at rest carry no vote.
export function radialProbe(mode) {
  const last=new Vector2(), result=new Vector2()
  let radius=0, arc=0, confidence=0, speed=0, direction=0, reversal=0, opposite=0
  return (point,ms)=>{
    const dt=ms/1000, r=point.length()
    if (dt<=0 || dt>.1 || r<.2 || r>1.2 || !last.lengthSq()) {
      radius=r
      arc=confidence=speed=direction=reversal=opposite=0
      if (r<.2 || r>1.2) last.set(0,0)
      else last.copy(point)
      return point
    }
    const angle=Math.atan2(last.cross(point),last.dot(point))
    const travel=Math.min(Math.abs(angle),dt*10)
    speed+=(Math.min(6,point.distanceTo(last)/dt)-speed)*(1-Math.exp(-dt/.3))
    last.copy(point)
    arc=clamp(arc+Math.sign(angle)*travel,-5,5)
    if (mode==='reverse') {
      // Arm after a sustained arc. Only soften outward peaks for a short
      // interval after a real change of winding, leaving the centre alone.
      if (!direction && Math.abs(arc)>=4) direction=Math.sign(arc)
      opposite=Math.max(0,opposite-direction*Math.sign(angle)*travel)
      if (opposite>1.1) {
        if (speed>2.5) reversal=1.5
        direction=opposite=arc=0
      }
      reversal=Math.max(0,reversal-dt)
      const window=smoothstep(reversal,0,.6)*(1-smoothstep(reversal,1.35,1.5))
      const trim=.55*window*smoothstep(speed,2.2,3.8)*(1-smoothstep(r,1.08,1.2))
      const excess=clamp(r-.78,0,.26)
      return result.copy(point).multiplyScalar(1-trim*excess/r)
    }
    radius+=(r-radius)*(1-Math.exp(-travel/Math.PI))
    const evidence=smoothstep(Math.abs(arc),3,4.5)
    confidence=Math.max(evidence,confidence*Math.exp(-dt/.6))
    const enable=mode==='fast' ? smoothstep(speed,3.4,4.4) : 1
    const change=smoothstep(r,.2,.36)*(1-smoothstep(r,1.02,1.2))*clamp((radius-r)*.48,mode==='expand'?0:-.10,.10)
    return result.copy(point).multiplyScalar(1+enable*confidence*change/r)
  }
}

export function compareShapes(text) {
  return Object.fromEntries(modes.map(mode=>[mode,
    replay(text,'light',mode==='base'?undefined:()=>radialProbe(mode)).frames]))
}

// Sample uniformly along the path so lingering at one end of an oval does
// not make the same outline look narrower. Use on a single continuous arc.
export function shape(frames) {
  const lengths=[0]
  for (let i=1;i<frames.length;i++) {
    const a=frames[i-1], b=frames[i]
    lengths.push(lengths.at(-1)+Math.hypot(b.replayX-a.replayX,b.replayZ-a.replayZ))
  }
  if (!lengths.at(-1)) return 0
  let i=1
  const samples=[]
  for (let j=0;j<200;j++) {
    const t=lengths.at(-1)*(j+.5)/200
    while (lengths[i]<t) i++
    const fraction=(t-lengths[i-1])/(lengths[i]-lengths[i-1])
    const coord=k=>MathUtils.lerp(frames[i-1][k],frames[i][k],fraction)
    samples.push({ms:j,held:true,replayX:coord('replayX'),replayZ:coord('replayZ')})
  }
  return summarize(samples).spread
}

if (import.meta.main) {
  const path=process.argv[2]??'.motion-local/cases.json'
  const cases=JSON.parse(readFileSync(path,'utf8'))
  const rows=[]
  for (const [name,c] of Object.entries(cases)) {
    const runs=compareShapes(readFileSync(resolve(dirname(path),c.file),'utf8'))
    const row={name}
    for (const [mode,f] of Object.entries(runs)) {
      const {fast,spread}=summarize(f,c)
      let max=0
      for (const [i,p] of f.entries()) {
        const q=runs.base[i]
        max=Math.max(max,Math.hypot(p.replayX-q.replayX,p.replayZ-q.replayZ))
      }
      const ratio=c.singleArc && c.start!==undefined
        ? shape(f.filter(p=>p.ms>=c.start && p.ms<c.end))
        : spread
      row[mode]=[ratio.toFixed(3),fast,max.toFixed(3)].join(' / ')
    }
    rows.push(row)
  }
  console.log('宽窄比（单圈按路径等距，其余按帧） / 高速帧 / 全程最大落点偏移')
  console.table(rows)
}
