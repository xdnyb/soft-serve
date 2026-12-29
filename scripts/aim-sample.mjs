// Local-only replay. Emit finished surfaces, never the sensor stream.
import { readFileSync, writeFileSync } from 'node:fs'
import { replay } from './motion-replay.mjs'
import { createPhysicalCream } from '../src/physical-cream.js'
import { livePetals } from '../src/lab/petal-shape.js'
import { smoothFinish } from '../src/lab/finish-edge.js'

export function aimFrames(text) {
  const {frames,skipped,events}=replay(text,'size')
  if (skipped || events.filter(e=>e.event==='down').length!==1 || !frames.some(f=>f.held))
    throw Error('需要单次连续出料的完整记录')
  const first=frames.findIndex(f=>f.held)
  const source=rows=>rows.slice(first).map(f=>({f,x:f.sourceX,z:f.replayZ}))
  const aim=source(replay(text,'aim').frames)
  const held=aim.filter(p=>p.f.held)
  const mean=k=>held.reduce((s,p)=>s+p[k],0)/held.length
  const x=mean('x'),z=mean('z')
  return [source(frames),source(replay(text,'depth').frames),aim,
    aim.map(p=>({f:p.f,x:p.x-x,z:p.z-z}))]
}

function surface(rows,mode) {
  const cream=createPhysicalCream(mode,{deferFusion:true,look:()=>livePetals(true)})
  for (const {f,x,z} of rows) {
    cream.step({y:z},f.pourMs/1000,f.held,{sourceX:x,roll:0,top:0,visibility:1})
  }
  cream.pause()
  for (let i=0;i<120 && cream.moving;i++) cream.settle(1/60,0)
  cream.fuse()
  if (cream.settledSurface) smoothFinish(cream.settledSurface)(true)
  const mesh=cream.mesh.children.find(m=>m.visible)
  if (!mesh || !cream.mesh.visible) return null
  const g=mesh.geometry
  const indices=g.index.array.slice(0,g.drawRange.count)
  const length=3*(1+indices.reduce((a,b)=>Math.max(a,b),0))
  const encode=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64')
  const result={position:encode(g.attributes.position.array.slice(0,length)),
    normal:encode(g.attributes.normal.array.slice(0,length)),index:encode(new Uint32Array(indices)),
    offset:cream.mesh.position.toArray(),scale:cream.mesh.scale.x}
  console.log(mode,cream.height,indices.length)
  cream.dispose()
  return result
}
if (import.meta.main) {
  const text=readFileSync(process.argv[2],'utf8')
  const mode='fixed'
  const samples=aimFrames(text).map(rows=>surface(rows,mode))
  writeFileSync('dist/assets/aim-sample.js',JSON.stringify(samples))
}
