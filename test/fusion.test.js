import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry } from 'three'
import { comparisonSample } from '../src/lab/fusion.js'
import { commonShell } from '../src/lab/shell.js'

test('fusion shell: a shallow slope stays smooth across grid rows', () => {
  // Use a known flat face to isolate sampling ripples from the flutes.
  const base = new BoxGeometry(6,1,2).rotateZ(.15)
  base.setDrawRange(0,base.index.count)
  const shell = commonShell(base).rotateZ(-.15)
  const {position,normal} = shell.attributes
  let checked = 0
  for (let i=0;i<position.count;i++) {
    if (Math.abs(position.getX(i))>=2 || Math.abs(position.getZ(i))>=.5 || position.getY(i)<=0) continue
    assert.ok(Math.abs(position.getY(i)-.5)<.012)
    assert.ok(Math.abs(normal.getX(i))<.07)
    checked++
  }
  assert.ok(checked>100)
  shell.dispose()
  base.dispose()
})

for (const name of ['layers','swirl','edge']) {
  test('fusion '+name+': compare the same reference and keep light and shape independent', () => {
    const sample = comparisonSample(name)
    const reference = sample.geometry('original')
    const {position,normal} = reference.attributes
    const before = position.array.slice()
    const light = sample.geometry('light').attributes
    const shape = sample.geometry('shape').attributes
    const both = sample.geometry('both').attributes
    assert.deepEqual(light.position.array,before)
    assert.notDeepEqual(light.normal.array,normal.array)
    assert.notDeepEqual(shape.position.array,before)
    assert.deepEqual(both.position.array,shape.position.array)
    assert.notDeepEqual(both.normal.array,shape.normal.array)
    const biased = sample.geometry('both',true)
    assert.notDeepEqual(biased.attributes.position.array,both.position.array)
    assert.equal(sample.geometry('light',true),sample.geometry('light'))
    assert.equal(sample.geometry('both',true),biased)
    assert.deepEqual(position.array,before)
    // The exposed ends, including the drawn tip, are outside the patch.
    const last = reference.drawRange.count/6-1
    for (const i of [0,last]) {
      assert.deepEqual(biased.attributes.position.array.slice(i*3,i*3+3),before.slice(i*3,i*3+3))
    }
    for (const attr of [light,shape,both,biased.attributes]) {
      assert.ok(attr.position.array.every(Number.isFinite))
      assert.ok(attr.normal.array.every(Number.isFinite))
    }
    sample.dispose()
  })

  test('fusion '+name+': shell covers the sample, stays bounded and is cached', () => {
    const sample = comparisonSample(name)
    const base = sample.geometry('original')
    const shell = sample.geometry('shell')
    assert.equal(shell,sample.geometry('shell'))
    assert.ok(shell.attributes.position.count>0)
    assert.equal(shell.attributes.position.count%3,0)
    assert.ok(shell.attributes.normal.array.every(Number.isFinite))
    shell.computeBoundingBox()
    base.computeBoundingBox()
    for (const end of ['min','max']) {
      assert.ok(shell.boundingBox[end].distanceTo(base.boundingBox[end])<.2)
    }
    let freed = false
    shell.addEventListener('dispose',()=>freed=true)
    sample.dispose()
    assert.ok(freed)
  })
}
