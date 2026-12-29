import test from 'node:test'
import assert from 'node:assert/strict'
import { track, integrate, rotationFlow, fixedView } from '../src/lab/optical-flow.js'

const w=120,h=160
const texture=Uint8Array.from({length:w*h},(_,i)=>Math.floor(Math.sin(i*i+12)*120+128))
const shift=(x,y)=>texture.map((_,i)=>texture[i-x-y*w])
test('image shifts preserve corners and reverse to phone motion, without inventing gyro input',()=>{
  for (const [x,y] of [[0,0],[5,0],[0,-6],[-3,4]]) {
    const result=track(texture,shift(x,y),w,h)
    assert.ok(Math.hypot(result.raw[0]+x,result.raw[1]+y)<.01)
    assert.equal(result.corrected,null)
  }
  assert.equal(track(new Uint8Array(w*h),texture,w,h),null)
})
test('integrate portrait rates over frame bounds and reject missing samples',()=>{
  const rates=[10,20,30,40].map(time=>({time,alpha:0,beta:0,gamma:45}))
  const angle=integrate(rates,5,35)
  assert.ok(Math.abs(angle.gamma-1.35*Math.PI/180)<1e-9)
  assert.equal(integrate(rates,5,75),null)
  assert.equal(integrate([{...rates[0],beta:null}],0,10),null)
  const result=track(texture,shift(3,0),w,h,angle)
  assert.ok(Math.hypot(...result.corrected)<.6)
  assert.deepEqual(rotationFlow(10,0,100,{alpha:.1,beta:.02,gamma:0}),[0,3])
})

test('find sparse low-contrast details between fixed sample positions',()=>{
  const a=Uint8Array.from({length:w*h},(_,i)=>{
    const x=i%w, y=Math.floor(i/w)
    return 140+(x%16>=5 && x%16<=9 && y%16>=5 && y%16<=9 ? texture[i]>>4 : 0)
  })
  const stats={}
  const result=track(a,a.map((_,i)=>a[i-2]??140),w,h,null,stats)
  assert.ok(result && result.count>=5)
  assert.ok(Math.hypot(result.raw[0]+2,result.raw[1])<.1)
  assert.ok(stats.features>=result.count)
})

test('preview shows image motion opposite to phone motion and marks only used matches',()=>{
  const stats={}
  const result=track(texture,shift(-3,2),w,h,null,stats)
  const used=stats.vectors.filter(p=>p.used)
  assert.equal(stats.vectors.length,stats.features)
  assert.equal(used.length,result.count)
  assert.ok(used.every(p=>p.dx===-3 && p.dy===2))
  assert.deepEqual(result.raw,[3,-2])
  assert.equal(track(texture,new Uint8Array(w*h),w,h,null,stats),null)
  assert.ok(stats.vectors.length && stats.vectors.every(p=>!p.used))
})

test('fixed view follows repeated subpixel circles without accumulating displacement',()=>{
  function frame(t) {
    return Uint8Array.from({length:w*h},(_,i)=>{
      const x=i%w+5*Math.sin(t), y=Math.floor(i/w)+5*Math.cos(t)
      return 130+40*Math.sin(.45*x+.3*y)+30*Math.cos(.33*y-.5*x)+25*Math.sin(.6*y-.2*x)
    })
  }
  const locate=fixedView(frame(0),w,h)
  for (let i=1;i<=72;i++) {
    const t=i*Math.PI/18
    const [x,y]=locate(frame(t))
    assert.ok(Math.hypot(x-5*Math.sin(t),y-5*(Math.cos(t)-1))<.1)
  }
  assert.equal(locate(new Uint8Array(w*h)),null)
  assert.equal(Math.hypot(...locate(frame(0))),0)
})
