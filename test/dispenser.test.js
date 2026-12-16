import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2, Vector3 } from 'three'
import { applyWindowView, createWindowTracker } from '../src/motion.js'
import { followHeight, frameDispenser, overview, servingOffset, workingDistance } from '../src/dispenser.js'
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

test('working scale stays constant and the finished view fits a tall cone',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  const contact = new Vector2()
  const sizes = []
  for(const height of [1.45,5,12.7]){
    const focus = height-1.45
    applyWindowView(camera,{x:-.35,y:0},workingDistance,focus)
    frameDispenser(camera,new Vector2(),focus,height,contact)
    camera.updateMatrixWorld()
    sizes.push(new Vector3(1,height,0).project(camera).x)
    if(height>10) assert.ok(new Vector3(0,1.4,0).project(camera).y < -1)
    const full = overview(height,camera.fov)
    applyWindowView(camera,{x:-.35,y:0},full.distance,full.centerY)
    camera.updateMatrixWorld()
    for(const y of [-1.4,height]) assert.ok(Math.abs(new Vector3(0,y,0).project(camera).y)<.8)
  }
  assert.ok(Math.max(...sizes)-Math.min(...sizes)<1e-6)
})

test('missing or pausing holds focus, while lower deposits ease down to a new level',()=>{
  let y = 0
  for(let i=0;i<180;i++) y=followHeight(y,9,16)
  assert.ok(y>7.7)
  assert.equal(followHeight(y,null,500),y)
  assert.ok(followHeight(y,2,500)>=y-.15)
  for(let i=0;i<180;i++) y=followHeight(y,2,16)
  assert.ok(y<.9)
})

test('the camera releases the source on a broad turn without changing contact coordinates',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  const contact = new Vector2(), stream = fallingStream()
  for(const point of [new Vector2(1.2,.5),new Vector2(.96,2.99),new Vector2(-.5,0)]){
    applyWindowView(camera,{x:-1.16,y:0},workingDistance,1)
    const frame = frameDispenser(camera,point,1,2.4,contact)
    assert.deepEqual(contact,point)
    const missed = point.length()>1.1
    stream.update(.05,new Vector3(point.x,-8,point.y),.35,frame,missed)
    if(point.length()>2){
      assert.equal(stream.mesh.visible,false)
      assert.equal(camera.position.x,0)
    } else {
      assert.ok(stream.mesh.visible)
      if(missed) assert.ok(camera.position.x<point.x)
    }
  }
})

test('free fall is vertical at steep pitch, with no outward displacement above the lip',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  const point = new Vector2(1.16,.41), stream = fallingStream()
  applyWindowView(camera,{x:-1.16,y:0},workingDistance,1)
  const frame = frameDispenser(camera,point,1,2.4,new Vector2())
  for(let i=0;i<70;i++) stream.update(.05,new Vector3(point.x,-8,point.y),.35,frame,true)
  const pos = stream.mesh.geometry.attributes.position
  for(let i=0;i<pos.count;i+=37){
    if(pos.getY(i)<1.55) continue
    for(const axis of ['getX','getZ']){
      const mid=(pos[axis](i)+pos[axis](i+18))/2
      assert.ok(Math.abs(mid-(axis==='getX'?point.x:point.y))<1e-6)
    }
  }
})

test('turning the hand right puts the source on the left even under braking, and vice versa',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  const point = new Vector2()
  for (const sign of [-1,1]) {
    const braking = new Vector2(-sign*1.1,0)
    for (const degrees of [43,71]) {
      servingOffset(braking,sign*degrees*Math.PI/180,point)
      assert.ok(sign*point.x>1)
      applyWindowView(camera,{x:-.4,y:0},workingDistance,0)
      const frame = frameDispenser(camera,point,0,2,new Vector2(),sign*degrees*Math.PI/180)
      if (degrees===71) assert.equal(frame.visibility,0)
      else assert.ok(frame.visibility>0)
    }
  }
})

test('a brisk sweep fades over multiple frames in either direction',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  for (const sign of [-1,1]) {
    const p = new Vector2(), braking = new Vector2(-sign*1.2,0)
    let last = 1, fading = 0
    for (let degree=21;degree<=75;degree+=3) {
      const yaw = sign*degree*Math.PI/180
      servingOffset(braking,yaw,p)
      applyWindowView(camera,{x:-.3,y:0},workingDistance,0)
      const {visibility} = frameDispenser(camera,p,0,2,new Vector2(),yaw)
      assert.ok(visibility<=last && last-visibility<.22)
      if (visibility>0 && visibility<1) fading++
      last=visibility
    }
    assert.ok(fading>=7)
    assert.equal(last,0)
  }
})

test('the source crosses the portrait edge before fading away and retraces on return',()=>{
  const camera = new PerspectiveCamera(37,390/844,.1,250)
  for(const sign of [-1,1]){
    const positions = new Map()
    for(const degree of [0,35,45,52,60,90,60,52,45,35,0]){
      const yaw = sign*degree*Math.PI/180
      const p = servingOffset(new Vector2(-sign*.9,0),yaw,new Vector2())
      applyWindowView(camera,{x:-.75,y:0},workingDistance,0)
      const frame = frameDispenser(camera,p,0,2,new Vector2(),yaw)
      camera.updateMatrixWorld()
      const x = sign*new Vector3(p.x,1,p.y).project(camera).x
      if(degree===45) assert.ok(x>.65 && frame.visibility>.99)
      if(degree===52) assert.ok(x>1 && frame.visibility>.8)
      if(degree===90) assert.equal(frame.visibility,0)
      if(positions.has(degree)) assert.deepEqual([x,frame.visibility],positions.get(degree))
      positions.set(degree,[x,frame.visibility])
    }
  }
})

test('tilted grip moves the landing, with the stream vertical in world space',()=>{
  const camera = new PerspectiveCamera(37,.46,.1,250)
  for(const roll of [-.25,.25]){
    const point = new Vector2(.1,0), contact = new Vector2()
    applyWindowView(camera,{x:-.3,y:0},workingDistance,0)
    const frame = frameDispenser(camera,point,0,2,contact,0,roll,2)
    assert.ok((contact.x-point.x)*roll>0)
    const stream = fallingStream()
    for(let i=0;i<40;i++) stream.update(.02,new Vector3(contact.x,2,0),.35,frame)
    const pos = stream.mesh.geometry.attributes.position
    for(let i=0;i<pos.count;i+=37){
      const x = (pos.getX(i)+pos.getX(i+18))/2
      const y = (pos.getY(i)+pos.getY(i+18))/2
      assert.ok(Math.abs(x*Math.cos(roll)-(y+.72)*Math.sin(roll)-point.x)<1e-5)
    }
  }
})
