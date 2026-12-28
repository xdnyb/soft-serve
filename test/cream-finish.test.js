import test from 'node:test'
import assert from 'node:assert/strict'
import { ShaderLib } from 'three'
import { creamFinish, creamTemperature, snowCream, softCream } from '../src/lab/cream-finish.js'
import { petalMaterial } from '../src/lab/petal-sample.js'

test('N16.8 preserves the reference and adds shade, wrap and gloss cumulatively',()=>{
  const keys = new Set()
  const reference = petalMaterial()
  for (const mode of ['A','B','C','D']) {
    const material = creamFinish(mode)
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    keys.add(material.customProgramCacheKey())
    assert.ok(material.color.equals(reference.color))
    assert.equal(material.vertexColors,true)
    assert.equal(material.roughness<reference.roughness,mode==='D')
    if (mode==='A') assert.equal(shader.fragmentShader,ShaderLib.standard.fragmentShader)
    assert.equal(shader.fragmentShader.includes('float shade ='),mode!=='A')
    assert.equal(shader.fragmentShader.includes('float wrap ='),mode==='C' || mode==='D')
    assert.equal(shader.fragmentShader.includes('float gloss ='),mode==='D')
  }
  assert.equal(keys.size,4)
})

test('N16.13 separates cool shadows and warm transitions on the milk reference',()=>{
  const compile = material=>{
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  const keys = new Set()
  for (const mode of 'ABCD') {
    const material = creamTemperature(mode)
    keys.add(material.customProgramCacheKey())
    const fragment = compile(material)
    if (mode==='A') assert.equal(fragment,compile(creamFinish('C')))
    assert.equal(fragment.includes('float coolShade'),'BD'.includes(mode))
    assert.equal(fragment.includes('float warmTransition'),'CD'.includes(mode))
    assert.ok(fragment.includes('float facingKey'))
  }
  assert.equal(keys.size,4)
})

test('N16.14 preserves the approved reference and isolates the snow ramp',()=>{
  function compile(material) {
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  const reference = creamTemperature('D')
  const keys = new Set()
  for (const mode of 'ABCD') {
    const material = snowCream(mode)
    keys.add(material.customProgramCacheKey())
    assert.equal(material.roughness,reference.roughness)
    const code = compile(material)
    if (mode==='A') assert.equal(code,compile(reference))
    assert.equal(code.includes('vec3 ice'),mode!=='A')
    assert.equal(code.includes('float butter'),'CD'.includes(mode))
    assert.equal(code.includes('float painted'),mode==='D')
  }
  assert.equal(keys.size,4)
})

test('N16.16 keeps the snow reference and isolates highlights from the softer colour',()=>{
  const compile = material=>{
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  assert.equal(compile(softCream('A')),compile(snowCream('C')))
  const [b,c,d] = ['B','C','D'].map(softCream)
  assert.equal(b.roughness,snowCream('C').roughness)
  assert.ok(b.roughness>c.roughness && c.roughness>d.roughness)
  const keys = new Set()
  for (const material of [b,c,d]) {
    keys.add(material.customProgramCacheKey())
    const fragment = compile(material)
    assert.ok(fragment.includes('float creamGold'))
    assert.equal(fragment.includes('outgoingLight += reflectedLight.directSpecular'),material!==b)
  }
  assert.equal(keys.size,3)
})
