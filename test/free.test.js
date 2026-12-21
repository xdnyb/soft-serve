import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { orientation } from '../src/motion.js'
import { createFreeTracker } from '../src/free.js'

function simulated(raw = false, options, preview=false) {
  const track = createFreeTracker(options)
  let time = 0
  function step(x=0,z=0,beta=90,alpha=0,dt=16,gamma=0) {
    const pose = orientation({alpha,beta,gamma})
    const acceleration = new Vector3(x,-z,raw ? 9.81 : 0).applyQuaternion(pose.clone().invert())
    return track(raw ? {accelerationIncludingGravity: acceleration} : {acceleration},
      time+=dt,pose,preview)?.clone()
  }
  for (let i=0;i<40;i++) step()
  assert.equal(track.mode,'静止')
  return {track,step}
}

test('horizontal then depth strokes stay independent and rest holds the last point',()=>{
  const {step} = simulated()
  for (let axis=0;axis<2;axis++) {
    const points = Array.from({length:200},(_,i)=>{
      const a = Math.sin(i*.09)
      return axis ? step(0,a) : step(a,0)
    }).slice(70)
    assert.ok(points.every(p=>Math.abs(p.getComponent(1-axis))<.03))
    assert.ok(Math.max(...points.map(p=>p.getComponent(axis)))>.4)
    assert.ok(Math.min(...points.map(p=>p.getComponent(axis)))<-.4)
  }
  for(let i=0;i<40;i++) step()
  const held = step()
  for(let i=0;i<100;i++) assert.deepEqual(step(),held)
})

test('pitch through face-up preserves the horizontal plane with either acceleration source',()=>{
  for (const raw of [false,true]) {
    const fixed = simulated(raw), tilted = simulated(raw)
    for (let i=0;i<220;i++) {
      const x=Math.cos(i*.1), z=Math.sin(i*.1)
      const point=tilted.step(x,z,Math.max(0,90-i))
      assert.ok(point.distanceTo(fixed.step(x,z))<1e-8)
      assert.equal(tilted.track.circling,false)
    }
    assert.ok(Math.abs(tilted.track.yaw)<1e-8)
  }
})

test('large turns can miss, gaps invalidate calibration',()=>{
  const {step,track} = simulated()
  for(let i=0;i<50;i++) step(0,0,90,90)
  assert.ok(Math.abs(track.yaw-Math.PI/2)<.01)
  assert.equal(step(0,0,90,90,600),undefined)
  assert.equal(track.mode,'校准')
  assert.equal(track.yaw,0)
})

test('both orbit directions survive a reversal',()=>{
  const {step} = simulated()
  for (const sign of [1,-1]) {
    let prev
    for(let i=0;i<140;i++) {
      const p=step(Math.cos(i*.08),sign*Math.sin(i*.08))
      if(i>55) assert.ok(sign*prev.cross(p)>0)
      prev=p
    }
  }
})

test('fast rightward rotation crosses north and moves the stream left before fading',()=>{
  const {track,step} = simulated()
  const {x}=step(0,0,75,355)
  assert.ok(Math.abs(x)<.001)
  for(let i=1;i<=19;i++) step(0,0,75,355-3*i)
  assert.ok(track.yaw<-.94)
})

test('opposite device acceleration conventions yield the same physical stroke',()=>{
  const trackers = [createFreeTracker(),createFreeTracker()]
  const pose = orientation({alpha:0,beta:90,gamma:0})
  for(let i=0;i<55;i++){
    const [a,b] = trackers.map((track,j)=>{
      const sign = j ? -1 : 1, x = i<40 ? 0 : sign
      return track({acceleration:{x,y:0,z:0},accelerationIncludingGravity:{x,y:9.81*sign,z:0}},i*16,pose)
    })
    if (i>41) {
      assert.ok(a.x<0)
      assert.ok(a.distanceTo(b)<1e-8)
    }
  }
})

test('bank follows the calibrated grip independently of pitch and clears after a gap',()=>{
  const {track,step}=simulated()
  for(let i=0;i<=90;i++) step(0,0,90-i)
  assert.equal(track.roll,0)
  for(const sign of [-1,1]){
    for(let i=0;i<45;i++) step(0,0,0,0,16,-sign*30)
    assert.ok(sign*track.roll>.2)
    assert.ok(Math.abs(track.yaw)<.001)
  }
  step(0,0,90,0,500)
  assert.equal(track.roll,0)
})

test('an isolated sideways reach holds through braking and releases on return',()=>{
  for (const sign of [-1,1]) {
    const {step}=simulated()
    for(let i=0;i<40;i++) step()
    for(let i=0;i<60;i++){
      const p=step(sign*(i<30?.6:-.6),0,90,-sign*i*.25)
      if(i>18) assert.ok(sign*p.x<-.18)
    }
    for(let i=0;i<90;i++) assert.ok(sign*step(0,0,90,-sign*15).x<-.4)
    for(let i=0;i<60;i++) step(sign*(i<30?-.6:.6),0,90,-sign*(60-i)*.25)
    assert.ok(Math.abs(step().x)<.12)
    let depth=0
    for(let i=0;i<60;i++) depth=Math.max(depth,Math.abs(step(0,1).y))
    assert.ok(depth>.4)
  }
})

test('a second reach with delayed heading survives braking after a short centre pause',()=>{
  for (const sign of [-1,1]) {
    const {step}=simulated()
    for(let i=0;i<40;i++) step()
    for(let i=0;i<60;i++) step(sign*(i<30?.6:-.6),0,90,-sign*i*.2)
    for(let i=0;i<65;i++) step(0,0,90,-sign*12)
    for(let i=0;i<60;i++) step(sign*(i<30?-.6:.6),0,90,-sign*(60-i)*.2)
    for(let i=0;i<34;i++) step()
    for(let i=0;i<60;i++) {
      const p=step(sign*(i<22?-.8:.55),0,90,sign*Math.max(0,i-18)*.14)
      if(i>18) assert.ok(sign*p.x>.1)
    }
    for(let i=0;i<60;i++) assert.ok(sign*step(0,0,90,sign*6).x>.2)
  }
})

test('natural preview retains a circle through pitching with either acceleration source',()=>{
  for (const raw of [false,true]) {
    const preview=simulated(raw,{natural:true},true)
    const fixed=simulated(raw,{natural:true})
    for (let i=0;i<260;i++) {
      const x=.8*Math.cos(i*.08), z=.8*Math.sin(i*.08)
      const p=preview.step(x,z,55+35*Math.cos(i*.04))
      assert.ok(p.distanceTo(fixed.step(x,z))<1e-7)
    }
    assert.ok(preview.track.circling)
  }
})

test('natural preview rejects weak motion while only changing view, even after a reset',()=>{
  const {step,track}=simulated(false,{natural:true},true)
  step(1,0)
  assert.equal(step(0,0,90,0,500),undefined)
  for (let i=0;i<60;i++) step()
  for (let i=0;i<=80;i++) {
    const p=step(i>5 ? .18 : 0,0,90-i)
    assert.equal(track.mode,'静止')
    assert.ok(p.length()<1e-7)
  }
})
