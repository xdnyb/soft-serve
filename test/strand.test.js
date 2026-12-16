import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2 } from 'three'
import { createStrand } from '../src/strand.js'
import { createCream, supportHeight } from '../src/cream.js'

test('a partially overlapping ribbon can rest on the inner shoulder but cannot span a wide hole',()=>{
  const layer = [{x:.82,y:1.7,z:0,radius:.36,path:0}]
  assert.ok(supportHeight(layer,.3,0,.42,2)>1.7)
  assert.equal(supportHeight(layer,0,0,.42,2),supportHeight([],0,0,.42,2))
})

test('a yielding strand descends continuously, reaches the bed and stops moving once cured',()=>{
  for (const fps of [30,60,120]) {
    const s = createStrand()
    const frozen = new Map()
    const commit = node=>frozen.set(node,node.y)
    let previous = 2
    for(let i=0;i<=fps;i++){
      const p = s.add(Math.min(.9,3*i/fps),0,.36,i ? .2 : 2,1/fps)
      s.settle(commit)
      assert.ok(p.y>=.2 && p.y>=previous-3/fps)
      if (i===fps/5) assert.ok(p.y>1.5 && p.y<1.9)
      assert.ok(s.live.length<=Math.ceil(fps*.21))
      previous=p.y
    }
    assert.equal(previous,.2)
    s.settle(commit,true)
    assert.equal(s.live.length,0)
    for (const [node,y] of frozen) assert.equal(node.y,y)
  }
})

test('a wide sweep narrowing onto the inner shoulder continues to stack',()=>{
  const cream = createCream({meshInterval:1/30})
  const point = new Vector2()
  let outer
  for (let i=1;i<=165;i++) {
    const t = i/30
    const radius = .8-.6*Math.min(1,Math.max(0,(t-3.2)/.6))
    const angle = t*5.2+Math.max(t-3.2,0)*4
    point.set(radius*Math.cos(angle),radius*Math.sin(angle))
    cream.step(point,1/30,true)
    if (i===96) outer=cream.height
  }
  assert.ok(cream.height > outer+.25)
  cream.dispose()
})
