import { insideBowl } from './lab/cone-contact.js'
import { area } from './lab/rod.js'

// Walk out from the wafer through adjacent links and bonds between pours.
// A strand may be only partly on the cone. Stop at the nozzle, a free fall
// or a hanging loop, even if it hasn't broken off yet.
function deposit({strands,plate,active,pending}) {
  const indices = new Map(), supported = new Set()
  for (const strand of strands) {
    const feeding = strand===active || strand===pending
    for (const [i,n] of strand.nodes.entries()) {
      if (n.inBore || n.overhang>=1 || (n.p.y<0 && !insideBowl(n.p,plate))) continue
      if (!n.contact && (n.v.y < -4 || (feeding && !n.neighbors.size && n.imprint<.01))) continue
      indices.set(n,i) // The solver's indices can be stale immediately after a tear.
      if (n.contact) supported.add(n)
    }
  }
  function visit(n) {
    if (indices.has(n)) supported.add(n)
  }
  // Set iteration visits newly reached nodes once, without recursion.
  for (const n of supported) {
    const i = indices.get(n)
    visit(n.strand.nodes[i-1])
    visit(n.strand.nodes[i+1])
    for (const neighbor of n.neighbors) visit(neighbor)
  }
  return supported
}

// Looking down at the upright cone, 0° is away from the viewer and 90°
// is right. Rotating the camera afterwards doesn't change this bearing.
function tipAngle(end,offset,plate) {
  const x = end.p.x+offset.x-plate.x, z = end.p.z+offset.z-plate.z
  if (end.p.y+offset.y<=0 || Math.hypot(x,z)<.05) return null
  return (Math.round(Math.atan2(x,-z)*180/Math.PI)+360)%360
}

export function creamStats(model) {
  const supported = deposit(model)
  let length = 0, angle = null
  for (const {nodes,headLength,feed,finish} of model.strands) {
    // Share each metered link equally between its ends. A stretched link
    // still holds the original amount; the decorative peak adds none.
    for (let i=0;i<nodes.length;i++) {
      if (!supported.has(nodes[i])) continue
      length += (i ? nodes[i].length/2 : headLength)
      length += (i+1<nodes.length ? nodes[i+1].length/2 : feed)
    }
    const end = nodes.at(-1)
    if (finish?.peak && finish.done && !finish.interrupted && supported.has(end)) {
      angle = tipAngle(end,finish.offset,model.plate)
    }
  }
  const {volume:dispensedMl,seconds} = model
  const caughtMl = Math.min(dispensedMl,length*area)
  return {dispensedMl,caughtMl,lostMl:dispensedMl-caughtMl,seconds,angle}
}
