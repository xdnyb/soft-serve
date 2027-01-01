// A self-contained local viewer. Bake geometry here so opening it on a
// phone never runs the solver, requests motion access or fetches assets.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { createPhysicalCream } from '../../src/physical-cream.js'
import { servingDefaults } from '../../src/serve.js'
import { coneScale } from '../../src/lab/cone-contact.js'
import { petalGeometry } from '../../src/lab/petal-sample.js'
import { milkLook } from '../../src/lab/live-milk.js'
import { smoothFinish } from '../../src/lab/finish-edge.js'
import { hz, pourFrames, settleFrames, tipPoint } from '../tip-pour.mjs'

const file=name=>fileURLToPath(new URL(name,import.meta.url))
const encode=array=>Buffer.from(array.buffer,array.byteOffset,array.byteLength).toString('base64')

function snapshot(mesh) {
  const indices=mesh.index.array.subarray(0,mesh.drawRange.count)
  let count=0
  for (const i of indices) count=Math.max(count,i+1)
  if (count>65535 || !count) throw Error('Unexpected sample size')
  const pack=name=>encode(mesh.attributes[name].array.subarray(0,3*count))
  return {position:pack('position'),normal:pack('normal'),index:encode(Uint16Array.from(indices))}
}

function pour() {
  const cream=createPhysicalCream(servingDefaults.flowMode,{
    deferFusion:true,look:()=>milkLook(true,()=>'D')
  })
  for (let i=0;i<pourFrames;i++) {
    const p=tipPoint('right',i)
    cream.step(p,1/hz,true,{sourceX:p.x,roll:0,top:9,visibility:1})
  }
  cream.pause()
  for (let i=0;i<settleFrames && cream.moving;i++) cream.settle(1/hz,0)
  cream.fuse()
  const mesh=cream.settledSurface
  if (!mesh) throw Error('Expected a settled serving')
  smoothFinish(mesh)(true)
  // Centre in centimetres on the rim, exactly as the posed group does.
  mesh.translate(cream.mesh.position.x*coneScale,0,cream.mesh.position.z*coneScale)
  const sample=snapshot(mesh)
  cream.dispose()
  return sample
}

const output=process.argv[2]
if (!output || !output.endsWith('.html')) throw Error('Provide a local output .html path')
const shapes=[pour(),snapshot(petalGeometry('middle')),snapshot(petalGeometry('middle',true))]
const [bundle]=await build({
  configFile:false,logLevel:'error',build:{write:false,lib:{entry:file('study.js'),formats:['iife'],name:'Palette'}}
})
const js=bundle.output[0].code.replaceAll(/<\/script/gi,'<\\/script')
const text=await readFile(file('index.html'),'utf8')
await writeFile(output,text.replace('/* shapes */',()=>JSON.stringify(shapes)).replace('/* viewer */',()=>js))
