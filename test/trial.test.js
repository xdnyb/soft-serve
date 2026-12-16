import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTracker } from '../src/trial.js'

for (const direction of [1,-1]) {
  test('horizontal circles retain direction and settle at rest: ' + direction, () => {
    const track = createTracker()
    const step = (i,x,z) => track({ acceleration: { x:x+.1, z:z-.2 } }, i*16)
    for (let i=0; i<60; i++) step(i,0,0)
    let prev, rotation = 0
    for (let i=60; i<260; i++) {
      const angle = i * Math.PI/32 * direction
      const p = step(i,2*Math.cos(angle),2*Math.sin(angle))
      if (prev) rotation += Math.atan2(prev.cross(p),prev.dot(p))
      prev = p.clone()
      assert.ok(p.length() <= .82)
    }
    assert.ok(rotation * direction > 5*Math.PI)
    for(let i=260;i<340;i++) step(i,0,0)
    assert.ok(step(340,0,0).length() < .02)
  })
}
test('reject missing readings and remove constant gravity offset', () => {
  const track = createTracker()
  assert.equal(track({},0),null)
  const data = {accelerationIncludingGravity: {x:1,z:2}}
  for(let i=0;i<60;i++) track(data,i*16)
  assert.equal(track(data,960).length(),0)
})

test('resting vibration and isolated spikes do not move the ball', () => {
  const track = createTracker()
  for (let i = 0; i < 360; i++) {
    const phase = i * Math.PI / 30
    const x = i < 60 ? 0 : .38 * Math.sin(8 * phase) + (i % 53 === 0 ? 4 : 0)
    const z = i < 60 ? 0 : .3 * Math.cos(7 * phase)
    const p = track({acceleration: {x, z}}, i * 1000 / 60)
    if (i >= 60) assert.equal(p.length(), 0)
  }
})

test('small circles get radius assistance at different speeds, then return to center', () => {
  for (const period of [1, 1.5, 2]) {
    const track = createTracker()
    const w = 2 * Math.PI / period
    let p
    for (let i = 0; i < 360; i++) {
      const t = i / 60
      const a = t >= 1 && t < 5 ? .02 * w*w : 0
      p = track({ acceleration: { x:a*Math.cos(w*t), z:a*Math.sin(w*t) } }, t*1000)
      if (t >= 3 && t < 5) assert.ok(p.length() > .56 && p.length() < .75)
    }
    assert.ok(p.length() < .02)
  }
})

test('a small straight shake does not trigger circle assistance', () => {
  const track = createTracker()
  for (let i = 0; i < 300; i++) {
    const x = i < 60 ? 0 : .3*Math.cos(i*.1)
    const p = track({acceleration:{x,z:0}}, i*1000/60)
    if (p) assert.equal(p.length(), 0)
  }
})

test('freeform motion preserves radius differences and can miss the cone', () => {
  const radii = [.45,1,4].map(a=>{
    const track = createTracker({freeform:true})
    let p
    for(let i=0;i<160;i++) {
      const theta = i*.08
      const v = i<60 ? 0 : a
      p = track({acceleration:{x:v*Math.cos(theta),z:v*Math.sin(theta)}}, i*1000/60)
    }
    return p.length()
  })
  assert.ok(radii[0]<radii[1]-.15 && radii[1]<1 && radii[2]>1.35)
})

test('serving responds to small circles in front of the body at a relaxed pace', () => {
  for (const period of [1.5,2]) {
    const track = createTracker({freeform:true})
    const w = 2*Math.PI/period
    let angle = 0, last
    for (let i=0;i<300;i++) {
      const t = i/60
      const a = t<1 ? 0 : .02*w*w
      const p = track({acceleration:{x:a*Math.cos(w*t),z:a*Math.sin(w*t)}},1000*t)
      if (t<3) continue
      assert.ok(p.length()>.48 && p.length()<.82)
      if (last) angle += Math.atan2(last.cross(p),last.dot(p))
      last = p.clone()
    }
    assert.ok(Math.abs(angle-2*w)<.2)
  }
})
