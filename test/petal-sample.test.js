import { livePetals,petalSize } from '../src/lab/petal-shape.js'
import { middleProfile } from '../src/lab/petal-profile.js'
import { liveShell } from '../src/lab/live-shell.js'
import { coneScale } from '../src/lab/cone-contact.js'
import { createPhysicalCream } from '../src/physical-cream.js'
import { createGrowth } from '../src/growth.js'
import { createTake,revealMs } from '../src/replay.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { petalGeometry, petalMaterial } from '../src/lab/petal-sample.js'

test('N16.2 fixed path keeps the rim and tip while bends change the exposed folds',()=>{
  const samples = ['base','petal','bend'].map(mode=>petalGeometry(mode))
  for (const g of samples) {
    const {position,normal,color} = g.attributes
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(normal.array.every(Number.isFinite))
    assert.equal(position.count,color.count)
    assert.ok(g.index.count>0 && g.index.array.every(i=>i<position.count))
    g.computeBoundingBox()
    assert.ok(g.boundingBox.min.y<0 && g.boundingBox.max.y>5.8)
  }
  const [,a,b] = samples
  assert.notDeepEqual(a.attributes.position.array,b.attributes.position.array)
  assert.equal(a.boundingBox.min.y,b.boundingBox.min.y)
  assert.equal(a.boundingBox.max.y,b.boundingBox.max.y)
  const material = petalMaterial()
  assert.ok(material.vertexColors && material.color.b>=material.color.r)
  for (const g of samples) g.dispose()
  material.dispose()
})

test('N16.3 folded and tall comparisons keep the same tip height across all three widths',()=>{
  for (const folded of [true,false]) {
    const heights = ['bend','middle','broad'].map(mode=>{
      const g = petalGeometry(mode,folded)
      g.computeBoundingBox()
      assert.ok(g.boundingBox.min.y<0)
      assert.ok(g.attributes.position.array.every(Number.isFinite))
      const top = g.boundingBox.max.y
      g.dispose()
      return top
    })
    assert.ok(Math.max(...heights)-Math.min(...heights)<.02)
    assert.ok(folded ? heights[1]<4 : heights[1]>5.8)
  }
})

test('N16.4 live and movie retain the chosen petals through a pause and a second pour',()=>{
  const take = createTake()
  take.reset(true,'adaptive',livePetals)
  const live = createPhysicalCream('adaptive',{look:livePetals})
  const old = createPhysicalCream('adaptive',{deferFusion:true})
  const movie = createPhysicalCream(take.settings.flowMode,{look:take.settings.look,deferFusion:true,deposited:createGrowth()})
  const [base,shell] = live.mesh.children
  assert.equal(base.material,shell.material)
  const sample = petalMaterial()
  assert.equal(shell.material.color.getHex(),sample.color.getHex())
  sample.dispose()
  for (let i=0;i<62;i++) {
    const frame = {roll:0,sourceX:.48*Math.sin(.21*i),top:6,visibility:1}
    const point = {x:frame.sourceX,y:.48*Math.cos(.21*i)}
    const held = i<28 || i>34
    for (const cream of [live,old]) cream.step(point,.05,held,frame)
    take.pour(point,.05,held,frame,live.height)
    assert.equal(live.height,old.height)
    assert.equal(live.contactY,old.contactY)
    if (i===3) {
      const p = base.geometry.attributes.position
      middleProfile.forEach(([x,z],j)=>{
        assert.ok(Math.abs(p.getX(j)-x*petalSize)<1e-6)
        assert.ok(Math.abs(p.getZ(j)-z*petalSize)<1e-6)
      })
    }
  }
  live.pause()
  take.pause()
  for (let ms=50;ms<=revealMs;ms+=50) {
    live.settle(.05,0)
    take.reveal(ms,.05,0)
  }
  const play = take.playback(movie)
  for (let i=0;i<=40;i++) {
    play(i/40)
    movie.fuse()
  }
  const final = movie.mesh.children[1]
  assert.ok(shell.visible && final.visible && shell.geometry.drawRange.count>0)
  assert.equal(final.material.roughness,shell.material.roughness)
  assert.equal(final.geometry.drawRange.count,shell.geometry.drawRange.count)
  const points = g=>g.attributes.position.array.subarray(0,g.attributes.position.updateRanges[0].count)
  assert.ok(points(shell.geometry).every(Number.isFinite))
  assert.ok(points(shell.geometry).every((v,i)=>v===final.geometry.attributes.position.array[i]))
  for (const cream of [old,live,movie]) cream.dispose()
})

test('N16.5 inspecting a settled serving keeps the same ridges and resumes at the new grip',()=>{
  const cream = createPhysicalCream('adaptive',{look:livePetals,deferFusion:true})
  const [base,fused] = cream.mesh.children
  const step = (x,y,held,roll=0)=>cream.step({x,y},1/60,held,{roll,sourceX:x,visibility:1,top:6})
  for (let i=0;i<270;i++) step(.45*Math.cos(i*.077),.38*Math.sin(i*.077),true)
  cream.pause()
  for (let i=0;i<180 && cream.moving;i++) step(.1*Math.sin(i*.1),.3,false)
  cream.fuse()
  assert.ok(!cream.moving && fused.visible)
  const origin = cream.mesh.position.clone()
  const plate = origin.clone().multiplyScalar(-coneScale)
  plate.y = 0
  const normal = liveShell({cell:.135,samples:2})
  assert.ok(normal.update(base.geometry,plate,true))
  assert.ok(fused.geometry.drawRange.count>normal.geometry.drawRange.count)
  const height = cream.height
  const version = fused.geometry.attributes.position.version
  for (let i=0;i<60;i++) {
    step(origin.x,origin.z+.025*Math.sin(i*.09),false,.03*Math.sin(i*.2))
    cream.fuse()
    assert.equal(fused.geometry.attributes.position.version,version)
    assert.equal(cream.height,height)
    assert.ok(cream.mesh.position.equals(origin))
  }
  step(.4,.5,true)
  cream.fuse()
  assert.ok(cream.pouring && fused.visible)
  assert.ok(Math.abs(cream.mesh.position.x-.4)<1e-6)
  assert.ok(Math.abs(cream.mesh.position.z-.5)<1e-6)
  assert.ok(Math.abs(cream.height-height)<.01)
  normal.geometry.dispose()
  cream.dispose()
})
