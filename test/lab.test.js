import test from 'node:test'
import assert from 'node:assert/strict'
import { CreamLab, defaults, limit, plateRadius, plateThickness, radius, step } from '../src/lab/rod.js'
import { creamSurface } from '../src/lab/surface.js'

function close(actual, expected) {
  assert.ok(Math.abs(actual-expected)<1e-7, actual+' != '+expected)
}

test('lab feed meters the same material for the same time independent of frame rate and motion', () => {
  for (const fps of [30,60,90]) {
    const lab = new CreamLab()
    lab.press()
    for (let i=0;i<fps*2;i++) {
      if (fps!==60) lab.target.set(Math.cos(i/fps*4),0,Math.sin(i/fps*4))
      lab.advance(1/fps)
    }
    close(lab.seconds,2)
    close(lab.volume,2*defaults.flow)
    const {nodes,feed,length} = lab.active
    close(length,feed+nodes.reduce((sum,n)=>sum+n.length,0))
    close(length*Math.PI*radius**2,lab.volume)
    const actual = nodes.slice(1).reduce((sum,n,i)=>sum+n.p.distanceTo(nodes[i].p),feed)
    assert.ok(Math.abs(actual-length)<.05*length)
  }
})

test('lab release before touching the plate lets the entire short strand fall', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(.15)
  const strand = lab.active
  assert.ok(strand.nodes.every(n=>n.p.y>4))
  lab.release()
  lab.advance(1)
  assert.ok(strand.nodes.every(n=>n.p.y>0 && n.p.y<radius))
  close(lab.volume,.15*defaults.flow)
  lab.settings.flow = 20
  lab.press()
  lab.advance(.25)
  assert.equal(lab.strands.length,2)
  close(lab.volume,.15*defaults.flow+5)
  const expectedBottom = lab.nozzle - 5/(Math.PI*radius**2)
  assert.ok(Math.abs(lab.active.nodes[0].p.y - expectedBottom)<.1)
})

test('lab closing the valve pinches the last section without feeding more cream', () => {
  const lab = new CreamLab(), surface = creamSurface()
  lab.press()
  lab.advance(2)
  const strand = lab.active
  const {volume,seconds} = lab
  lab.release()
  lab.advance(.05)
  const {finish} = strand
  assert.ok(finish.pinch>0 && finish.pinch<1)
  const point = ()=>strand.nodes.at(-1).p.clone().add(finish.offset)
  close(point().y,lab.nozzle)
  surface.update(lab)
  lab.advance(.45)
  assert.ok(finish.done && point().y<lab.nozzle)
  surface.update(lab)
  const {attributes,drawRange} = surface.mesh.geometry
  assert.ok(attributes.position.count*6>=drawRange.count)
  assert.ok(attributes.normal.array.every(Number.isFinite))
  close(lab.volume,volume)
  close(lab.seconds,seconds)
})

test('lab restarting during pinch frees the old end and meters the new pour separately', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(1)
  const first = lab.active
  lab.release()
  lab.advance(.025)
  lab.press()
  lab.advance(.25)
  assert.equal(first.finish.pinch,1)
  assert.ok(first.finish.done)
  assert.notEqual(lab.active,first)
  close(lab.volume,1.25*defaults.flow)
  lab.clear()
  assert.ok(!lab.moving)
})

test('lab column starts vertical and buckles under continued feed on a still plate', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(.5)
  const nodes = lab.active.nodes
  assert.ok(nodes.every(n=>n.p.y>radius && Math.abs(n.p.x)<.04))
  lab.advance(1.5)
  assert.ok(nodes.some(n=>n.contact))
  assert.ok(nodes.some(n=>Math.abs(n.p.x)>radius))
  assert.ok(nodes.some((n,i)=>i && n.p.y<nodes[i-1].p.y-.1))
  assert.ok(nodes.some(n=>n.rest.length()>.02))
  assert.ok(nodes.every(n=>n.p.y>0))
})

// Start a straight, horizontal strand just above its support to isolate
// compression from the changing bends in an actual pour.
function placeLayer(lab,y) {
  lab.press()
  lab.advance(.35)
  const {nodes} = lab.active
  lab.release()
  const middle = Math.floor(nodes.length/2)
  for (const [i,n] of nodes.entries()) {
    n.p.set((i-middle)*nodes[1].length,y,0)
    n.v.setScalar(0)
    n.inBore = false
  }
  return nodes[middle]
}

test('lab layers compress their support and leave a partial imprint when lifted', () => {
  const lab = new CreamLab()
  const base = placeLayer(lab,1)
  assert.equal(base.flatten,0)
  lab.advance(1)
  const initial = base.flatten, height = base.p.y
  assert.ok(initial>0 && !lab.moving)
  placeLayer(lab,2)
  lab.advance(1)
  const top = placeLayer(lab,3)
  lab.advance(2)
  const loaded = base.flatten, compressed = base.p.y
  assert.ok(loaded>initial+.06 && loaded>top.flatten)
  assert.ok(compressed<height-.03)
  assert.ok(base.imprint>initial)
  lab.strands.splice(1)
  lab.advance(2)
  assert.ok(!lab.moving)
  assert.ok(base.flatten<loaded && base.flatten>=base.imprint)
  assert.ok(base.p.y>compressed && base.p.y<height)
})

test('lab firm cream wakes under a second layer, rebounds when unloaded and stays still', () => {
  const lab = new CreamLab()
  lab.settings.stiffness = 100
  const base = placeLayer(lab,1)
  lab.advance(1)
  const initial = base.p.y
  assert.ok(!lab.moving)
  placeLayer(lab,2)
  lab.advance(1)
  assert.ok(!lab.moving && base.p.y<initial-.01)
  placeLayer(lab,3)
  lab.advance(2)
  const compressed = base.p.y, loaded = base.flatten
  assert.ok(!lab.moving)

  lab.strands.splice(1)
  lab.tick()
  assert.ok(lab.moving, 'unloading must keep the render loop awake')
  lab.advance(1)
  assert.ok(base.p.y>compressed+.01 && base.p.y<=initial)
  assert.ok(base.flatten<loaded-.02 && base.flatten>=base.imprint)
  const settled = base.p.clone(), shape = base.flatten
  for (let i=0; i<1/step; i++) {
    lab.tick()
    assert.ok(!lab.moving && base.p.equals(settled))
    close(base.flatten,shape)
  }
})

test('lab softer cream visibly widens across the strand and rests on the plate', () => {
  function dimensions(stiffness) {
    const lab = new CreamLab()
    lab.settings.stiffness = stiffness
    const base = placeLayer(lab,1)
    lab.advance(1)
    const surface = creamSurface()
    surface.update(lab)
    const {attributes:{position},drawRange} = surface.mesh.geometry
    let width = 0, height = 0, bottom = Infinity
    for (let i=0; i<drawRange.count/6; i++) {
      if (Math.abs(position.getX(i))>.1) continue
      width = Math.max(width,Math.abs(position.getZ(i))*2)
      height = Math.max(height,position.getY(i))
      bottom = Math.min(bottom,position.getY(i))
    }
    close(bottom,0)
    return {width,height,flatten:base.flatten}
  }
  const soft = dimensions(0), hard = dimensions(100)
  assert.ok(soft.flatten>hard.flatten)
  assert.ok(soft.width>hard.width+.05)
  assert.ok(soft.height<hard.height-.1)
})

test('lab bonding preserves the first fold under a second pour without blocking compression', () => {
  function repeat(bonding) {
    const lab = new CreamLab()
    Object.assign(lab.settings,{gap:4,bonding})
    lab.clear()
    function pour() {
      lab.press()
      lab.advance(1)
      lab.release()
      lab.advance(3)
      assert.ok(!lab.moving)
    }
    pour()
    const base = lab.strands[0].nodes
    const before = base.map(n=>n.p.clone())
    const thickness = () => base.reduce((sum,n)=>sum+n.height,0)/base.length
    const initial = thickness()
    pour()
    assert.ok(thickness()<initial)
    const cross = lab.bonds.some(({a,b,grip})=>a.strand!==b.strand && grip>0)
    assert.equal(cross,bonding)
    return {
      touching: base.filter(n=>n.contact).length,
      slide: base.reduce((sum,n,i)=>sum+Math.hypot(n.p.x-before[i].x,n.p.z-before[i].z),0)
    }
  }
  const original = repeat(false), bonded = repeat(true)
  assert.ok(bonded.touching<original.touching)
  assert.ok(bonded.slide<original.slide)
})

test('lab bonds form locally over time and detach under separation or when disabled', () => {
  const lab = new CreamLab()
  placeLayer(lab,1)
  lab.advance(1)
  placeLayer(lab,2)
  for (let i=0; i<60 && !lab.bonds.length; i++) lab.tick()
  assert.ok(lab.bonds.length && lab.bonds.every(b=>b.grip===0))
  lab.advance(1)
  assert.ok(lab.bonds.some(b=>b.grip>0))
  const nodes = lab.strands.flatMap(s=>s.nodes)
  assert.ok(nodes.every(n=>n.neighbors.size<=3))
  const top = lab.strands[1].nodes
  for (const n of top) n.p.y += 1
  lab.tick()
  assert.equal(lab.bonds.length,0)
  assert.ok(nodes.every(n=>!n.neighbors.size))
  lab.advance(1)
  assert.ok(lab.bonds.length)
  lab.settings.bonding = false
  lab.advance(.5)
  assert.equal(lab.bonds.length,0)
  assert.ok(nodes.every(n=>!n.neighbors.size))
  lab.settings.bonding = true
  lab.advance(.5)
  assert.ok(lab.bonds.length)
  lab.settings.adhesion = 0
  lab.advance(.5)
  assert.equal(lab.bonds.length,0)
  lab.clear()
  assert.equal(lab.bonds.length,0)
})

test('lab moving plate carries deposited cream and can miss new material', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(.15)
  lab.release()
  lab.advance(1)
  const n = lab.strands[0].nodes[0]
  const x = n.p.x
  lab.target.x = 6
  lab.advance(.5)
  assert.ok(n.p.x-x>5)
  lab.press()
  lab.advance(.15)
  const miss = lab.active
  lab.release()
  lab.advance(1)
  assert.ok(miss.nodes.every(n=>n.p.y<0))
  assert.ok(!lab.strands.includes(miss))
  close(lab.discardedVolume,.15*defaults.flow)
  assert.ok(lab.strands[0].nodes.includes(n))
})

test('lab short gap keeps older nodes outside the nozzle even as more material arrives', () => {
  const lab = new CreamLab()
  lab.settings.gap = 2
  lab.advance(1)
  lab.press()
  lab.advance(2)
  assert.ok(lab.active.nodes.slice(0,-2).every(({p})=>p.y<2 || Math.hypot(p.x,p.z)>1.5))
})

test('lab restarting near the nozzle lip never applies suction or inverts a section', () => {
  const lab = new CreamLab()
  lab.settings.gap = 4
  lab.clear()
  for (let pour=0; pour<2; pour++) {
    lab.press()
    for (let i=0; i<4/step; i++) {
      if (i===1/step) lab.release()
      lab.tick()
      for (const {nodes} of lab.strands) {
        for (const n of nodes) {
          assert.ok(n.load>=0)
          assert.ok(n.flatten>=0 && n.flatten<.4)
        }
      }
    }
  }
})

test('lab stops at capacity, clear retains settings, and the surface can be reused', () => {
  const lab = new CreamLab()
  const surface = creamSurface()
  lab.settings.flow = 26
  lab.press()
  lab.advance(8)
  assert.ok(lab.full)
  assert.equal(lab.active,null)
  assert.equal(lab.strands[0].nodes.length,limit)
  surface.update(lab)
  const mesh = surface.mesh
  assert.ok(mesh.visible)
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
  assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite))
  const volume = lab.volume
  lab.press()
  lab.advance(.1)
  close(lab.volume,volume)
  lab.clear()
  assert.equal(lab.volume,0)
  assert.ok(!lab.full)
  surface.update(lab)
  assert.ok(!mesh.visible)
  lab.press()
  lab.advance(step)
  surface.update(lab)
  assert.ok(mesh.visible)
  close(lab.volume,26*step)
})

test('lab long pour settles without bouncing cream from below the rim back on top', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(12)
  const { nodes } = lab.active
  lab.release()
  let peak = 0
  for (let i=0; i<8/step; i++) {
    lab.tick()
    for (const n of nodes) {
      if (n.old.y < 0) assert.ok(!n.contact, 'underside was treated as the top')
      if (i >= 1/step && n.p.y > -6) peak = Math.max(peak,n.p.distanceTo(n.old))
    }
    if (i >= 5/step) assert.ok(!lab.moving, 'the pile should stay at rest')
  }
  assert.ok(peak<.1, 'maximum visible step after the first second: '+peak)
  assert.ok(nodes.some(n=>n.contact))
  close(lab.volume,12*defaults.flow)
})

test('lab settled cream responds to new load and platform movement', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(1)
  const { nodes } = lab.active
  lab.release()
  lab.advance(3)
  assert.ok(!lab.moving)
  const before = nodes.map(n=>n.p.clone())
  lab.press()
  lab.advance(.1)
  assert.ok(nodes.every((n,i)=>n.sleeping && n.p.equals(before[i])))
  lab.advance(1.9)
  assert.ok(nodes.some((n,i)=>n.p.distanceTo(before[i])>.1))
  lab.release()
  lab.advance(6)
  assert.ok(!lab.moving)
  const base = nodes.find(n=>n.contact)
  const x = base.p.x
  lab.target.x = .5
  lab.advance(.1)
  assert.ok(base.p.x > x+.2)
  assert.ok(!base.sleeping)
})

test('lab folding near the nozzle does not twist a stationary lower surface', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(.5)
  const nodes = lab.active.nodes
  const surface = creamSurface()
  function lowerSurface() {
    surface.update(lab)
    const {geometry} = surface.mesh
    const {position} = geometry.attributes
    const vertices = new Set()
    for (let i=0; i<geometry.drawRange.count/6; i++) {
      if (position.getY(i)<2.6) {
        vertices.add([position.getX(i),position.getY(i),position.getZ(i)].map(x=>x.toFixed(5)).join(','))
      }
    }
    return vertices
  }
  const before = lowerSurface()
  assert.ok(before.size>40)
  nodes.at(-3).p.x += .32
  nodes.at(-4).p.z += .38
  assert.deepEqual(lowerSurface(),before)
})

test('lab sustained pull over the edge tears the spill without towing away the base', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(1.5)
  const base = lab.active.nodes.filter(n=>n.contact)
  assert.ok(base.length>0)
  const surface = creamSurface()
  let narrowed = false, tore = false
  for (let i=1; i<=6/step; i++) {
    lab.target.x = 6*Math.min(1,i*step/.35)
    lab.tick()
    if (lab.strands.length===1) {
      if (lab.active.nodes.some(n=>n.width<.8)) narrowed = true
    } else if (!tore) {
      assert.ok(narrowed)
      tore = true
      surface.update(lab)
      assert.ok(surface.mesh.geometry.attributes.position.array.every(Number.isFinite))
    }
  }
  assert.ok(tore)
  assert.ok(base.every(n=>n.contact))
  assert.ok(lab.discardedVolume>0)
  assert.equal(lab.active,lab.strands.at(-1))
  close(lab.volume,7.5*defaults.flow)
  close(lab.strands.reduce((sum,s)=>sum+s.length,0)*Math.PI*radius**2+lab.discardedVolume,lab.volume)
  for (const s of lab.strands) {
    close(s.length,s.headLength+s.feed+s.nodes.reduce((sum,n)=>sum+n.length,0))
  }
  lab.release()
  lab.advance(2)
  assert.ok(base.every(n=>n.contact))
})

test('lab ordinary circles and a brief excursion keep a continuous strand', () => {
  const lab = new CreamLab()
  lab.press()
  for (let i=0; i<240; i++) {
    const angle = i*Math.PI/40
    lab.target.set(2*Math.cos(angle),0,2*Math.sin(angle))
    lab.advance(1/60)
  }
  lab.target.x = 5
  lab.advance(.15)
  lab.target.x = 0
  lab.advance(.5)
  assert.equal(lab.strands.length,1)
})

for (const container of ['plate','cone']) test(`continuous misses recycle spills while preserving the active stream (${container})`, () => {
  const lab = new CreamLab(container)
  lab.target.x = container==='plate' ? 6 : 4.3
  lab.advance(1)
  lab.press()
  const stream = lab.active
  for (let i=0; i<20/step; i++) {
    lab.tick()
    assert.equal(lab.active,stream)
    assert.equal(lab.full,false)
    for (const strand of lab.strands) {
      if (strand!==lab.active) assert.ok(strand.nodes.every(n=>n.p.y<0))
    }
  }
  close(lab.volume,20*defaults.flow)
  assert.ok(lab.discardedVolume>0)
  lab.release()
  for (let i=0;i<2/step && lab.moving;i++) lab.tick()
  assert.equal(lab.strands.length,0)
  close(lab.discardedVolume,lab.volume)
  lab.target.x = 0
  lab.advance(.5)
  lab.press()
  lab.advance(.2)
  lab.release()
  lab.advance(1)
  assert.ok(lab.strands.some(s=>s.nodes.some(n=>n.contact)))
  close(lab.volume,20.2*defaults.flow)
  lab.clear()
  assert.equal(lab.discardedVolume,0)
})

test('reclaiming a spill after reaching capacity unlocks a fresh press without clearing the deposit',()=>{
  const lab = new CreamLab()
  lab.settings.flow = 26
  lab.press()
  lab.advance(6.5)
  const deposit = lab.active
  lab.release()
  lab.advance(1)
  lab.target.x = 6.4
  lab.advance(.5)
  lab.press()
  for (let i=0;i<2/step && !lab.full;i++) lab.tick()
  assert.ok(lab.full)
  assert.equal(lab.strands.reduce((sum,s)=>sum+s.nodes.length,0),limit)
  assert.equal(lab.active,null)
  const total = lab.volume
  for (let i=0;i<2/step && lab.moving;i++) lab.tick()
  assert.equal(lab.full,false)
  assert.equal(lab.active,null)
  assert.equal(lab.volume,total)
  assert.equal(lab.strands.length,1)
  assert.equal(lab.strands[0],deposit)
  close(lab.discardedVolume+deposit.length*Math.PI*radius**2,total)
  lab.press()
  lab.advance(.05)
  assert.ok(lab.volume>total)
})

test('lab an overhanging tail breaks under its own weight without pulling off the deposit', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(3)
  const base = lab.active.nodes.filter(n=>n.contact)
  for (let i=0; i<60; i++) {
    lab.target.x = 5.7*i/60
    lab.tick()
  }
  lab.target.x = 5.7
  lab.advance(5.5)
  lab.release()
  lab.advance(3)
  const supported = lab.strands.filter(s=>s.nodes.some(n=>n.contact))
  assert.ok(base.length && base.every(n=>n.p.y>0))
  assert.ok(supported.every(s=>s.nodes.every(n=>n.p.y>-3)))
  assert.ok(lab.discardedVolume>0)
  assert.ok(supported.length>0)
})

test('lab released overhang draws out, narrows, then pulls back from a shared tear point', () => {
  const lab = new CreamLab()
  const surface = creamSurface()
  lab.press()
  lab.advance(3)
  const base = lab.active.nodes.filter(n=>n.contact)
  for (let i=1; i<=72; i++) {
    lab.target.x = 6*Math.min(1,i/60)
    lab.tick()
  }
  lab.release()
  const volume = lab.volume
  const original = lab.strands[0].length
  let stretched = 0
  for (let i=0; i<4/step && lab.strands.length===1; i++) {
    lab.tick()
    const strand = lab.strands[0]
    if (strand.neck==null) continue
    const a = strand.nodes[strand.neck-1], b = strand.nodes[strand.neck]
    const length = a.p.distanceTo(b.p)
    if (length>2*b.length) {
      stretched++
      assert.ok(a.width<.83 && b.width<.83)
      close(b.width**2*(length+b.length),2*b.length)
      surface.update(lab)
    }
  }
  assert.ok(stretched>6, 'neck should persist visibly before separating')
  assert.equal(lab.strands.length,2)
  const [deposit,spill] = lab.strands
  close(deposit.length+spill.length,original)
  const a = deposit.nodes.at(-1), b = spill.nodes[0]
  const end = n=>n.p.clone().add(n.tip.offset)
  close(end(a).distanceTo(end(b)),0)
  const before = a.tip.offset.length()
  assert.ok(before>radius)
  for (let i=0; i<32; i++) {
    surface.update(lab)
    const {attributes,drawRange} = surface.mesh.geometry
    assert.ok(drawRange.count<=attributes.position.count*6)
    assert.ok(attributes.position.array.every(Number.isFinite))
    assert.ok(attributes.normal.array.every(Number.isFinite))
    lab.tick()
  }
  for (const n of [a,b]) assert.ok(n.tip.offset.length()>0 && n.tip.offset.length()<before)
  lab.advance(3)
  assert.ok(!lab.moving && base.length && base.every(n=>n.contact))
  close(lab.volume,volume)
})

test('lab a lightly loaded neck can hang at rest without creeping until it breaks', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(1.5)
  for (let i=1; i<=120; i++) {
    lab.target.x = 6*Math.min(1,i/42)
    lab.tick()
  }
  lab.release()
  lab.advance(3)
  const strand = lab.strands[0]
  const neck = strand.nodes[strand.neck]
  assert.ok(neck && neck.draw>1 && neck.width<1)
  const position = neck.p.clone(), width = neck.width
  for (let i=0; i<2/step; i++) {
    lab.tick()
    assert.ok(!lab.moving && neck.p.equals(position))
    close(neck.width,width)
  }
  assert.equal(lab.strands.length,1)
})

test('lab a stretched link cannot thread the plate between two contact nodes', () => {
  const lab = new CreamLab()
  lab.press()
  lab.advance(200*step)
  let crossings = 0
  for (let i=1;i<=240;i++) {
    if (i===108) lab.release()
    const travel = 5.6*Math.min(1,i/35)
    lab.target.set(Math.cos(1.085)*travel,0,-Math.sin(1.085)*travel)
    lab.tick()
    for (const {nodes} of lab.strands) {
      for (let j=1;j<nodes.length;j++) {
        const a = nodes[j-1].p, b = nodes[j].p
        if (nodes[j].draw<=1 || a.y*b.y>=0) continue
        crossings++
        for (const y of [0,-plateThickness/2,-plateThickness]) {
          const t = (y-a.y)/(b.y-a.y)
          if (t<0 || t>1) continue
          const p = a.clone().lerp(b,t).sub(lab.plate)
          assert.ok(Math.hypot(p.x,p.z)>=plateRadius)
        }
      }
    }
  }
  assert.ok(crossings>0)
  assert.equal(lab.strands.length,1)
  assert.ok(lab.discardedVolume>0)
  assert.ok(lab.strands[0].nodes.some(n=>n.contact))
})

test('lab flutes wrap around the side of the plate even when the strand stays intact', () => {
  const lab = new CreamLab(), surface = creamSurface()
  lab.press()
  lab.advance(3)
  let sideVertices = 0
  for (let i=1;i<=360;i++) {
    if (i===73) lab.release()
    const travel = 6*Math.min(1,i/60)
    lab.target.set(Math.cos(1.35)*travel,0,-Math.sin(1.35)*travel)
    lab.tick()
    if (i%4) continue
    surface.update(lab)
    const {attributes:{position},drawRange} = surface.mesh.geometry
    for (let j=0;j<drawRange.count/6;j++) {
      const y = position.getY(j)
      if (y>=-1e-6 || y<=-plateThickness+1e-6) continue
      const r = Math.hypot(position.getX(j)-lab.plate.x,position.getZ(j)-lab.plate.z)
      if (r<plateRadius+radius) sideVertices++
      assert.ok(r>=plateRadius-1e-6)
    }
  }
  assert.ok(sideVertices>0)
  assert.equal(lab.strands.length,1)
})
