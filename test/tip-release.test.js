import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { liftedEnd, releaseRun } from '../scripts/tip-release.mjs'
import { hz, tipPoint } from '../scripts/tip-pour.mjs'
import { coneScale } from '../src/lab/cone-contact.js'

test('changing the valve timing preserves the hand stroke, including after release',()=>{
  for (const [stop,direction,mirror] of [[501,'left',false],[510,'left',false],
    [516,'left',false],[507,'circle',true],[510,'center',true],[510,'right',false]]) {
    let checked=0
    const r=releaseRun(stop,{direction,mirror,observe(m,frame) {
      if (frame>510) return
      const p=tipPoint(direction,frame-1,mirror)
      assert.ok(Math.abs(p.x*coneScale+m.target.x)<1e-8)
      assert.ok(Math.abs(p.y*coneScale+m.target.z)<1e-8)
      assert.ok(Math.abs(m.volume-Math.min(frame,stop)*10/hz)<1e-8)
      checked++
    }})
    assert.equal(checked,510)
    assert.ok(Math.abs(r.ml-stop*10/hz)<1e-8)
    assert.ok(r.end && r.styledEnd)
    if (!r.settled) assert.deepEqual(r.styledEnd,r.end)
    if (stop===510 && direction==='left') assert.ok(r.styledEnd[1]>r.end[1])
    assert.ok(r.styledEnd[1]>=r.end[1])
    assert.ok(Math.hypot(r.end[0]-r.styledEnd[0],r.end[2]-r.styledEnd[2])<=.36+1e-8)
  }
})

test('the offline comparison only lifts an existing, supported partial finish',()=>{
  const node={p:new Vector3(0,4,0),v:new Vector3(),overhang:0}
  const finish={done:true,peak:true,offset:new Vector3(.4,.72,-.1)}
  const previous={p:new Vector3(-.33,4,.1)}
  const strand={nodes:[previous,node],finish}
  const lifted=liftedEnd(strand,5)
  assert.ok(lifted.finish.offset.y>.72 && lifted.finish.offset.y<=2.35)
  assert.ok(lifted.finish.offset.x>.4 && lifted.finish.offset.z<-.1)
  assert.equal(lifted.nodes,strand.nodes)
  assert.deepEqual(finish.offset.toArray(),[.4,.72,-.1])
  assert.equal(liftedEnd(strand,7),strand)
  for (const change of [{peak:false},{interrupted:true},{done:false},
      {offset:new Vector3(0,-.4,0)},{offset:new Vector3(0,2,0)}]) {
    const s={nodes:[previous,node],finish:{...finish,...change}}
    assert.equal(liftedEnd(s,5),s)
  }
  for (const change of [{tip:{}},{overhang:1},{v:new Vector3(0,-5,0)}]) {
    const s={nodes:[previous,{...node,...change}],finish}
    assert.equal(liftedEnd(s,5),s)
  }
  const single={nodes:[node],finish}
  assert.equal(liftedEnd(single,5),single)
  const torn={nodes:[previous,node]}
  assert.equal(liftedEnd(torn,5),torn)
})
