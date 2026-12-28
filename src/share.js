import { t } from './i18n.js'
import { Box3, Matrix4, OrthographicCamera, Vector2, Vector3 } from 'three'
import { gameQR } from './game-qr.js'

// Measure in the player's viewing direction, independent of their zoom.
// The live surface reuses large buffers. Unused triangles can still contain
// an old stream or a spill, so only measure the current draw range.
export function photoBounds(cup, camera, shadow) {
  cup.updateWorldMatrix(true,true)
  const view = new Matrix4().makeRotationFromQuaternion(camera.quaternion).invert()
  const local = new Matrix4(), point = new Vector3(), bounds = new Box3()
  cup.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh === shadow || mesh.isInstancedMesh) return // braces inside cone
    const {attributes:{position},index,drawRange} = mesh.geometry
    if (!position) return
    const end = Math.min(drawRange.start+drawRange.count,index?.count ?? position.count)
    local.multiplyMatrices(view,mesh.matrixWorld)
    for (let i=drawRange.start; i<end; i++) {
      const vertex = index ? index.getX(i) : i
      bounds.expandByPoint(point.fromBufferAttribute(position,vertex).applyMatrix4(local))
    }
  })
  return bounds
}

export function photoLayout(bounds, requestedWidth=1200) {
  const size = bounds.getSize(new Vector3())
  const span = Math.max(3.8,size.x+.65)
  const aspect = (size.y+.8)/span
  // Limit peak allocation on phones. Keep the shape even on a smaller canvas.
  const width = Math.floor(Math.min(requestedWidth, 12000/(aspect+.26), Math.sqrt(10000000/(aspect+.26))))
  const photoHeight = Math.ceil(width*aspect)
  const height = photoHeight+Math.round(width*.25)
  return {width,height,photoHeight,span}
}

export function drawCaption(ctx,width,height) {
  const unit = Math.floor(.21*width/gameQR.length)
  const side = unit*gameQR.length
  const left = Math.round(.95*width)-side, top = height-Math.round((.25*width+side)/2)
  ctx.fillStyle = '#402b22'
  gameQR.forEach((row,y) => {
    for (let x=0;x<row.length;x++) {
      if (row[x]==='1') ctx.fillRect(left+x*unit,top+y*unit,unit,unit)
    }
  })
  ctx.fillStyle = '#f2e5d9'
  ctx.fillRect(.07*width,height-.25*width,.86*width,Math.ceil(width/650))
  ctx.fillStyle = '#402b22'
  ctx.font = '600 '+Math.round(.047*width)+'px system-ui, sans-serif'
  ctx.fillText(t('title'),width*.07,height-width*.132)
  ctx.fillStyle = '#8c5136'
  ctx.font = Math.round(.03*width)+'px system-ui, sans-serif'
  ctx.fillText(t('scan'),width*.07,height-width*.075)
}

function renderPhoto({renderer,scene,camera,aimLights},bounds,layout,ctx) {
  const {width,photoHeight,span} = layout
  const center = bounds.getCenter(new Vector3())
  const half = span/2, vertical = half*photoHeight/width
  const photo = new OrthographicCamera(-half,half,vertical,-vertical,.1,250)
  photo.quaternion.copy(camera.quaternion)
  photo.position.set(center.x,center.y,bounds.max.z+10).applyQuaternion(photo.quaternion)

  // Render strips so even a very tall export needs only a small WebGL buffer.
  const original = renderer.getSize(new Vector2()), ratio = renderer.getPixelRatio()
  const rows = Math.min(photoHeight,1024)
  try {
    aimLights?.(photo)
    renderer.setDrawingBufferSize(width,rows,1)
    for (let y=0;y<photoHeight;y+=rows) {
      photo.setViewOffset(width,photoHeight,0,y,width,rows)
      renderer.render(scene,photo)
      const n = Math.min(rows,photoHeight-y)
      ctx.drawImage(renderer.domElement,0,0,width,n,0,y,width,n)
    }
  } finally {
    renderer.setDrawingBufferSize(original.x,original.y,ratio)
    aimLights?.(camera)
    renderer.render(scene,camera)
  }
}

export async function createPhoto(view) {
  const bounds = photoBounds(view.cup,view.camera,view.shadow)
  for (const requested of [1200,800,480]) {
    const layout = photoLayout(bounds,requested)
    const {width,height} = layout
    const surface = document.createElement('canvas')
    try {
      surface.width = width
      surface.height = height
      const ctx = surface.getContext('2d')
      if (!ctx) continue
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,width,height)
      renderPhoto(view,bounds,layout,ctx)
      drawCaption(ctx,width,height)
      const blob = await new Promise(resolve => surface.toBlob(resolve,'image/png'))
      if (blob?.size) return blob
    } catch (error) {
      if (requested===480) throw error
    } finally {
      surface.width = surface.height = 0
    }
  }
  throw new Error('Unable to encode PNG')
}

export function setupShare(view) {
  const dialog = document.querySelector('#postcard')
  const image = dialog.querySelector('img')
  const video = dialog.querySelector('video')
  const message = dialog.querySelector('p')
  const send = dialog.querySelector('#send-card')
  const download = dialog.querySelector('#download-card')
  const movie = dialog.querySelector('#movie')
  const photoTab = dialog.querySelector('#photo-tab')
  const formats = dialog.querySelector('#formats')
  const meter = dialog.querySelector('#movie-progress')
  let session, photo, clip, file, encoding

  function asset(blob,extension) {
    return {blob,name:t('title')+'.'+extension,url:URL.createObjectURL(blob)}
  }
  function selectVideo(selected) {
    photoTab.setAttribute('aria-pressed',String(!selected))
    movie.setAttribute('aria-pressed',String(selected))
  }
  function show(item) {
    const filming = item===clip
    image.hidden = filming
    video.hidden = !filming
    if (!filming) video.pause()
    message.textContent = filming ? 'MP4 · 9:16 · 10 s' : t('saveHint')
    download.href = item.url
    download.download = item.name
    download.hidden = false
    selectVideo(filming)
    meter.hidden = true
    download.querySelector('span').textContent = t(filming ? 'downloadMovie' : 'downloadPhoto')
    movie.querySelector('span').textContent = t(clip ? 'videoTab' : 'makeMovie')
    formats.hidden = !view.take?.ready
    send.querySelector('span').textContent = t(filming ? 'shareMovie' : 'sharePhoto')
    send.hidden = true
    if (navigator.share && navigator.canShare && typeof File === 'function') {
      file = new File([item.blob],item.name,{type:item.blob.type})
      try { send.hidden = !navigator.canShare({files:[file]}) } catch { /* Download still works. */ }
    }
  }
  dialog.querySelector('#close-card').onclick = () => dialog.close()
  dialog.onclose = () => {
    session.abort()
    encoding?.abort()
    video.pause()
    video.removeAttribute('src')
    video.load()
    image.removeAttribute('src')
    download.removeAttribute('href')
    for (const item of [photo,clip]) if (item) URL.revokeObjectURL(item.url)
    photo = clip = file = null
    image.hidden = video.hidden = send.hidden = download.hidden = formats.hidden = meter.hidden = true
    encoding = null
  }
  document.querySelector('#share').onclick = async () => {
    session = new AbortController()
    const {signal} = session
    message.textContent = t('photo')
    dialog.showModal()
    try {
      const blob = await createPhoto(view)
      if (signal.aborted || !dialog.open) return
      photo = asset(blob,'png')
      image.src = photo.url
      show(photo)
    } catch {
      if (!signal.aborted) message.textContent = t('photoError')
    }
  }
  photoTab.onclick = () => {
    encoding?.abort()
    encoding = null
    show(photo)
  }
  movie.onclick = async () => {
    if (clip) return show(clip)
    if (encoding) return
    if (!globalThis.VideoEncoder) {
      message.textContent = t('unsupported')
      formats.hidden = true
      return
    }
    encoding = new AbortController()
    const {signal} = encoding
    selectVideo(true)
    meter.hidden = false
    const progress = value => {
      if (signal.aborted) return
      meter.value = value
      message.textContent = t('encoding')+' '+value+'%'
    }
    send.hidden = download.hidden = true
    progress(0)
    try {
      const {createMovie} = await import('./movie.js')
      if (signal.aborted) return
      const blob = await createMovie(view,signal,progress)
      if (signal.aborted) return
      if (!blob) {
        show(photo)
        formats.hidden = true
        message.textContent = t('unsupported')
        return
      }
      clip = asset(blob,'mp4')
      video.src = clip.url
      show(clip)
      video.play().catch(()=>{}) // Native controls remain available if playback is blocked.
    } catch {
      if (!signal.aborted) {
        show(photo)
        message.textContent = t('movieError')
      }
    } finally {
      if (!signal.aborted) encoding = null
    }
  }
  // Use a separate tap after encoding so the native share sheet has a user gesture.
  send.onclick = async () => {
    const {signal} = session
    try {
      await navigator.share({files:[file]})
    } catch (error) {
      if (!signal.aborted && error.name!=='AbortError') message.textContent = t('shareError')
    }
  }
}
