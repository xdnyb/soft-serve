import test from 'node:test'
import assert from 'node:assert/strict'
import { CreamLab, step } from '../src/lab/rod.js'
import { bowlFloor, coneBottom, coneDistance, coneRadius, insideBowl } from '../src/lab/cone-contact.js'
import { creamSurface } from '../src/lab/surface.js'
import { liveShell } from '../src/lab/live-shell.js'

const nodes = lab=>lab.strands.flatMap(s=>s.nodes)
const inCup = lab=>nodes(lab).filter(n=>n.p.y<0 && insideBowl(n.p,lab.plate))

test('wafer separates the hollow bowl from free space outside and supports the center',()=>{
  const normal = {}
  assert.equal(coneDistance(0,bowlFloor+.5,normal),.5)
  assert.equal(normal.vertical,1)
  assert.ok(coneDistance(1.9,-1,normal)>0 && normal.radial<0)
  assert.ok(coneDistance(2.1,-1,normal)<0)
  assert.ok(coneDistance(coneRadius,-1,normal)>0 && normal.radial>0)
  assert.ok(coneDistance(0,coneBottom-.5,normal)>0 && normal.vertical<0)
})

test('a short pour falls below the rim and rests on the grid',()=>{
  const lab = new CreamLab('cone')
  lab.press()
  lab.advance(.15)
  lab.release()
  lab.advance(2)
  assert.ok(inCup(lab).length>0)
  assert.ok(nodes(lab).every(n=>n.p.y>bowlFloor && n.p.y<bowlFloor+1))
  assert.equal(lab.moving,false)
})

test('a circular pour fills the bowl and rises above it without fusing through the wall',()=>{
  const lab = new CreamLab('cone'), base = creamSurface(), shell = liveShell()
  const normal = {}
  lab.press()
  for (let i=1;i<=7/step;i++) {
    lab.target.set(1.42*Math.cos(i/27),0,1.42*Math.sin(i/27))
    lab.tick()
    if (i%120) continue
    base.update(lab)
    const raw = base.mesh.geometry
    assert.ok(shell.update(raw,lab.plate,true))
    for (const geometry of [raw,shell.geometry]) {
      const p = geometry.attributes.position
      const count = geometry===raw ? raw.drawRange.count/6 : p.updateRanges[0].count/3
      assert.ok(count>0)
      for (let j=0;j<count;j++) {
        if (p.getY(j)>0) continue
        const r = Math.hypot(p.getX(j)-lab.plate.x,p.getZ(j)-lab.plate.z)
        assert.ok(coneDistance(r,p.getY(j),normal)>-.001)
      }
    }
  }
  lab.release()
  lab.advance(3)
  assert.ok(inCup(lab).length>10)
  assert.ok(nodes(lab).some(n=>n.p.y>2))
  assert.equal(lab.moving,false)
})

test('moving a loaded cone away keeps the deposit and sheds the overhang',()=>{
  const lab = new CreamLab('cone')
  lab.press()
  lab.advance(3)
  for (let i=0;i<50;i++) {
    lab.target.x = i*.095
    lab.tick()
  }
  lab.advance(1)
  lab.release()
  lab.advance(3)
  assert.ok(inCup(lab).length>5)
  assert.ok(lab.discardedVolume>0)
})

test('a miss falls past the handle without being caught by an invisible plate',()=>{
  const lab = new CreamLab('cone')
  lab.target.x = 4
  lab.advance(.5)
  lab.press()
  lab.advance(1)
  const miss = lab.active
  lab.release()
  lab.advance(2)
  assert.ok(lab.volume>0)
  assert.ok(miss.nodes.every(n=>!n.contact && n.p.y<coneBottom))
  assert.equal(lab.strands.length,0)
  assert.ok(Math.abs(lab.discardedVolume-lab.volume)<1e-7)
  assert.equal(lab.moving,false)
})

test('stationary 9 cm pour spreads into the bowl before release and settles progressively',()=>{
  const lab = new CreamLab('cone')
  lab.settings.gap = 9
  lab.clear()
  lab.press()
  lab.advance(310*step) // 36.2 mL at the default flow
  const first = inCup(lab)
  for (const axis of ['x','z']) {
    const coords = first.map(n=>n.p[axis])
    assert.ok(Math.max(...coords)-Math.min(...coords)>1.2)
  }
  lab.release()
  const top = ()=>Math.max(...nodes(lab).map(n=>n.p.y))
  const start = top()
  let previous = start
  for (let i=0;i<10;i++) {
    lab.advance(.05)
    assert.ok(previous-top()<.7, 'released column fell too abruptly')
    previous = top()
  }
  assert.ok(top()<start-1)
  lab.advance(2)
  assert.ok(inCup(lab).length>first.length)
  assert.ok(top()>0)
  assert.equal(lab.moving,false)
})

test('a long folded end over the cone rim yields and tears after release',()=>{
  const lab = new CreamLab('cone')
  lab.settings.gap = 9
  lab.clear()
  lab.press()
  for (let i=1;i<=395;i++) {
    lab.target.x = 3.5*Math.min(1,Math.max(0,(i-320)/40))
    lab.tick()
  }
  lab.release()
  const outside = n=>Math.hypot(n.p.x-lab.plate.x,n.p.z-lab.plate.z)>coneRadius+1
  assert.ok(nodes(lab).some(n=>outside(n) && n.p.y>0))
  lab.advance(2)
  assert.ok(lab.discardedVolume>0)
  assert.ok(inCup(lab).length>10)
  assert.ok(!nodes(lab).some(n=>outside(n) && n.p.y>0))
})
