import { Vector2, Vector3 } from 'three'
import { createFreeTracker, trackingOptions } from '../src/free.js'
import { orientation } from '../src/motion.js'
import { advanceGesture } from '../src/gesture.js'
import { servingOffset } from '../src/dispenser.js'

const ease = u=>u<=0 ? 0 : u>=1 ? 1 : u**3*(10-15*u+6*u*u)

// Known hand positions in metres. Ramp up from rest, then change only
// depth/width over the first half of lap four. Modulate speed twice per
// revolution without changing the path or total revolution time.
export function simulateHand(algorithm,{
  from=1,to=from,period=2,hz=60,sign=1,varSpeed=0,shift=0,phi=0,r=.05
}={}) {
  function hand(t) {
    const q=t/period, angle=2*Math.PI*q
    const a=phi+sign*(angle+varSpeed*Math.sin(2*angle+shift)/2)
    const depth=from+(to-from)*ease((q-3)*2)
    return new Vector2(Math.cos(a),Math.sin(a)*depth).multiplyScalar(r*ease(q))
  }
  return trackHand(algorithm,hand,Math.round(6*period*hz)+1,hz)
    .map((sample,i)=>({...sample,q:i/(hz*period),sign}))
}

// Feed an arbitrary path in metres through the same fixed-grip simulation.
export function trackHand(algorithm,hand,frames,hz=60) {
  const options=trackingOptions(algorithm)
  if (!options.free) throw Error('需要自由轨迹系列算法 '+algorithm)
  const track=createFreeTracker(options)
  const pose=orientation({alpha:0,beta:75,gamma:0})
  const inverse=pose.clone().invert()
  const dt=1000/hz, display=new Vector2(), samples=[]
  let time=0
  for (let i=0;i<hz*1.5;i++) track({acceleration:new Vector3()},time+=dt,pose)
  // Differentiate position, including tangential and changing-radius terms.
  // Fixed grip has zero roll, so the serving offset is the nozzle projection.
  for (let i=0;i<frames;i++) {
    const t=i/hz, h=.0001, position=hand(t)
    const a=hand(t+h).add(hand(t-h)).addScaledVector(position,-2).divideScalar(h*h)
    const acceleration=new Vector3(a.x,-a.y,0).applyQuaternion(inverse)
    const goal=track({acceleration},time+=dt,pose)
    advanceGesture(display,goal,dt,20)
    const p=servingOffset(display,track.yaw,new Vector2(),options.phase)
    samples.push({p,hand:position})
  }
  return samples
}

// Zero-based lap. Angles are measured around the cone centre, in degrees.
// Always report net sweep too: a stationary point has no backtracking.
export function measureLap(samples,index=5) {
  const lap=samples.filter(s=>s.q>=index-1e-9 && s.q<=index+1+1e-9)
  const span=k=>{
    const values=lap.map(s=>s.p[k])
    return Math.max(...values)-Math.min(...values)
  }
  const width=span('x'), depth=span('y')
  let backtrack=0,turn=0
  for (let i=1;i<lap.length;i++) {
    const a=lap[i-1].p, {p,sign}=lap[i]
    const delta=sign*Math.atan2(a.cross(p),a.dot(p))*180/Math.PI
    turn+=delta
    backtrack+=Math.max(0,-delta)
  }
  return {width,depth,aspect:depth/width,backtrack,turn}
}

if (import.meta.main) {
  const rows=[]
  for (const mode of ['axis','follow']) {
    const run=options=>simulateHand(mode,options)
    function report(name,samples,index=5) {
      const m=measureLap(samples,index)
      rows.push({算法:mode,手势:name,圈数:index+1,左右:m.width.toFixed(3),前后:m.depth.toFixed(3),
        纵横比:Math.round(m.aspect*100)+'%',回勾度数:m.backtrack.toFixed(1),净转角:m.turn.toFixed(1)})
      return m
    }
    const rise=run({from:.3,to:.4}), fall=run({from:.5,to:.4})
    const a=report('3 → 4 cm',rise), b=report('5 → 4 cm',fall)
    const gaps=rise.map(({p,q},i)=>q>=5 ? p.distanceTo(fall[i].p) : 0)
    console.log(mode,'第六圈纵横比差',Math.abs(a.aspect-b.aspect).toFixed(3),
      '同时刻最大距离',Math.max(...gaps).toFixed(3))
    for (const period of [1.2,2,2.4]) {
      report(period+' 秒匀速圆',run({period}))
      report(period+' 秒变速圆 ±15%',run({period,varSpeed:.15,shift:Math.PI}))
    }
    const stretch=run({from:.5,to:.6})
    for (const index of [2,3,4]) report('5 → 6 cm',stretch,index)
  }
  console.log('合成手势 · 60 Hz · 左右 10 cm · 喷口跨度以场景单位计')
  console.table(rows)
}
