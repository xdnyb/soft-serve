// Preserve callback order. A frame's rAF timestamp can precede a sensor
// callback that has already run, so sorting by timestamp loses information.
export const schema = {
  O: 'ms,eventMs,alpha,beta,gamma,absolute',
  M: 'ms,eventMs,interval,ax,ay,az,gx,gy,gz,ra,rb,rg,preview,mode,circling,targetX,targetZ',
  F: 'ms,manual,ready,held,targetX,targetZ,displayX,displayZ,yaw,pitch,shownX,shownZ,height',
  E: 'ms,event'
}

export function createRecording(start, limit = 60000) {
  const rows = []
  const counts = {O:0,M:0,F:0,E:0}
  let skipped = 0
  const relative = t => Number.isFinite(t) ? t-start : null
  function add(type, ...fields) {
    // Keep the beginning, including calibration, for deterministic replay.
    if (rows.length >= limit) { skipped++; return }
    counts[type]++
    rows.push([type,...fields])
  }
  function mark(name, now) {
    add('E',relative(now),name)
  }
  function orient(now, event) {
    add('O',relative(now),relative(event.timeStamp),event.alpha,event.beta,event.gamma,
      event.absolute == null ? null : +event.absolute)
  }
  function sample(now,event,preview,mode,circling,goal) {
    const a = event.acceleration, g = event.accelerationIncludingGravity, r = event.rotationRate
    add('M',relative(now),relative(event.timeStamp),event.interval,
      a?.x,a?.y,a?.z,g?.x,g?.y,g?.z,r?.alpha,r?.beta,r?.gamma,
      +preview,mode,+!!circling,goal.x,goal.y)
  }
  function frame(time,manual,ready,held,point,display,yaw,pitch,contact,height) {
    add('F',relative(time),+manual,+ready,+held,point.x,point.y,display.x,display.y,
      yaw,pitch,contact.x,contact.y,height)
  }
  function exportText(now) {
    const lines = [
      'Soft Serve v2 | ms='+relative(now)+' | skipped='+skipped+' | start='+start,
      '# ms relative to start; accel m/s²; pose deg; rotation deg/s; yaw/pitch rad; X right Z toward; rim=1.034',
      ...Object.entries(schema).map(([type,columns])=>'# '+type+','+columns)
    ]
    for (const row of rows) lines.push(row.join(','))
    lines.push(['END',counts.O,counts.M,counts.F,counts.E].join(','))
    return lines.join('\n')
  }
  return {mark,orient,sample,frame,exportText,get skipped(){return skipped},get samples(){return counts.M}}
}
