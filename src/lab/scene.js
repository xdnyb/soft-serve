import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { plateRadius, plateThickness } from './rod.js'
import { creamSurface } from './surface.js'
import { liveShell } from './live-shell.js'
import { createCone, innerProfile, outerProfile } from '../cone.js'
import { coneScale, lipY } from './cone-contact.js'

function lathe(group,profile,material) {
  const shape = new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),96)
  const mesh = new T.Mesh(shape,material)
  group.add(mesh)
  return mesh
}

// Studio strip reflections on the polished steel.
function makeNozzle() {
  const group = new T.Group()
  const steel = new T.MeshMatcapMaterial()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createLinearGradient(0,0,256,12)
  const stops = ['#5f646b','#cdd2d6','#ffffff','#d5d8dc','#9fa4ac','#777e86',
    '#e3e6eb','#ffffff','#f2f3f4','#959ca3','#494e55','#b2b7bc','#ffffff']
  stops.forEach((c,i)=>gradient.addColorStop(i/(stops.length-1),c))
  ctx.fillStyle = gradient
  ctx.fillRect(0,0,256,256)
  const shade = ctx.createLinearGradient(0,0,0,256)
  shade.addColorStop(0,'#ffffffc0')
  shade.addColorStop(.51,'#ffffff00')
  shade.addColorStop(.8,'#121e3390')
  shade.addColorStop(1,'#121e33d0')
  ctx.fillStyle = shade
  ctx.fillRect(0,0,256,256)
  steel.matcap = new T.CanvasTexture(canvas)
  steel.matcap.colorSpace = T.SRGBColorSpace
  const gasket = new T.MeshStandardMaterial({color:0x373941})
  lathe(group,[[.82,0],[.86,.035],[.86,.26],[1.14,1.05],[1.14,1.16],[1.22,1.2],
    [1.22,1.4],[1.18,1.44]],steel)
  lathe(group,[[1.15,1.41],[1.15,1.53]],gasket)
  lathe(group,[[1.17,1.52],[1.35,1.55],[1.4,1.61],[1.4,1.97],[1.36,2],[1.32,2],[1.32,16]],steel)
  return group
}

function makePlate() {
  const group = new T.Group()
  const r = plateRadius
  const china = new T.MeshStandardMaterial({color:0xe6eaf1,roughness:.36})
  const plate = lathe(group,[[0,-plateThickness],[r-.24,-plateThickness],[r-.07,-.35],[r,-.19],[r,-.09],[r-.04,-.03],
    [r-.17,0],[0,0]],china)
  plate.receiveShadow = true
  for (const radius of [1.65,3.22,r-.34]) {
    const line = new T.Mesh(new T.TorusGeometry(radius,.014,6,128),
      new T.MeshBasicMaterial({color:0xbec5d1}))
    line.rotation.x = Math.PI/2
    group.add(line)
  }
  for (let i=0;i<24;i++) {
    const angle = i*Math.PI/12
    const mark = new T.Mesh(new T.BoxGeometry(.036,.012,i%6 ? .14 : .32),
      new T.MeshBasicMaterial({color:i%6 ? 0xb4bdc8 : 0x2683df}))
    mark.position.set(Math.sin(angle)*3.95,0,Math.cos(angle)*3.95)
    mark.rotation.y = angle
    group.add(mark)
  }
  // Draw the shadow into the clear background first. Otherwise the
  // transparent receiver draws a seam across cream falling through it.
  const floor = new T.Mesh(new T.CircleGeometry(r*1.6,96),
    new T.ShadowMaterial({opacity:.11,transparent:false,depthWrite:false}))
  floor.renderOrder = -1
  floor.rotation.x = -Math.PI/2
  floor.position.y = -.5
  floor.receiveShadow = true
  plate.castShadow = true
  group.add(floor)
  return group
}

// Close the exposed wafer walls at the cut plane, including the base.
function waferSection() {
  const side = [...outerProfile,...innerProfile.slice(0,-1)]
  const outline = new T.Shape(side.map(([x,y])=>new T.Vector2(x,y)))
  for (const [x,y] of side.reverse()) outline.lineTo(-x,y)
  const face = new T.Mesh(new T.ShapeGeometry(outline),new T.MeshStandardMaterial({color:0xffd590}))
  face.visible = false
  return face
}

export function createScene(canvas) {
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.localClippingEnabled = true
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-6,6,6,-6,.1,80)
  camera.position.set(0,14,30)
  camera.lookAt(0,3.8,0)
  const light = new T.DirectionalLight(0xfffaf5,2.05)
  light.position.set(-6,13,6)
  light.castShadow = true
  light.shadow.mapSize.set(1024,1024)
  Object.assign(light.shadow.camera,{left:-10,right:10,top:12,bottom:-10,near:.1,far:40})
  light.shadow.normalBias = .045
  light.shadow.bias = -.0005
  light.shadow.radius = 2
  const rim = new T.DirectionalLight(0xffffff,1.5)
  rim.position.set(4,4,-6)
  const plate = makePlate(), nozzle = makeNozzle(), cream = creamSurface()
  const cone = createCone()
  cone.scale.setScalar(coneScale)
  const cut = new T.Plane(new T.Vector3(0,0,-1),0)
  const section = [cut]
  const wafer = [...cone.children]
  const face = waferSection()
  cone.add(face)
  for (const part of wafer) {
    part.castShadow = part.receiveShadow = true
    part.material.clipShadows = true
  }
  cone.visible = false
  scene.add(cone)
  const coneCamera = camera.clone()
  coneCamera.position.set(0,13,26)
  coneCamera.lookAt(0,0,0)
  const shell = liveShell()
  const fused = new T.Mesh(shell.geometry,cream.mesh.material)
  fused.visible = fused.frustumCulled = false
  fused.castShadow = fused.receiveShadow = true
  scene.add(fused)
  scene.add(plate,nozzle,cream.mesh,light,rim,new T.HemisphereLight(0xfffcfa,0xffeadc,1.55))
  const view = camera.clone()
  let controls, sampleMesh
  function renderSample() {
    renderer.render(scene,view)
  }
  function resetView(target) {
    if (target) controls.target.copy(target)
    view.position.set(4,9,30).add(controls.target)
    view.zoom = 1
    view.updateProjectionMatrix()
    controls.update()
    renderSample()
  }
  function preview(sample,geometry) {
    if (!sampleMesh) {
      sampleMesh = new T.Mesh(geometry,cream.mesh.material)
      sampleMesh.receiveShadow = sampleMesh.castShadow = true
      scene.add(sampleMesh)
      cone.visible = false
      plate.visible = true
      nozzle.visible = cream.mesh.visible = fused.visible = false
      controls = new OrbitControls(view,canvas)
      controls.enablePan = false
      controls.minZoom = .75
      controls.maxZoom = 3.5
      controls.maxPolarAngle = Math.PI*.52
      controls.addEventListener('change',renderSample)
    }
    sampleMesh.geometry = geometry
    plate.position.copy(sample.plate)
    if (!controls.target.equals(sample.target)) resetView(sample.target)
    else renderSample()
  }
  function stopPreview() {
    if (!sampleMesh) return
    scene.remove(sampleMesh)
    controls.dispose()
    controls = sampleMesh = null
    nozzle.visible = true
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setDrawingBufferSize(w,h,Math.min(2,devicePixelRatio))
    const scale = Math.min(w/12,h/13)
    camera.right = -(camera.left = -w/scale/2)
    camera.top = -(camera.bottom = -h/scale/2)
    camera.updateProjectionMatrix()
    const coneZoom = Math.min(w/11.5,h/15.2)
    coneCamera.right = -(coneCamera.left = -w/coneZoom/2)
    coneCamera.top = -(coneCamera.bottom = -h/coneZoom/2)
    coneCamera.updateProjectionMatrix()
    const scaleView = Math.min(w/6.9,Math.max(h-100,h*.67)/6.2)
    view.right = -(view.left = -w/scaleView/2)
    view.top = -(view.bottom = -h/scaleView/2)
    view.updateProjectionMatrix()
    if (sampleMesh) renderSample()
  }
  function draw(model,fuse,cutaway) {
    const useCone = model.container==='cone'
    cone.visible = useCone
    plate.visible = !useCone
    if (useCone) {
      cone.position.copy(model.plate)
      cone.position.y -= lipY*coneScale
      cut.constant = model.plate.z
      face.visible = cutaway
      for (const part of wafer) part.material.clippingPlanes = cutaway ? section : null
      // Keep a fixed magnification and leave room for the raised nozzle.
      coneCamera.position.y = 13.25+Math.max(0,model.nozzle-6)*.88
    } else plate.position.copy(model.plate)
    nozzle.position.y = model.nozzle
    cream.update(model)
    // Keep the original surface ready as a fallback on very large spills.
    fused.visible = fuse && cream.mesh.visible && shell.update(cream.mesh.geometry,model.plate,useCone)
    if (fused.visible) cream.mesh.visible = false
    renderer.render(scene,useCone ? coneCamera : camera)
    return fuse && cream.mesh.visible
  }
  return {draw,resize,preview,stopPreview,resetView,
    get scale() {return canvas.clientWidth/(2*(cone.visible ? coneCamera : camera).right)}}
}
