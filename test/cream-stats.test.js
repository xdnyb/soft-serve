import test from 'node:test'
import assert from 'node:assert/strict'
import { ServingModel, createPhysicalCream } from '../src/physical-cream.js'
import { area, spacing } from '../src/lab/rod.js'
import { insideBowl } from '../src/lab/cone-contact.js'

function feed(model,frames,x=0) {
  for (let i=0; i<frames; i++) {
    model.move({x,y:0},0)
    model.press()
    model.advance(1/60)
  }
}

function settle(model) {
  model.release()
  for (let i=0; i<240 && model.moving; i++) model.advance(1/60)
  assert.ok(!model.moving)
}

function close(actual,expected) {
  assert.ok(Math.abs(actual-expected)<1e-7,actual+' ≠ '+expected)
}

test('the receipt excludes a hanging tail even before it breaks off',()=>{
  const model = new ServingModel('fixed10-pack')
  feed(model,200)
  feed(model,22,1.5)
  settle(model)
  assert.equal(model.discardedVolume,0)
  assert.equal(model.strands.length,1)
  const {nodes,feed:tail} = model.strands[0]
  const start = nodes.findIndex(n=>n.p.y<0 && !insideBowl(n.p,model.plate))
  assert.ok(start>0 && start<nodes.length-1)
  const {dispensedMl,caughtMl,lostMl,angle} = model.receipt
  close(dispensedMl,37)
  // All links below the rim, half the crossing link and the cut end.
  close(lostMl,((nodes.length-start-.5)*spacing+tail)*area)
  close(caughtMl+lostMl,dispensedMl)
  assert.equal(angle,null)
})

test('misses stay lost, pauses add no time, and a second supported layer counts',()=>{
  const model = new ServingModel('fixed10-pack')
  feed(model,30,1.6)
  settle(model)
  close(model.receipt.lostMl,5)
  assert.equal(model.receipt.caughtMl,0)
  assert.equal(model.receipt.angle,null)
  feed(model,120)
  settle(model)
  close(model.receipt.caughtMl,20)
  const first = model.receipt.angle
  feed(model,60)
  settle(model)
  const {dispensedMl,caughtMl,lostMl,seconds,angle} = model.receipt
  assert.ok(!model.strands.at(-1).nodes.some(n=>n.contact))
  close(dispensedMl,35)
  close(caughtMl,30)
  close(lostMl,5)
  close(seconds,3.5)
  assert.ok(Number.isInteger(angle) && angle>=0 && angle<360)
  assert.notEqual(first,angle)
  model.clear()
  assert.deepEqual(model.receipt,{dispensedMl:0,caughtMl:0,lostMl:0,angle:null,seconds:0})
})

test('game receipt meters cream after landing, without charging extra for the peak',t=>{
  const cream = createPhysicalCream('fixed10-pack',{deferFusion:true})
  t.after(()=>cream.dispose())
  const frame = {roll:0,sourceX:0,top:5.2,visibility:1}
  const point = {x:0,y:0}
  cream.step(point,1/60,true,frame)
  assert.equal(cream.receipt.caughtMl,0)
  for (let i=1; i<120; i++) cream.step(point,1/60,true,frame)
  assert.ok(cream.receipt.caughtMl<cream.volume)
  assert.equal(cream.receipt.angle,null)
  cream.pause()
  for (let i=0; i<240 && cream.moving; i++) cream.settle(1/60,0)
  const {caughtMl,lostMl,seconds,angle} = cream.receipt
  close(caughtMl,20)
  close(lostMl,0)
  close(seconds,2)
  assert.ok(Number.isInteger(angle))
})

test('tip bearing is clockwise around the cone, with a distinct centered case',()=>{
  const model = new ServingModel('fixed10-pack')
  feed(model,120,.2)
  settle(model)
  const {nodes,finish} = model.strands.at(-1)
  const end = nodes.at(-1).p
  for (const [x,z,expected] of [[0,-1,0],[1,0,90],[0,1,180],[-1,-1,315],[0,0,null]]) {
    // Place the visible end relative to a nonzero cup center.
    finish.offset.set(model.plate.x+x-end.x,1-end.y,model.plate.z+z-end.z)
    assert.equal(model.receipt.angle,expected)
  }
})
