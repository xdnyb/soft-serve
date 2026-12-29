import { outerLipRadius } from './cone.js'
import { coneScale } from './lab/cone-contact.js'

const scale = 50
export function projectNozzle({x,y}) {
  const radius = Math.hypot(x,y)
  // Clamp distant misses beyond the rim, preserving their bearing.
  const factor = scale / Math.max(1,radius/1.26)
  return {xy:(x*factor).toFixed(1)+' '+(y*factor).toFixed(1), outside:radius>outerLipRadius}
}

export function createStroke() {
  const history = []
  let start = true
  return function stroke(xy,now,held) {
    while (history.length && now-history[0].time>2000) history.shift()
    if (!held) start = true
    else if (start || !history.length || now-history.at(-1).time>=30) {
      history.push({xy,time:now,start})
      start = false
    }
    return history.map((p,i)=>(i && !p.start ? 'L' : 'M')+p.xy).join('')
  }
}

export function createTrail() {
  const panel = document.querySelector('#trace')
  const path = panel.querySelector('.line')
  const dot = panel.querySelector('.dot')
  const label = panel.querySelector('span')
  const meter = panel.querySelector('small')
  panel.querySelector('.rim').setAttribute('r',outerLipRadius*scale)
  panel.querySelector('.guide').setAttribute('r',1.3/coneScale*scale)
  let stroke, previous
  function reset(active, visible = true) {
    panel.hidden = !active
    panel.setAttribute('aria-pressed',String(visible))
    panel.classList.remove('outside')
    label.textContent = visible ? '喷口投影' : '显示轨迹'
    meter.textContent = ''
    stroke = createStroke()
    path.setAttribute('d','')
    dot.setAttribute('transform','translate(0 0)')
    previous = {}
  }
  function update(point,now,held,volume) {
    const {xy,outside} = projectNozzle(point)
    const d = stroke(xy,now,held)
    const amount = volume == null ? '' : '已出 '+volume.toFixed(1)+' mL'
    if (previous.d!==d) path.setAttribute('d',d)
    if (previous.xy!==xy) dot.setAttribute('transform','translate('+xy+')')
    if (previous.outside!==outside) {
      panel.classList.toggle('outside',outside)
      label.textContent = outside ? '投影在筒外' : '喷口投影'
    }
    if (previous.amount!==amount) meter.textContent = amount
    previous = {xy,outside,d,amount}
  }
  return {reset,update}
}
