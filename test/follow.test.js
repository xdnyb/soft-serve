import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2, Vector3 } from 'three'
import { simulateHand, measureLap } from '../scripts/compare-hand.mjs'
import { createFreeTracker, trackingOptions } from '../src/free.js'
import { orientation } from '../src/motion.js'
import { createRecording } from '../src/recording.js'
import { replay } from '../scripts/motion-replay.mjs'

const run = options=>simulateHand('follow',options)

test('same ellipse after pulling deeper or shallower converges without hooks in both directions',()=>{
  for (const hz of [30,60,120]) for (const sign of [-1,1]) for (const period of [1.2,2,2.4]) {
    const path = from=>run({from,to:.4,hz,sign,period})
    const a=path(.3), b=path(.5)
    for (const samples of [a,b]) {
      const m=measureLap(samples)
      assert.ok(Math.abs(m.aspect-.4)<.02)
      assert.ok(m.width>.85 && m.width<1.2)
      assert.ok(Math.abs(m.turn-360)<3 && m.backtrack<1)
    }
    for (const [i,{q,p}] of a.entries()) if (q>=5) assert.ok(p.distanceTo(b[i].p)<.01)
  }
})

test('front/back adjustment starts on the same lap, including around the old mode boundary',()=>{
  for (const period of [1.2,1.6,2,2.4]) {
    let previous=0
    for (const from of [.2,.3,.35,.4,.45,.5,.55,.6,.8,1]) {
      const m=measureLap(run({period,from}))
      assert.ok(m.depth>previous+.02)
      previous=m.depth
    }
    const samples=run({period,from:.5,to:.6})
    const [before,during,after]=[2,3,4].map(i=>measureLap(samples,i))
    assert.ok(during.depth>before.depth+.02 && after.depth>before.depth+.07)
    assert.ok(Math.abs(after.width-before.width)<.03)
  }
})

test('faster hand speed on opposite arcs does not create reverse travel or erase small circles',()=>{
  for (const period of [1.2,2,2.4]) {
    for (const shift of [0,Math.PI]) {
      const m=measureLap(run({period,varSpeed:.15,shift}))
      assert.ok(m.aspect>.8 && m.aspect<1.25)
      assert.ok(m.backtrack<1 && Math.abs(m.turn-360)<2)
    }
    const widths=[.025,.05,.075].map(r=>measureLap(run({period,r})).width)
    assert.ok(widths[0]>.4 && widths[0]<widths[1]*.65 && widths[2]>widths[1]*1.25)
  }
})

test('a single stroke holds on the correct side, with equal response in every direction',()=>{
  const pose=orientation({alpha:0,beta:75,gamma:0})
  const inverse=pose.clone().invert()
  let reference
  for (const angle of [0,Math.PI/4,Math.PI/2,Math.PI]) {
    const track=createFreeTracker(trackingOptions('follow'))
    const along=new Vector2(Math.cos(angle),Math.sin(angle))
    const samples=[]
    for (let i=-90;i<=120;i++) {
      const u=Math.min(1,Math.max(0,i/36))
      // Second derivative of a smooth 6 cm reach in 0.6 s.
      const a=.06*60*u*(1-u)*(1-2*u)/.6**2
      const acceleration=new Vector3(a*along.x,-a*along.y,0).applyQuaternion(inverse)
      const p=track({acceleration},(i+90)*1000/60,pose)
      if (i<0) continue
      assert.ok(Math.abs(p.cross(along))<1e-8)
      samples.push(-p.dot(along))
    }
    assert.ok(samples.at(-1)>.2 && Math.min(...samples)>-1e-8)
    assert.equal(samples[60],samples.at(-1))
    reference ??= samples
    assert.ok(samples.every((v,i)=>Math.abs(v-reference[i])<1e-8))
  }
})

test('recording selects continuous response and calibration clears history after a long gap',()=>{
  const record=createRecording(0)
  record.mark('follow',0)
  assert.equal(replay(record.exportText(10)).algorithm,'follow')
  const pose=orientation({alpha:0,beta:75,gamma:0})
  const track=createFreeTracker(trackingOptions('follow'))
  const read=(ms,x=0)=>track({acceleration:{x,y:0,z:0}},ms,pose)
  for (let i=0;i<75;i++) read(i*16,i<60 ? 0 : 1)
  assert.ok(read(1200).length()>.05)
  assert.equal(read(2000),null)
  for (let i=1;i<=60;i++) read(2000+i*16)
  assert.equal(read(3000).length(),0)
})
