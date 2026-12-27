import { createTake } from './replay.js'
import { setupLanguage } from './i18n.js'
import { setupServing } from './serve.js'
import { setupPlaytest } from './playtest.js'
import { setupShare } from './share.js'
import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCone } from './cone.js'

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
const cone = createCone()
cone.traverse(part => {
  if (part.isMesh) part.material.toneMapped = false
})
cup.add(cone)
scene.add(cup, new THREE.HemisphereLight(0xfffaff, 0xfff1e3, 1.75))
const key = new THREE.DirectionalLight(0xfffaf3, 2.45)
key.position.set(-4, 5, 3)
const rim = new THREE.DirectionalLight(0xfff5ed, 1.5)
rim.position.set(3, 3, -4)
scene.add(key, rim)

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
const tools = import.meta.env.DEV || import.meta.env.MODE==='phone'
  ? setupPlaytest(location.search) : null
const take = createTake()
const updateServing = setupServing(cup, controls, requestDraw, reset, ball, tools, take)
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
function createShadow() {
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
  spot(153, 102, 55, .20)
  spot(128, 47, 47, .55)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(surface), transparent: true, depthWrite: false, toneMapped: false}))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.409
  return shadow
}
const shadow = createShadow()
cup.add(shadow)
setupShare({renderer, scene, camera, cup, shadow, cone, take})
