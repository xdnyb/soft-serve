// Keep a bounded, local, pasteable sample of a single session.
export function createRecording(start) {
  const rows = [], events = []
  let next = 0, lastFrame, maxGap = 0, frames = 0, removed = 0
  const format = n => Number.isFinite(n) ? Math.round(n*1000)/1000 : ''
  function mark(name, now) {
    events.push(Math.round(now-start)+' '+name)
  }
  function frame(now) {
    if (lastFrame !== undefined) maxGap = Math.max(maxGap,now-lastFrame)
    lastFrame = now
    frames++
  }
  function sample(now,event,orientation,mode,goal,shown,held,height) {
    if (now < next) return
    next = now+95
    const linear = event?.acceleration
    const valid = [linear?.x,linear?.y,linear?.z].every(Number.isFinite)
    const a = valid ? linear : event?.accelerationIncludingGravity
    const rot = event?.rotationRate
    const row = [Math.round(now-start),event ? valid ? 'A' : 'G' : 'M',mode,+held,
      ...[a?.x,a?.y,a?.z,orientation?.alpha,orientation?.beta,orientation?.gamma,
        rot?.alpha,rot?.beta,rot?.gamma,goal.x,goal.y,shown.x,shown.y,height].map(format),
      frames,Math.round(maxGap)]
    rows.push(row.join(','))
    if (rows.length>1200) { rows.shift(); removed++ }
    frames = maxGap = 0
  }
  function exportText(now) {
    return ['Soft Serve v1 | ms='+Math.round(now-start)+' | skipped='+removed,
      'A=linear G=inclGravity M=manual; accel m/s²; pose deg; rotation deg/s; X right Z toward; rim=1.034',
      'events(ms) '+events.join(' | '),
      'ms,src,mode,press,ax,ay,az,alpha,beta,gamma,ra,rb,rg,targetX,targetZ,shownX,shownZ,height,frames,maxGapMs',
      ...rows].join('\n')
  }
  return {mark,frame,sample,exportText}
}
