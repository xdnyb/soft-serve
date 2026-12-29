import test from 'node:test'
import assert from 'node:assert/strict'
import { circlePoint,createCircleRun,lapTicks } from '../src/lab/standard-circle.js'
import { coneScale } from '../src/lab/cone-contact.js'
import { step } from '../src/lab/rod.js'

test('standard circles have constant radius and mirrored winding at 2 seconds per lap',()=>{
  assert.equal(step*lapTicks,2)
  for (const [pattern,radius] of [['small',.8],['medium',1.3],['large',1.8]]) {
    for (let i=0;i<lapTicks*5;i++) {
      const a=circlePoint(pattern,1,i), b=circlePoint(pattern,-1,i)
      assert.ok(Math.abs(Math.hypot(a.x,a.y)*coneScale-radius)<1e-9)
      assert.equal(a.x,b.x)
      assert.ok(Math.abs(a.y+b.y)<1e-9)
    }
    assert.ok(circlePoint(pattern,1,lapTicks/4).y>0)
  }
})

test('alternating radii keep a common centre and connect without a jump',()=>{
  let prev
  for(let i=0;i<5*lapTicks;i++){
    const p=circlePoint('alternate',1,i)
    if (prev) assert.ok(Math.hypot(p.x-prev.x,p.y-prev.y)*coneScale<.09)
    if (i%lapTicks>=lapTicks*.1) {
      assert.deepEqual(p,circlePoint(Math.floor(i/lapTicks)%2?'small':'large',1,i))
    }
    prev=p
  }
})

test('rotating the starting point rotates the large first-lap footprint',()=>{
  for (const start of [0,Math.PI/2]) {
    const run=createCircleRun('large',1,1,undefined,start)
    while(!run.advance()) {}
    const m=run.finish()
    assert.ok(start ? m.depth>m.width : m.width>m.depth)
    run.cream.dispose()
  }
})
