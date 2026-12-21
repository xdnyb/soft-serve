import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from '../scripts/compare-motion.mjs'

const point=(ms,replayX,replayZ,held=true)=>({ms,replayX,replayZ,held})

test('a fixed preview window counts both directions and excludes the end frame',()=>{
  const frames=[[1,0],[0,1],[-1,0],[0,-1],[-1,0]].map(([x,z],i)=>point(i*16,x,z,false))
  const circle=summarize(frames,{start:0,end:64})
  assert.deepEqual(circle,{n:4,cw:270,ccw:0,spread:1,radius:1,fast:3})
  assert.equal(summarize(frames,{start:0,end:80}).ccw,90)
  assert.throws(()=>summarize(frames),/体感帧/)
})

test('centre crossings and separate presses do not create false angular travel',()=>{
  const frames=[point(0,1,1),point(16,.01,.01),point(32,-1,-1),
    point(48,-1,-1,false),point(64,1,1),point(80,1,1)]
  const {fast,spread,cw,ccw}=summarize(frames)
  assert.deepEqual({fast,spread,cw,ccw},{fast:2,spread:0,cw:0,ccw:0})
})

test('local pour replays use the button clock even across a second press',async()=>{
  const { createRecording }=await import('../src/recording.js')
  const { replay }=await import('../scripts/motion-replay.mjs')
  const { replayPour }=await import('../scripts/compare-pour.mjs')
  const log=createRecording(0), p={x:0,y:0}
  log.mark('smooth',0)
  log.mark('flow-low',0)
  const frame=(t,held)=>log.frame(t,true,true,held,p,p,0,0,p,0)
  frame(0,false)
  log.mark('down',30)
  frame(50,true)
  frame(80,true)
  log.mark('up',90)
  frame(100,false)
  log.mark('down',140)
  frame(150,true)
  frame(190,true)
  const {frames}=replay(log.exportText(200))
  assert.deepEqual(frames.filter(p=>p.held).map(p=>p.pourMs),[20,30,10,40])
  assert.equal(replayPour(frames,'low').毫升,1)
})
