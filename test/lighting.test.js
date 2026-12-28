import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three'
import { createCone } from '../src/cone.js'
import { sceneLights, studioLights } from '../src/lighting.js'
import { growthCamera } from '../src/growth.js'

function directions(scene,camera) {
  scene.updateMatrixWorld()
  camera.updateMatrixWorld()
  const result = []
  scene.traverse(light=>{
    if (!light.isLight) return
    const d = light.getWorldPosition(new Vector3())
    if (light.target) d.sub(light.target.getWorldPosition(new Vector3()))
    result.push(d.transformDirection(camera.matrixWorldInverse))
  })
  return result
}

test('studio light stays upper left for inspection, PNG and a full movie turn',()=>{
  const scene = new Scene(), aim = studioLights(scene)
  const camera = new PerspectiveCamera(), photo = new OrthographicCamera()
  const movie = new Scene(), aimMovie = studioLights(movie)
  const film = new OrthographicCamera(), frame = growthCamera(film,720/1100)
  const start = directions(scene,camera)
  assert.equal(start.length,2)
  assert.ok(start.every(d=>d.x<0 && d.y>0))
  function check(scene,view,update) {
    const pose = view.quaternion.clone()
    update(view)
    assert.ok(view.quaternion.equals(pose))
    const lights = directions(scene,view)
    assert.equal(lights.length,start.length)
    lights.forEach((d,i)=>assert.ok(d.distanceTo(start[i])<1e-6))
  }
  for (let i=0;i<=36;i++) {
    camera.rotation.set(.65*Math.sin(i*.3),i*Math.PI/18,0,'YXZ')
    check(scene,camera,aim)
    photo.quaternion.copy(camera.quaternion)
    check(scene,photo,aim)
    frame(5,i/36)
    check(movie,film,aimMovie)
  }
})

test('the same wafer facet leaves the light as the serving turns',()=>{
  const scene = new Scene(), aim = studioLights(scene)
  const camera = new PerspectiveCamera()
  const key = scene.getObjectByProperty('isDirectionalLight',true)
  function exposure(yaw) {
    camera.rotation.y = yaw
    aim(camera)
    return key.getWorldPosition(new Vector3()).normalize().z
  }
  assert.ok(exposure(0)>.5 && exposure(Math.PI)<0)
  const reference = new Scene()
  sceneLights(reference)
  assert.equal(reference.children.filter(l=>l.isDirectionalLight).length,2)
})

test('both sides of every waffle seam share a normal without changing relief or colour',()=>{
  const before = createCone().children[0].geometry
  const after = createCone({joinSeam:true}).children[0].geometry
  const {normal,position,color} = after.attributes
  assert.deepEqual(position.array,before.attributes.position.array)
  assert.deepEqual(color.array,before.attributes.color.array)
  const width = after.parameters.widthSegments
  for(let i=0;i<position.count;i+=width+1) {
    const a = new Vector3().fromBufferAttribute(normal,i)
    const b = new Vector3().fromBufferAttribute(normal,i+width)
    assert.ok(a.equals(b) && Math.abs(a.length()-1)<1e-6)
  }
})
