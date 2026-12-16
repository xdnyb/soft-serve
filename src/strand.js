// A short viscoplastic strand. Older nodes are baked into the wafer's
// coordinate system. Only the fresh tail has to be solved each frame.
import { Vector3 } from 'three'

const cure = .21
const gravity = 14

export function createStrand() {
  const live = []
  let root
  function add(x, z, radius, support, dt) {
    const previous = live.at(-1) ?? root
    const rest = previous ? Math.hypot(x-previous.x,z-previous.z) : 0
    const p = new Vector3(x,previous ? Math.max(previous.y,support) : support,z)
    Object.assign(p,{radius, initialRadius:radius, support, rest, interval:dt, age:0, vy:Math.min(0,previous?.vy ?? 0)})
    live.push(p)

    // Dissipate velocity quickly on contact. The hand prescribes the
    // horizontal footprint, gravity and the constraints determine its depth.
    for (const node of live) {
      node.age += dt
      node.oldY = node.y
      node.vy = node.vy*Math.exp(-5*dt)-gravity*dt
      node.y += node.vy*dt
    }
    for (let pass=0;pass<5;pass++) {
      for (let i=live.length-1;i>=0;i--) {
        const b = live[i], a = live[i-1] ?? root
        if (!a) continue
        // Limit axial strain. A cured neighbour is immovable. Under
        // sustained load the link yields so a strand can sag into a hole.
        const dy = b.y-a.y
        const limit = .48*b.rest + b.interval*(.42+6*b.age)
        if (Math.abs(dy)<=limit) continue
        const correction = (dy-Math.sign(dy)*limit)*.8
        const share = i ? .5 : 0
        a.y += correction*share
        b.y -= correction*(1-share)
      }
      for (const node of live) node.y = Math.max(node.support,node.y)
    }
    // Keep the volume of a stretching link approximately constant.
    // Feed remaining at a stationary point can fold before it stretches.
    let a = root
    for (const node of live) {
      node.vy = Math.min(0,(node.y-node.oldY)/dt)
      if (a) {
        const length = Math.hypot(node.rest,node.y-a.y)
        const slack = Math.max(node.rest,node.interval*1.2)
        node.radius = node.initialRadius*Math.sqrt(slack/Math.max(slack,length))
      }
      a = node
    }
    return p
  }

  function settle(commit, flush=false) {
    while (live.length && (flush || live[0].age>=cure)) {
      root = live.shift()
      commit(root)
    }
    if (flush) root = undefined
  }
  return {live,add,settle}
}
