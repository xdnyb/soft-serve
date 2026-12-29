import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2 } from 'three'
import { applyWindowView } from '../src/motion.js'
import { frameDispenser, workingDistance } from '../src/dispenser.js'
import { showWorkingView } from '../src/lab/working-view.js'
import { createPhysicalCream } from '../src/physical-cream.js'
import { livePetals } from '../src/lab/petal-shape.js'

test('working views retain the same follow target and leave the original camera untouched in A',()=>{
  for (const mode of ['A','B','C']) {
    const camera = new PerspectiveCamera()
    applyWindowView(camera,{x:-.43,y:0},workingDistance,2)
    frameDispenser(camera,new Vector2(.25,-.32),2,3,new Vector2())
    const original = camera.position.clone()
    showWorkingView(camera,2,mode)
    if (mode==='A') assert.deepEqual(camera.position,original)
    assert.equal(camera.rotation.x,{A:-.43,B:-75*Math.PI/180,C:-Math.PI/2}[mode])
    const target=camera.getWorldDirection(camera.position.clone()).multiplyScalar(workingDistance).add(camera.position)
    assert.ok(Math.hypot(target.x-.25,target.y-2,target.z+.32)<1e-8)
  }
})

test('same circular pour yields identical contacts, heights and finished mesh across working views',()=>{
  function pour(view) {
    const camera = new PerspectiveCamera(32,.52,.1,250)
    const cream = createPhysicalCream('fixed10',{deferFusion:true,look:livePetals})
    const path = []
    for (let i=0;i<135;i++) {
      const mode = view[i%view.length], angle=i*Math.PI/30
      const offset = new Vector2(.5*Math.cos(angle),.5*Math.sin(angle))
      const point = new Vector2()
      applyWindowView(camera,{x:-.6,y:0})
      const frame=frameDispenser(camera,offset,0,cream.height,point,0,.03)
      cream.step(point,1/30,i<120,frame,mode==='A')
      showWorkingView(camera,0,mode)
      path.push(point.x,point.y,cream.height,cream.volume)
    }
    for (let i=0;i<180 && cream.moving;i++) cream.settle(1/30,0)
    cream.fuse()
    const surface=cream.settledSurface
    assert.ok(surface?.attributes.position.count>0)
    const positions=surface.attributes.position.array.slice()
    cream.dispose()
    return {path,positions}
  }
  const reference=pour('A')
  for (const view of ['B','C','ABC']) assert.deepEqual(pour(view),reference)
})
