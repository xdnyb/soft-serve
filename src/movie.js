import { Group, MathUtils, OrthographicCamera, Scene, WebGLRenderer } from 'three'
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, canEncodeVideo } from 'mediabunny'
import { measureCup } from './share.js'
import { drawMovieReceipt } from './receipt.js'
import { spinPose, spinSeconds } from './spin.js'

const ground = '#eeece7'

async function movieFormat() {
  for (const [width,fps,bitrate] of [[1080,60,14000000],[720,60,8000000],[720,30,5000000]]) {
    const height = width*16/9, quality = new Quality({bitrate})
    if (await canEncodeVideo('avc',{width,height,quality,frameRate:fps})) return {width,height,fps,quality}
  }
  return null
}

// A vertex at radius r sweeps a circle. Its projection spans y*cos ± r*sin,
// so one fixed view fits the entire turn, including off-centre toppings.
export function spinCamera(cup,data,scale) {
  let top = -Infinity
  measureCup(cup,null,data,p=>{ top = Math.max(top,p.y) })
  const tilt = MathUtils.lerp(1.25,.13,MathUtils.smoothstep(top,1.41,2.05))
  const sin = Math.sin(tilt), cos = Math.cos(tilt)
  let low = Infinity, high = -Infinity, radius = 0, depth = 0
  measureCup(cup,null,data,p=>{
    const r = Math.hypot(p.x,p.z)
    radius = Math.max(radius,r)
    low = Math.min(low,p.y*cos-r*sin)
    high = Math.max(high,p.y*cos+r*sin)
    depth = Math.max(depth,p.y*sin+r*cos)
  })
  const span = Math.max(high-low,2*radius*1190/790)
  const height = Math.round(1280*scale)
  const width = 2*Math.ceil(radius*height/span+15*scale)
  const half = span*.515, right = half*width/height
  const camera = new OrthographicCamera(-right,right,half,-half,.1,depth+100)
  camera.rotation.x = -tilt
  camera.position.set(0,(low+high)/2,depth+10).applyQuaternion(camera.quaternion)
  return {camera,width,height,top}
}

// Double the number of blur samples with each canvas copy. Always draw toward
// the offscreen end so no second ticket or wrapped edge enters the picture.
function streak(ctx,direction,samples) {
  const {width,height} = ctx.canvas
  ctx.globalAlpha = .5
  ctx.fillStyle = ground
  for (let step=1;step<samples;step*=2) {
    ctx.drawImage(ctx.canvas,0,direction*step)
    ctx.fillRect(0,direction>0 ? 0 : height-step,width,step)
  }
  ctx.globalAlpha = 1
}

function compositor(layer,width,height,data,model) {
  const scale = width/1080
  const output = layer(width,height,false)
  const back = layer(width,height,false)
  back.fillStyle = ground
  back.fillRect(0,0,width,height)
  // Keep only the band occupied by the details in the two transparent layers.
  const band = 960*scale
  const front = layer(width,600*scale,true), mask = layer(width,600*scale,true)
  front.translate(0,-band)
  drawMovieReceipt(back,front,data,scale)
  const h = 1190*scale, w = h*model.width/model.height
  const x = (width-w)/2, y = 304*scale
  function draw(pose) {
    const direction = pose.y<0 ? -1 : 1
    const samples = Math.max(1,2**Math.round(Math.log2(Math.max(1,pose.blur*scale))))
    const shift = pose.y*scale-direction*(samples-1)/2
    output.fillStyle = ground
    output.fillRect(0,0,width,height)
    if (Math.abs(shift)>=height) return
    output.save()
    output.translate(0,shift)
    output.drawImage(back.canvas,0,0)
    output.save()
    output.shadowOffsetX = 11*scale
    output.shadowOffsetY = 18*scale
    output.shadowColor = 'rgba(57,31,11,.22)'
    output.shadowBlur = 25*scale
    output.drawImage(model,x,y,w,h)
    output.restore()
    mask.globalCompositeOperation = 'copy'
    mask.drawImage(front.canvas,0,0)
    mask.globalCompositeOperation = 'destination-out'
    mask.globalAlpha = .24
    mask.drawImage(model,x,y-band,w,h)
    mask.globalAlpha = 1
    output.globalCompositeOperation = 'multiply'
    output.drawImage(mask.canvas,0,band)
    output.restore()
    if (samples>1) streak(output,direction,samples)
  }
  return {canvas:output.canvas,draw}
}

export async function createMovie(view,signal,progress) {
  const format = await movieFormat()
  signal.throwIfAborted()
  if (!format) return null
  const {width,height,fps,quality} = format
  const surfaces = []
  function layer(w,h,alpha) {
    const canvas = document.createElement('canvas')
    surfaces.push(canvas)
    canvas.width = w
    canvas.height = h
    return canvas.getContext('2d',{alpha})
  }
  const target = new BufferTarget()
  const output = new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target})
  let renderer
  try {
    // Share the finished meshes without moving the player's cup or re-simulating the pour.
    const scene = new Scene(), cup = new Group()
    const cone = view.cone.clone()
    cup.add(cone)
    for (const child of view.cup.children) {
      if (child.visible && child!==view.cone && child!==view.shadow) cup.add(child.clone())
    }
    scene.add(cup)
    const data = {...view.take.receipt,lang:document.documentElement.lang}
    const frame = spinCamera(cup,data,width/1080)
    const aimLights = view.setupLights(scene)
    renderer = new WebGLRenderer({antialias:true,alpha:true})
    view.modelShadows?.(renderer,scene,cone)(frame.top)
    renderer.setSize(frame.width,frame.height,false)
    renderer.toneMapping = view.renderer.toneMapping
    renderer.toneMappingExposure = view.renderer.toneMappingExposure
    aimLights?.(frame.camera)
    const {canvas,draw} = compositor(layer,width,height,data,renderer.domElement)
    const video = new CanvasSource(canvas,{codec:'avc',quality})
    output.addVideoTrack(video,{frameRate:fps})
    await output.start()
    const frames = Math.round(spinSeconds*fps)
    for (let i=0;i<frames;i++) {
      signal.throwIfAborted()
      const pose = spinPose(i/(frames-1))
      cup.rotation.y = pose.yaw
      renderer.render(scene,frame.camera)
      if (renderer.getContext().isContextLost()) throw new Error('Lost video rendering context')
      draw(pose)
      await video.add(i/fps,1/fps)
      if (i%4===0) {
        progress(Math.floor(100*i/frames))
        await new Promise(resolve=>setTimeout(resolve,0))
      }
    }
    signal.throwIfAborted()
    await output.finalize()
    return new Blob([target.buffer],{type:'video/mp4'})
  } finally {
    if (output.state!=='finalized') await output.cancel().catch(()=>{})
    renderer?.dispose()
    renderer?.forceContextLoss()
    for (const canvas of surfaces) canvas.width = canvas.height = 0
  }
}
