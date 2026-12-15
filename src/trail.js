import { BufferAttribute, BufferGeometry, Line, LineBasicMaterial } from 'three'

// Both views use the displayed ball position, including the smoothing and speed limit.
export function createTrail(ball) {
  const panel = document.querySelector('#trace')
  const path = panel.querySelector('path')
  const dot = panel.querySelector('.dot')
  const history = []
  const lifetime = 2200
  const capacity = 144
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(capacity * 3), 3)
  const color = new BufferAttribute(new Float32Array(capacity * 4), 4)
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', color)
  const line = new Line(geometry, new LineBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false
  }))
  line.frustumCulled = false
  ball.parent.add(line)

  function reset(active) {
    history.length = 0
    geometry.setDrawRange(0, 0)
    panel.hidden = !active
    document.querySelector('h1').hidden = active
    path.setAttribute('d', '')
    dot.setAttribute('cx', 0)
    dot.setAttribute('cy', 0)
  }
  function update(point, now) {
    const last = history.at(-1)
    if (!last || (now - last.time >= 16 && point.distanceTo(last) > .008)) {
      history.push({x:point.x, y:point.y, time:now})
      while (history.length > capacity || now - history[0].time > lifetime) history.shift()
      // Keep the top view still after stopping, until the next movement.
      path.setAttribute('d', history.map(({x,y}, i) =>
        (i ? 'L' : 'M') + (x*50).toFixed(1) + ' ' + (y*50).toFixed(1)).join(' '))
      dot.setAttribute('cx', point.x * 50)
      dot.setAttribute('cy', point.y * 50)
    }
    let count = 0
    for (const {x,y,time} of history) {
      const alpha = 1 - (now - time) / lifetime
      if (alpha <= 0) continue
      position.setXYZ(count, x, 1.55, y)
      color.setXYZW(count++, 1, 1, 1, alpha)
    }
    geometry.setDrawRange(0, count)
    position.needsUpdate = color.needsUpdate = true
    return count > 1
  }
  return {reset, update}
}
