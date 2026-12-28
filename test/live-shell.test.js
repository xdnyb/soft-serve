import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { CreamLab } from '../src/lab/rod.js'
import { creamSurface } from '../src/lab/surface.js'
import { liveShell } from '../src/lab/live-shell.js'

function setup() {
  const lab = new CreamLab()
  const surface = creamSurface(), shell = liveShell()
  const base = surface.mesh.geometry
  const render = () => {
    surface.update(lab)
    assert.ok(shell.update(base,lab.plate))
    const {index,drawRange,attributes:{position,normal}} = shell.geometry
    assert.ok(drawRange.count>0)
    const vertices = position.updateRanges[0].count/3
    for (let i=0;i<drawRange.count;i++) assert.ok(index.array[i]<vertices)
    for (const attr of [position,normal]) {
      assert.ok(attr.array.subarray(0,vertices*3).every(Number.isFinite))
    }
    return position.array.slice(0,vertices*3)
  }
  return {lab,surface,shell,base,render}
}

test('live C keeps the nozzle closed, follows release, and clears reused buffers',()=>{
  const {lab,surface,shell,base,render} = setup()
  lab.press()
  lab.advance(.35)
  render()
  assert.equal(base.userData.openRings.length,1)
  // Every edge of the closed stream belongs to exactly two triangles.
  const {index,drawRange} = shell.geometry
  const edges = new Map()
  for (let i=0;i<drawRange.count;i+=3) for(let j=0;j<3;j++) {
    const a = index.array[i+j], b = index.array[i+(j+1)%3]
    const key = Math.min(a,b)*65536+Math.max(a,b)
    edges.set(key,(edges.get(key) ?? 0)+1)
  }
  assert.ok([...edges.values()].every(n=>n===2))
  lab.release()
  lab.advance(.05)
  render()
  lab.advance(1.2)
  const settled = render()
  assert.equal(base.userData.openRings.length,0)
  assert.ok(settled.every((v,i)=>i%3!==1 || v<lab.nozzle-1))
  lab.clear()
  surface.update(lab)
  assert.equal(shell.update(base,lab.plate),false)
  assert.equal(drawRange.count,0)
  lab.press()
  lab.advance(.05)
  assert.ok(render().every((v,i)=>i%3!==1 || v>4))
})

test('live C stays registered to the plate and falls back on an oversized grid',()=>{
  const {lab,shell,base,render} = setup()
  lab.press()
  lab.advance(1.5)
  lab.release()
  lab.advance(2)
  const before = render()
  const offset = new Vector3(.5,0,-.75)
  base.translate(offset.x,0,offset.z)
  assert.ok(shell.update(base,offset))
  const after = shell.geometry.attributes.position
  assert.equal(after.updateRanges[0].count,before.length)
  for (let i=0;i<before.length;i++) {
    assert.ok(Math.abs(after.array[i]-before[i]-offset.getComponent(i%3))<1e-4)
  }
  base.scale(100,100,100)
  assert.equal(shell.update(base,offset),false)
  assert.equal(shell.geometry.drawRange.count,0)
})

test('an oversized detail pass retains the live fused mesh and can return to motion',()=>{
  const {lab,base,surface} = setup()
  lab.press()
  lab.advance(1.2)
  lab.release()
  lab.advance(2)
  surface.update(lab)
  const shell = liveShell({cell:.135,samples:2,restCell:.005})
  assert.ok(shell.update(base,lab.plate))
  const count = shell.geometry.drawRange.count
  assert.ok(count>0)
  assert.ok(shell.update(base,lab.plate,false,true))
  assert.equal(shell.geometry.drawRange.count,count)
  assert.ok(shell.update(base,lab.plate))
  assert.equal(shell.geometry.drawRange.count,count)
  shell.geometry.dispose()
})

test('live C drops detached material without leaving a column below the rim',()=>{
  const {lab,render} = setup()
  lab.press()
  lab.advance(3)
  for (let i=1;i<=72;i++) {
    lab.target.x = 6*Math.min(1,i/60)
    lab.tick()
  }
  lab.release()
  const volume = lab.volume
  let hanging = false
  for (let i=0;i<48;i++) {
    lab.advance(1/12)
    const vertices = render()
    if (vertices.some((v,j)=>j%3===1 && v< -1)) hanging = true
    if (lab.strands.length>1) break
  }
  assert.ok(hanging)
  assert.ok(lab.strands.length>1)
  lab.advance(2)
  assert.ok(render().every((v,i)=>i%3!==1 || v> -1))
  assert.equal(lab.volume,volume)
})

// Trace the actual mesh from its highest vertex. A chain of barely
// separated drops can have overlapping heights yet still be disconnected.
function checkSupport(shell,points) {
  const {index,drawRange} = shell.geometry
  const parent = Int32Array.from({length:points.length/3},(_,i)=>i)
  function root(i) {
    while (parent[i]!==i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i=0;i<drawRange.count;i+=3) {
    const a = root(index.array[i])
    parent[root(index.array[i+1])] = a
    parent[root(index.array[i+2])] = a
  }
  let top = 0
  for (let i=1;i<parent.length;i++) if (points[i*3+1]>points[top*3+1]) top = i
  assert.ok(parent.some((_,i)=>points[i*3+1]<.04 && root(i)===root(top)))
}

test('rapid taps extend cream still on the lip without feeding during pauses',()=>{
  const {lab,shell,render} = setup()
  lab.press()
  lab.advance(2)
  lab.release()
  lab.advance(1)
  const deposit = lab.strands[0]
  for (let i=0;i<5;i++) {
    lab.press()
    lab.advance(.025)
    lab.release()
    const volume = lab.volume
    assert.equal(lab.active,null)
    lab.advance(.125)
    assert.equal(lab.volume,volume)
    assert.equal(lab.strands.length,2)
    assert.equal(lab.strands[0],deposit)
    if (i<4) assert.ok(lab.pending && lab.moving)
    render()
  }
  assert.equal(lab.pending,null)
  assert.ok(Math.abs(lab.volume-2.125*lab.settings.flow)<1e-8)
  lab.advance(2)
  checkSupport(shell,render())
})

test('isolated drops meet the plate and each other in the actual rendered shell',()=>{
  const {lab,shell,render} = setup()
  for (let i=0;i<5;i++) {
    lab.press()
    lab.advance(.025)
    lab.release()
    lab.advance(.1)
    assert.ok(Math.max(...render().filter((v,i)=>i%3===1))>=lab.nozzle-.04)
    lab.advance(.8)
  }
  lab.advance(1)
  assert.equal(lab.strands.length,5)
  checkSupport(shell,render())
  assert.ok(!lab.moving)
})

test('clear removes pending cream and a tap missing the plate continues falling',()=>{
  const {lab,render} = setup()
  lab.press()
  lab.advance(.025)
  lab.release()
  lab.clear()
  assert.ok(!lab.moving && !lab.pending)
  lab.target.x = 6
  lab.advance(.5)
  lab.press()
  lab.advance(.025)
  lab.release()
  const drop = lab.pending.nodes[0]
  lab.advance(.38)
  render()
  lab.advance(.8)
  assert.ok(drop.p.y< -6)
  assert.equal(lab.strands.length,0)
  assert.ok(Math.abs(lab.discardedVolume-lab.volume)<1e-8)
  assert.ok(Math.abs(lab.volume-.025*lab.settings.flow)<1e-8)
})
