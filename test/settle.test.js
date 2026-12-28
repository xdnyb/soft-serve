import test from 'node:test'
import assert from 'node:assert/strict'
import { ServingModel } from '../src/physical-cream.js'

function pour(mode,radius,turnsPerSecond=.5) {
  const m = new ServingModel(mode)
  m.press()
  for (let i=0;i<360;i++) {
    const a = i*2*Math.PI*turnsPerSecond/60
    m.move({x:radius*Math.cos(a),y:radius*Math.sin(a)},0)
    m.advance(1/60)
  }
  m.release()
  m.advance(1.5)
  return m
}

test('steady circles retain the original serving while a stationary stream spreads lower',()=>{
  const circle = pour('settle',.55)
  const still = pour('settle',0)
  const original = pour('adaptive',.55)
  assert.equal(circle.volume,original.volume)
  assert.equal(circle.height,original.height)
  assert.ok(still.height<circle.height)
  assert.ok(still.volume>35 && still.volume<42)
  assert.ok(still.strands[0].finish.peak)
  assert.equal(still.discardedVolume,0)
})

test('small repeated motion stays local, a sweep restores flow, and the next press starts fresh',()=>{
  const shake = pour('settle',.018,5)
  assert.ok(shake.volume>30 && shake.volume<42)
  const m = new ServingModel('settle')
  m.press()
  m.advance(1.2)
  assert.ok(Math.abs(m.volume-16.8)<1e-6)
  m.advance(2)
  assert.ok(Math.abs(m.settings.flow-3.2)<1e-6)
  m.move({x:.4,y:0},0)
  m.advance(.15)
  assert.ok(m.settings.flow>=8.5)
  m.advance(3)
  m.release()
  assert.equal(m.settling,0)
  const volume = m.volume
  m.advance(.8)
  assert.equal(m.volume,volume)
  m.press()
  m.advance(.5)
  assert.ok(Math.abs(m.volume-volume-7)<1e-6)
})
