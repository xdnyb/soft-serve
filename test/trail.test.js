import test from 'node:test'
import assert from 'node:assert/strict'
import { createStroke, projectNozzle } from '../src/trail.js'
import { outerLipRadius } from '../src/cone.js'

test('nozzle guide preserves scale inside the lip and keeps misses outside',()=>{
  assert.deepEqual(projectNozzle({x:.4,y:-.6}),{xy:'20.0 -30.0',outside:false})
  assert.equal(projectNozzle({x:outerLipRadius,y:0}).outside,false)
  assert.deepEqual(projectNozzle({x:0,y:10}),{xy:'0.0 63.0',outside:true})
})

test('no line during preview or across releases, even between samples',()=>{
  const draw = createStroke()
  assert.equal(draw('0 0',0,false),'')
  draw('1 0',40,true)
  draw('2 0',80,true)
  draw('3 0',85,false)
  assert.equal(draw('4 0',90,true),'M1 0L2 0M4 0')
  assert.equal(draw('5 0',2050,false),'M2 0M4 0')
  assert.equal(draw('5 0',2091,false),'')
})
