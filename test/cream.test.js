import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector2 } from 'three'
import { innerProfile, outerLipRadius } from '../src/cone.js'
import { createCream, supportHeight } from '../src/cream.js'

const origin = new Vector2()
const circle = angle => new Vector2(.65*Math.cos(angle),.65*Math.sin(angle))

test('only a held press deposits cream, including while stationary', () => {
  const cream = createCream()
  for (let i=0; i<120; i++) cream.step(circle(i/10),1/60,false)
  assert.equal(cream.started,false)
  for (let i=0; i<60; i++) cream.step(origin,1/60,true)
  const height = cream.height
  for (let i=0; i<60; i++) cream.step(origin,1/60,true)
  assert.ok(cream.height > height+.05)
  const paused = cream.height
  const surface = cream.mesh.children[0]
  const permanent = surface.field.slice()
  const pouringCount = surface.count
  cream.step(origin,1/60,false)
  assert.deepEqual(surface.field,permanent)
  assert.equal(surface.count,pouringCount)
  assert.equal(cream.mesh.getObjectByName('falling-cream').visible,false)
  const buffer = surface.geometry.attributes.position.array
  const before = buffer.slice()
  for (let i=0; i<120; i++) cream.step(circle(i/10),1/60,false)
  assert.equal(cream.height,paused)
  assert.deepEqual(buffer,before)
  cream.dispose()
})

test('winding through the angle seam raises a continuous strand in either direction', () => {
  for (const direction of [-1,1]) {
    const cream = createCream()
    for (let i=0; i<540; i++) cream.step(circle(direction*i*Math.PI/36),1/60,true)
    // Nine seconds of rapid circles should clear the lip without racing upward.
    assert.ok(cream.height > 2.4 && cream.height < 3)
    const afterNine = cream.height
    for (let i=540;i<1080;i++) cream.step(circle(direction*i*Math.PI/36),1/60,true)
    assert.ok(cream.height > 3.4 && cream.height-afterNine < 1.9)
    const geometry = cream.mesh.children[0].geometry
    assert.ok(geometry.drawRange.count > 0)
    assert.ok(geometry.attributes.position.array.every(Number.isFinite))
    const previous = cream.height
    cream.pause()
    cream.step(circle(Math.PI),1/60,true)
    assert.ok(Math.abs(previous-cream.height)<.01)
    cream.dispose()
  }
})

test('the falling front descends before anything is deposited', () => {
  const cream = createCream()
  const stream = cream.mesh.getObjectByName('falling-cream')
  let previous = Infinity
  for (let i=0; i<24; i++) {
    cream.step(origin,1/60,true)
    const positions = stream.geometry.attributes.position
    const bottom = positions.getY(positions.count-1)
    assert.ok(bottom < previous)
    assert.equal(cream.started,false)
    assert.equal(cream.height,0)
    previous = bottom
  }
  cream.pause()
  assert.equal(stream.visible,false)
  assert.equal(cream.started,false)
  cream.dispose()
})

test('a layer must lie under the landing site to support it', () => {
  const layer = [{x:.6,y:2,z:0,radius:.4,path:1}]
  const floor = supportHeight([],0,0,.4,2)
  assert.equal(supportHeight(layer,-.6,0,.4,2),floor)
  assert.equal(supportHeight(layer,.6,0,.4,1.1),floor)
  assert.ok(Math.abs(supportHeight(layer,.6,0,.4,2) - 2.44928) < .001)
})

test('reversals and pauses leave a continuous surface inside the cone wall', () => {
  const cream = createCream()
  for (let i=0;i<220;i++) {
    const angle = i < 90 ? i*.18 : (180-i)*.18
    cream.step(i>140 && i<175 ? origin : circle(angle),1/30,i!==116)
  }
  const surface = cream.mesh.getObjectByName('settled-cream')
  const {position} = surface.geometry.attributes
  assert.ok(surface.count > 0 && surface.count < position.count)
  const edges = new Map()
  for (let i=0;i<surface.count;i+=3) {
    const vertices = []
    for (let j=i;j<i+3;j++) {
      const x = position.getX(j)*surface.scale.x
      const y = position.getY(j)*surface.scale.y+surface.position.y
      const z = position.getZ(j)*surface.scale.z
      if (y < 1.18) assert.ok(Math.hypot(x,z)<.94)
      vertices.push([x,y,z].map(n=>n.toFixed(5)).join(','))
    }
    for (let j=0;j<3;j++) {
      const edge = [vertices[j],vertices[(j+1)%3]].sort().join('|')
      edges.set(edge,(edges.get(edge) ?? 0)+1)
    }
  }
  assert.ok([...edges.values()].every(count=>count%2===0))
  cream.dispose()
})

test('missed stream falls below the cone without creating a base or changing a serving', () => {
  const cream = createCream()
  const outside = new Vector2(1.5,0)
  const pour = point => {for(let i=0;i<60;i++) cream.step(point,1/30,true)}
  pour(outside)
  assert.equal(cream.started,false)
  const stream = cream.mesh.getObjectByName('falling-cream').geometry.attributes.position
  assert.ok(stream.getY(stream.count-1)<-1.41)
  pour(new Vector2(.65,0))
  const surface = cream.mesh.getObjectByName('settled-cream')
  const before = surface.field.slice()
  assert.ok(cream.started)
  pour(outside)
  assert.deepEqual(surface.field,before)
  const pos = surface.geometry.attributes.position
  for(let i=0;i<surface.count;i++) assert.ok(pos.getX(i)>0)
  cream.dispose()
})

test('the landing site follows straight strokes even on a tall serving', () => {
  const cream = createCream()
  const side = new Vector2(-.66,.1)
  for(let i=0;i<300;i++) cream.step(side,1/30,true)
  assert.ok(cream.height>2.5)
  const stream = cream.mesh.getObjectByName('falling-cream').geometry.attributes.position
  // Opposite vertices locate the axis independently of stream thickness.
  const axis = () => (stream.getX(0)+stream.getX(18))/2
  assert.ok(Math.abs(axis()-side.x)<1e-5)
  cream.step(new Vector2(.68,0),1/30,true)
  assert.ok(Math.abs(axis()-.68)<1e-5)
  cream.dispose()
})

test('a strand cannot support itself out past the rim', () => {
  const edge = {x:1,y:1.8,z:0,radius:.28,path:1,time:1}
  const support = (s, x, time) => supportHeight([s],x,0,.25,1.1,time)
  assert.equal(support(edge,1.06,1.05),-Infinity)
  assert.ok(Number.isFinite(support(edge,1.06,2)))
  assert.equal(support({...edge,x:1.06},1.09,2),-Infinity)
  assert.equal(support(edge,1.2,2),-Infinity)
  assert.equal(support({...edge,y:1.2},1.06,2),-Infinity)
})

test('the first stroke lands promptly and clears the rim without a prefilled cone', () => {
  for (const fps of [30,60]) {
    const cream = createCream()
    let landed, visible
    for (let i=1;i<=fps*2;i++) {
      const t = i/fps
      cream.step(circle(t*3.6),1/fps,true)
      if (cream.started) landed ??= t
      if (cream.height>1.404) visible ??= t
    }
    assert.ok(landed >= .45 && landed < .6)
    assert.ok(visible > 1 && visible < 2)
    cream.dispose()
  }
})

test('a broad fluted strand clears the rolled lip when missed', () => {
  const cream = createCream()
  const point = new Vector2(1.12,0)
  for (let i=0;i<60;i++) cream.step(point,1/30,true)
  const pos = cream.mesh.getObjectByName('falling-cream').geometry.attributes.position
  let meanRadius = 0, checked = 0
  for (let i=0;i<36;i++) meanRadius += Math.hypot(pos.getX(i)-point.x,pos.getZ(i))/36
  assert.ok(Math.abs(meanRadius/innerProfile[0][0]-.34)<.015)
  for (let i=0;i<pos.count;i++) {
    if (pos.getY(i)<1.17 || pos.getY(i)>1.405) continue
    assert.ok(Math.hypot(pos.getX(i),pos.getZ(i)) > outerLipRadius)
    checked++
  }
  assert.ok(checked>0)
  assert.equal(cream.started,false)
  cream.dispose()
})

test('batched surface keeps every deposit and flushes the last one on release',()=>{
  const full=createCream(), batched=createCream({meshInterval:1/30})
  for(let i=0;i<100;i++){
    for(const c of [full,batched]) c.step(circle(i/12),1/60,true)
  }
  full.pause()
  batched.pause()
  const [a,b]=[full,batched].map(c=>c.mesh.getObjectByName('settled-cream'))
  assert.deepEqual(a.field,b.field)
  assert.ok(a.count>0)
  assert.equal(a.count,b.count)
  assert.deepEqual(a.geometry.attributes.position.array.slice(0,a.count*3),
    b.geometry.attributes.position.array.slice(0,b.count*3))
  full.dispose()
  batched.dispose()
})

test('the compression ring moves every frame even with a batched surface',()=>{
  const cream = createCream({meshInterval:1/30})
  const pos = cream.mesh.getObjectByName('falling-cream').geometry.attributes.position
  const p = new Vector2()
  for (let i=0;i<150;i++) {
    p.set(.28*Math.sin(i*.15),0)
    cream.step(p,1/60,true)
    if (i<100) continue
    // Sample the wide part of the foot, not the rounded tip. Ring
    // spacing varies with the length of the falling column.
    let ring = pos.count-37
    const footY = pos.getY(ring)
    while (ring>0 && pos.getY(ring)-footY<.21) ring-=37
    assert.ok(Math.abs((pos.getX(ring)+pos.getX(ring+18))/2-p.x)<1e-5)
    assert.ok(pos.getX(ring)-p.x>innerProfile[0][0]*.34)
  }
  cream.dispose()
})

test('a tilted opening can catch or miss the same vertical source',()=>{
  for(const sign of [-1,1]){
    const cream = createCream()
    const sourceX = .76
    const frame = {top:5.2,roll:sign*.25,sourceX}
    for(let i=0;i<85;i++) cream.step(new Vector2(sourceX,0),1/60,true,frame)
    assert.equal(cream.started,sign<0)
    cream.dispose()
  }
})
