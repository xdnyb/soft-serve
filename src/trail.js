// Keep the actual projected contact within view even when the pour misses.
export function createTrail() {
  const panel = document.querySelector('#trace')
  const path = panel.querySelector('path')
  const dot = panel.querySelector('.dot')
  const history = []
  function reset(active, visible = true) {
    panel.hidden = !active || !visible
    document.querySelector('h1').hidden = active
    history.length = 0
    path.setAttribute('d','')
    dot.setAttribute('cx',0)
    dot.setAttribute('cy',0)
  }
  function update(point,now) {
    const last = history.at(-1)
    if (last && (now-last.time<30 || point.distanceTo(last)<.005)) return
    const scale = 50/Math.max(1,point.length()/1.29)
    const x = (point.x*scale).toFixed(1), y = (point.y*scale).toFixed(1)
    history.push({x:point.x,y:point.y,time:now,xy:x+' '+y})
    while (now-history[0].time>2200) history.shift()
    path.setAttribute('d','M'+history.map(p=>p.xy).join(' L'))
    dot.setAttribute('cx',x)
    dot.setAttribute('cy',y)
  }
  return {reset,update}
}
