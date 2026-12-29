import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion } from 'three'
import { createComparison } from '../src/lab/bare-motion.js'

function setup(sign=1) {
  const tracker=createComparison()
  const pose=new Quaternion()
  let t=0
  function step(x,y=0,dt=10) {
    t+=dt
    return tracker.receive({acceleration:{x:sign*(x+.025),y:y*sign,z:0},
      accelerationIncludingGravity:{x:0,y:0,z:sign*9.81}},t,pose)
  }
  for (let i=0;i<60;i++) step(0)
  return {step,read:()=>tracker.frame(t)}
}
test('baseline shares initial bias and polarity, preserves momentum and stops without recentering',()=>{
  for (const sign of [1,-1]) {
    const {step,read}=setup(sign)
    for (let i=0;i<20;i++) step(1)
    assert.ok(Math.abs(read()[0]-1)<1e-8)
    for (let i=0;i<20;i++) step(-1)
    for (let i=0;i<100;i++) step(0)
    assert.ok(Math.abs(read()[0]-2)<1e-8)
    assert.equal(step(0,0,200),'gap')
  }
})
test('baseline keeps diagonal motion and admits residual drift',()=>{
  const {step,read}=setup()
  for (let i=0;i<100;i++) step(.02,.02)
  const [x,y]=read()
  assert.ok(Math.abs(x-.5)<1e-8 && Math.abs(y+.5)<1e-8)
})

test('zero velocity stops residual drift without recentering and releases on reversal',()=>{
  const {step,read}=setup()
  for (let i=0;i<20;i++) step(1)
  for (let i=0;i<20;i++) step(-.95)
  const moving=read()
  assert.equal(moving[0],moving[4])
  for (let i=0;i<25;i++) step(0)
  const held=read()
  assert.ok(held[4]>2)
  for (let i=0;i<100;i++) step(.02,.01)
  const end=read()
  assert.ok(end[0]>held[0])
  assert.deepEqual(end.slice(4),held.slice(4))
  step(-1)
  assert.ok(read()[4]<end[4])
})

test('quiet coasting exposes the ambiguity of zero acceleration',()=>{
  const {step,read}=setup()
  for (let i=0;i<10;i++) step(.8)
  for (let i=0;i<50;i++) step(0)
  assert.ok(read()[4]<read()[0])
})
