// node scripts/long-pour.mjs [circle|still]
// 1.3 cm circle every 2 s or hold at the centre. Report during the pour,
// before cutoff. Timings cover solver work in each block, excluding all
// sensor tracking, surface generation and WebGL.
import assert from 'node:assert/strict'
import { createPhysicalCream, ServingModel } from '../src/physical-cream.js'
import { livePetals } from '../src/lab/petal-shape.js'
import { servingDefaults } from '../src/serve.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'
import { step } from '../src/lab/rod.js'
import { circlePoint } from '../src/lab/standard-circle.js'

const hz = 60
const ticks = Math.round(1/(step*hz))
const round = n=>Number(n.toFixed(3))

export function longPour(kind,seconds=60,report=console.log) {
  assert.ok(['circle','still'].includes(kind))
  assert.ok(Number.isInteger(seconds) && seconds>0)
  const model = new ServingModel(servingDefaults.flowMode)
  let elapsed=0, blockTicks=0, peakCm=-Infinity, peakAt=0, lowAfterPeak=0, lowAt=0
  for (let i=0;i<seconds*hz;i++) {
    const p = kind==='circle' ? circlePoint('medium',1,i*ticks) : {x:0,y:0}
    model.move(p,0)
    model.press()
    const start = performance.now()
    const count = model.advance(1/hz)
    elapsed += performance.now()-start
    blockTicks += count
    const t = (i+1)/hz
    assert.equal(count,ticks)
    assert.ok(model.active && !model.full && Math.abs(model.volume-t*10)<1e-6,
      kind+' interrupted at '+t+' s')
    const heightCm = (model.height-lipY)*coneScale
    assert.ok(Number.isFinite(heightCm) && Number.isFinite(model.discardedVolume))
    if (heightCm>peakCm) {
      peakCm=heightCm
      peakAt=t
      lowAfterPeak=heightCm
      lowAt=t
    } else if (heightCm<lowAfterPeak) {
      lowAfterPeak=heightCm
      lowAt=t
    }
    let nodes=0
    for (const s of model.strands) for (const {p,v} of s.nodes) {
      nodes++
      assert.ok(Number.isFinite(p.lengthSq()+v.lengthSq()),kind+' invalid node at '+t+' s')
    }
    if (t%10===0 || t===seconds) {
      report({kind,s:t,mL:round(model.volume),discardedML:round(model.discardedVolume),
        heightCm:round(heightCm),peakCm:round(peakCm),peakAt:round(peakAt),
        lowAfterPeak:round(lowAfterPeak),lowAt:round(lowAt),nodes,msPerTick:round(elapsed/blockTicks)})
      elapsed=blockTicks=0
      peakCm=-Infinity
    }
  }
  return model
}

// Both schedules deliver 90 updates during a three-second press. Keep the
// real frame-time clamp here, unlike the constant-step solver probe above.
export function cadence(deltas) {
  const cream=createPhysicalCream(servingDefaults.flowMode,{look:livePetals,deferFusion:true})
  try {
    for (const dt of deltas) {
      cream.step({x:0,y:0},dt,true,{sourceX:0,roll:0,top:5.2,visibility:1})
    }
    return {frames:deltas.length,seconds:round(deltas.reduce((s,n)=>s+n,0)),mL:round(cream.volume)}
  } finally { cream.dispose() }
}

if (import.meta.main) {
  const modes=process.argv.slice(2)
  console.log('steady',cadence(Array(90).fill(1/30)))
  console.log('uneven',cadence(Array(18).fill([.1,1/60,1/60,1/60,1/60]).flat()))
  for (const kind of modes.length ? modes : ['circle','still']) longPour(kind)
}
