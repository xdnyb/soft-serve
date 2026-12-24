import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2 } from 'three'
import { advanceGesture } from '../src/gesture.js'
import { radialProbe, shape } from '../scripts/compare-shape.mjs'

const modes=['expand','balance','fast','reverse']
const frame=p=>({replayX:p.x,replayZ:p.y})
const point=(x,z)=>new Vector2(x,z)
function orbit(mode,period,minor=.45,major=.87,shrink=false) {
  const probe=mode ? radialProbe(mode) : p=>p
  const display=new Vector2(), result=[]
  const n=Math.round(60*period)
  for(let i=0;i<=3*n;i++) {
    const angle=(i<=2*n?i:4*n-i)*2*Math.PI/n
    const k=shrink ? 1-.65*Math.max(0,i/n-2) : 1
    const p=point(k*major*Math.cos(angle),k*minor*Math.sin(angle)).rotateAround(point(0,0),-.7)
    advanceGesture(display,probe(p,1000/60),1000/60,20)
    if(i>=2*n) result.push(frame(display))
  }
  return result
}

test('equal-distance shape ignores long stops and handles a collapsed path',()=>{
  const circle=Array.from({length:101},(_,i)=>frame(point(1,0).rotateAround(point(0,0),i*Math.PI/50)))
  assert.ok(shape([...Array(100).fill(circle[0]),...circle])>.999)
  assert.equal(shape([circle[0],circle[0]]),0)
})

test('probes keep a straight pass straight and discard evidence on a stream gap',()=>{
  for(const mode of modes) {
    const probe=radialProbe(mode)
    for(let i=0;i<200;i++) {
      const x=Math.sin(i*.06)
      const p=point(.8*x,-.6*x)
      assert.ok(probe(p,16).distanceTo(p)<1e-10)
    }
    for(let i=0;i<150;i++) probe(point(.7*Math.cos(i*.1),.5*Math.sin(i*.1)),16)
    const p=point(.38,-.17)
    assert.deepEqual(probe(p,450),p)
  }
})

test('selective trimming leaves ordinary ellipses and shrinking turns alone',()=>{
  assert.deepEqual(orbit('reverse',1.85),orbit(null,1.85))
  assert.deepEqual(orbit('reverse',1.35,.85,.85,true),orbit(null,1.35,.85,.85,true))
  const fast=orbit('reverse',55/60)
  assert.ok(shape(fast)>shape(orbit(null,55/60)))
  assert.ok(shape(fast)<.7)
  assert.ok(shape(orbit('balance',1.85))>shape(orbit(null,1.85)))
})
