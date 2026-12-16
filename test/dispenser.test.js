import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2, Vector3 } from 'three'
import { applyWindowView, createWindowTracker } from '../src/motion.js'
import { frameDispenser, servingOffset } from '../src/dispenser.js'
import { fallingStream } from '../src/stream.js'

test('stream enters at top center as the cone moves, tilts and fills', () => {
  const stream = fallingStream()
  const {position} = stream.mesh.geometry.attributes
  const contact = new Vector2()
  for (const aspect of [.42,.6,1.6])
  for (const height of [1.45,4,8])
  for (const x of [-1.49,-1,-.43,0,.8,1.49])
  for (const y of [-.75,0,.75]) {
    const half = Math.max(.29,.156/aspect)
    const camera = new PerspectiveCamera(2*Math.atan(half)*180/Math.PI,aspect,.1,50)
    const center = (height-1.45)/2
    const distance = Math.max(10.75,(height+2)/(1.21*half))
    applyWindowView(camera,{x,y},distance,center)
    const point = new Vector2(.48,-.35)
    const frame = frameDispenser(camera,point,center,height,contact)
    camera.updateMatrixWorld()
    assert.equal(contact.x,camera.position.x)
    assert.equal(contact.y,point.y)
    stream.update(.05,new Vector3(contact.x,height,contact.y),.205,frame)
    const ring = new Vector3()
    for(let i=0;i<36;i++) {
      const v = new Vector3().fromBufferAttribute(position,i)
      ring.add(v)
      assert.ok(v.project(camera).y>1,JSON.stringify({aspect,height,x,y,top:v.y}))
    }
    assert.ok(Math.abs(ring.divideScalar(36).project(camera).x)<1e-6)
  }
})

test('turning sideways misses even during braking, and recalibration restores the center', () => {
  const camera = new PerspectiveCamera(37,390/844,.1,50)
  const view = createWindowTracker(()=>{})
  let time = 0
  const point = new Vector2(), offset = new Vector2(), contact = new Vector2()
  function turn(alpha) {
    view.receive({alpha,beta:90,gamma:0})
    for(let i=0;i<40;i++) view.update(camera,time+=20,10.75,0,true)
    servingOffset(point,view.yaw,offset)
    frameDispenser(camera,offset,0,0,contact)
    return contact.length()
  }
  assert.equal(turn(0),0)
  point.set(.5,.2)
  turn(6)
  assert.ok(contact.distanceTo(point)<1e-6)
  for(const angle of [90,-90,60,-60,180]) {
    point.set(Math.sign(angle)*1.64,0)
    assert.ok(turn(angle)>1.4)
  }
  view.calibrate()
  point.set(0,0)
  assert.ok(turn(180)<1e-6)
})
