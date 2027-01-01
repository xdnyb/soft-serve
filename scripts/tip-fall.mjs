// Follow the material at valve closure through tears and recycling.
// All positions are centimetres relative to the rim, at a fixed grip.
import { ServingModel } from '../src/physical-cream.js'
import { servingDefaults } from '../src/serve.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'
import { hz, markTop, pointAt } from './balance-pour.mjs'

export function readEnd(m,node) {
  // The original strand can change membership. A torn cap (node.tip) on
  // the remaining piece is distinct from a finish made at the nozzle.
  if (!node) return null
  const owner=m.strands.find(s=>s.nodes.at(-1)===node)
  if (!owner) return null
  const f=owner.finish
  return {
    peak:!!f?.peak,
    end:f ? node.p.clone().add(f.offset).sub(m.plate).toArray() : null
  }
}

function heldFrame(m,p,resume=false) {
  m.move(p,0,resume)
  m.press()
  m.advance(1/hz)
}

export function fallRun(stop,refill=0) {
  if (![23.25,23.5].includes(stop) || !Number.isFinite(refill) || refill<0 ||
      refill>4 || !Number.isInteger(refill*hz)) throw Error('Invalid fall probe')
  const m=new ServingModel(servingDefaults.flowMode)
  for (let i=0;i<stop*hz;i++) heldFrame(m,pointAt(i,stop*hz))
  const {top}=markTop(m)
  const first=m.active.nodes[0], last=m.active.nodes.at(-1)
  const snapshot=()=>({
    height:(m.height-lipY)*coneScale, ml:m.volume, discarded:m.discardedVolume,
    nozzle:m.nozzle, oldEnd:readEnd(m,last), settled:!m.moving,
    aboveRim:top.filter(n=>n.p.y>=0 && m.strands.includes(n.strand)).length,
    peakCount:m.strands.filter(s=>s.finish?.peak).length,
    tornCaps:m.strands.filter(s=>s.nodes.at(-1).tip).length
  })
  m.release()
  const released=snapshot()
  let tear=null, belowRim=null, recycled=null
  for (let i=1;i<=4*hz && m.moving;i++) {
    m.advance(1/hz)
    if (first.strand!==last.strand) tear ??= i/hz
    if (last.p.y<0) belowRim ??= i/hz
    if (!m.strands.includes(last.strand)) recycled ??= i/hz
  }
  const result={stop,tagged:top.length,released,tear,belowRim,recycled,after:snapshot()}
  if (refill) {
    // Match the live inspection-to-pour handoff: carry the wafer and
    // what remains on it together when the nozzle is centred again.
    for (let i=0;i<refill*hz;i++) heldFrame(m,{x:0,y:0},i===0)
    const fresh=m.active.nodes.at(-1)
    m.release()
    const atCut=readEnd(m,fresh)
    for (let i=0;i<4*hz && m.moving;i++) m.advance(1/hz)
    result.refill={seconds:refill,atCut,...snapshot(),newEnd:readEnd(m,fresh)}
  }
  return result
}

if (import.meta.main) {
  const lengths=process.argv.slice(2).map(Number)
  console.log(JSON.stringify(fallRun(23.25)))
  for (const seconds of lengths.length ? lengths : [.6,1.2]) {
    console.log(JSON.stringify(fallRun(23.5,seconds)))
  }
}
