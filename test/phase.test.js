import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2, Vector3 } from 'three'
import { createFreeTracker } from '../src/free.js'
import { orientation } from '../src/motion.js'
import { advanceGesture } from '../src/gesture.js'
import { servingOffset } from '../src/dispenser.js'

function simulate(phase=true, hz=60) {
  const track = createFreeTracker({phase})
  const display = new Vector2(), dt = 1000/hz
  const pose = orientation({alpha:0,beta:75,gamma:0})
  const inverse = pose.clone().invert()
  let time = 0
  function step(x=0,z=0,ms=dt) {
    const acceleration = new Vector3(x,-z,0).applyQuaternion(inverse)
    const goal = track({acceleration},time+=ms,pose)
    if (!goal) return null
    advanceGesture(display,goal,ms,20)
    return servingOffset(display,track.yaw,new Vector2(),phase)
  }
  for (let i=0;i<hz*1.5;i++) step()
  return step
}

// Accelerate a 3 cm radius hand orbit smoothly over two turns.
// Compare the last complete turn to the relative landing, not the hand.
function angularError(phase, period, sign, hz) {
  const step = simulate(phase,hz)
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
    }
  }
})

test('a tangential start responds promptly without backtracking on the first turn',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    for (const period of [1,1.3,1.6]) {
      const step=simulate(true,hz)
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

test('weak pulses in a turn-around pause are damped without locking the old direction',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    const step=simulate(true,hz)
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
