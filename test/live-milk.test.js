import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, ShaderLib, Vector3 } from 'three'
import { createCone } from '../src/cone.js'
import { studioLights } from '../src/lighting.js'
import { createPhysicalCream } from '../src/physical-cream.js'
import { liveMilk, milkLook } from '../src/lab/live-milk.js'
import { softCream } from '../src/lab/cream-finish.js'
import { enableModelShadow } from '../src/lab/model-shadow.js'

test('N16.9 raw and fused cream share the milk finish, spill mask and shadow pass',()=>{
  let mode = 'C'
  const cream = createPhysicalCream('adaptive',{look:()=>milkLook(true,()=>mode)})
  const [base,fused] = cream.mesh.children
  for (const part of [base,fused]) {
    assert.ok(part.receiveShadow && part.castShadow)
    assert.equal(part.material,cream.material)
    assert.equal(part.customDepthMaterial,base.customDepthMaterial)
  }
  const compile = (material,source)=>{
    const shader = {...source,uniforms:{}}
    material.onBeforeCompile(shader)
    return shader
  }
  const shader = compile(cream.material,ShaderLib.standard)
  const depth = compile(fused.customDepthMaterial,ShaderLib.depth)
  assert.match(shader.fragmentShader,/float wrap =/)
  assert.doesNotMatch(shader.fragmentShader,/float gloss =|mix\(diffuse, diffuseColor/)
  assert.match(shader.fragmentShader,/gl_FragColor.a \*= vPourAlpha/)
  assert.match(depth.fragmentShader,/vPourAlpha < .5/)
  assert.equal(shader.uniforms.spill.value,depth.uniforms.spill.value)
  const key = cream.material.customProgramCacheKey()
  mode = 'A'
  assert.notEqual(cream.material.customProgramCacheKey(),key)
  assert.doesNotMatch(compile(cream.material,ShaderLib.standard).fragmentShader,/float wrap =/)
  let disposed = false
  fused.customDepthMaterial.addEventListener('dispose',()=>{disposed = true})
  cream.dispose()
  assert.ok(disposed)
})

test('N16.9 shadow coverage grows for tall cones without changing the light direction',()=>{
  const scene = new Scene(), renderer = {shadowMap:{}}, cone = createCone()
  studioLights(scene)
  const key = scene.getObjectByProperty('isDirectionalLight',true)
  const direction = key.position.clone().normalize()
  const fit = enableModelShadow(renderer,scene,cone)
  assert.ok(renderer.shadowMap.enabled && key.castShadow)
  cone.traverse(part=>{if (part.isMesh) assert.ok(part.castShadow && part.receiveShadow)})
  for (const height of [2,5,15,2]) {
    fit(height)
    scene.updateMatrixWorld()
    key.shadow.updateMatrices(key)
    assert.ok(key.position.clone().normalize().distanceTo(direction)<1e-8)
    for (const y of [-1.41,height]) {
      const p = new Vector3(0,y,0).project(key.shadow.camera)
      assert.ok(p.toArray().every(x=>Math.abs(x)<1))
    }
  }
  assert.equal(key.shadow.camera.top,4.5)
})

test('N16.16 D uses the static highlights on live and replay surfaces without a strip light',()=>{
  const reference = softCream('D')
  const look = ()=>milkLook(true,()=>'D')
  for (const deferFusion of [false,true]) {
    const cream = createPhysicalCream('adaptive',{look,deferFusion})
    const shader = {...ShaderLib.standard,uniforms:{}}
    cream.material.onBeforeCompile(shader)
    assert.equal(cream.material.roughness,reference.roughness)
    assert.ok(cream.material.color.equals(reference.color))
    assert.match(shader.fragmentShader,/float creamGold/)
    assert.match(shader.fragmentShader,/reflectedLight.directSpecular \* 8\.0/)
    assert.doesNotMatch(shader.fragmentShader,/float gloss =|mix\(diffuse, diffuseColor/)
    assert.match(shader.fragmentShader,/gl_FragColor.a \*= vPourAlpha/)
    assert.ok(cream.mesh.children.every(part=>part.material===cream.material))
    cream.dispose()
  }
})

test('N16.16 live serving and movie clone pair gloss D with the golden wafer',()=>{
  const lights = new Scene()
  studioLights(lights)
  const cone = createCone({joinSeam:true})
  const names = ['grip','foot','collar','lip']
  const original = names.map(name=>cone.getObjectByName(name).geometry)
  const serving = liveMilk({cone,lights,renderer:{shadowMap:{}},shadow:{}},null,true)
  assert.equal(serving.look().finishKey(),'D')
  const movie = cone.clone()
  const material = cone.getObjectByName('grip').material
  assert.equal(material.customProgramCacheKey(),'wafer-crust-D')
  for (const [i,name] of names.entries()) {
    const part = cone.getObjectByName(name)
    assert.notEqual(part.geometry,original[i])
    assert.ok(part.geometry.attributes.waferEdge && part.geometry.attributes.uv1)
    assert.ok(part.receiveShadow && part.castShadow)
    assert.equal(part.material,material)
    assert.equal(movie.getObjectByName(name).geometry,part.geometry)
    assert.equal(movie.getObjectByName(name).material,material)
  }
})

test('player view smooths the settled result once per serving without experiment controls',()=>{
  const lights = new Scene(), shadow = {visible:true}
  studioLights(lights)
  const milk = liveMilk({cone:createCone({joinSeam:true,thickInterior:true}),lights,
    renderer:{shadowMap:{}},shadow},null,true)
  assert.equal(shadow.visible,false)
  const cream = createPhysicalCream('fixed10-pack',{look:milk.look,deferFusion:true})
  for (let i=0;i<180;i++) cream.step({x:0,y:0},1/60,true,{sourceX:0,roll:0,top:5.2,visibility:1})
  cream.pause()
  for (let i=0;i<240 && cream.moving;i++) cream.settle(1/60,0)
  cream.fuse()
  const position = cream.settledSurface.attributes.position
  const before = position.version
  milk.update(cream,0,false,false)
  assert.equal(position.version,before)
  milk.update(cream,16,false,true)
  assert.equal(position.version,before+1)
  milk.update(cream,32,false,true)
  assert.equal(position.version,before+1)
  milk.update(null)
  cream.dispose()
})
