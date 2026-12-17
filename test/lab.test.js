import test from 'node:test'
import assert from 'node:assert/strict'
import { CreamLab, defaults, limit, radius, step } from '../src/lab/rod.js'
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
  lab.release()
  lab.advance(1)
  assert.ok(lab.strands[1].nodes.every(n=>n.p.y<0))
})

test('lab short gap keeps older nodes outside the nozzle even as more material arrives', () => {
  const lab = new CreamLab()
  lab.settings.gap = 2
  lab.advance(1)
  lab.press()
  lab.advance(2)
  assert.ok(lab.active.nodes.slice(0,-2).every(({p})=>p.y<2 || Math.hypot(p.x,p.z)>1.5))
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
  assert.ok(lab.strands.some(s=>s.nodes.every(n=>n.p.y<0)))
  assert.equal(lab.active,lab.strands.at(-1))
  close(lab.volume,7.5*defaults.flow)
  close(lab.strands.reduce((sum,s)=>sum+s.length,0)*Math.PI*radius**2,lab.volume)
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

test('lab uninterrupted misses keep the visible stream intact', () => {
  const lab = new CreamLab()
  lab.target.x = 6
  lab.advance(1)
  lab.press()
  for (let i=0; i<5/step; i++) {
    lab.tick()
    for (const strand of lab.strands) {
      if (strand!==lab.active) assert.ok(strand.nodes.every(n=>n.p.y<0))
    }
  }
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
  assert.ok(lab.strands.some(s=>s.nodes.every(n=>n.p.y<0)))
})
