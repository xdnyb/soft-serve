// Keep moving through the same stroke even if the valve closes early.
// Extra time after the flick is spent holding the cup still.
import { MathUtils } from 'three'
import { ServingModel } from '../src/physical-cream.js'
import { servingDefaults } from '../src/serve.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'
import { hz, pourFrames, settleFrames, tipNames, tipPoint } from './tip-pour.mjs'

export const releaseFrames=[501,507,510,513,516,519,522]

// Offline surface comparison only. Keep a partial upward pull when the
// end is resting near the top. Leave fully formed tips and hanging ends
// alone. Never change the solver's nodes, the valve or the torn caps.
export function liftedEnd(strand,body) {
  const f=strand.finish, node=strand.nodes.at(-1)
  if (strand.nodes.length<2 || !f?.peak || !f.done || f.interrupted || node.tip || node.overhang>=1 ||
      node.p.y<=0 || node.v.y < -2) return strand
  const up=f.offset.y, depth=body-node.p.y
  const weight=MathUtils.smoothstep(up,.2,.65) *
    (1-MathUtils.smoothstep(depth,1.65,2.1)) * (1-node.overhang)
  // Only recover part of the 2.35 cm stretch already seen at cutoff.
  // Let the last bend carry the point sideways, never aim it at the centre.
  const rise=weight*(Math.min(2.35,depth+.92)-up)
  if (rise<=0 || up>=2.04) return strand
  const offset=f.offset.clone()
  const along=node.p.clone().sub(strand.nodes.at(-2).p).normalize()
  const bend=Math.min(.36,.32*rise)
  offset.x+=along.x*bend
  offset.z+=along.z*bend
  offset.y+=rise
  return {...strand,finish:{...f,offset}}
}

export function releaseRun(stop,{direction='left',mirror=false,observe}={}) {
  if (!Number.isInteger(stop) || stop<pourFrames-.3*hz || stop>pourFrames+hz ||
      !tipNames.includes(direction)) throw Error('Invalid tip release')
  const m=new ServingModel(servingDefaults.flowMode)
  let last
  for (let i=0;i<stop+settleFrames;i++) {
    if (i===stop) {
      last=m.active.nodes.at(-1)
      m.release()
    }
    if (i>=stop && !m.moving) break
    const p=tipPoint(direction,Math.min(i,pourFrames-1),mirror)
    m.move(p,0)
    if (i<stop) m.press()
    m.advance(1/hz)
    observe?.(m,i+1)
  }
  const owner=m.strands.find(s=>s.nodes.at(-1)===last)
  let body=0
  for (const s of m.strands) for (const n of s.nodes) {
    if (!n.inBore && n.overhang<1) body=Math.max(body,n.p.y+s.radius*n.height)
  }
  // Compare the terminal point against the height of the pile without
  // the finishing extension. This does not measure camera occlusion.
  const point=s=>s?.finish?.peak ? last.p.clone().add(s.finish.offset).sub(m.plate).toArray() : null
  const end=point(owner)
  const styled=owner && !m.moving ? liftedEnd(owner,body) : owner
  return {stop:stop/hz,direction,mirror,ml:m.volume,discarded:m.discardedVolume,
    settled:!m.moving,height:(m.height-lipY)*coneScale,body,end,styledEnd:point(styled)}
}

if (import.meta.main) {
  const scan=process.argv.includes('--scan')
  const stops=scan ? Array.from({length:19},(_,i)=>492+3*i) : releaseFrames
  const direction=tipNames.find(name=>process.argv.includes('--'+name)) ?? 'left'
  for (const stop of stops) {
    const r=releaseRun(stop,{direction,mirror:process.argv.includes('--mirror')})
    console.log(JSON.stringify(r,(k,v)=>typeof v==='number'?+v.toFixed(4):v))
  }
}
