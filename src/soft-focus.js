import { MathUtils, Vector3 } from 'three'
import { coneScale, lipY } from './lab/cone-contact.js'
import { radius } from './lab/rod.js'

// Feather a small, downsampled patch over the growing end only. Avoid
// processing the entire frame and keep the caption and final orbit sharp.
export function softFocus(width,rows) {
  function surface(size) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    return canvas.getContext('2d')
  }
  const tiny = surface(14), patch = surface(128)
  const mask = patch.createRadialGradient(64,64,0,64,64,64)
  mask.addColorStop(0,'rgba(0,0,0,.8)')
  mask.addColorStop(.44,'rgba(0,0,0,.68)')
  mask.addColorStop(1,'rgba(0,0,0,0)')
  const glow = patch.createRadialGradient(64,64,0,64,64,60)
  glow.addColorStop(0,'rgba(255,249,224,.34)')
  glow.addColorStop(1,'rgba(255,249,224,0)')
  const center = new Vector3()
  let alpha = 0
  return (ctx,cream,camera) => {
    const end = cream.growingEnd
    if (end) {
      const world = cream.mesh.localToWorld(center.copy(end))
      const emergence = MathUtils.smoothstep(world.y,lipY-.08,lipY+.32)
      alpha = Math.min(emergence,alpha+.35)
    } else alpha = Math.max(0,alpha-.3)
    if (!alpha) return
    const point = center.clone().project(camera)
    const size = Math.round(4.2*radius/coneScale*rows/(camera.top-camera.bottom))
    const x = Math.round((width*(1+point.x)-size)/2)
    const y = Math.round((rows*(1-point.y)-size)/2)
    tiny.clearRect(0,0,14,14)
    tiny.drawImage(ctx.canvas,x,y,size,size,0,0,14,14)
    patch.clearRect(0,0,128,128)
    patch.drawImage(tiny.canvas,0,0,128,128)
    patch.fillStyle = glow
    patch.fillRect(0,0,128,128)
    patch.globalCompositeOperation = 'destination-in'
    patch.fillStyle = mask
    patch.fillRect(0,0,128,128)
    patch.globalCompositeOperation = 'source-over'
    ctx.save()
    ctx.beginPath()
    ctx.rect(0,0,width,rows)
    ctx.clip()
    ctx.globalAlpha = alpha
    ctx.drawImage(patch.canvas,x,y,size,size)
    ctx.restore()
  }
}
