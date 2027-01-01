// Same medium circle and 10 mL/s throughout. Only the landing path during
// the last second changes. Coordinates are relative to the cup, not the hand.
import { ServingModel } from '../src/physical-cream.js'
import { servingDefaults } from '../src/serve.js'
import { circlePoint, lapTicks } from '../src/lab/standard-circle.js'
import { coneScale, lipY } from '../src/lab/cone-contact.js'

export const hz=60, pourFrames=8.5*hz, settleFrames=4*hz
export const tipNames=['circle','center','left','right']
const flickFrames=.3*hz, reach=.65
const ease=u=>u*u*(3-2*u)

export function tipPoint(name,frame,mirror=false) {
  if (!tipNames.includes(name)) throw Error('Unknown finish')
  const p=circlePoint('medium',1,frame*lapTicks/(2*hz))
  // Mirror the approach, keeping the labels of the last flick relative
  // to the screen. This also moves the starting point across the cup.
  if (mirror) p.x=-p.x
  const remaining=pourFrames-1-frame
  if (name==='circle' || remaining>=hz) return p
  if (remaining>=flickFrames) {
    const scale=1-ease((hz-remaining)/(hz-flickFrames))
    return {x:p.x*scale,y:p.y*scale}
  }
  const sign=name==='left' ? -1 : name==='right' ? 1 : 0
  return {x:sign*reach*ease(1-remaining/flickFrames)/coneScale,y:0}
}

export function tipRun(name,mirror=false) {
  const m=new ServingModel(servingDefaults.flowMode)
  for (let i=0;i<pourFrames;i++) {
    m.move(tipPoint(name,i,mirror),0)
    m.press()
    m.advance(1/hz)
  }
  const tail=m.active
  m.release()
  for (let i=0;i<settleFrames && m.moving;i++) m.advance(1/hz)
  // This endpoint can lie below the silhouette if the curl folds over.
  const f=tail.finish
  const end=f?.peak && m.strands.includes(tail)
    ? tail.nodes.at(-1).p.clone().add(f.offset).sub(m.plate) : null
  return {name,mirror,ml:m.volume,discarded:m.discardedVolume,settled:!m.moving,
    height:(m.height-lipY)*coneScale,end:end?.toArray() ?? null}
}

if (import.meta.main) {
  for (const name of tipNames) console.log(JSON.stringify(tipRun(name,process.argv.includes('--mirror'))))
}
