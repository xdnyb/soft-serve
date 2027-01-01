import { BufferAttribute, BufferGeometry, Group, Mesh, NeutralToneMapping,
  OrthographicCamera, Scene, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCone } from '../../src/cone.js'
import { studioLights } from '../../src/lighting.js'
import { enableModelShadow } from '../../src/lab/model-shadow.js'
import { applyGoldenWafer } from '../../src/lab/wafer.js'
import { coneBottom, coneScale, lipY } from '../../src/lab/cone-contact.js'
import { palette } from './paint.js'

function geometry(sample) {
  const g=new BufferGeometry()
  function read(name,Type,size) {
    const bin=atob(sample[name])
    const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0))
    return new BufferAttribute(new Type(bytes.buffer),size)
  }
  g.setIndex(read('index',Uint16Array,1))
  for (const key of ['position','normal']) g.setAttribute(key,read(key,Float32Array,3))
  g.computeBoundingBox()
  return g
}

const $=id=>document.getElementById(id)
const canvas=$('canvas')
canvas.addEventListener('webglcontextcreationerror',()=>{
  $('loading').textContent='无法启动 3D 预览，请在支持 WebGL 2 的浏览器中打开。'
})
const renderer=new WebGLRenderer({canvas,antialias:true})
renderer.setClearColor(0xffffff)
renderer.toneMapping=NeutralToneMapping
renderer.toneMappingExposure=.84
const scene=new Scene(),lights=new Group()
const aim=studioLights(lights)
const cone=createCone({joinSeam:true,thickInterior:true})
cone.traverse(part=>{if (part.isMesh) part.material.toneMapped=false})
applyGoldenWafer(cone)
const fit=enableModelShadow(renderer,lights,cone)
const shapes=JSON.parse($('shapes').textContent).map(geometry)
const cream=new Mesh(shapes[0])
cream.scale.setScalar(1/coneScale)
cream.position.y=lipY
cream.castShadow=cream.receiveShadow=true
scene.add(lights,cone,cream)
const paint=palette(lights,cone,cream)
const camera=new OrthographicCamera(-3,3,3,-3,.1,80)
const controls=new OrbitControls(camera,canvas)
controls.enablePan=false
controls.minZoom=.72
controls.maxZoom=3.5
controls.rotateSpeed=.72
controls.addEventListener('change',requestDraw)
renderer.shadowMap.autoUpdate=false
renderer.setScissorTest(true)
let mode='D',peek=false,sideBySide=false,close=false,frame
const tabs=[...$('tones').children]
const samples=[...$('sample').children]
const hints={
  A:'现有光色',
  B:'柔和的奶白色，筒口带一点暖色反光',
  C:'阳光偏暖，奶油褶皱的明暗更明显',
  D:'保留 C 的阳光，给褶皱里的灰影添一点暖色'
}
const shown=()=>peek?(mode==='D'?'C':'A'):mode
const comparison=()=>mode==='C'||mode==='D'?['C','D']:['A','B','C']
function requestDraw() {
  if (!frame) frame=requestAnimationFrame(draw)
}
function draw() {
  frame=0
  const w=canvas.clientWidth,h=canvas.clientHeight
  if (!w || !h) return
  const ratio=Math.min(devicePixelRatio,3,Math.sqrt(2500000/(w*h)))
  const width=Math.round(w*ratio),height=Math.round(h*ratio)
  if (canvas.width!==width || canvas.height!==height) renderer.setSize(width,height,false)
  const modes=sideBySide?comparison():[shown()]
  const aspect=width/height/modes.length
  const half=Math.max(3.32,(sideBySide?1.48:1.72)/aspect)
  if (sideBySide) {
    const extent=h*1.56*camera.zoom/half
    $('captions').style.bottom=Math.max(0,h/2-extent-28)+'px'
  }
  camera.top=half
  camera.bottom=-half
  camera.right=half*aspect
  camera.left=-camera.right
  camera.updateProjectionMatrix()
  aim(camera)
  // Only the light colour changes between panels. Reuse the shadow map.
  renderer.shadowMap.needsUpdate=true
  for (const [i,m] of modes.entries()) {
    const x=Math.round(width*i/modes.length)
    const dx=Math.round(width*(i+1)/modes.length)-x
    renderer.setViewport(x,0,dx,height)
    renderer.setScissor(x,0,dx,height)
    paint(m)
    renderer.render(scene,camera)
  }
  $('loading').hidden=true
}

function centre() {
  const top=lipY+cream.geometry.boundingBox.max.y/coneScale
  const y=close?lipY+.85:(top+lipY+coneBottom/coneScale)*.5
  const delta=y-controls.target.y
  camera.position.y+=delta
  controls.target.y=y
  fit(top)
  controls.update()
  requestDraw()
}
function reset() {
  close=false
  $('detail').textContent='看褶皱'
  controls.target.set(0,0,0)
  camera.position.set(0,3.6,30)
  camera.zoom=1
  centre()
}

function refresh() {
  for (const button of tabs) button.setAttribute('aria-pressed',String(!sideBySide && button.value===shown()))
  $('compare').setAttribute('aria-pressed',String(sideBySide))
  $('compare').textContent=sideBySide?'单支看':'并排看'
  $('captions').hidden=!sideBySide
  if (sideBySide) {
    $('captions').replaceChildren(...comparison().map(m=>{
      const span=document.createElement('span'),label=document.createElement('b')
      label.textContent=tabs.find(button=>button.value===m).textContent
      span.append(label)
      return span
    }))
  }
  $('hint').textContent=sideBySide?'转动或缩放，同步比较':hints[shown()]
  $('hold').disabled=mode==='A'||sideBySide
  $('hold').textContent=peek?'松开还原':mode==='D'?'按住看 C':'按住看原版'
  requestDraw()
}

for (const button of tabs) button.onclick=()=>{
  mode=button.value
  sideBySide=peek=false
  refresh()
}
$('compare').onclick=()=>{
  peek=false
  sideBySide=!sideBySide
  refresh()
}
$('reset').onclick=reset
$('detail').onclick=()=>{
  close=!close
  camera.zoom=close?2.12:1
  $('detail').textContent=close?'看全貌':'看褶皱'
  centre()
}
samples.forEach((button,i)=>{
  button.onclick=()=>{
    samples.forEach(el=>el.setAttribute('aria-pressed',String(el===button)))
    cream.geometry=shapes[i]
    centre()
  }
})
const hold=$('hold')
function restore() {
  if (peek) {peek=false;refresh()}
}
hold.onpointerdown=e=>{
  if (!e.isPrimary || e.button!==0) return
  hold.setPointerCapture(e.pointerId)
  peek=true
  refresh()
}
hold.onkeydown=e=>{
  if (e.key===' ' || e.key==='Enter') {e.preventDefault();peek=true;refresh()}
}
hold.oncontextmenu=e=>e.preventDefault()
hold.onkeyup=hold.onblur=hold.onlostpointercapture=hold.onpointercancel=hold.onpointerup=restore
window.addEventListener('blur',restore)
canvas.addEventListener('webglcontextrestored',requestDraw)
new ResizeObserver(requestDraw).observe(canvas)
reset()
refresh()
