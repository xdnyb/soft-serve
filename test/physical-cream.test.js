import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2, Vector3 } from 'three'
import { frameDispenser, gripY, localLanding, workingDistance } from '../src/dispenser.js'
import { createPhysicalCream, ServingModel } from '../src/physical-cream.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'
import { defaults, limit, step } from '../src/lab/rod.js'
import { creamSurface, sides } from '../src/lab/surface.js'
import { simulateHand } from '../scripts/compare-hand.mjs'

test('the tilted cone and lab agree on the vertical axis at every height',()=>{
  const m = new ServingModel()
  for (const roll of [-.32,0,.32]) {
    const source = new Vector2(.23,-.41)
    m.move(source,roll)
    m.advance(step)
    for (const y of [lipY,2.5,4]) {
      const axis = m.up.clone().multiplyScalar((y-lipY)*coneScale/m.up.y).sub(m.plate)
      const shown = new Vector2(axis.x,axis.z).divideScalar(coneScale)
      assert.ok(shown.distanceTo(localLanding(source,roll,y,new Vector2()))<1e-8)
    }
    m.press()
    // At this tilt the new, shorter approach can meet the rim by 125 ms.
    m.advance(.1)
    assert.equal(m.height,0)
    for (const {p} of m.active.nodes) {
      assert.ok(Math.abs(p.x*m.up.y-p.y*m.up.x)<.05)
    }
    m.advance(.1)
    assert.equal(m.caught,roll===.32)
    m.clear()
  }
})

test('empty cone catches sooner without extra flow and only resets on clear',()=>{
  const current=new ServingModel('adaptive')
  const previous=new ServingModel('adaptive',{shortStart:false})
  function firstCatch(model) {
    let first
    model.press()
    const start=model.nozzle
    for (let i=1;i<=120;i++) {
      const before=model.nozzle
      model.advance(step)
      if (!model.caught) assert.equal(model.nozzle,start)
      else first ??= i*step
      assert.ok(model.nozzle-before<=2.5*step+1e-9)
    }
    return first
  }
  const now=firstCatch(current), before=firstCatch(previous)
  assert.ok(now>.3 && before-now>.1)
  assert.equal(current.volume,previous.volume)
  assert.ok(current.nozzle>2.6)
  current.release()
  current.advance(.5)
  current.press()
  current.advance(step)
  assert.ok(current.caught && current.nozzle>2.6)
  current.clear()
  assert.ok(!current.caught && current.nozzle===1.6 && current.height===0)
})

test('the fluted shell reaches above the frame without moving off the world source',()=>{
  const camera = new PerspectiveCamera(37,390/755,.1,250)
  const contact = new Vector2()
  for (const roll of [-.22,0,.22]) {
    const cream = createPhysicalCream()
    const source = new Vector2(-roll,.24)
    camera.rotation.set(-1.1,0,0)
    camera.position.set(0,0,workingDistance).applyQuaternion(camera.quaternion)
    const frame = frameDispenser(camera,source,0,0,contact,0,roll)
    camera.updateMatrixWorld()
    cream.step(contact,.06,true,frame)
    const [base,fused] = cream.mesh.children
    assert.ok(fused.visible && !base.visible)
    const points = base.geometry.attributes.position
    for (const i of [0,sides]) {
      const center = new Vector3()
      for (let j=i;j<i+sides;j++) {
        const v = new Vector3().fromBufferAttribute(points,j).divideScalar(coneScale).add(cream.mesh.position)
        v.y -= gripY
        v.applyAxisAngle(new Vector3(0,0,1),roll)
        v.y += gripY
        center.add(v)
        if (i===0) assert.ok(v.project(camera).y>1)
      }
      center.divideScalar(sides)
      assert.ok(Math.abs(center.x-source.x)<1e-5 && Math.abs(center.z-source.y)<1e-5)
    }
    cream.pause()
    for (let i=0;i<50 && cream.moving;i++) cream.settle(.05,0)
    assert.ok(!cream.moving && !cream.pouring && cream.height<lipY)
    assert.equal(base.geometry.userData.openRings.length,0)
    cream.dispose()
  }
})

test('a circular pour raises the working height and pauses without metering more cream',()=>{
  const m = new ServingModel()
  const gap = m.nozzle, point = new Vector2()
  let focus = 0
  for (let i=0;i<180;i++) {
    m.move(point.set(.52*Math.cos(i*.14),.52*Math.sin(i*.14)),0)
    if (!i) m.press()
    m.advance(1/30)
    focus = Math.max(focus,m.contactY ?? 0)
  }
  assert.ok(focus>lipY+.5 && m.nozzle>gap+1 && m.height>lipY+1)
  assert.ok(Math.abs(m.volume-6*defaults.flow)<1e-7)
  const volume = m.volume
  m.release()
  m.advance(3)
  assert.equal(m.contactY,null)
  assert.equal(m.volume,volume)
  assert.ok(m.height>lipY && !m.moving)
  m.press()
  m.advance(.25)
  assert.ok(m.volume>volume && m.strands.length>=2)
})

test('a resting fold draws into a long upward peak without metering more cream',()=>{
  const m = new ServingModel('adaptive'), surface = creamSurface()
  m.press()
  m.advance(3)
  const {active:s,volume} = m
  m.release()
  const f = s.finish
  const opening = () => {
    surface.update(m,{extension:f.pinch<1 ? 6 : 0})
    const g = surface.mesh.geometry
    assert.ok(g.drawRange.count<=g.index.count)
    if (!g.userData.openRings.length) return 0
    const p = g.attributes.position
    return p.getX(0)-p.getX(sides/2)
  }
  m.advance(.08)
  const wide = opening(), short = f.offset.y
  m.advance(.14)
  const thin = opening()
  assert.ok(wide>thin && thin>0 && f.offset.y>short+.7)
  m.advance(.12)
  assert.equal(opening(),0)
  const stretched = f.offset.y
  m.advance(1.5)
  assert.ok(f.done && f.offset.y>1.6 && f.offset.y<stretched)
  assert.ok(Math.hypot(f.offset.x,f.offset.z)<f.offset.y*.5)
  assert.equal(m.volume,volume)
  assert.ok(!m.moving)
})

test('a tip hanging beyond the rim yields instead of holding an upright peak',()=>{
  const m = new ServingModel('adaptive')
  m.press()
  for (let i=0;i<360;i++) {
    const a = i/60*2*Math.PI/1.65
    m.move({x:.56*Math.cos(a),y:.56*Math.sin(a)},0)
    m.advance(1/60)
  }
  for (let i=1;i<=12;i++) {
    m.move({x:i*1.4/12,y:-.45},0)
    m.advance(1/60)
  }
  const s = m.active
  m.release()
  m.advance(1)
  assert.ok(s.finish.peak && s.finish.done)
  assert.ok(s.nodes.at(-1).overhang>.5 && s.finish.offset.y<0)
})

test('a fresh press cuts the old draw immediately and short taps keep their normal release',()=>{
  const m = new ServingModel()
  m.press()
  m.advance(1.5)
  const first = m.active
  m.release()
  m.advance(.1)
  assert.ok(first.finish.peak && first.finish.pinch<1)
  m.press()
  m.advance(step)
  assert.equal(first.finish.pinch,1)
  const tap = m.active
  m.release()
  m.advance(1)
  assert.ok(first.finish.done && tap.finish.done && !tap.finish.peak)
})

test('a miss does not lift the frame, use up the quota or block the next pour',()=>{
  const m = new ServingModel(), initial = m.nozzle
  m.move(new Vector2(-2.2,.2),.14)
  m.press()
  m.advance(15)
  assert.ok(m.active && !m.full && m.discardedVolume>0)
  assert.equal(m.height,0)
  assert.equal(m.contactY,null)
  assert.equal(m.nozzle,initial)
  m.release()
  m.advance(2)
  assert.equal(m.strands.length,0)
  m.move(new Vector2(),0)
  m.press()
  m.advance(1.5)
  assert.ok(m.height>0 && m.active)
  assert.ok(m.active.nodes.length<limit)
})

test('sweeping a tall cone aside tears the suspended bridge above the rim',()=>{
  const m = new ServingModel(), point = new Vector2()
  m.press()
  for (let i=0;i<120;i++) {
    m.move(point.set(.52*Math.cos(i*.14),.52*Math.sin(i*.14)),0)
    m.advance(1/30)
  }
  assert.equal(m.strands.length,1)
  for (let i=1;i<=20 && m.strands.length===1;i++) {
    m.move(point.set(0,Math.min(6.4,i*.4)),0)
    m.advance(1/30)
  }
  assert.equal(m.strands.length,2)
  const deposit = m.strands[0]
  assert.ok(deposit.nodes.some(n=>n.contact))
  assert.ok(deposit.nodes.at(-1).p.y>0 && m.active.nodes[0].p.y>0)
})

test('adaptive feed keeps stationary folds and does not meter while released',()=>{
  const original=new ServingModel(), adaptive=new ServingModel('adaptive')
  for (const model of [original,adaptive]) {
    model.press()
    model.advance(1.2)
    model.release()
    model.advance(.4)
  }
  assert.equal(adaptive.volume,original.volume)
  assert.equal(adaptive.height,original.height)
  assert.deepEqual(adaptive.strands[0].nodes.map(n=>n.p),original.strands[0].nodes.map(n=>n.p))
  const volume=adaptive.volume
  adaptive.move(new Vector2(.6,.3),0)
  adaptive.advance(.4)
  assert.equal(adaptive.volume,volume)
  adaptive.press()
  adaptive.advance(step)
  assert.equal(adaptive.settings.flow,14)
})

test('adaptive flow follows travel speed across update rates without thinning through a reversal',()=>{
  for (const hz of [30,60,120]) {
    const model=new ServingModel('adaptive')
    model.press()
    const point=new Vector2()
    const flows=[]
    let x=0
    for (const speed of [4,-4,8]) {
      for (let i=0;i<hz;i++) {
        x+=speed/hz
        model.move(point.set(x/coneScale,0),0)
        model.advance(1/hz)
        assert.ok(model.settings.flow>=8.5 && model.settings.flow<=14)
        if (speed===-4) assert.ok(Math.abs(model.settings.flow-9)<.1)
      }
      flows.push(model.settings.flow)
    }
    assert.ok(Math.abs(flows[0]-9)<.1 && Math.abs(flows[2]-13)<.1)
  }
  const low=new ServingModel('low')
  low.press()
  low.advance(.5)
  assert.ok(Math.abs(low.volume-5)<1e-8)
})

test('game keeps feeding past the lab budget and can restart on the same cone',()=>{
  const m = new ServingModel('adaptive')
  const source = new Vector2()
  m.press()
  for (let i=0;i<20*60;i++) {
    const angle = 2*Math.PI*i/90
    m.move(source.set(.55*Math.cos(angle),.55*Math.sin(angle)),0)
    m.advance(1/60)
  }
  assert.ok(m.active && !m.full)
  assert.ok(m.active.nodes.length>limit)
  assert.ok(m.exitBias.x===0 && m.exitBias.z===0)
  const volume = m.volume
  m.release()
  m.press()
  m.advance(.1)
  assert.ok(m.volume>volume && m.active)
})

test('long pours use wide surface indices without wrapping back to the cone',()=>{
  const m = new ServingModel()
  m.press()
  m.advance(.3)
  const surface = creamSurface()
  const strands = Array(200).fill(m.active)
  surface.update(m,{strands,normals:false})
  const {index,drawRange} = surface.mesh.geometry
  assert.ok(index.array instanceof Uint32Array)
  assert.ok(index.array[drawRange.count-1]>65535)
  surface.mesh.geometry.dispose()
  surface.mesh.material.dispose()
})

test('a long hold changes fold direction deterministically without moving the target',()=>{
  const first = new ServingModel('adaptive'), replay = new ServingModel('adaptive')
  for (const m of [first,replay]) {
    m.press()
    m.advance(4)
    assert.ok(m.target.length()===0 && m.settings.flow===defaults.flow)
    const nodes=m.active.nodes
    const turns=[]
    for (let i=1;i<nodes.length;i++) {
      const a=nodes[i-1].p, b=nodes[i].p
      if (a.y>0 && Math.hypot(a.x,a.z)>.25) turns.push(a.x*b.z-a.z*b.x)
    }
    assert.ok(turns.some(v=>v>.01) && turns.some(v=>v<-.01))
  }
  assert.deepEqual(first.active.nodes.map(n=>n.p),replay.active.nodes.map(n=>n.p))
})

test('follow pour preserves stationary folds and reduces backtracking on a slow arc',()=>{
  function pour(mode,orbit) {
    const m = new ServingModel(mode)
    m.press()
    const source = new Vector2()
    for (let i=0;i<(orbit?480:180);i++) {
      const a=i/60*2*Math.PI/2.2
      if (orbit) m.move(source.set(.95/coneScale*Math.cos(a),.95/coneScale*Math.sin(a)),0)
      m.advance(1/60)
    }
    return m
  }
  const still=pour('follow',false)
  assert.deepEqual(still.active.nodes.map(n=>n.p),pour('adaptive',false).active.nodes.map(n=>n.p))
  function backtracking(m) {
    const nodes=m.active.nodes
    let reverse=0, total=0
    for (let i=1;i<nodes.length;i++) {
      const a=nodes[i-1].p,b=nodes[i].p
      if (a.y<0 || Math.hypot(a.x,a.z)<.25) continue
      const angle=Math.atan2(a.x*b.z-a.z*b.x,a.x*b.x+a.z*b.z)
      if (angle<-.02) reverse++
      total++
    }
    assert.ok(total>10)
    return reverse/total
  }
  const previous=pour('adaptive',true), follow=pour('follow',true)
  assert.ok(follow.volume<previous.volume)
  assert.ok(backtracking(follow)<backtracking(previous))
})

test('holding one spot leaves less room to stack, without reducing the pour or setting a ceiling',()=>{
  const [old,packed]=['fixed10','fixed10-pack'].map(mode=>new ServingModel(mode))
  for (const model of [old,packed]) model.press()
  for (let i=0;i<504;i++) {
    for (const model of [old,packed]) model.advance(1/60)
    if (i<132) assert.equal(packed.settings.gap,old.settings.gap)
  }
  assert.ok(packed.nozzle<old.nozzle-2)
  const before=packed.nozzle
  for (const model of [old,packed]) {
    model.advance(.2)
    model.release()
    model.advance(1)
    assert.ok(Math.abs(model.volume-86)<1e-6)
    assert.equal(model.discardedVolume,0)
  }
  assert.ok(packed.nozzle>before)
  assert.ok(packed.height<old.height)
  assert.equal(packed.stillTime,0)
  packed.clear()
  assert.equal(packed.nozzle,old.initialGap)
})

test('a slow starting circle keeps normal lift as soon as the hand tracker detects travel',()=>{
  const [old,packed]=['fixed10','fixed10-pack'].map(mode=>new ServingModel(mode))
  const samples=simulateHand('follow',{r:.03,hz:60,period:3})
  for (const {p} of samples.slice(0,240)) {
    for (const model of [old,packed]) {
      model.move(p,0)
      model.press()
      model.advance(1/60)
    }
    assert.equal(packed.settings.gap,old.settings.gap)
  }
})

test('a short pause preserves the moving arc and a longer hold clears on resuming movement',()=>{
  const [old,packed]=['fixed10','fixed10-pack'].map(mode=>new ServingModel(mode))
  for (let i=0;i<240;i++) {
    const a=Math.PI*(i<90 ? i : Math.max(90,i-36))/60
    for (const model of [old,packed]) {
      model.move(new Vector2(.55*Math.cos(a),.55*Math.sin(a)),0)
      model.press()
      model.advance(1/60)
    }
    assert.equal(packed.nozzle,old.nozzle)
    assert.equal(packed.height,old.height)
  }
  packed.advance(3)
  assert.ok(packed.stillTime>1.7)
  for (let i=1;i<=60;i++) {
    const a=Math.PI*(203+i)/60
    packed.move(new Vector2(.55*Math.cos(a),.55*Math.sin(a)),0)
    packed.advance(1/60)
  }
  assert.equal(packed.stillTime,0)
  assert.ok(Number.isFinite(packed.height))
})

for (const [mode,flow] of [['fixed10-pack',10],['fixed10',10],['fixed11',11],['fixed',12]]) test(`${mode} delivers ${flow} mL/s at rest, on arcs and through reversals`,()=>{
  for (const rate of [0,1,6]) {
    const m=new ServingModel(mode)
    m.press()
    for (let i=0;i<180;i++) {
      const a=rate*Math.min(i,180-i)/60
      m.move(new Vector2(.55*Math.sin(a),.55*Math.cos(a)),0)
      m.advance(1/60)
      assert.equal(m.settings.flow,flow)
    }
    assert.ok(Math.abs(m.volume-3*flow)<1e-6)
    m.release()
    m.advance(.3)
    assert.ok(Math.abs(m.volume-3*flow)<1e-6)
  }
})
