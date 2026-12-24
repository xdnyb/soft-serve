import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2 } from 'three'
import { createRecording } from '../src/recording.js'
import { replay } from '../scripts/motion-replay.mjs'
import { createGestureTracker, createOrbitFilter, advanceGesture } from '../src/gesture.js'
import { orientation } from '../src/motion.js'

const zero = new Vector2()
test('trace visibility is recorded independently of motion and pouring',()=>{
  function capture(visibility) {
    const log=createRecording(0)
    log.mark('light',0)
    log.mark(visibility,0)
    log.mark('down',20)
    log.frame(36,false,true,true,zero,zero,0,0,zero,1.5)
    log.mark('up',40)
    return replay(log.exportText(50))
  }
  const on=capture('trace-on'), off=capture('trace-off')
  assert.equal(on.events[1].event,'trace-on')
  assert.equal(off.events[1].event,'trace-off')
  assert.equal(off.algorithm,'light')
  assert.deepEqual(on.frames,off.frames)
})

test('v2 keeps distinct sensor clocks, both acceleration sources and full precision even in bursts',()=>{
  const log=createRecording(500)
  const event={timeStamp:514, interval:16.67,acceleration:{x:0,y:1,z:-.23045678},
    accelerationIncludingGravity:{x:null,y:9.8,z:0},rotationRate:{alpha:-11,beta:0,gamma:3}}
  log.mark('down',520)
  log.orient(550,{timeStamp:530,alpha:0,beta:88,gamma:-3,absolute:false})
  for(const t of [560,560.25,561]) log.sample(t,event,false,'平移',false,zero)
  log.frame(556,false,false,true,zero,zero,0,0,zero,1)
  log.mark('up',680)
  const text=log.exportText(700)
  assert.match(text,/O,50,30,0,88,-3,0/)
  assert.match(text,/M,60.25,14,16.67,0,1,-0.23045678,,9.8,0,-11,0,3,0,平移,0,0,0/)
  assert.match(text,/END,1,3,1,2$/)
  const result=replay(text)
  assert.deepEqual(result.events.map(e=>e.ms),[20,180])
  assert.equal(result.frames[0].ms,56)
  assert.throws(()=>replay(text.split('\n').slice(0,-1).join('\n')),/不完整/)
})

test('replay follows calibration, gravity fallback, circles, frame batching and reset',()=>{
  const log=createRecording(123.75)
  const follow=createOrbitFilter(), display=new Vector2(), point=new Vector2()
  const pose={alpha:0,beta:90,gamma:0}
  let t=124, track,ready
  log.orient(t,pose)
  for(let i=0;i<480;i++){
    t+=8.25
    if(i%240===0){
      track=createGestureTracker({frameFiltered:true})
      ready=false
      point.set(0,0)
      display.set(0,0)
      if(i) log.mark('reset',t)
    }
    const a=i%240<90?0:.32
    const v={x:a*Math.cos(t*.004),y:0,z:a*Math.sin(t*.004)}
    const event=i<240?{acceleration:v}:{accelerationIncludingGravity:{...v,y:-9.81}}
    const reading=track(event,t,orientation(pose),false)
    log.sample(t,event,false,track.mode,track.circling,reading??point)
    if(reading){ready=true;point.copy(reading)}
    if(i%2===1){
      const dt=i===1?16:16.5
      advanceGesture(display,follow(point,dt,ready&&track.circling),dt,20)
      log.frame(t-3,false,ready,true,point,display,0,0,display,0)
    }
  }
  const result=replay(log.exportText(t))
  assert.ok(result.frames.some(f=>Math.abs(f.shownX)>.3))
  assert.equal(result.maxTargetError,0)
  assert.equal(result.maxShownError,0)
})

test('manual frames stay distinct and a capped log keeps its calibration prefix',()=>{
  const log=createRecording(0,2)
  log.mark('manual',1)
  const p=new Vector2(.5,-.33)
  log.frame(20,true,true,false,p,p,0,0,p,0)
  log.mark('down',30)
  const result=replay(log.exportText(31))
  assert.equal(result.skipped,1)
  assert.equal(result.frames[0].replayX,.5)
  assert.equal(result.maxShownError,0)
  assert.equal(result.counts.M,0)
})

for (const algorithm of ['phase','steady','natural','smooth','light','size']) test(algorithm+' capture selects its controller and permits baseline comparison',()=>{
  const log=createRecording(0)
  log.mark(algorithm,0)
  log.orient(0,{alpha:0,beta:90,gamma:0})
  for(let i=1;i<=180;i++) {
    const x=i<60 ? 0 : Math.cos(i*.1), z=i<60 ? 0 : Math.sin(i*.1)
    log.sample(i*16,{acceleration:{x,y:0,z}},false,'自由',false,zero)
    log.frame(i*16,false,i>=60,true,zero,zero,0,0,zero,0)
  }
  const text=log.exportText(3000)
  const auto=replay(text)
  assert.equal(auto.algorithm,algorithm)
  assert.deepEqual(auto.frames,replay(text,algorithm).frames)
  const previous={size:'light',light:'smooth',natural:'steady',steady:'phase'}[algorithm]
  if (previous) {
    const baseline=replay(text,previous)
    assert.ok(auto.frames.some((f,i)=>Math.abs(f.replayX-baseline.frames[i].replayX)>.01))
  }
  const old=replay(text,'free')
  assert.ok(auto.frames.some((f,i)=>Math.abs(f.replayX-old.frames[i].replayX)>.2))
})
