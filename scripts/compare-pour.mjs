// Use the same source, roll and frame clock across recipes. A recorded
// path ends with the last frame. Synthetic strokes settle for one second.
import { readFileSync } from 'node:fs'
import { ServingModel } from '../src/physical-cream.js'
import { step } from '../src/lab/rod.js'
import { coneRadius, coneScale, lipY } from '../src/lab/cone-contact.js'
import { replay } from './motion-replay.mjs'

const modes=['original','low','adaptive']
const round=x=>Number(x.toFixed(2))

function measure(model) {
  let descent=0, outside=0, total=0
  for (const {nodes} of model.strands) {
    let last
    for (const {p} of nodes) {
      if (last) descent+=Math.max(0,last.y-p.y)
      if (Math.hypot(p.x-model.plate.x,p.z-model.plate.z)>coneRadius) outside++
      total++
      last=p
    }
  }
  return {秒:round(model.seconds),毫升:round(model.volume),
    高度:round((model.height-lipY)*coneScale),下折:round(descent),
    筒外百分比:total ? round(100*outside/total) : null,
    丢弃毫升:round(model.discardedVolume)}
}

function synthetic(mode,stroke,byVolume) {
  const model=new ServingModel(mode)
  const period={快圈:1.15,中圈:1.65,慢圈:2.2,收圈:1.65,静止:1.65}[stroke]
  for (let i=0;byVolume ? model.volume<84-1e-6 : i<360;i++) {
    if (model.full || i>720) throw Error('未能完成指定出料量')
    const t=i/60, angle=2*Math.PI*t/period
    const r=stroke==='静止' ? 0 : stroke==='收圈' ? .60-.30*Math.min(1,t/6) : .56
    model.move({x:r*Math.cos(angle),y:r*Math.sin(angle)},0)
    model.press()
    model.advance(1/60)
  }
  model.release()
  model.advance(1)
  return measure(model)
}

export function replayPour(frames,mode,options) {
  const model=new ServingModel(mode,options)
  let maxHeightError=0
  for (const f of frames) {
    model.move({x:f.sourceX,y:f.replayZ},f.roll)
    const releasing=!f.held && !!model.active
    if (f.held) model.press()
    else if (releasing) model.release()
    if (model.moving || releasing) model.advance(Math.max(0,Math.min(8*step,f.pourMs/1000)))
    maxHeightError=Math.max(maxHeightError,Math.abs(model.height-f.height))
  }
  return {...measure(model),maxHeightError}
}

if (import.meta.main) {
  const paths=process.argv.slice(2)
  const rows=[]
  if (!paths.length) {
    for (const stroke of ['慢圈','中圈','快圈','收圈','静止']) {
      for (const byVolume of [false,true]) for (const mode of modes) {
        rows.push({stroke,条件:byVolume?'84 mL':'6 s',mode,...synthetic(mode,stroke,byVolume)})
      }
    }
  }
  for (const [i,path] of paths.entries()) {
    const text=readFileSync(path,'utf8')
    const capture=replay(text)
    if (capture.skipped || !capture.frames.some(f=>f.held)) throw Error('需要完整的带料轨迹')
    const options={shortStart:capture.events.some(e=>e.event==='short-start')}
    if (capture.events.some(e=>e.event==='cream-physical')) {
      const mode=capture.events.find(e=>e.event.startsWith('flow-'))?.event.slice(5) ?? 'original'
      console.log('记录',i+1,'原始配方最大高度误差',replayPour(capture.frames,mode,options).maxHeightError)
    }
    const {frames}=replay(text,'smooth')
    for (const mode of modes) {
      const {maxHeightError,...result}=replayPour(frames,mode,options)
      rows.push({记录:i+1,mode,...result})
    }
  }
  console.table(rows)
}
