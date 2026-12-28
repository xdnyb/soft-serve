import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { creamSurface, defaultProfile, sides } from '../src/lab/surface.js'
import { liveShell } from '../src/lab/live-shell.js'
import { broadProfile, middleProfile, petalProfile } from '../src/lab/petal-profile.js'

test('N16.2 petals preserve area, opposite pairs and 60-degree frame continuity',()=>{
  assert.equal(petalProfile.length,sides)
  function sectionArea(path) {
    return path.reduce((area,[x,y],i)=>{
      const [u,v] = path[(i+1)%sides]
      assert.ok(x*v-y*u>0,'each wedge must wind forward')
      return area+(x*v-y*u)/2
    },0)
  }
  assert.ok(Math.abs(sectionArea(defaultProfile)-sectionArea(petalProfile))<1e-8)
  petalProfile.forEach(([x,y],i)=>{
    const [a,b] = petalProfile[(i+sides/2)%sides]
    assert.ok(Math.hypot(a+x,b+y)<1e-8)
    const [u,v] = petalProfile[(i+sides/6)%sides]
    assert.ok(Math.hypot(2*u-x+Math.sqrt(3)*y,2*v-y-Math.sqrt(3)*x)<1e-8)
  })
})

test('N16.2 the narrow and broad shoulders remain distinct after shell smoothing',()=>{
  const base = creamSurface(petalProfile)
  const nodes = Array.from({length:21},(_,i)=>({
    p:new Vector3(0,1+.2*i,0),length:i ? .2 : 0,width:1,flatten:0,draw:1
  }))
  const plate = new Vector3()
  base.update({plate,container:'cone',strands:[{nodes,radius:.72}]})
  const shell = liveShell({cell:.135,samples:2})
  assert.ok(shell.update(base.mesh.geometry,plate,true))
  const points = shell.geometry.attributes.position
  const broad = [], narrow = []
  for (let i=0;i<points.count;i++) {
    if (Math.abs(points.getY(i)-3)>.2) continue
    const x = points.getX(i), z = points.getZ(i)
    const degrees = Math.atan2(z,x)*180/Math.PI
    const angle = degrees-60*Math.round(degrees/60)
    if (Math.abs(Math.abs(angle)-10)<3) {
      const shoulder = angle<0 ? broad : narrow
      shoulder.push(Math.hypot(x,z))
    }
  }
  const mean = a=>a.reduce((sum,n)=>sum+n,0)/a.length
  assert.ok(mean(broad)>mean(narrow)+.04)
})

test('N16.3 moves area from core to shoulders while lowering the peak',()=>{
  const area = profile=>profile.reduce((sum,[x,y],i)=>{
    const [a,b] = profile[(i+1)%sides]
    return sum+(x*b-y*a)/2
  },0)
  assert.ok(Math.abs(area(broadProfile)-area(petalProfile))<1e-8)
  assert.ok(Math.abs(area(middleProfile)-area(petalProfile))<1e-8)
  const widths = profile=>profile.map(([x,y])=>Math.hypot(x,y))
  for (const measure of [Math.min,Math.max]) {
    const [b,mid,c] = [petalProfile,middleProfile,broadProfile].map(p=>measure(...widths(p)))
    assert.ok(b>mid && mid>c)
  }
  const shoulder = p=>Math.hypot(p[1][0]-p.at(-1)[0],p[1][1]-p.at(-1)[1])
  assert.ok(shoulder(broadProfile)>1.4*shoulder(petalProfile))
  assert.ok(shoulder(petalProfile)<shoulder(middleProfile))
  assert.ok(shoulder(middleProfile)<shoulder(broadProfile))
})
