import { Vector3 } from 'three'

// cm, seconds, cm³ (= mL). Each node owns the link to its predecessor.
// Material is added at the nozzle, never by resampling a hand trajectory.
export const radius = .72
export const plateRadius = 4.65
export const plateThickness = .43
export const defaults = { flow: 14, stiffness: 25, adhesion: 65, gap: 6 }
export const step = 1 / 120
const spacing = .44
const area = Math.PI * radius ** 2
const gravity = 220
const spillDepth = -6
export const limit = 260
const delta = new Vector3()
const curvature = new Vector3()

function node(position, length, speed) {
  return {
    p: position, old: position.clone(), v: new Vector3(0,-speed,0),
    length, lambda: 0, bend: new Vector3(), rest: new Vector3(),
    strainTime: 0, width: 1,
    contact: false, inBore: true, index: 0, quiet: 0, sleeping: false
  }
}

// XPBD stretch and bend. The bend constraint is the discrete second
// difference (a - 2b + c), with a slowly yielding rest curvature.
function solveLinks(nodes, bendAlpha) {
  for (let i = nodes.length - 1; i > 0; i--) {
    const b = nodes[i], a = nodes[i-1]
    delta.subVectors(b.p,a.p)
    const distance = delta.length()
    if (!distance) continue
    const alpha = .012
    const correction = (b.length - distance - alpha*b.lambda) / (2 + alpha)
    b.lambda += correction
    b.p.addScaledVector(delta,correction/distance)
    a.p.addScaledVector(delta,-correction/distance)
  }
  for (let i = 1; i < nodes.length-1; i++) {
    const a = nodes[i-1], b = nodes[i], c = nodes[i+1]
    curvature.copy(a.p).add(c.p).addScaledVector(b.p,-2).sub(b.rest)
      .addScaledVector(b.bend,bendAlpha).multiplyScalar(-1/(6+bendAlpha))
    b.bend.add(curvature)
    a.p.add(curvature)
    b.p.addScaledVector(curvature,-2)
    c.p.add(curvature)
  }
}

function yieldBends(nodes, stiffness) {
  for (let i = 1; i < nodes.length-1; i++) {
    const b = nodes[i]
    if (b.sleeping) continue
    curvature.copy(nodes[i-1].p).add(nodes[i+1].p).addScaledVector(b.p,-2).sub(b.rest)
    const strain = curvature.length()
    const threshold = .018 + .07 * stiffness
    if (strain > threshold) {
      b.rest.addScaledVector(curvature, (1-threshold/strain)*step*8)
      b.rest.clampLength(0,.22)
    }
  }
}

// Let each part settle independently. The solver still probes sleeping
// nodes under gravity and contact loads, so loss of support can wake them.
function settleNode(n, wake) {
  const distanceSq = n.p.distanceToSquared(n.old)
  if (wake || distanceSq > (step * (n.sleeping ? 1.2 : .55))**2) {
    n.quiet = 0
    n.sleeping = false
  } else if (!n.sleeping) {
    n.quiet += step
    n.sleeping = n.quiet >= .25
  }
  if (n.sleeping) {
    n.p.copy(n.old)
    n.v.setScalar(0)
  } else {
    n.v.subVectors(n.p,n.old).divideScalar(step).clampLength(0,48)
    if (n.contact) n.v.multiplyScalar(.32)
  }
}

function projectContact(a,b,rest,stick) {
  delta.subVectors(a.p,b.p)
  const d = delta.length()
  if (d >= rest + .04*stick || !d) return
  delta.divideScalar(d)
  const push = Math.max(-.0007*stick,(rest-d)*.45)
  a.p.addScaledVector(delta,push)
  b.p.addScaledVector(delta,-push)
  // Resist tangential slip between touching strands.
  curvature.subVectors(a.p,a.old).sub(b.p).add(b.old)
  curvature.addScaledVector(delta,-curvature.dot(delta))
  const grip = .025+stick*.19
  a.p.addScaledVector(curvature,-grip)
  b.p.addScaledVector(curvature,grip)
}

// Rounded lower edge of the nozzle. The emerging material immediately
// inside the bore is handled by the feed constraint instead.
function avoidNozzle(p, height) {
  if (p.y < height-radius) return
  const r = Math.hypot(p.x,p.z)
  const wall = .86 + .28*Math.min(1.9,Math.max(0,p.y-height))
  if (r >= wall+radius) return
  if (r <= wall) {
    p.y = height-radius
  } else if (p.y < height) {
    const scale = radius / Math.hypot(r-wall,height-p.y)
    const outer = (wall+(r-wall)*scale)/r
    p.x *= outer
    p.z *= outer
    p.y = height-(height-p.y)*scale
  } else {
    p.x *= (wall+radius)/r
    p.z *= (wall+radius)/r
  }
}

// Project onto the nearest part of the solid plate. Outside the rim the
// contact normal turns continuously from up to sideways to down.
function projectPlate(n,plate,shift,hard,stick) {
  const {p,old} = n
  const pad = n.strand.radius*(.81+.14*hard)
  const reach = pad+.02*stick
  if (p.y > reach || p.y < -plateThickness-pad) return
  const x = p.x-plate.x, z = p.z-plate.z
  const r = Math.sqrt(x*x+z*z)
  const outside = r-plateRadius
  if (outside > reach) return
  if (outside <= 0) {
    if (old.y >= 0) {
      p.y = pad
      const friction = .01 + .8*stick
      p.x += (old.x+shift.x-p.x)*friction
      p.z += (old.z+shift.z-p.z)*friction
      n.contact = true
      return
    }
    if (old.y <= -plateThickness || !r) {
      p.y = -plateThickness-pad
      return
    }
    // The plate moved into the strand from the side.
    p.x = plate.x+x*(plateRadius+pad)/r
    p.z = plate.z+z*(plateRadius+pad)/r
    return
  }
  const y = p.y > 0 ? p.y : Math.min(0,p.y+plateThickness)
  const distance = Math.sqrt(outside*outside+y*y)
  if (distance >= pad) return
  const push = pad/distance-1
  p.x += x/r*outside*push
  p.z += z/r*outside*push
  p.y += y*push
}

// A hanging loop can carry tension briefly, but can't tow the whole
// deposit off the plate. Only neck a loaded link beyond the support edge.
function findTear(strand,plate,hard) {
  const {nodes} = strand
  const threshold = .07+.05*hard
  // A stream missing the plate has no deposit to pull on. Shed the
  // weight of long spills below the visible area, not under the nozzle.
  const supported = nodes.some(n=>n.contact)
  let weakest = -1
  for (let i=3; i<=nodes.length-3; i++) {
    const a = nodes[i-1], b = nodes[i]
    const x = (a.p.x+b.p.x)/2-plate.x
    const z = (a.p.z+b.p.z)/2-plate.z
    const outside = x*x+z*z > plateRadius**2
    const stretch = a.p.distanceTo(b.p)/b.length-1
    const hanging = Math.max(a.p.y,b.p.y) < (supported ? 2*radius : spillDepth)
    // Even a nearly stationary tail can hang under substantial tension.
    // The XPBD multiplier divided by dt² estimates the load per unit mass.
    const crossesTop = (a.p.y<0) !== (b.p.y<0)
    const load = crossesTop ? -b.lambda/(gravity*step**2) : 0
    const stress = Math.max(stretch/threshold,load/(5+4*hard))
    if (outside && hanging && b.lambda < 0 && stress > 1) {
      b.strainTime += step * Math.min(2,stress)
    } else {
      b.strainTime = Math.max(0,b.strainTime-step*2)
    }
    if (b.strainTime>0 && (weakest<0 || b.strainTime>nodes[weakest].strainTime)) weakest = i
  }
  for (const n of nodes) n.width = Math.min(1,n.width+step*4)
  if (weakest<0) return -1
  const progress = Math.min(1,nodes[weakest].strainTime/.16)
  for (const i of [weakest-1,weakest]) {
    nodes[i].width = Math.min(nodes[i].width,1-.65*progress)
  }
  return progress===1 ? weakest : -1
}

// Keep the nozzle end as the active strand. Divide the torn link's
// rest length between the two caps, without emitting any new material.
function splitStrand(strand,index) {
  const nodes = strand.nodes.splice(0,index)
  const head = strand.nodes[0]
  const half = head.length/2
  const length = strand.headLength + (nodes.length-1)*spacing + half
  const detached = {nodes, length, radius:strand.radius, feed:half, headLength:strand.headLength}
  strand.length -= length
  strand.headLength = half
  head.length = 0
  for (const n of nodes) n.strand = detached
  for (const n of [...nodes.slice(-3),...strand.nodes.slice(0,3)]) n.strainTime = 0
  return detached
}

export class CreamLab {
  constructor() {
    this.settings = {...defaults}
    this.clear()
  }

  clear() {
    this.plate = new Vector3()
    this.target = new Vector3()
    this.strands = []
    this.volume = this.seconds = this.remainder = 0
    this.active = null
    this.full = false
    this.nozzle = this.settings.gap
  }

  press() {
    if (this.active || this.full) return
    this.active = { nodes: [], feed: 0, headLength: 0, length: 0, radius: 0 }
    this.strands.push(this.active)
  }

  release() {
    if (this.active && !this.active.nodes.length) this.strands.pop()
    this.active = null
  }

  advance(dt) {
    this.remainder += dt
    while (this.remainder >= step - 1e-10) {
      this.tick()
      this.remainder -= step
    }
  }

  get moving() {
    return !!this.active || !this.plate.equals(this.target) || this.nozzle !== this.settings.gap
      || this.strands.some(s=>s.nodes.some(n=>n.p.y>spillDepth && (!n.sleeping || n.width<1)))
  }

  tick() {
    const {flow, gap, stiffness, adhesion} = this.settings
    const hard = stiffness / 100
    const stick = adhesion / 100
    const shift = new Vector3().subVectors(this.target,this.plate).clampLength(0,step*25)
    const movingTool = shift.lengthSq()>0 || this.nozzle !== gap
    this.plate.add(shift)
    this.nozzle += Math.max(-step*8,Math.min(step*8,gap-this.nozzle))

    if (this.active) {
      const strand = this.active
      const speed = flow / area
      this.seconds += step
      this.volume += step * flow
      strand.length += step * speed
      // Very short taps form a bead smaller than the bore.
      strand.radius = Math.min(radius,Math.cbrt(.75*radius**2*strand.length))
      strand.feed += step * speed
      if (!strand.nodes.length || strand.feed >= spacing) {
        const length = strand.nodes.length ? spacing : 0
        strand.feed -= length
        strand.nodes.push(node(new Vector3(0,this.nozzle,0),length,speed))
      }
    }

    const nodes = []
    for (const strand of this.strands) {
      for (const [i,n] of strand.nodes.entries()) {
        n.old.copy(n.p)
        n.lambda = 0
        n.bend.setScalar(0)
        n.v.y -= gravity*step
        n.v.multiplyScalar(.965)
        n.p.addScaledVector(n.v,step)
        n.index = i
        n.strand = strand
        n.contact = false
        nodes.push(n)
      }
    }
    // Bounded particle count. Cache potential collisions once per substep,
    // excluding neighbors whose cross sections form the same continuous tube.
    const pairs = []
    const compression = .825+.11*hard
    for (let i=0; i<nodes.length; i++) {
      const a = nodes[i]
      for (let j=0; j<i; j++) {
        const b = nodes[j]
        if (a.strand === b.strand && a.index-b.index < 4) continue
        if (a.p.distanceToSquared(b.p) < 3) pairs.push(a,b)
      }
    }

    const tip = this.active?.nodes.at(-1)
    const neck = this.active?.nodes.at(-2)
    const bendAlpha = 14 * Math.pow(.025,hard)
    for (let pass=0; pass<10; pass++) {
      for (const strand of this.strands) solveLinks(strand.nodes,bendAlpha)
      for (let i=0; i<pairs.length; i+=2) {
        const a = pairs[i], b = pairs[i+1]
        projectContact(a,b,(a.strand.radius*a.width+b.strand.radius*b.width)*compression,stick)
      }
      for (const n of nodes) {
        const p = n.p
        // A severed end can be pressed sideways inside the opening.
        // Ease it past the lip before applying the outer wall constraint.
        if (n.inBore && n.strand !== this.active && p.y > this.nozzle-radius) {
          p.y = Math.min(p.y,Math.max(this.nozzle-radius,n.old.y-step*8))
        }
        if (n.inBore && (p.y <= this.nozzle-radius ||
            (n.strand === this.active && p.x*p.x+p.z*p.z > .09))) n.inBore = false
        if (!n.inBore && n !== tip && n !== neck) avoidNozzle(p,this.nozzle)
        projectPlate(n,this.plate,shift,hard,stick)
      }
      if (tip) {
        // A slight outlet imperfection breaks the symmetry of an exactly
        // vertical column. No lateral path, folding period or angle is prescribed.
        const depth = this.active.feed
        tip.p.set(.012*depth,this.nozzle-depth,.004*depth)
        if (neck) {
          const length = depth + spacing
          delta.set(.012*length,this.nozzle-length,.004*length)
          neck.p.lerp(delta,1-depth/spacing)
        }
      }
    }
    for (const n of nodes) {
      settleNode(n,movingTool || n === tip || n === neck)
    }
    for (let i=this.strands.length-1; i>=0; i--) {
      const strand = this.strands[i]
      yieldBends(strand.nodes,hard)
      const cut = findTear(strand,this.plate,hard)
      if (cut>=0) this.strands.splice(i,0,splitStrand(strand,cut))
    }
    if (nodes.length >= limit) {
      this.release()
      this.full = true
    }
  }
}
