import test from 'node:test'
import assert from 'node:assert/strict'
import { hz, pourFrames, tipNames, tipPoint, tipRun } from '../scripts/tip-pour.mjs'
import { coneScale } from '../src/lab/cone-contact.js'
import { circlePoint, lapTicks } from '../src/lab/standard-circle.js'

test('tip paths share the first 7.5 seconds and differ only in their last stroke',()=>{
  for (let i=0;i<pourFrames;i++) {
    const [circle,center,left,right]=tipNames.map(name=>tipPoint(name,i))
    assert.deepEqual(circle,circlePoint('medium',1,i*lapTicks/(2*hz)))
    if (i<7.5*hz) assert.deepEqual(center,circle)
    if (i<8.2*hz) {
      assert.deepEqual(left,center)
      assert.deepEqual(right,center)
    } else {
      assert.deepEqual(center,{x:0,y:0})
      assert.equal(left.x,-right.x)
      assert.equal(left.y,0)
      assert.equal(right.y,0)
    }
  }
  assert.ok(Math.abs(tipPoint('right',pourFrames-1).x*coneScale-.65)<1e-9)
})

test('four finishes meter equal cream and report the cut end independently of height',()=>{
  for (const name of tipNames) {
    const result=tipRun(name)
    assert.ok(Math.abs(result.ml-85)<1e-8)
    assert.ok(Number.isFinite(result.height) && result.height>0)
    assert.ok(result.end?.every(Number.isFinite))
  }
})

test('mirroring the base swaps the relative flick without reversing screen labels',()=>{
  for (let i=0;i<pourFrames;i++) {
    const p=tipPoint('left',i,true), q=tipPoint('right',i)
    assert.ok(p.x===-q.x && p.y===q.y)
  }
  assert.ok(tipPoint('left',pourFrames-1,true).x<0)
})
