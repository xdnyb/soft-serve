import test from 'node:test'
import assert from 'node:assert/strict'
import { ShaderLib } from 'three'
import { defaultProfile } from '../src/lab/surface.js'
import { sampleGeometry, sampleMaterial, starProfile } from '../src/lab/appearance.js'

test('N16 deepens six valleys without changing nominal area',()=>{
  const area = path=>path.reduce((sum,[x,y],i)=>{
    const [u,v] = path[(i+1)%path.length]
    return sum+(x*v-y*u)/2
  },0)
  assert.ok(Math.abs(area(starProfile)-area(defaultProfile))<1e-8)
  for (let i=0;i<36;i+=6) {
    assert.ok(Math.hypot(...starProfile[i])>Math.hypot(...defaultProfile[i]))
    assert.ok(Math.hypot(...starProfile[i+3])<Math.hypot(...defaultProfile[i+3]))
  }
})

test('N16 both flutes fuse on the wafer, widening independently of finish',()=>{
  for (const fluted of [false,true]) {
    const sizes = [false,true].map(thick=>{
      const g = sampleGeometry(fluted,thick)
      const {position,normal,color} = g.attributes
      assert.equal(position.count,normal.count)
      assert.equal(position.count,color.count)
      assert.ok(color.array.some(v=>v<.95) && color.array.some(v=>v===1))
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(g.index.count>0 && g.index.array.every(i=>i<position.count))
      g.computeBoundingBox()
      assert.ok(g.boundingBox.min.y<0 && g.boundingBox.max.y>5)
      return g.boundingBox.max.x-g.boundingBox.min.x
    })
    assert.ok(sizes[1]>sizes[0])
  }
})

test('N16 light and grain apply independently to the installed Three shader',()=>{
  const keys = new Set()
  for (const soft of [false,true]) for (const grain of [false,true]) {
    const material = sampleMaterial(soft,grain)
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    keys.add(material.customProgramCacheKey())
    assert.equal(shader.fragmentShader.includes('milkFill'),soft)
    assert.equal(shader.fragmentShader.includes('visibleGrain'),grain)
    assert.equal(shader.vertexShader.includes('creamPoint = position'),grain)
  }
  assert.equal(keys.size,4)
})
