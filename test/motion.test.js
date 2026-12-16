import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { applyWindowView, orientation, windowView, createWindowTracker } from '../src/motion.js'

const upright = orientation({alpha: 359, beta: 90, gamma: 0})
const reference = upright.clone().invert()
const front = windowView(reference, upright)

test('small changes across north keep the view steady', () => {
  for (let i = 0; i < 100; i++) {
    const sample = orientation({alpha: (359 + 3*Math.sin(i)) % 360, beta: 90 + 3*Math.cos(i), gamma: 0})
    const view = windowView(reference, sample)
    assert.equal(view.x, front.x)
    assert.ok(Math.abs(view.y) < 1e-8)
  }
})

test('screen roll does not tilt the cone, even when viewed from above', () => {
  const tilted = orientation({alpha: 359, beta: 45, gamma: 0})
  const roll = new Quaternion().setFromAxisAngle(new Vector3(0,0,1), .4)
  const view = windowView(reference, tilted.multiply(roll))
  assert.ok(Math.abs(view.x - front.x + Math.PI/4) < 1e-8)
  assert.ok(Math.abs(view.y) < 1e-8)
  assert.equal(view.z, 0)
})

test('turning around the long axis changes the viewing angle and can be recalibrated', () => {
  const side = orientation({alpha: 44, beta: 90, gamma: 0})
  assert.ok(Math.abs(windowView(reference, side).y - Math.PI/4) < 1e-8)
  assert.equal(windowView(side.clone().invert(), side).x, front.x)
})

test('opposite Z turns frame a smaller cone on opposite sides without spinning', () => {
  const camera = new PerspectiveCamera(37.3, 390/844, .1, 50)
  function frame(alpha) {
    const view = windowView(reference, orientation({alpha, beta:90, gamma:0}))
    applyWindowView(camera, view)
    camera.updateMatrixWorld()
    const center = new Vector3().project(camera)
    const height = new Vector3(0,1.4,0).project(camera).y - new Vector3(0,-1.4,0).project(camera).y
    return { x: center.x, height, direction: camera.getWorldDirection(new Vector3()) }
  }
  const middle = frame(359), left = frame(314), right = frame(44)
  assert.ok(left.x < -.35 && right.x > .35)
  assert.ok(Math.abs(left.x + right.x) < 1e-6)
  assert.ok(left.height < middle.height && right.height < middle.height)
  assert.ok(left.direction.distanceTo(right.direction) < 1e-6)
  assert.deepEqual(frame(359), middle)
})

test('wrist nods are damped during circles and deliberate pitch remains available',()=>{
  const camera=new PerspectiveCamera(37,390/844,.1,50)
  const view=createWindowTracker(()=>{})
  let t=0
  function look(beta,turning) {
    view.receive({alpha:0,beta,gamma:0})
    view.update(camera,t+=16,10.75,0,true,turning)
    return camera.rotation.x
  }
  look(90,false)
  for(let i=0;i<60;i++) look(40,false)
  const base=camera.rotation.x
  for(let i=0;i<120;i++) assert.ok(Math.abs(look(40+2*Math.sin(i/12),true)-base)<.005)
  for(let i=0;i<60;i++) look(65,true)
  assert.ok(camera.rotation.x>base+.36)
})
