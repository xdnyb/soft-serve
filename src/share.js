import { t, titleParts } from './i18n.js'
import { Box3, Matrix4, OrthographicCamera, Vector2, Vector3 } from 'three'
import { gameQR } from './game-qr.js'
import { coneScale } from './lab/cone-contact.js'
import { drawReceipt, receiptLayout } from './receipt.js'

// Measure in the player's viewing direction, independent of their zoom.
// The live surface reuses large buffers. Unused triangles can still contain
// an old stream or a spill, so only measure the current draw range.
export function photoBounds(cup, camera, shadow, stats={}) {
  cup.updateWorldMatrix(true,true)
  const view = new Matrix4().makeRotationFromQuaternion(camera.quaternion).invert()
  let top = -Infinity, base = Infinity
  stats.totalFaces = 0
  const point = new Vector3(), bounds = new Box3()
  cup.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh === shadow) return
    const {attributes:{position},index,drawRange} = mesh.geometry
    if (!position) return
    const end = Math.min(drawRange.start+drawRange.count,index?.count ?? position.count)
    stats.totalFaces += Math.floor((end-drawRange.start)/3)*(mesh.isInstancedMesh ? mesh.count : 1)
    if (mesh.isInstancedMesh) return // internal braces count, but never extend the silhouette
    for (let i=drawRange.start; i<end; i++) {
      const vertex = index ? index.getX(i) : i
      point.fromBufferAttribute(position,vertex).applyMatrix4(mesh.matrixWorld)
      top = Math.max(top,point.y)
      base = Math.min(base,point.y)
      bounds.expandByPoint(point.applyMatrix4(view))
    }
  })
  stats.height = Math.round((top-base)*coneScale*10) // mm in the upright model, independent of the camera
  return bounds
}

export function photoLayout(bounds, requestedWidth=1200) {
  const size = bounds.getSize(new Vector3())
  const layout = receiptLayout(size.y/size.x,requestedWidth)
  // One transparent pixel around the photographed silhouette for antialiasing.
  const span = Math.max(size.x,size.y*layout.photoWidth/layout.photoHeight)
  return {...layout, span:span*(1+2/layout.photoWidth)}
}

// The video keeps its compact end strip instead of shrinking a full receipt.
export function drawCaption(ctx,width,height) {
  const unit = Math.floor(.21*width/gameQR.length)
  const side = unit*gameQR.length
  const left = Math.round(.95*width)-side, top = height-Math.round((.25*width+side)/2)
  ctx.fillStyle = '#131313'
  gameQR.forEach((row,y) => {
    for (let x=0;x<row.length;x++) {
      if (row[x]==='1') ctx.fillRect(left+x*unit,top+y*unit,unit,unit)
    }
  })
  ctx.fillStyle = '#d6d6d6'
  ctx.fillRect(.07*width,height-.25*width,.86*width,Math.ceil(width/650))
  const size = Math.round(.047*width)
  ctx.font = '800 '+size+'px system-ui, sans-serif'
  let x = width*.07
  for (const {text,accent} of titleParts()) {
    ctx.fillStyle = accent ? '#353535' : '#131313'
    ctx.fillText(text,x,height-width*.132)
    x += ctx.measureText(text).width + (text==='?' ? .16 : .035)*size
  }
  ctx.fillStyle = '#353535'
  ctx.font = Math.round(.03*width)+'px system-ui, sans-serif'
  ctx.fillText(t('scan'),width*.07,height-width*.075)
}

function renderPhoto({renderer,scene,camera,aimLights,shadow},bounds,layout,ctx) {
  const {photoWidth:width,photoHeight,span} = layout
  const center = bounds.getCenter(new Vector3())
  const half = span/2, vertical = half*photoHeight/width
  const photo = new OrthographicCamera(-half,half,vertical,-vertical,.1,250)
  photo.quaternion.copy(camera.quaternion)
  photo.position.set(center.x,center.y,bounds.max.z+10).applyQuaternion(photo.quaternion)

  // Render strips so even a very tall export needs only a small WebGL buffer.
  const original = renderer.getSize(new Vector2()), ratio = renderer.getPixelRatio()
  const rows = Math.min(photoHeight,1024)
  const visible = shadow?.visible
  try {
    if (shadow) shadow.visible = false
    aimLights?.(photo)
    renderer.setDrawingBufferSize(width,rows,1)
    for (let y=0;y<photoHeight;y+=rows) {
      photo.setViewOffset(width,photoHeight,0,y,width,rows)
      renderer.render(scene,photo)
      const n = Math.min(rows,photoHeight-y)
      ctx.drawImage(renderer.domElement,0,0,width,n,0,y,width,n)
    }
  } finally {
    if (shadow) shadow.visible = visible
    renderer.setDrawingBufferSize(original.x,original.y,ratio)
    aimLights?.(camera)
    renderer.render(scene,camera)
  }
}

// Capture the same pose once for both print styles. The temporary cutout is
// kept only while the preview is open. Never hand the OS a preview thumbnail.
export function captureReceipt(view) {
  const data = {...view.take.receipt, lang:document.documentElement.lang}
  const bounds = photoBounds(view.cup,view.camera,view.shadow,data)
  const cutout = document.createElement('canvas')
  let captured = false
  return {
    dispose() { cutout.width = cutout.height = 0 },
    async print(inverted,signal) {
      for (const requested of [1200,800,480]) {
        signal.throwIfAborted()
        const layout = photoLayout(bounds,requested)
        const surface = document.createElement('canvas')
        try {
          if (!captured) {
            cutout.width = layout.photoWidth
            cutout.height = layout.photoHeight
            renderPhoto(view,bounds,layout,cutout.getContext('2d'))
            captured = true
          }
          surface.width = layout.width
          surface.height = layout.height
          const ctx = surface.getContext('2d')
          if (!ctx) continue
          drawReceipt(ctx,layout,cutout,data,inverted)
          const blob = await new Promise(resolve=>surface.toBlob(resolve,'image/png'))
          if (blob?.size) return blob
        } catch (error) {
          if (requested===480) throw error
        } finally {
          surface.width = surface.height = 0
        }
      }
      throw new Error('Unable to encode PNG')
    }
  }
}

// One opt-in comparison on the same print. Only the preview and download
// URL change. System sharing still receives the original File.
function setupSourceTest(dialog,image,download,message) {
  const group = dialog.querySelector('#qq-trial')
  const [a,b] = group.querySelectorAll('button')
  let current, reader, embedded
  function select(inline) {
    reader?.abort()
    reader = null
    b.disabled = false
    embedded = !!inline
    image.onerror = embedded ? fallback : null
    a.setAttribute('aria-pressed',String(!embedded))
    b.setAttribute('aria-pressed',String(embedded))
    if (!current) return
    image.src = download.href = inline || current.url
    message.textContent = t('testSave')
  }
  function fallback() {
    select()
    message.textContent = t('inlineError')
  }
  a.onclick = () => select()
  b.onclick = () => {
    if (!current || reader || embedded) return
    try {
      const read = reader = new FileReader()
      b.disabled = true
      message.textContent = t('photo')
      read.onload = () => { if (reader===read) select(read.result) }
      read.onerror = () => { if (reader===read) fallback() }
      read.readAsDataURL(current.blob)
    } catch { fallback() }
  }
  return item => {
    if (!item && embedded) image.src = download.href = current.url
    current = item
    group.hidden = !item
    select()
  }
}

export function setupShare(view) {
  const dialog = document.querySelector('#postcard')
  const image = dialog.querySelector('img')
  const video = dialog.querySelector('video')
  const message = dialog.querySelector('p')
  const hint = dialog.querySelector('#wechat-hint')
  const more = dialog.querySelector('#more-ways')
  const actions = dialog.querySelector('#share-actions')
  const ua = navigator.userAgent
  const params = new URLSearchParams(globalThis.location?.search)
  const wechat = /\bMicroMessenger\//i.test(ua) && !/wxwork|miniProgram|WindowsWechat|MacWechat/i.test(ua)
    && globalThis.__wxjs_environment !== 'miniprogram'
  const tim = params.get('tim')==='1' && /\b(iPhone|iPad|iPod)\b/i.test(ua)
    && /\bTIM(?:\b|_)/i.test(ua) && !/MicroMessenger/i.test(ua)
  const send = dialog.querySelector('#send-card')
  const download = dialog.querySelector('#download-card')
  // Use the explicit test link even if the client omits its QQ identifier.
  const sourceTest = params.get('qq')==='1' && !wechat && !tim && !view.compareReceipts
    ? setupSourceTest(dialog,image,download,message) : null
  const movie = dialog.querySelector('#movie')
  const photoTab = dialog.querySelector('#photo-tab')
  const formats = dialog.querySelector('#formats')
  const meter = dialog.querySelector('#movie-progress')
  const styles = dialog.querySelector('#receipt-styles')
  const options = [...styles.querySelectorAll('button')]
  const prints = new Map()
  let session, printer, photo, clip, file, encoding, printing
  let inverted = false

  function receiptHint(visible) {
    hint.hidden = !visible
    actions.hidden = visible
    more.setAttribute('aria-expanded','false')
  }
  more.onclick = () => {
    actions.hidden = !actions.hidden
    more.setAttribute('aria-expanded',String(!actions.hidden))
  }
  if (wechat) {
    image.setAttribute('data-wechat','')
    image.setAttribute('aria-describedby','press-instruction save-hint')
  }
  if (tim) {
    image.setAttribute('data-tim','')
    // The receipt looks identical. Confirm trial activation outside the image.
    document.title = t('title')+' · TIM'
  }

  function asset(blob,extension) {
    return {blob,name:t('title')+'.'+extension,url:URL.createObjectURL(blob)}
  }
  function selectVideo(selected) {
    photoTab.setAttribute('aria-pressed',String(!selected))
    movie.setAttribute('aria-pressed',String(selected))
  }
  function show(item) {
    const filming = item===clip
    const longPress = wechat && !filming
    receiptHint(longPress)
    image.hidden = filming
    video.hidden = !filming
    styles.hidden = filming || !view.compareReceipts
    if (!filming) {
      video.pause()
      image.src = item.url
      options.forEach((button,i)=>button.setAttribute('aria-pressed',String(Boolean(i)===inverted)))
    }
    message.textContent = filming ? 'MP4 · 9:16 · 10 s' : longPress ? '' : t('saveHint')
    sourceTest?.(filming ? null : item)
    download.href = item.url
    download.download = item.name
    download.hidden = false
    selectVideo(filming)
    meter.hidden = true
    download.querySelector('span').textContent = t(filming ? 'downloadMovie' : 'downloadPhoto')
    movie.querySelector('span').textContent = t(clip ? 'videoTab' : 'makeMovie')
    formats.hidden = !view.take?.ready || !globalThis.VideoEncoder
    send.querySelector('span').textContent = t(filming ? 'shareMovie' : longPress ? 'systemShare' : 'sharePhoto')
    send.hidden = true
    if (navigator.share && navigator.canShare && typeof File === 'function') {
      file = new File([item.blob],item.name,{type:item.blob.type})
      try { send.hidden = !navigator.canShare({files:[file]}) } catch { /* Download still works. */ }
    }
  }
  dialog.querySelector('#close-card').onclick = () => dialog.close()
  dialog.onclose = () => {
    session.abort()
    sourceTest?.(null)
    encoding?.abort()
    video.pause()
    video.removeAttribute('src')
    video.load()
    image.removeAttribute('src')
    download.removeAttribute('href')
    printer?.dispose()
    printer = null
    for (const item of [...prints.values(),clip]) if (item) URL.revokeObjectURL(item.url)
    prints.clear()
    receiptHint(false)
    styles.hidden = true
    printing = false
    photo = clip = file = null
    image.hidden = video.hidden = send.hidden = download.hidden = formats.hidden = meter.hidden = true
    encoding = null
  }
  async function selectStyle(next) {
    if (printing) return
    const {signal} = session
    printing = true
    receiptHint(false)
    send.hidden = download.hidden = true
    message.textContent = t('photo')
    try {
      printer ??= captureReceipt(view)
      if (!prints.has(next)) {
        const blob = await printer.print(next,signal)
        if (signal.aborted || !dialog.open) return
        prints.set(next,asset(blob,'png'))
      }
      inverted = next
      photo = prints.get(next)
      show(photo)
    } catch {
      if (!signal.aborted) {
        if (photo) show(photo)
        message.textContent = t('photoError')
      }
    } finally {
      if (!signal.aborted) printing = false
    }
  }
  options.forEach((button,i)=>{
    button.onclick = view.compareReceipts ? () => selectStyle(Boolean(i)) : null
  })
  document.querySelector('#share').onclick = () => {
    session = new AbortController()
    dialog.showModal()
    return selectStyle(inverted)
  }
  photoTab.onclick = () => {
    if (printing) return
    encoding?.abort()
    encoding = null
    show(photo)
  }
  movie.onclick = async () => {
    if (printing) return
    if (clip) return show(clip)
    if (encoding) return
    if (!globalThis.VideoEncoder) {
      message.textContent = t('unsupported')
      formats.hidden = true
      return
    }
    encoding = new AbortController()
    const {signal} = encoding
    sourceTest?.(null)
    receiptHint(false)
    styles.hidden = true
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
