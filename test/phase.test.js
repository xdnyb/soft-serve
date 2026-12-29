import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2, Vector3 } from 'three'
import { createFreeTracker, trackingOptions } from '../src/free.js'
import { orientation } from '../src/motion.js'
import { advanceGesture } from '../src/gesture.js'
import { servingOffset } from '../src/dispenser.js'

function simulate(phase=true, hz=60, steady=false, natural=false) {
  return simulateTracker({phase,steady,natural},hz)
}

function simulateTracker(options,hz) {
  const {phase}=options
  const track = createFreeTracker(options)
  const display = new Vector2(), dt = 1000/hz
  const pose = orientation({alpha:0,beta:75,gamma:0})
  const inverse = pose.clone().invert()
  let time = 0
  function step(x=0,z=0,ms=dt) {
    const acceleration = new Vector3(x,-z,0).applyQuaternion(inverse)
    const goal = track({acceleration},time+=ms,pose)
    if (!goal) return null
    step.target=goal.clone()
    advanceGesture(display,goal,ms,20)
    return servingOffset(display,track.yaw,new Vector2(),phase)
  }
  for (let i=0;i<hz*1.5;i++) step()
  step.turning = ()=>track.circling
  return step
}

// Accelerate a 3 cm radius hand orbit smoothly over two turns.
// Compare the last complete turn to the relative landing, not the hand.
function angularError(phase, period, sign, hz, steady=false, natural=false) {
  const step = simulate(phase,hz,steady,natural)
  const w = sign*2*Math.PI/period, k = 1/(2*period)
  const n = Math.round(period*hz)
  let error = 0, previous
  for (let i=0;i<6*n;i++) {
    const t=i/hz, u=Math.min(1,t*k)
    const radius=.03*(10*u**3-15*u**4+6*u**5)
    const speed=.03*30*u*u*(1-u)**2*k
    const radial=.03*60*u*(1-u)*(1-2*u)*k*k-radius*w*w
    const tangent=2*speed*w, c=Math.cos(w*t), s=Math.sin(w*t)
    const p=step(radial*c-tangent*s,radial*s+tangent*c)
    if (i>=5*n) {
      assert.ok(p.length()>.15)
      assert.ok(sign*previous.cross(p)>0)
      error+=p.angleTo(new Vector2(-c,-s))
    }
    previous=p
  }
  return error*180/Math.PI/n
}

test('the relative landing keeps winding and reduces steady orbit angle error',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    for (const period of [.8,1,1.4,2]) {
      const old=angularError(false,period,sign,hz)
      const next=angularError(true,period,sign,hz)
      assert.ok(next<30 && next<old,JSON.stringify({period,hz,sign,next,old}))
      const natural=angularError(true,period,sign,hz,true,true)
      assert.ok(natural<30 && natural<old,JSON.stringify({period,hz,sign,natural,old}))
      const stable=angularError(true,period,sign,hz,true)
      assert.ok(stable<30 && stable<old,JSON.stringify({period,hz,sign,stable,old}))
    }
  }
})

for (const mode of ['steady','natural','smooth','light','size','brake']) test(mode+' suppresses a brief backtrack but follows a sustained reversal',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    const step = simulateTracker(trackingOptions(mode),hz)
    let p, back=0, reverse=0
    for (let i=0;i<5*hz;i++) {
      const t=i/hz
      const pulse=t>3 && t<3.18 ? .95*Math.sin(Math.PI*(t-3)/.18) : 0
      const angle=4.5*t-pulse
      const q=step(Math.cos(angle),sign*Math.sin(angle))
      if (t>=3) back+=Math.max(0,-sign*Math.atan2(p.cross(q),p.dot(q)))
      p=q
    }
    assert.ok(step.turning() && back<.02)
    for (let i=0;i<.4*hz;i++) {
      const lastTarget=step.target
      const angle=4.5*(5-i/hz)
      const q=step(Math.cos(angle),sign*Math.sin(angle))
      if (mode==='smooth'||mode==='light'||mode==='size'||mode==='brake') assert.ok(step.target.distanceTo(lastTarget)*hz<12)
      reverse-=sign*Math.atan2(p.cross(q),p.dot(q))
      p=q
    }
    assert.ok(reverse>1)
    for (let i=0;i<hz;i++) p=step()
    assert.ok(!step.turning())
    assert.equal(step(0,0,500),null)
    for (let i=0;i<hz;i++) p=step()
    assert.ok(p.length()<.001 && !step.turning())
  }
})

for (const mode of ['steady','natural','smooth','light','size','brake']) test(mode+' leaves straight strokes through the centre unchanged',()=>{
  const original=simulate(), steady=simulateTracker(trackingOptions(mode),60)
  for (const [x,z] of [[1,0],[0,1],[1,-1]]) {
    for (let i=0;i<240;i++) {
      const a=i<180 ? Math.sin(i*.09) : 0
      assert.ok(original(x*a,z*a).distanceTo(steady(x*a,z*a))<1e-8)
      assert.ok(!steady.turning())
    }
  }
})

for (const natural of [false,true]) test((natural?'natural':'phase')+' tangential start responds promptly without backtracking on the first turn',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    for (const period of [1,1.3,1.6]) {
      const step=simulate(true,hz,natural,natural)
      const w=sign*2*Math.PI/period, ramp=.36
      let previous, backtrack=0, forward=0, onset=Infinity
      for(let i=0;i<1.6*hz;i++) {
        // Smoothly ramp angular speed at constant radius. Tangential
        // acceleration dominates before the centripetal term takes over.
        const t=i/hz, u=Math.min(1,t/ramp)
        const angle=w*(t<ramp ? ramp*(u**3-.5*u**4) : t-ramp*.5)
        const v=w*u*u*(3-2*u), a=w*6*u*(1-u)/ramp
        const c=Math.cos(angle), s=Math.sin(angle)
        const p=step(.03*(-v*v*c-a*s),.03*(-v*v*s+a*c))
        if (p.length()>.05) onset=Math.min(onset,t)
        if (previous?.length()>.2) {
          const turn=sign*Math.atan2(previous.cross(p),previous.dot(p))
          backtrack+=Math.max(0,-turn)
          forward+=Math.max(0,turn)
        }
        previous=p
      }
      assert.ok(onset<.23)
      assert.ok(forward>Math.PI)
      assert.ok(backtrack<.1)
    }
  }
})

test('a fixed-heading reach holds through braking and returns without recoil',()=>{
  for (const sign of [1,-1]) {
    const step=simulate()
    for (let i=0;i<240;i++) {
      const a=i%120<60 ? sign*Math.cos(Math.PI*(i%120)/60)*.6 : 0
      const p=step(i<120 ? a : -a)
      assert.ok(Math.abs(p.y)<.001)
      if (i>15 && i<120) assert.ok(sign*p.x<-.04)
      if (i>70 && i<120) assert.ok(sign*p.x<-.6)
      if (i>195) assert.ok(Math.abs(p.x)<.04)
    }
  }
})

test('a diagonal stroke keeps the baseline response without orbit assistance',()=>{
  const old=simulate(false), next=simulate()
  for (let i=0;i<180;i++) {
    const a=Math.cos(i*.08)
    assert.ok(old(a,a).distanceTo(next(a,a))<1e-8)
  }
})

test('changing winding, stopping and recalibrating clear the old orbit',()=>{
  const step=simulate()
  let p
  for (const sign of [1,-1]) {
    for(let i=0;i<180;i++) {
      const next=step(Math.cos(i*.1),sign*Math.sin(i*.1))
      if(i>40) assert.ok(sign*p.cross(next)>0)
      p=next
    }
  }
  for(let i=0;i<30;i++) p=step()
  for(let i=0;i<90;i++) assert.ok(p.distanceTo(step())<.001)
  assert.equal(step(0,0,500),null)
  for(let i=0;i<90;i++) p=step()
  assert.ok(p.length()<.001)
})

for (const natural of [false,true]) test((natural?'natural':'phase')+' weak pulses in a turn-around pause are damped without locking the old direction',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    const step=simulate(true,hz,natural,natural)
    for (let i=0;i<3*hz;i++) step(Math.cos(6*i/hz),sign*Math.sin(6*i/hz))
    let prev, travel=0
    for (let i=0;i<hz;i++) {
      const p=step(.23*Math.cos(21*i/hz),.18*Math.sin(16*i/hz))
      if (i>=.25*hz) travel+=p.distanceTo(prev)
      prev=p
    }
    assert.ok(travel<.8)
    for (let i=0;i<hz;i++) {
      const p=step(Math.cos(6*i/hz),-sign*Math.sin(6*i/hz))
      if (i>=.5*hz) assert.ok(p.length()>.2 && sign*prev.cross(p)<0)
      prev=p
    }
  }
})

test('natural responds to a deliberate change in orbit size',()=>{
  const step=simulate(true,60,true,true)
  const radii=[]
  for (const amplitude of [.4,1.2,.4]) {
    let total=0
    for (let i=0;i<180;i++) {
      const angle=i*Math.PI/30
      const p=step(amplitude*Math.cos(angle),amplitude*Math.sin(angle))
      if (i>=120) total+=p.length()
    }
    radii.push(total/60)
  }
  assert.ok(radii[1]>1.2*Math.max(radii[0],radii[2]),JSON.stringify(radii))
})

// N10/N11. Feed the second derivative of a known hand path. Start at
// rest, draw a 5 cm circle, then shrink over half a turn. Speeding up
// by sqrt(2) on a half-radius circle leaves |acceleration| unchanged.
function orbitSize(period,hz,sign,endRadius,endRate) {
  const step=simulateTracker(trackingOptions('size'),hz)
  const smooth=u=>u<=0 ? 0 : u>=1 ? 1 : u**3*(10-15*u+6*u*u)
  function hand(t) {
    const u=(t/period-2)*2
    const radius=smooth(t/period)*(.05+(endRadius-.05)*smooth(u))
    // Integral of smooth(u) keeps angular speed continuous.
    const ramp=u<=0 ? 0 : u>=1 ? u-.5 : u**4*(2.5-3*u+u*u)
    const angle=sign*2*Math.PI*(t/period+(endRate-1)*ramp/2)
    return new Vector2(Math.cos(angle),Math.sin(angle)).multiplyScalar(radius)
  }
  const radii=[]
  for(let i=0;i<4.5*period*hz;i++){
    const t=i/hz,h=.001
    const a=hand(t+h).add(hand(t-h)).addScaledVector(hand(t),-2).divideScalar(h*h)
    const p=step(a.x,a.y)
    if(t>=3.5*period) radii.push(p.length())
  }
  return radii.reduce((sum,r)=>sum+r,0)/radii.length
}

test('size separates large and small arcs even at equal acceleration',()=>{
  for(const hz of [30,60,120]) for(const sign of [-1,1]) for(const period of [1.15,1.65,2.2]){
    const big=orbitSize(period,hz,sign,.05,1)
    assert.ok(big>.38 && big<.8)
    for(const rate of [1,Math.SQRT2]){
      const small=orbitSize(period,hz,sign,.025,rate)
      assert.ok(small>.35*big && small<.70*big,JSON.stringify({hz,sign,period,rate,big,small}))
    }
  }
})

test('size holds an off-centre stop and leaves the next straight translation intact',()=>{
  const step=simulateTracker(trackingOptions('size'),60)
  for(let i=0;i<180;i++) step(.6*Math.cos(i*.1),.6*Math.sin(i*.1))
  for(let i=0;i<60;i++) step()
  const stopped=step()
  assert.ok(stopped.length()>.01)
  for(let i=0;i<60;i++) assert.ok(step().distanceTo(stopped)<1e-7)
  for(let i=0;i<90;i++) step(i<60 ? .6*Math.cos(Math.PI*i/60) : 0)
  assert.ok(step().x<-.6)
})

test('light start only reduces lag on a confirmed early arc and converges to smooth',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    const previous=simulateTracker(trackingOptions('smooth'),hz)
    const light=simulateTracker(trackingOptions('light'),hz)
    let engaged=false, lead=0
    for (let i=0;i<4*hz;i++) {
      const angle=sign*4*i/hz
      const x=Math.cos(angle), z=Math.sin(angle)
      const a=previous(x,z), b=light(x,z)
      assert.equal(light.turning(),previous.turning())
      engaged ||= light.turning()
      if (!engaged || i>3*hz) assert.ok(a.distanceTo(b)<1e-7)
      if (engaged && i<1.5*hz) lead=Math.max(lead,sign*Math.atan2(a.cross(b),a.dot(b)))
    }
    assert.ok(lead>.03 && lead<.25,JSON.stringify({hz,sign,lead}))
  }
})

test('brake assist limits travel in the old direction through a physical reversal',()=>{
  // Differentiate a 5 cm orbit including the tangential braking pulse.
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    for (const period of [1.15,1.65,2.2]) for (const ramp of [.2,.45]) {
      const step=simulateTracker(trackingOptions('brake'),hz)
      let angle=0, previous, arc=0, overshoot=0
      for (let i=-5*hz;i<=.4*hz;i++) {
        const t=i/hz, u=Math.min(1,Math.max(0,t/ramp+.5))
        const w=sign*2*Math.PI/period
        const v=w*Math.cos(Math.PI*u), a=-w*Math.PI/ramp*Math.sin(Math.PI*u)
        angle+=v/hz
        const c=Math.cos(angle),s=Math.sin(angle)
        const p=step(.05*(-v*v*c-a*s),.05*(-v*v*s+a*c))
        if (t>0) {
          arc+=sign*Math.atan2(previous.cross(p),previous.dot(p))
          overshoot=Math.max(overshoot,arc)
        }
        previous=p
      }
      assert.ok(overshoot<.25 && arc<-.35,JSON.stringify({hz,sign,period,ramp,overshoot,arc}))
    }
  }
})

test('direct turn preserves mirrored responses and releases the old direction sooner on a sharp reversal',()=>{
  function measure(mode,sign) {
    const step=simulateTracker(trackingOptions(mode),60)
    let angle=0, previous, arc=0, maximum=0
    for (let i=-300;i<=24;i++) {
      const u=Math.min(1,Math.max(0,i/12+.5))
      const w=sign*2*Math.PI/1.65
      const v=w*Math.cos(Math.PI*u), a=-w*Math.PI/.2*Math.sin(Math.PI*u)
      angle+=v/60
      const c=Math.cos(angle),s=Math.sin(angle)
      const p=step(.05*(-v*v*c-a*s),.05*(-v*v*s+a*c))
      if (i>0) {
        arc+=sign*Math.atan2(previous.cross(p),previous.dot(p))
        maximum=Math.max(maximum,arc)
      }
      previous=p
    }
    return maximum
  }
  const direct=measure('direct',1)
  assert.ok(Math.abs(direct-measure('direct',-1))<1e-6)
  assert.ok(direct<measure('size',1)-.2)
})

test('phone axis experiment preserves shallow arcs without adding depth to a straight stroke',()=>{
  function aspect(mode,period,depth,sign=1) {
    const step=simulateTracker(trackingOptions(mode),60)
    const n=period*60, w=2*Math.PI/period, a=.05*w*w
    const points=[]
    for (let i=0;i<5*n;i++) {
      const p=step(a*Math.cos(w*i/60),sign*depth*a*Math.sin(w*i/60))
      if (i>=4*n) points.push(p)
    }
    const span=k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))
    return span('y')/span('x')
  }
  for (const sign of [-1,1]) {
    const ratio=aspect('axis',1.2,.2,sign)
    assert.ok(ratio>.17 && ratio<.27)
    assert.ok(ratio>aspect('size',1.2,.2,sign)*2)
    assert.ok(aspect('axis',2,.5,sign)>aspect('axis',2,.4,sign))
  }
  assert.ok(aspect('axis',2,0)<1e-6)
  assert.ok(Math.abs(aspect('axis',2,1)-aspect('size',2,1))<1e-6)
})
