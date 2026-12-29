import { createFreeTracker, trackingOptions } from '../src/free.js'
import { PerspectiveCamera, Vector2 } from 'three'
import { createGestureTracker, createOrbitFilter, advanceGesture } from '../src/gesture.js'
import { servingOffset, localLanding, gripRoll, pourLevel } from '../src/dispenser.js'
import { createWindowTracker } from '../src/motion.js'
import { schema } from '../src/recording.js'

const columns = Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.split(',')]))
function parse(text) {
  const [header,...lines] = text.trim().split(/\r?\n/)
  const match = /^Soft Serve v2 \| ms=([\d.]+) \| skipped=(\d+) \| start=([\d.]+)$/.exec(header)
  if (!match) throw Error('需要完整的 Soft Serve v2 记录')
  const counts = {O:0,M:0,F:0,E:0}
  const end = lines.pop()
  const rows = []
  for (const line of lines) {
    if (line.startsWith('#')) continue
    const [type,...values] = line.split(',')
    if (!Object.hasOwn(columns,type) || columns[type].length!==values.length) throw Error('记录行格式错误')
    const row = {type}
    columns[type].forEach((name,i)=>{
      const v = values[i]
      if (name==='mode' || name==='event') row[name] = v
      else if (!v && (type==='M' || type==='O') && name!=='ms') row[name] = null
      else if (v && Number.isFinite(Number(v))) row[name] = Number(v)
      else throw Error('无效字段 '+name)
    })
    counts[type]++
    rows.push(row)
  }
  if (end!==['END',counts.O,counts.M,counts.F,counts.E].join(',')) throw Error('轨迹不完整，请重新复制或发送原文件')
  return {duration:+match[1],skipped:+match[2],start:+match[3],counts,rows}
}

// Replay the controller on the recorded sensor and render clocks. Keep the
// original preview flag (whether any cream had landed) as an external input.
export function replay(text, algorithm, createProbe) {
  const {duration,skipped,start,counts,rows} = parse(text)
  algorithm ??= rows.find(row=>row.type==='E' && trackingOptions(row.event).free)?.event ?? 'classic'
  const options = trackingOptions(algorithm)
  const {phase,free} = options
  const view = createWindowTracker(()=>{})
  const camera = new PerspectiveCamera()
  const orbit = createOrbitFilter()
  const point = new Vector2(), display = new Vector2(), result = new Vector2()
  // Optional offline experiment before the normal display speed limit.
  let probe = createProbe?.()
  const tracker = ()=>free ? createFreeTracker(options) : createGestureTracker({frameFiltered:true})
  let pressedAt, aimStarted=false
  let track = tracker(), ready = false, last, maxTargetError = 0, maxShownError = 0
  const frames = [], events = []
  for (const row of rows) {
    const time = start+row.ms
    if (row.type==='E') {
      events.push(row)
      if (row.event==='down') {
        if (options.aim && !aimStarted && view.pose) {
          track.center(view.pose)
          point.set(0,0)
          display.set(0,0)
          aimStarted=true
        }
        pressedAt = row.ms
      }
      if (row.event==='up') pressedAt = undefined
      if (row.event==='reset') {
        view.calibrate()
        track = tracker()
        probe = createProbe?.()
        ready = false
        display.set(0,0)
        point.set(0,0)
      }
    } else if (row.type==='O') {
      view.receive(row)
    } else if (row.type==='M') {
      const reading = track({
        acceleration:{x:row.ax,y:row.ay,z:row.az},
        accelerationIncludingGravity:{x:row.gx,y:row.gy,z:row.gz},
        rotationRate:{alpha:row.ra,beta:row.rb,gamma:row.rg},
        interval:row.interval
      },time,view.pose,!!row.preview)
      if (reading) {
        ready = true
        if (options.aim && !aimStarted) point.set(0,0)
        else point.copy(reading)
        maxTargetError = Math.max(maxTargetError,Math.hypot(point.x-row.targetX,point.y-row.targetZ))
      } else if (ready && track.mode==='校准' && view.pose) {
        probe = createProbe?.()
        ready = false
        display.set(0,0)
        point.set(0,0)
      }
    } else {
      const dt = last===undefined ? 16 : time-last
      last = time
      const circling = !row.manual && ready && track.circling
      view.update(camera,time,10.75,0,true,circling)
      if (row.manual) point.set(row.targetX,row.targetZ)
      const target = free ? point : orbit(point,dt,circling)
      if (row.manual || options.aim) display.copy(point)
      else advanceGesture(display,probe && ready ? probe(target,dt) : target,dt,20)
      servingOffset(display,row.manual ? 0 : free ? track.yaw : view.yaw,result,phase)
      const sourceX = result.x
      const pourMs = row.held && pressedAt!==undefined ? row.ms-pressedAt : dt
      if (row.held) pressedAt = row.ms
      const height = frames.at(-1)?.height ?? 0
      const roll = free && ready && !row.manual ? gripRoll(track.roll,height) : 0
      localLanding(result,roll,pourLevel(height),result)
      const error = Math.hypot(result.x-row.shownX,result.y-row.shownZ)
      maxShownError = Math.max(maxShownError,error)
      frames.push({...row,roll,sourceX,pourMs,replayX:result.x,replayZ:result.y,error})
    }
  }
  return {algorithm,duration,skipped,counts,events,frames,maxTargetError,maxShownError}
}
