import test from 'node:test'
import assert from 'node:assert/strict'
import { CylinderGeometry, Vector3 } from 'three'
import { liveShell } from '../src/lab/live-shell.js'
import { smoothFinish } from '../src/lab/finish-edge.js'

// Intersect triangles with horizontal scanlines in orthographic view.
// On a tapered cylinder the ideal right silhouette is a straight line.
function ripple(g) {
  const p = g.attributes.position, indices = g.index.array
  const x = new Float64Array(480).fill(-Infinity)
  for (let i=0;i<g.drawRange.count;i+=3) for (let k=0;k<3;k++) {
    const a = indices[i+k], b = indices[i+(k+1)%3]
    const lo = p.getY(a), hi = p.getY(b)
    for (let j=Math.max(0,Math.ceil((lo-.8)/.005));j<x.length && .8+j*.005<hi;j++) {
      const t = (.8+j*.005-lo)/(hi-lo)
      x[j] = Math.max(x[j],p.getX(a)+t*(p.getX(b)-p.getX(a)))
    }
  }
  let error = 0
  for (let j=18;j<x.length-18;j++) error += (x[j]-(x[j-18]+x[j+18])/2)**2
  return Math.sqrt(error/(x.length-36))
}

test('N16.10 reduces silhouette ripple without accumulating changes or moving the wafer contact',()=>{
  const tube = new CylinderGeometry(.7,1.033333,4,128,1)
  tube.setDrawRange(0,tube.index.count)
  tube.translate(0,1.5,0)
  const shell = liveShell({cell:.09,samples:3})
  assert.ok(shell.update(tube,new Vector3()))
  const g = shell.geometry, p = g.attributes.position, n = g.attributes.normal
  const vertices = p.updateRanges[0].count/3
  const point = new Vector3(), delta = new Vector3()
  const before = ripple(g)
  const raw = p.array.slice(), normals = n.array.slice()
  const select = smoothFinish(g)
  select(true)
  assert.ok(ripple(g)<before*.6)
  for (let i=0;i<vertices;i++) {
    point.fromArray(raw,i*3)
    delta.fromBufferAttribute(p,i).sub(point)
    assert.ok(delta.length()<=.035001)
    if (point.y<=0) assert.equal(delta.length(),0)
  }
  const first = p.array.slice()
  select(false)
  assert.deepEqual(p.array,raw)
  assert.deepEqual(n.array,normals)
  select(true)
  assert.deepEqual(p.array,first)
  g.dispose()
  tube.dispose()
})
