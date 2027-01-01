import test from 'node:test'
import assert from 'node:assert/strict'
import { balanceRun, hz, markTop, pointAt, startFrame } from '../scripts/balance-pour.mjs'
import { coneRadius, coneScale } from '../src/lab/cone-contact.js'
import { circlePoint } from '../src/lab/standard-circle.js'

test('one offset lap has the same lead-in, phase and return as the control',()=>{
  const axis={x:.6,z:-.8}
  for (let frame=0;frame<=startFrame+2*hz;frame++) {
    const p=circlePoint('medium',1,2*frame)
    const at=shift=>pointAt(frame,startFrame,axis,shift)
    assert.deepEqual(at(0),p)
    const a=at(.85), b=at(-.85)
    if (frame<startFrame || frame>=startFrame+2*hz-1) {
      assert.deepEqual(a,p)
      assert.deepEqual(b,p)
      continue
    }
    assert.ok(Math.abs(a.x+b.x-2*p.x)<1e-12)
    assert.ok(Math.abs(a.y+b.y-2*p.y)<1e-12)
    const dx=(a.x-p.x)*coneScale, dz=(a.y-p.y)*coneScale
    assert.ok(Math.abs(dx*axis.z-dz*axis.x)<1e-12)
    const d=dx*axis.x+dz*axis.z
    assert.ok(d>0 && d<=.85+1e-12)
    if (frame===startFrame+hz) assert.ok(Math.abs(d-.85)<1e-12)
    for (const q of [a,b]) assert.ok(Math.hypot(q.x,q.y)*coneScale<coneRadius)
  }
})

test('a smaller orbit keeps its centre and phase and can continue through release',()=>{
  const at=startFrame, lap=2*hz, ramp=.3*hz
  for (let dt=-1;dt<=2*lap;dt++) {
    const frame=at+dt-1
    const control=pointAt(frame,at)
    for (const mode of ['lap','hold']) {
      const p=pointAt(frame,at,undefined,0,mode)
      if (dt<=0 || (dt>=lap && mode==='lap')) {
        assert.deepEqual(p,control)
        continue
      }
      assert.ok(Math.abs(p.x*control.y-p.y*control.x)<1e-12)
      assert.ok(p.x*control.x+p.y*control.y>0)
      const radius=Math.hypot(p.x,p.y)*coneScale
      if (dt>=ramp && (mode==='hold' || dt<=lap-ramp)) {
        assert.ok(Math.abs(radius-.8)<1e-12)
      } else {
        assert.ok(radius>.8 && radius<1.3)
        if (dt===ramp/2) assert.ok(Math.abs(radius-1.05)<1e-12)
      }
    }
  }
  assert.throws(()=>balanceRun({shift:-.85,tuck:'lap'}),/either/)
  assert.throws(()=>balanceRun({tuck:'invalid'}),/either/)
})

test('lean is measured relative to the cup, excluding the free stream and lower layers',()=>{
  const sample=(x,y,z)=>({p:{x,y,z},contact:true,overhang:0})
  const first=sample(4,5,1), second=sample(6,7,3)
  const active={nodes:[first,sample(0,4.99,0),
    {...sample(0,9,0),inBore:true}, {...sample(0,9,0),overhang:1},
    {...sample(0,9,0),contact:false,neighbors:new Set(),imprint:0}]}
  const m={plate:{x:2,z:-2},active,strands:[active,{nodes:[second]}]}
  const mark=markTop(m)
  assert.equal(mark.offset,5)
  assert.deepEqual(mark.axis,{x:.6,z:.8})
  assert.deepEqual(mark.top,[first,second])
  active.nodes=[sample(7,8,1)]
  first.p.y=-1
  assert.equal(mark.top[0].p.y,-1)
  assert.throws(()=>markTop({...m,strands:[]}),/No upper layer/)
  assert.throws(()=>markTop({...m,plate:{x:6,z:3},strands:[{nodes:[second]}]}),/No measurable lean/)
})
