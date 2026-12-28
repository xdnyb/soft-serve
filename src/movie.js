import { Group, OrthographicCamera, Scene, WebGLRenderer } from 'three'
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, canEncodeVideo } from 'mediabunny'
import { createGrowth, growthCamera } from './growth.js'
import { createPhysicalCream } from './physical-cream.js'
import { createCream } from './cream.js'
import { movieSeconds } from './replay.js'
import { softFocus } from './soft-focus.js'
import { drawCaption } from './share.js'

const width = 720, height = 1280, fps = 24
const settings = {codec:'avc', quality:new Quality({bitrate:4_000_000})}
const rows = height-width/4

// An isolated view keeps export independent of the player's zoom and rotation.
export async function createMovie(view,signal,progress) {
  if (!await canEncodeVideo(settings.codec,{width,height,quality:settings.quality,frameRate:fps})) return null
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d',{alpha:false})
  ctx.fillStyle = 'white'
  ctx.fillRect(0,0,width,height)
  drawCaption(ctx,width,height)
  const target = new BufferTarget()
  const output = new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target})
  const video = new CanvasSource(canvas,settings)
  output.addVideoTrack(video,{frameRate:fps})
  const {physical,flowMode,look} = view.take.settings
  const cream = physical ? createPhysicalCream(flowMode,{look,deferFusion:true,deposited:createGrowth()}) : createCream({meshInterval:1/30,hideStream:true})
  let renderer
  try {
    const play = view.take.playback(cream)
    const scene = new Scene(), cup = new Group()
    const cone = view.cone.clone()
    cup.add(cone,view.shadow.clone(),cream.mesh)
    scene.add(cup)
    const aimLights = view.setupLights(scene)
    const camera = new OrthographicCamera()
    const frame = growthCamera(camera,width/rows)
    const soften = physical && (import.meta.env.DEV || import.meta.env.MODE==='phone') &&
      new URLSearchParams(location.search).get('soft')==='1' ? softFocus(width,rows) : null
    renderer = new WebGLRenderer({antialias:true})
    const fit = view.modelShadows?.(renderer,scene,cone)
    renderer.setSize(width,rows,false)
    renderer.setClearColor(0xffffff)
    renderer.toneMapping = view.renderer.toneMapping
    renderer.toneMappingExposure = view.renderer.toneMappingExposure
    await output.start()
    const frames = movieSeconds*fps
    for (let i=0;i<frames;i++) {
      signal.throwIfAborted()
      const turn = play(i/(frames-1))
      frame(cream.height,turn)
      aimLights?.(camera)
      cream.fuse?.()
      fit?.(cream.height)
      renderer.render(scene,camera)
      if (renderer.getContext().isContextLost()) throw new Error('Lost video rendering context')
      ctx.drawImage(renderer.domElement,0,0)
      if (soften && !turn) soften(ctx,cream,camera)
      await video.add(i/fps,1/fps)
      if (i%4===0) {
        progress(Math.floor(100*i/frames))
        await new Promise(resolve=>setTimeout(resolve,0))
      }
    }
    await output.finalize()
    return new Blob([target.buffer],{type:'video/mp4'})
  } finally {
    if (output.state!=='finalized') await output.cancel().catch(()=>{})
    cream.dispose()
    renderer?.dispose()
    renderer?.forceContextLoss()
    canvas.width = canvas.height = 0
  }
}
