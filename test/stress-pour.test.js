import test from 'node:test'
import assert from 'node:assert/strict'
import { scenarios, stroke, runPour } from '../scripts/stress-pour.mjs'
import { cadence, longPour } from '../scripts/long-pour.mjs'

test('short stress cases meter the same 80 mL, including 32 separate presses',()=>{
  for (const id of Object.keys(scenarios)) {
    if (id==='tower') continue
    const path=stroke(id)
    assert.equal(path.filter(s=>s.held).length,480,id)
    assert.equal(path.filter((s,i)=>s.held && !path[i-1]?.held).length,id==='taps'?32:1,id)
    assert.ok(path.every(s=>Number.isFinite(s.p.length())),id)
  }
})

test('the reversal fixture stays on the same circle and retraces the arc at all sample rates',()=>{
  for (const hz of [30,60,120]) {
    const path=stroke('reverse',hz)
    for (let j=0;j<=hz;j++) {
      const before=path[4*hz-j].hand, after=path[4*hz+j].hand
      assert.ok(Math.abs(before.length()-.05)<1e-8)
      assert.ok(before.distanceTo(after)<1e-8)
    }
  }
})

test('a miss can shed material, resume pouring and leave a finite visible surface',()=>{
  const result=runPour('back')
  assert.ok(result.outside>0 && result.outside<.5)
  assert.ok(result.discarded>0 && result.discarded<result.ml)
  assert.ok(result.height>0 && result.settled)
})

test('both clocks meter a three-second steady hold, and per-block extrema remain ordered',()=>{
  const reports=[]
  longPour('still',3,row=>reports.push(row))
  const live=cadence(Array(90).fill(1/30))
  assert.equal(live.mL,30)
  assert.equal(reports.length,1)
  assert.equal(reports[0].mL,live.mL)
  assert.ok(reports[0].peakCm>=reports[0].lowAfterPeak)
  assert.ok(reports[0].lowAt>=reports[0].peakAt)
})
