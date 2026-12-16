import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2, Vector3 } from 'three'
import { orientation } from '../src/motion.js'
import { advanceGesture, createGestureTracker, createOrbitFilter } from '../src/gesture.js'

function simulated(raw=false) {
  const track=createGestureTracker()
  let frame=0
  function step(x=0,z=0,beta=90,alpha=0) {
    const pose=orientation({alpha,beta,gamma:0})
    const a=new Vector3(x,-z,raw ? -9.81 : 0).applyQuaternion(pose.clone().invert())
    return track(raw ? {accelerationIncludingGravity:a} : {acceleration:a},frame++*1000/60,pose)
  }
  for(let i=0;i<60;i++) step()
  return step
}

test('braking does not reverse a short translation, rest holds it, return undoes it',()=>{
  const step=simulated()
  let previous=0
  for(let i=0;i<90;i++){
    const x=step(i<12 ? .5 : i<24 ? -.5 : 0).x
    assert.ok(x<=previous+.001)
    previous=x
  }
  assert.ok(previous<-.45 && previous>-.7)
  for(let i=0;i<90;i++) step(i<12 ? -.5 : i<24 ? .5 : 0)
  assert.ok(step().length()<.03)
})

test('pitch with gravity fallback and wrist impulses leaves the landing site steady',()=>{
  const step=simulated(true)
  for(let i=0;i<120;i++) assert.ok(step(.25,.5,90-Math.min(i+1,120-i)).length()<.05)
})

test('small circles keep direction at two speeds and large moves miss',()=>{
  for(const w of [Math.PI,-4.2]){
    const step=simulated()
    let last, angle=0
    for(let i=0;i<240;i++){
      const a=.02*w*w
      const p=step(a*Math.cos(w*i/60),a*Math.sin(w*i/60))
      if(i<120) continue
      assert.ok(p.length()>.45 && p.length()<.8)
      if(last) angle+=Math.atan2(last.cross(p),last.dot(p))
      last=p.clone()
    }
    assert.ok(Math.abs(angle-2*w)<.2)
  }
  const step=simulated()
  for(let i=0;i<60;i++) step(i<12 ? 2 : i<24 ? -2 : 0)
  assert.ok(step().length()>1.1)
})

test('serving follows a 4 rad/s circle with limited frame travel and under 90 ms lag',()=>{
  const track=createGestureTracker({frameFiltered:true}), pose=orientation({alpha:0,beta:90,gamma:0}), p=new Vector2()
  const follow=createOrbitFilter()
  let peak=0,lag=0
  for(let i=0;i<300;i++){
   const a=(i-60)*4/60, m=i<60?0:.32
   const target=track({acceleration:{x:m*Math.cos(a),y:0,z:m*Math.sin(a)}},i*1000/60,pose)
   if(!target) continue
   const last=p.clone()
   advanceGesture(p,follow(target,1000/60,track.mode==='画圈'),1000/60,20)
   peak=Math.max(peak,p.distanceTo(last))
   if(i>=180) lag+=Math.atan2(Math.sin(a-p.angle()),Math.cos(a-p.angle()))/4*1000/120
  }
  assert.ok(peak<=.10001)
  assert.ok(lag>0 && lag<90)
  assert.ok(p.length()>.5)
})

test('resting residual bias cannot integrate into a downward drift',()=>{
  for(const raw of [true,false]){
    const step=simulated(raw)
    for(let i=0;i<360;i++){
      const p=step(.008*Math.sin(i),raw ? -.2 : -.105)
      assert.ok(p.length()<.005)
    }
    for(let i=0;i<15;i++) step(.65,raw ? -.2 : -.105)
    assert.ok(Math.abs(step(.65,0).x)>.15)
  }
})

test('calibration waits for a stable grip after picking up the phone',()=>{
  const track=createGestureTracker({frameFiltered:true})
  const step=(t,beta,x=0)=>track({acceleration:{x,y:0,z:0}},t,orientation({alpha:0,beta,gamma:0}))
  for(let t=0;t<1200;t+=20) assert.equal(step(t,80-t/30,.25),null)
  for(let t=1200;t<1600;t+=20) assert.equal(step(t,40),null)
  for(let t=1600;t<2000;t+=20) step(t,40)
  assert.equal(track.mode,'静止')
  assert.ok(step(2000,40).length()<.01)
})

test('uneven loops retain direction across brief hesitations and release on stopping',()=>{
  for(const direction of [-1,1]){
    const step=simulated()
    let prev, angle=0
    for(let i=0;i<360;i++){
      const t=i/60
      const phase=direction*(4*t+.22*Math.sin(5*t))
      const a=i%90<6 ? .015 : .4+.16*Math.sin(7*t)
      const p=step(a*Math.cos(phase),a*Math.sin(phase))
      if(i<60) continue
      assert.ok(p.length()<1.034)
      if(prev) angle+=Math.atan2(prev.cross(p),prev.dot(p))
      prev=p.clone()
    }
    assert.ok(Math.abs(angle-20*direction)<1)
    for(let i=0;i<40;i++) step()
    const stopped=step().clone()
    for(let i=0;i<60;i++) assert.ok(step().distanceTo(stopped)<.01)
  }
})

test('orbit rejects a short backwards spike but permits reversal and stops on release',()=>{
  const follow=createOrbitFilter()
  const point=a=>new Vector2(.6*Math.cos(a),.6*Math.sin(a))
  let prev, reverse=0
  for(let i=0;i<180;i++){
    const a=(i<=90?i:180-i)*.06
    const p=follow(point(i===68 ? a-1.5 : a),1000/60,true)
    if(i===68) assert.ok(prev.cross(p)>0)
    if(i>120) reverse+=Math.atan2(prev.cross(p),prev.dot(p))
    prev=p.clone()
  }
  assert.ok(reverse < -3)
  assert.deepEqual(follow(point(0),16,false),point(0))
  assert.ok(follow(point(1),16,true).distanceTo(point(1))<1e-6)
})

test('a gentle launch into the first arc neither overshoots the lip nor snaps on recognition',()=>{
  const track=createGestureTracker({frameFiltered:true})
  const pose=orientation({alpha:0,beta:90,gamma:0})
  let previous=new Vector2(), recognized=false
  for(let i=-60;i<60;i++){
    const angle=Math.max(0,i-20)*4/60
    const strength=i<0 ? 0 : .36
    const acceleration={x:strength*Math.cos(angle),y:0,z:strength*Math.sin(angle)}
    const point=track({acceleration},(i+60)*1000/60,pose)
    if(!point) continue
    if(track.mode==='画圈' && !recognized){
      assert.ok(point.distanceTo(previous)<.05)
      recognized=true
    }
    assert.ok(point.length()<1.034)
    previous=point.clone()
  }
  assert.ok(recognized)
})

test('slow preview pitch ignores wrist acceleration then allows a level gesture',()=>{
  const track=createGestureTracker({frameFiltered:true})
  let t=0
  function step(beta,x) {
    const pose=orientation({alpha:0,beta,gamma:0})
    return track({acceleration:{x,y:0,z:0}},t+=16,pose,true)
  }
  for(let i=0;i<60;i++) step(58,0)
  for(let i=0;i<160;i++) assert.ok(step(58-i*.2,.24*Math.sin(i*.12)).length()<.035)
  for(let i=0;i<70;i++) step(26,0)
  for(let i=0;i<16;i++) step(26,.45)
  assert.ok(step(26,.45).length()>.15)
})

test('a weak sustained launch can turn without coasting past the rim',()=>{
  const step=simulated()
  for(let i=0;i<120;i++){
    const a=Math.max(0,i-43)*3/60
    assert.ok(step(.21*Math.cos(a),.21*Math.sin(a)).length()<1.034)
  }
})

test('display responds to widening and narrowing within a quarter second',()=>{
  const track=createGestureTracker({frameFiltered:true})
  const pose=orientation({alpha:0,beta:90,gamma:0})
  const follow=createOrbitFilter(), shown=new Vector2()
  let i=0
  function run(count,strength){
    for(let j=0;j<count;j++,i++){
      const a=4*i/60
      const acceleration={x:strength*Math.cos(a),y:0,z:strength*Math.sin(a)}
      const p=track({acceleration},i*1000/60,pose)
      if(p) advanceGesture(shown,follow(p,1000/60,track.mode==='画圈'),1000/60,20)
    }
    return shown.length()
  }
  run(60,0)
  const small=run(120,.18)
  assert.ok(run(15,.56)>small+.23)
  run(60,.56)
  assert.ok(run(15,.18)<small+.14)
})

test('wide circles keep orbit tracking across the rim and still allow misses',()=>{
  const track=createGestureTracker({frameFiltered:true})
  const pose=orientation({alpha:0,beta:90,gamma:0})
  let outside=false, returned=false
  for(let i=-60;i<300;i++){
    const a=4*i/60, m=i<0 ? 0 : i>=100 && i<200 ? 1.8 : .32
    track({acceleration:{x:m*Math.cos(a),y:0,z:m*Math.sin(a)}},i*1000/60,pose)
    if(i<70) continue
    assert.equal(track.circling,true)
    if(track.mode==='移出筒口') outside=true
    if(outside && track.mode==='画圈') returned=true
  }
  assert.ok(returned)
})

test('repeated straight strokes keep their axis through noisy reversals and can return to circles',()=>{
  for(const heading of [0,Math.PI/4,Math.PI/2]){
    const track=createGestureTracker({frameFiltered:true})
    const pose=orientation({alpha:0,beta:90,gamma:0})
    const line=new Vector2(Math.cos(heading),Math.sin(heading))
    let i=-60
    function step(x,z){
      const a=new Vector2(x,z).rotateAround(new Vector2(),heading)
      return track({acceleration:{x:a.x,y:0,z:a.y}},i++*1000/60,pose)
    }
    while(i<0) step(0,0)
    let min=0,max=0
    while(i<270){
      const t=i/60
      const p=step(1.55*Math.cos(4.5*t),.17*Math.sin(4.5*t)+.06*Math.sin(11*t))
      if(i<70) continue
      assert.equal(track.circling,false)
      assert.ok(Math.abs(p.cross(line))<.17)
      min=Math.min(min,p.dot(line))
      max=Math.max(max,p.dot(line))
    }
    assert.ok(min<-.55 && max>.55)
    while(i<390) step(.32*Math.cos(4*i/60),.32*Math.sin(4*i/60))
    assert.equal(track.circling,true)
  }
})
