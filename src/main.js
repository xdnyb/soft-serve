import { liveMilk } from './lab/live-milk.js'
import { enableModelShadow } from './lab/model-shadow.js'
import { createTake } from './replay.js'
import { setupLanguage } from './i18n.js'
import { setupServing } from './serve.js'
import { setupPlaytest } from './playtest.js'
import { setupShare } from './share.js'
import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCone } from './cone.js'
import { livePetals } from './lab/petal-shape.js'
import { sceneLights, studioLights, warmStudioLights } from './lighting.js'

setupLanguage()
const canvas = document.querySelector('canvas')
const home = document.querySelector('#home')
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(30, 1, .1, 250)
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
// Keep sunlit cream ridges distinct before conversion to display colours.
// PNG rendering uses the same renderer and lighting as the live view.
renderer.toneMapping = THREE.NeutralToneMapping
renderer.toneMappingExposure = .84
const cup = new THREE.Group()
const local = import.meta.env.DEV || import.meta.env.MODE==='phone'
const params = local ? new URLSearchParams(location.search) : null
// Only local builds can override the player lighting and materials.
const studio = params?.get('light')!=='0'
function makeCone(joinSeam) {
  const model = createCone({joinSeam,thickInterior:true})
  model.traverse(part => {
    if (part.isMesh) part.material.toneMapped = false
  })
  return model
}
const cone = makeCone(studio)
cup.add(cone)
scene.add(cup)
const lights = new THREE.Group()
scene.add(lights)

const controls = new OrbitControls(camera, canvas)
controls.enablePan = false
controls.minPolarAngle = .05
controls.maxPolarAngle = Math.PI - .05
controls.rotateSpeed = .65
controls.minDistance = 6
controls.maxDistance = 17
controls.enableDamping = true
controls.dampingFactor = .14

function reset() {
  controls.enabled = false
  camera.up.set(0, 1, 0)
  controls.enableDamping = false
  controls.update()
  camera.position.set(0, 4.25, 10)
  controls.update()
  controls.enableDamping = true
}

// Frame the product above the thumb controls. Moving the projection window
// keeps the orbit centred on the cone and leaves the tracking origin alone.
let framedHome
function frameStage(width,height) {
  if (!width || !height) return
  framedHome = !home.hidden && !appearance
  const aspect = width/height
  const half = appearance ? Math.max(.29,.156/aspect)
    : framedHome ? Math.max(.363,.19/aspect) : Math.max(.33,.186/aspect)
  camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(half))
  const lift = appearance ? 0 : framedHome ? .012 : .069
  camera.setViewOffset(width,height,0,lift*height,width,height)
}

let frame, sampleStep
function requestDraw() {
  frame ??= requestAnimationFrame(time => {
    frame = undefined
    if (!appearance && framedHome===home.hidden) frameStage(canvas.clientWidth,canvas.clientHeight)
    controls.enabled = updateServing(camera, time)
    canvas.classList.toggle('inspectable', controls.enabled)
    sampleStep?.(time)
    if (controls.enabled) controls.update()
    if (milk && !tools) shadow.visible = framedHome || controls.enabled
    aimLights?.(camera)
    renderer.render(scene, camera)
  })
}
function resize() {
  const { clientWidth: width, clientHeight: height } = canvas
  // Safari may temporarily collapse the viewport while previewing a file.
  if (!width || !height) return
  const baseline = Math.min(devicePixelRatio,2)
  const ratio = milk?.highResolution
    ? Math.max(baseline,Math.min(3,Math.max(devicePixelRatio,2.5),Math.sqrt(3600000/(width*height))))
    : baseline
  if (canvas.width !== Math.floor(width*ratio) || canvas.height !== Math.floor(height*ratio)
      || renderer.getPixelRatio() !== ratio) {
    renderer.setDrawingBufferSize(width, height, ratio)
  }
  frameStage(width,height)
  requestDraw()
}
controls.addEventListener('change', requestDraw)
const ball = new THREE.Mesh(
  new THREE.SphereGeometry(.12, 32, 20),
  new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: .55, toneMapped: false })
)
ball.visible = false
cup.add(ball)
const sample = local && history.state?.wafer ? 'crust' : params?.get('n16')
const wafer = sample==='crust' || sample==='11' || sample==='12'
const aim = local && history.state?.aim
const circles = local && history.state?.circles
const appearance = circles || aim || wafer || sample==='1' || sample==='2' || sample==='3'
const tools = local && !appearance ? setupPlaytest(location.search,requestDraw) : null
const shadow = createShadow()
cup.add(shadow)
const petals = !appearance && params?.get('petal')!=='0'
const refine = petals && params?.get('edges')!=='0'
const useMilk = studio && petals && params?.get('milk')!=='0'
// The movie sets up a separate scene. Give it exactly the same light rig.
const setupLights = useMilk ? warmStudioLights : studio ? studioLights : sceneLights
let aimLights = setupLights(lights)
const milk = useMilk
  ? liveMilk({renderer,lights,cone,shadow,resize},tools,refine,requestDraw) : null
const look = milk?.look ?? (petals ? ()=>livePetals(refine) : undefined)
const take = createTake({recordSteps:false})
const updateServing = appearance ? ()=>true : setupServing(cup, controls, requestDraw, reset, ball, tools, take, look, milk?.update)
// The 100dvh layout can settle after pageshow without a window resize.
new ResizeObserver(resize).observe(canvas)
window.addEventListener('resize', resize)
function resume() {
  if (document.hidden) return
  // A pending animation frame may have been suspended during navigation.
  if (frame !== undefined) cancelAnimationFrame(frame)
  frame = undefined
  resize()
}
window.addEventListener('pageshow', resume)
document.addEventListener('visibilitychange', resume)
canvas.addEventListener('webglcontextrestored', resume)
reset()
resize()

// A soft contact shadow, visible only from above the floor.
function createShadow(centered=studio) {
  const surface = document.createElement('canvas')
  surface.width = surface.height = 256
  const ctx = surface.getContext('2d')
  function spot(x, width, height, opacity) {
    ctx.save()
    ctx.translate(x, 128)
    ctx.scale(width, height)
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    fade.addColorStop(0, 'rgba(48,36,26,' + opacity + ')')
    fade.addColorStop(1, 'rgba(48,36,26,0)')
    ctx.fillStyle = fade
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  // Keep the soft footprint centered as the waffle turns above it.
  spot(centered ? 128 : 153, 102, 55, .20)
  spot(128, 47, 47, .55)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(surface), transparent: true, depthWrite: false, toneMapped: false}))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.409
  return shadow
}
if (appearance) {
  document.querySelector('footer').hidden = true
  document.querySelector('h1').hidden = true
  document.querySelector('#language').hidden = true
  const loadView = circles ? import('./lab/circle-view.js').then(m=>m.showCircles)
    : aim ? import('./lab/aim-view.js').then(m=>m.showAim) : wafer ? import('./lab/wafer-view.js').then(m=>m.showWafer) : sample!=='1'
    ? import('./lab/petal-view.js').then(m=>m.showPetals)
    : import('./lab/appearance-view.js').then(m=>m.showAppearance)
  loadView.then(show=>{
    const compare = sample==='3'
    if (circles || aim || wafer) show(cup,controls,requestDraw,{renderer,cone,lights,shadow,animate},sample)
    else show(cup,controls,requestDraw,compare,compare ? lightComparison() : null)
    resize()
  })
} else {
  setupShare({renderer, scene, camera, cup, shadow, cone, take, setupLights, aimLights,
    compareReceipts:params?.get('compareReceipts')==='1',
    modelShadows:milk ? enableModelShadow : null})
}

// Only the static comparison page needs both versions of the wafer and shadow.
function lightComparison() {
  const alternate = new THREE.Group()
  const otherCone = makeCone(!studio), otherShadow = createShadow(!studio)
  const originalAim = aimLights
  const otherAim = (studio ? sceneLights : studioLights)(alternate)
  scene.add(alternate)
  cup.add(otherCone,otherShadow)
  function select(useStudio) {
    const original = useStudio===studio
    lights.visible = cone.visible = shadow.visible = original
    alternate.visible = otherCone.visible = otherShadow.visible = !original
    aimLights = original ? originalAim : otherAim
    requestDraw()
  }
  select(studio)
  return {
    studio, select, renderer, lights, alternate, shadow, otherShadow,
    animate
  }
}

function animate(step) {
  sampleStep = step
  requestDraw()
}
