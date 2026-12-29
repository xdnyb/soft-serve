import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion,Vector3 } from 'three'
import { createFreeTracker,trackingOptions } from '../src/free.js'

test('rotation tracks relative pose, ignores translation, holds and recalibrates',()=>{
  const tracker=()=>createFreeTracker(trackingOptions('aim'))
  const aim=tracker(), origin=new Quaternion()
  const tilted=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/18)
  assert.equal(aim({},0,origin),null)
  assert.ok(aim({acceleration:{x:5,y:0,z:0}},600,origin).length()<1e-8)
  for (const t of [650,900,1600]) {
    const p=aim({},t,tilted)
    assert.ok(Math.abs(p.x-.6)<1e-8 && Math.abs(p.y)<1e-8)
  }
  const next=tracker()
  next({},0,tilted)
  assert.ok(next({},600,tilted).length()<1e-8)
})

test('depth increases only the front-back target before the shared display filter',()=>{
  const a=createFreeTracker(trackingOptions('size')),b=createFreeTracker(trackingOptions('depth'))
  const pose=new Quaternion()
  let peak=0
  for(let i=0;i<180;i++) {
    const event={acceleration:{x:i<40?0:Math.sin(i/12),y:i<40?0:Math.cos(i/12),z:0}}
    const p=a(event,i*16,pose),q=b(event,i*16,pose)
    if(!p) continue
    assert.equal(p.x,q.x)
    assert.equal(q.y,p.y*1.25)
    peak=Math.max(peak,Math.abs(p.y))
  }
  assert.ok(peak>.1)
})

test('first press centres rotation once and a second press retains the offset',async()=>{
  const {createRecording}=await import('../src/recording.js')
  const {replay}=await import('../scripts/motion-replay.mjs')
  const log=createRecording(0), p={x:0,y:0}
  log.mark('aim',0)
  function sample(ms,gamma) {
    log.orient(ms,{timeStamp:ms,alpha:0,beta:0,gamma,absolute:false})
    log.sample(ms,{timeStamp:ms},false,'朝向',false,p)
  }
  sample(0,0)
  sample(600,0)
  sample(700,24)
  log.mark('down',705)
  log.frame(710,false,true,true,p,p,0,0,p,0)
  sample(730,34)
  log.mark('up',735)
  log.mark('down',740)
  log.frame(750,false,true,true,p,p,0,0,p,0)
  const {frames}=replay(log.exportText(760))
  assert.equal(frames[0].sourceX,0)
  assert.ok(Math.abs(frames[1].sourceX-.6)<1e-8)
})
