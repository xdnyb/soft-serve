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
import { sceneLights, studioLights } from './lighting.js'

setupLanguage()
const canvas = document.querySelector('canvas')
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
const studio = local && params.get('light')!=='0'
function makeCone(joinSeam) {
  const model = createCone({joinSeam})
  model.traverse(part => {
    if (part.isMesh) part.material.toneMapped = false
  })
  return model
}
const cone = makeCone(studio)
cup.add(cone)
scene.add(cup)
const setupLights = studio ? studioLights : sceneLights
const lights = new THREE.Group()
scene.add(lights)
let aimLights = setupLights(lights)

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
  camera.position.set(0, 2.9, 10.35)
  controls.update()
  controls.enableDamping = true
}

let frame
function requestDraw() {
  frame ??= requestAnimationFrame(time => {
    frame = undefined
    controls.enabled = updateServing(camera, time)
    canvas.classList.toggle('inspectable', controls.enabled)
    if (controls.enabled) controls.update()
    aimLights?.(camera)
    renderer.render(scene, camera)
  })
}
function resize() {
  const { clientWidth: width, clientHeight: height } = canvas
  // Safari may temporarily collapse the viewport while previewing a file.
  if (!width || !height) return
  const ratio = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.floor(width*ratio) || canvas.height !== Math.floor(height*ratio)
      || renderer.getPixelRatio() !== ratio) {
    renderer.setDrawingBufferSize(width, height, ratio)
  }
  camera.aspect = width / height
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(.29, .156 / camera.aspect)))
  camera.updateProjectionMatrix()
  requestDraw()
}
controls.addEventListener('change', requestDraw)
const ball = new THREE.Mesh(
  new THREE.SphereGeometry(.12, 32, 20),
  new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: .55, toneMapped: false })
)
ball.visible = false
cup.add(ball)
const sample = params?.get('n16')
const appearance = sample==='1' || sample==='2' || sample==='3'
const tools = local && !appearance ? setupPlaytest(location.search) : null
const look = local && params.get('petal')!=='0' ? ()=>livePetals(params.get('edges')!=='0') : undefined
const take = createTake()
const updateServing = appearance ? ()=>true : setupServing(cup, controls, requestDraw, reset, ball, tools, take, look)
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
const shadow = createShadow()
cup.add(shadow)
if (appearance) {
  document.querySelector('footer').hidden = true
  document.querySelector('h1').hidden = true
  document.querySelector('#language').hidden = true
  const loadView = sample!=='1'
    ? import('./lab/petal-view.js').then(m=>m.showPetals)
    : import('./lab/appearance-view.js').then(m=>m.showAppearance)
  loadView.then(show=>{
    const compare = sample==='3'
    show(cup,controls,requestDraw,compare,compare ? lightComparison() : null)
    resize()
  })
} else {
  setupShare({renderer, scene, camera, cup, shadow, cone, take, setupLights, aimLights})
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
  return {studio,select}
}
