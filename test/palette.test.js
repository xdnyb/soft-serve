import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, ShaderLib } from 'three'
import { createCone } from '../src/cone.js'
import { studioLights } from '../src/lighting.js'
import { applyGoldenWafer } from '../src/lab/wafer.js'
import { milkLook } from '../src/lab/live-milk.js'
import { coneRadius } from '../src/lab/cone-contact.js'
import { palette } from '../scripts/palette/paint.js'

function compile(material) {
  const shader={...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(shader)
  return shader
}

test('the local palette keeps the same serving and restores the game lighting and materials',()=>{
  const cone=createCone({joinSeam:true,thickInterior:true})
  cone.traverse(part=>{if (part.isMesh) part.material.toneMapped=false})
  applyGoldenWafer(cone)
  const cream=new Mesh(),lights=new Group()
  studioLights(lights)
  const key=lights.getObjectByProperty('isDirectionalLight',true)
  const fill=lights.getObjectByProperty('isHemisphereLight',true)
  const light=()=>[key.color.getHex(),key.intensity,fill.color.getHex(),fill.intensity,fill.groundColor.getHex()]
  const original=light(),direction=key.position.clone()
  const parts=cone.children.filter(p=>p.isMesh)
  const meshes=[cream,...parts].map(p=>p.geometry)
  const materials=parts.map(p=>p.material)
  const paint=palette(lights,cone,cream)
  const game=milkLook(true,()=>'D')
  const reference={...ShaderLib.standard,uniforms:{}}
  game.finishShader(reference)
  const keys=new Set()
  let sunlight,wafer
  for (const mode of ['A','B','C','D','C','A']) {
    paint(mode)
    assert.deepEqual(key.position,direction)
    for (const [i,part] of [cream,...parts].entries()) assert.equal(part.geometry,meshes[i])
    const shader=compile(cream.material)
    keys.add(cream.material.customProgramCacheKey())
    assert.equal(cream.material.roughness,game.roughness)
    assert.equal(cream.material.color.getHex(),game.color)
    if (mode==='A') {
      assert.deepEqual(light(),original)
      assert.equal(shader.fragmentShader,reference.fragmentShader)
      assert.equal(shader.vertexShader,reference.vertexShader)
      parts.forEach((p,i)=>assert.equal(p.material,materials[i]))
    } else {
      assert.notDeepEqual(light(),original)
      assert.equal(shader.uniforms.rimRadius.value,coneRadius)
      assert.match(shader.fragmentShader,/facingRim/)
      if (mode==='C') {
        sunlight=light()
        wafer=parts.map(p=>p.material)
        assert.doesNotMatch(shader.fragmentShader,/coolFold/)
      }
      if (mode==='D') {
        assert.deepEqual(light(),sunlight)
        parts.forEach((part,i)=>assert.equal(part.material,wafer[i]))
        assert.match(shader.fragmentShader,/coolFold/)
      }
      parts.forEach((p,i)=>{
        assert.equal(p.material.toneMapped,cream.material.toneMapped)
        assert.equal(p.material.map,materials[i].map)
        assert.equal(materials[i].toneMapped,false)
      })
      const crust=compile(cone.getObjectByName('grip').material)
      assert.match(crust.fragmentShader,/float roast/)
      assert.match(crust.vertexShader,/waferEdge/)
    }
  }
  assert.equal(keys.size,4)
})
