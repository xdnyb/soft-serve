import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { fallRun, readEnd } from '../scripts/tip-fall.mjs'

test('a tear leaves a cap on the wafer, not a copy of the nozzle finish',()=>{
  const base={p:new Vector3(2,1,0)}, end={p:new Vector3(3,5,0)}
  const finish={peak:true,offset:new Vector3(0,1,1)}
  const pile={nodes:[base,end],finish}
  const model={plate:new Vector3(2,0,0),strands:[pile]}
  const initial=readEnd(model,end)
  assert.deepEqual(initial,{peak:true,end:[1,6,1]})
  assert.equal(readEnd(model,base),null)
  const remnant={nodes:pile.nodes.splice(0,1)}
  base.tip={offset:new Vector3(.4,0,0)}
  model.strands.unshift(remnant)
  assert.deepEqual(readEnd(model,end),initial)
  assert.deepEqual(readEnd(model,base),{peak:false,end:null})
  model.strands.pop()
  assert.equal(readEnd(model,end),null)
  assert.deepEqual(end.p.toArray(),[3,5,0])
})

test('the fall comparison rejects nonstandard releases and partial frames',()=>{
  assert.throws(()=>fallRun(22),/Invalid fall probe/)
  assert.throws(()=>fallRun(23.5,.001),/Invalid fall probe/)
  assert.throws(()=>fallRun(23.5,-.1),/Invalid fall probe/)
})
