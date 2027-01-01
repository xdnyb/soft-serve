import { Vector3 } from 'three'
import { coneRadius, insideBowl, projectCone } from './cone-contact.js'

// cm, seconds, cm³ (= mL). Each node owns the link to its predecessor.
// Material is added at the nozzle, never by resampling a hand trajectory.
export const radius = .72
export const plateRadius = 4.65
export const plateThickness = .43
export const defaults = { flow: 14, stiffness: 25, adhesion: 65, gap: 6, bonding: true }
export const step = 1 / 120
export const spacing = .44
export const area = Math.PI * radius ** 2
const gravity = 220
const spillDepth = -6
// Allow room for flutes and torn tips below the live shell's sampling floor.
export const shellFloor = -10
const recycleBelow = shellFloor-2*radius
const tipRecovery = .22
// A small amount can cling to the lip between taps. No flow while held
// there. Once it starts to pinch off it cannot be reclaimed by a new pour.
const lipTime = .23
export const breakRatio = 4.7
export const limit = 260
const delta = new Vector3()
const curvature = new Vector3()

function node(position, length, speed) {
  return {
    p: position, old: position.clone(), v: new Vector3(0,-speed,0),
    length, lambda: 0, bend: new Vector3(), rest: new Vector3(),
    strainTime: 0, draw: 1, width: 1, tip: null,
    neighbors: new Set(), gripScale: 1, softness: 0, overhang: 0,
    load: 0, flatten: 0, imprint: 0, lateral: new Vector3(), height: 1,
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
    // Keep the metered length separate from the stretched distance.
    const correction = (b.length*b.draw - distance - alpha*b.lambda) / (2 + alpha)
    b.lambda += correction
    b.p.addScaledVector(delta,correction/distance)
    a.p.addScaledVector(delta,-correction/distance)
  }
  for (let i = 1; i < nodes.length-1; i++) {
    const a = nodes[i-1], b = nodes[i], c = nodes[i+1]
    // A thinning neck bends freely. Don't fight its extra length by
    // forcing the node to stay halfway between its neighbors.
    const draw = Math.max(b.draw,c.draw)
    const alpha = draw===1 ? bendAlpha*(1+4*b.overhang) : bendAlpha*draw**4
    curvature.copy(a.p).add(c.p).addScaledVector(b.p,-2).sub(b.rest)
      .addScaledVector(b.bend,alpha).multiplyScalar(-1/(6+alpha))
    b.bend.add(curvature)
    a.p.add(curvature)
    b.p.addScaledVector(curvature,-2)
    c.p.add(curvature)
  }
}

function yieldBends(nodes, stiffness) {
  for (let i = 1; i < nodes.length-1; i++) {
    const b = nodes[i]
    if (b.sleeping || b.draw>1 || nodes[i+1].draw>1) continue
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

// Accumulated normal corrections measure the compressive load during this
// step. Share pressure across a short length so individual contacts don't
// leave bead-shaped dents. The permanent set grows more slowly than the
// elastic response and survives unloading.
function deform(nodes, hard) {
  const weight = gravity*step**2
  // A detached drop can spread in both horizontal directions. Let its
  // weight flatten the base instead of stacking rigid spheres.
  const drop = nodes.length===1 && !!nodes[0].strand.finish
  const capacity = drop ? .61-.32*hard : .38-.22*hard
  for (let i=0; i<nodes.length; i++) {
    const n = nodes[i]
    const prev = nodes[i-1] ?? n, next = nodes[i+1] ?? n
    const pressure = (.5*n.load+.25*(prev.load+next.load))/weight
    // Under a sustained pour on one spot, loaded folds directly below
    // the stream can spread farther. Don't flatten a free or falling end.
    const local = drop ? 0 : n.softness
    const compression = (capacity+.18*local)*pressure/(pressure+(drop ? .75 : 2-local))
    const target = Math.max(n.imprint,compression)
    const change = target-n.flatten
    // A firm strand has less travel. A fixed threshold can swallow most
    // of its rebound. Wake locally so the center follows the new thickness
    // and drawing continues until both the shape and position have settled.
    if (n.sleeping) {
      if (Math.abs(change)<.14*capacity) continue
      n.sleeping = false
      n.quiet = 0
    }
    n.flatten += change * (change>0 ? .085 : .045)
    n.imprint += Math.max(0,n.flatten*(.68-.28*hard)-n.imprint)*.055
  }
}

// Approximate the compressed strand by an ellipsoid. It spreads across
// the strand, never along its length. Keep the existing soft overlap.
function contactRadius(n,normal) {
  const radius = n.strand.radius*n.width
  if (n.strand.nodes.length===1) {
    const h = n.height
    return radius/Math.sqrt(h+(1/(h*h)-h)*normal.y**2)
  }
  if (n.height===1) return radius
  const sideways = normal.dot(n.lateral)
  // A compressed contact patch has less give than the original ridges.
  const h = 1-.8*(1-n.height)
  return radius/Math.sqrt(1+(1/(h*h)-1)*normal.y**2+.5*(h*h-1)*sideways**2)
}

function projectContact(a,b,compression,stick) {
  delta.subVectors(a.p,b.p)
  const d = delta.length()
  if (!d) return
  delta.divideScalar(d)
  const rest = (contactRadius(a,delta)+contactRadius(b,delta))*compression
  if (d >= rest + .04*stick) return
  const push = Math.max(-.0007*stick,(rest-d)*.45)
  if (push>0) {
    const load = push*Math.abs(delta.y)
    a.load += load
    b.load += load
  }
  a.p.addScaledVector(delta,push)
  b.p.addScaledVector(delta,-push)
  // Resist tangential slip between touching strands.
  curvature.subVectors(a.p,a.old).sub(b.p).add(b.old)
  curvature.addScaledVector(delta,-curvature.dot(delta))
  const grip = (.025+stick*.19)*Math.min(a.gripScale,b.gripScale)
  a.p.addScaledVector(curvature,-grip)
  b.p.addScaledVector(curvature,grip)
}

// Keep a few breakable contacts per node, including between separate pours.
// Use node identities: indices change when an overhanging strand tears.
const maxNeighbors = 3
function unbond(bonds,i) {
  const {a,b} = bonds[i]
  a.neighbors.delete(b)
  b.neighbors.delete(a)
  bonds.splice(i,1)
}

function updateBonds(bonds,pairs,compression,stick,coneCenter) {
  const falling = p=>p.y<0 && !(coneCenter && insideBowl(p,coneCenter))
  for (let i=bonds.length-1; i>=0; i--) {
    const bond = bonds[i], {a,b,axis} = bond
    delta.subVectors(a.p,b.p)
    const distance = delta.length()
    const reach = (contactRadius(a,axis)+contactRadius(b,axis))*compression
    const opening = distance-reach
    // Release when pulled apart or sheared more than about 45 degrees.
    const maxOpening = reach*(.08+.18*stick)
    if (opening>maxOpening || (opening>.025 && !bond.strength) || delta.dot(axis)<distance*.7 ||
        a.width<.95 || b.width<.95 || falling(a.p) || falling(b.p)) {
      unbond(bonds,i)
      continue
    }
    // Build strength over time under compression. Yield gradually in shear.
    if (opening<=.025) {
      const pressure = Math.min(2,(a.load+b.load)/(gravity*step**2))
      bond.strength = Math.min(1,bond.strength+step*(2+2*pressure))
    } else bond.strength = Math.max(0,bond.strength-step*3)
    if (distance && (!a.sleeping || !b.sleeping)) {
      axis.lerp(delta.divideScalar(distance),step*2*(1-bond.strength)).normalize()
    }
    bond.reach = reach
    bond.grip = Math.min(a.gripScale,b.gripScale)*stick*bond.strength**2*(1-Math.max(0,opening)/maxOpening)
  }
  for (let i=0; i<pairs.length; i+=2) {
    const a = pairs[i], b = pairs[i+1]
    if (a.neighbors.size>=maxNeighbors || b.neighbors.size>=maxNeighbors ||
        a.neighbors.has(b) || a.inBore || b.inBore || a.width<1 || b.width<1 ||
        falling(a.p) || falling(b.p) || (a.strand===b.strand && a.index-b.index<6)) continue
    // Passing strands have too little time to stick. Compare their motion
    // relative to one another, independent of how fast the plate moves.
    if (a.v.distanceToSquared(b.v)>4) continue
    delta.subVectors(a.p,b.p)
    const distance = delta.length()
    if (!distance) continue
    delta.divideScalar(distance)
    const reach = (contactRadius(a,delta)+contactRadius(b,delta))*compression
    if (distance>reach+.008) continue
    a.neighbors.add(b)
    b.neighbors.add(a)
    bonds.push({a,b,axis:delta.clone(),reach,strength:0,grip:0})
  }
}

function solveBond({a,b,axis,reach,grip}) {
  if (!grip) return
  delta.subVectors(a.p,b.p)
  // Resist sliding and opening, leaving compression to the contact solver.
  delta.addScaledVector(axis,-Math.min(reach,delta.dot(axis)))
  const pull = grip*Math.min(.26,.018/Math.max(1e-6,delta.length()))
  a.p.addScaledVector(delta,-pull)
  b.p.addScaledVector(delta,pull)
}

// Rounded lower edge of the nozzle. The emerging material immediately
// inside the bore is handled by the feed constraint instead.
function avoidNozzle(p, height, radius) {
  if (p.y < height-radius) return
  const r = Math.hypot(p.x,p.z)
  const wall = .86 + .28*Math.min(1.9,Math.max(0,p.y-height))
  if (r >= wall+radius) return
  if (r <= wall) {
    p.y = height-radius
  } else if (p.y < height) {
    const scale = radius / Math.hypot(r-wall,height-p.y)
    if (scale<=1) return
    const outer = (wall+(r-wall)*scale)/r
    p.x *= outer
    p.z *= outer
    p.y = height-(height-p.y)*scale
  } else {
    p.x *= (wall+radius)/r
    p.z *= (wall+radius)/r
  }
}

// The solver works in rim coordinates. Rotate just the nozzle constraint
// into the vertical frame, leaving the wafer and its contact mask fixed.
const vertical = new Vector3()
function avoidTiltedNozzle(p,up,head,radius) {
  vertical.set(p.x*up.y-p.y*up.x,p.dot(up),p.z)
  const x = vertical.x, y = vertical.y
  avoidNozzle(vertical,head,radius)
  p.x += (vertical.x-x)*up.y+(vertical.y-y)*up.x
  p.y += (vertical.y-y)*up.y-(vertical.x-x)*up.x
  p.z = vertical.z
}

// Project onto the nearest part of the solid plate. Outside the rim the
// contact normal turns continuously from up to sideways to down.
function projectPlate(n,plate,shift,hard,stick) {
  const {p,old} = n
  const pad = n.strand.radius*(.81+.14*hard)*(1-.8*(1-n.height))
  const reach = pad+.02*stick
  if (p.y > reach || p.y < -plateThickness-pad) return
  const x = p.x-plate.x, z = p.z-plate.z
  const r = Math.sqrt(x*x+z*z)
  const outside = r-plateRadius
  if (outside > reach) return
  if (outside <= 0) {
    if (old.y >= 0) {
      n.load += Math.max(0,pad-p.y)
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

// Once a link stretches, its ends can straddle the entire plate. Keep
// the part crossing the slab outside the rim, even after a sideways drag.
function projectNeck(strand,plate,cone) {
  if (strand.neck == null) return
  const b = strand.nodes[strand.neck], a = strand.nodes[strand.neck-1]
  const low = a.p.y < b.p.y ? a.p : b.p
  const high = low === a.p ? b.p : a.p
  if (low.y>=0 || high.y<=-plateThickness || high.y===low.y) return
  if (cone && insideBowl(low,plate)) return
  const rim = cone ? coneRadius : plateRadius
  const dy = high.y-low.y
  const start = Math.max(0,(-plateThickness-low.y)/dy)
  const end = Math.min(1,-low.y/dy)
  const x = low.x-plate.x, z = low.z-plate.z
  const dx = high.x-low.x, dz = high.z-low.z
  // Closest point to the plate axis within the crossing interval.
  const nearest = -(x*dx+z*dz)/Math.max(1e-12,dx*dx+dz*dz)
  const t = Math.max(start,Math.min(end,nearest))
  delta.set(x+t*dx,0,z+t*dz)
  const r = delta.length()
  const clearance = strand.radius*.82/Math.sqrt(b.draw)
  if (r>=rim+clearance || !r) return
  const push = (rim+clearance-r)/(r*((1-t)**2+t*t))
  low.addScaledVector(delta,(1-t)*push)
  high.addScaledVector(delta,t*push)
}

// Concentrate yielding in one link at the rim. A thinner section bears
// more stress for the same pull. If supported again, it relaxes instead.
function drawNeck(strand,plate,hard,rim) {
  const {nodes,neck:i} = strand
  const a = nodes[i-1], b = nodes[i]
  const outside = ((a.p.x+b.p.x)*.5-plate.x)**2+((a.p.z+b.p.z)*.5-plate.z)**2 > rim**2
  // Smooth signed tension: the constraints can alternate push and pull
  // as the tip hangs at rest. Only the net pull should extend it.
  const load = -b.lambda/(gravity*step**2*(5+4*hard))
  strand.pull = outside ? strand.pull+.25*(load-strand.pull) : 0
  const stress = strand.pull*b.draw
  const rate = Math.max(-2,Math.min(3,stress-.38)*(7-3*hard))
  b.draw = Math.max(1,Math.min(5,b.draw+step*rate))
  if (b.draw===1) {
    b.strainTime = 0
    strand.neck = null
  }
  // Each end shares one drawn link and one ordinary one. Approximate
  // volume conservation by scaling radius as 1/sqrt(local length ratio).
  const ratio = a.p.distanceTo(b.p)/b.length
  a.width = b.width = b.draw===1 ? 1 : Math.sqrt(2/(1+Math.max(1,ratio)))
  return ratio>=breakRatio && stress>.45 ? i : -1
}

// Leave half the drawn link on each piece. After tearing, take up some
// slack without injecting an impulse into the already deposited strand.
function retractTip(n) {
  const tip = n.tip
  tip.age = Math.min(tipRecovery,tip.age+step)
  const remaining = (1-tip.age/tipRecovery)**3
  tip.offset.copy(tip.initial).multiplyScalar(.58+.42*remaining)
  n.width = .86+(tip.width-.86)*remaining
}

// A short, unmetered surface extension of the last deposited section.
// The valve closes immediately. The thin film at the lip draws out as
// the existing strand falls away, without pulling the pile back up.
function finishPour(strand,outlet,restart) {
  const end = strand.nodes.at(-1), finish = strand.finish
  if (!finish || finish.done) return
  if (finish.pinch<1) {
    finish.age += step
    finish.offset.subVectors(outlet,end.p)
    const stretch = (finish.offset.length()-strand.feed)/1.2
    finish.pinch = restart ? 1 : Math.min(1,Math.max(finish.pinch,stretch,finish.age/.14))
    if (finish.pinch<1) return
    finish.age = 0
    finish.release = finish.offset.clone()
  }
  // Curl towards the last link as the point settles. No fixed world
  // direction: sideways motion and the last fold determine the result.
  finish.age += step
  const t = Math.min(1,finish.age/.24)
  const along = strand.nodes.length===1 ? delta.set(0,1,0) :
    delta.subVectors(end.p,strand.nodes.at(-2).p).normalize()
  const length = finish.release.length()
  finish.offset.copy(finish.release).multiplyScalar(.48)
    .addScaledVector(along,.52*length)
  finish.offset.y -= .22*length
  finish.offset.lerp(finish.release,(1-t)**3)
  finish.done = t===1
}

function closeValve(strand,outlet) {
  const offset = outlet.clone().sub(strand.nodes.at(-1).p)
  strand.finish = {offset,age:0,pinch:0,done:false}
}

// A hanging loop can carry tension briefly, but can't tow the whole
// deposit off the plate. Only neck a loaded link beyond the support edge.
function findTear(strand,plate,hard,rim) {
  const {nodes} = strand
  if (strand.neck!=null) return drawNeck(strand,plate,hard,rim)
  const threshold = .07+.05*hard
  // A stream missing the plate has no deposit to pull on. Shed the
  // weight of long spills below the visible area, not under the nozzle.
  // A second pour may hang from a bonded layer without touching the
  // wafer itself. Its tail still bears weight and can tear at the rim.
  const supported = nodes.some(n=>{
    if (n.contact) return true
    if (rim===coneRadius) {
      for (const other of n.neighbors) if (other.strand!==strand) return true
    }
    return false
  })
  let weakest = -1
  for (let i=3; i<=nodes.length-3; i++) {
    const a = nodes[i-1], b = nodes[i]
    const x = (a.p.x+b.p.x)/2-plate.x
    const z = (a.p.z+b.p.z)/2-plate.z
    const outside = x*x+z*z > rim**2
    const stretch = a.p.distanceTo(b.p)/b.length-1
    const hanging = Math.max(a.p.y,b.p.y) < (supported ? 2*radius : spillDepth)
    // Even a nearly stationary tail can hang under substantial tension.
    // The XPBD multiplier divided by dt² estimates the load per unit mass.
    const crossesTop = (a.p.y<0) !== (b.p.y<0)
    // On the curved cone a tail can take most of the load above the
    // lip, well beyond the wall. Probe there too, including after settling.
    const exposed = supported && Math.min(a.overhang,b.overhang)===1
    // On a tall serving a sideways sweep can stretch a bridge long
    // before it sags below the lip. Let that free span yield as well.
    const bridge = exposed && x*x+z*z > (rim+1.75*radius)**2
    const load = crossesTop || exposed ? -b.lambda/(gravity*step**2) : 0
    const stress = Math.max(stretch/threshold,load/(5+4*hard))
    if (outside && (hanging || bridge) && b.lambda < 0 && stress > 1) {
      b.strainTime += step * Math.min(2,stress)
    } else {
      b.strainTime = Math.max(0,b.strainTime-step*2)
    }
    if (b.strainTime>0 && (weakest<0 || b.strainTime>nodes[weakest].strainTime)) weakest = i
  }
  if (weakest<0) return -1
  // Separate long misses below the screen without drawing a tip.
  if (!supported) return nodes[weakest].strainTime>=.16 ? weakest : -1
  if (nodes[weakest].strainTime>=.045) {
    strand.neck = weakest
    strand.pull = 1
  }
  return -1
}

// Keep the nozzle end as the active strand. Divide the torn link's
// rest length between the two caps, without emitting any new material.
function splitStrand(strand,index) {
  const nodes = strand.nodes.splice(0,index)
  const head = strand.nodes[0]
  const tail = nodes.at(-1)
  if (head.draw>1) {
    const offset = head.p.clone().sub(tail.p).multiplyScalar(.5)
    for (const n of [tail,head]) {
      const initial = n===tail ? offset : offset.clone().negate()
      n.tip = {initial,offset:initial.clone(),width:n.width,age:0}
    }
    head.draw = 1
  }
  strand.neck = null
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
  constructor(container='plate',nodeLimit=limit) {
    this.nodeLimit = nodeLimit
    this.container = container
    this.settings = {...defaults}
    this.clear()
  }

  clear() {
    this.plate = new Vector3()
    this.target = new Vector3()
    this.strands = []
    this.bonds = []
    this.volume = this.discardedVolume = this.seconds = this.remainder = 0
    this.active = null
    this.pending = null
    this.lipRemaining = 0
    this.exitBias = {x:0,z:0}
    this.full = false
    this.nozzle = this.settings.gap
    this.up = new Vector3(0,1,0)
    this.outlet = new Vector3(0,this.nozzle,0)
  }

  press() {
    if (this.active || this.full) return
    if (this.pending) {
      this.active = this.pending
      this.pending = null
      this.lipRemaining = 0
      return
    }
    this.active = { nodes: [], feed: 0, headLength: 0, length: 0, radius: 0 }
    this.strands.push(this.active)
  }

  release() {
    if (!this.active) return
    const {nodes} = this.active
    if (!nodes.length) this.strands.pop()
    else if (nodes.length<3) {
      this.pending = this.active
      this.lipRemaining = lipTime
    } else closeValve(this.active,this.outlet)
    this.active = null
  }

  updateFinish(strand) {
    finishPour(strand,this.outlet,!!this.active)
  }

  advance(dt) {
    this.remainder += dt
    while (this.remainder >= step - 1e-10) {
      this.tick()
      this.remainder -= step
    }
  }

  get moving() {
    return !!this.active || !!this.pending || !this.plate.equals(this.target) || this.nozzle !== this.settings.gap
      || this.strands.some(s=>(s.finish && !s.finish.done) || s.nodes.some(n=>n.p.y>=recycleBelow &&
        (!n.sleeping || n.tip?.age<tipRecovery)))
  }

  tick() {
    const cone = this.container==='cone'
    const rim = cone ? coneRadius : plateRadius
    const {flow, gap, stiffness, adhesion, bonding} = this.settings
    const hard = stiffness / 100
    const stick = adhesion / 100
    const shift = new Vector3().subVectors(this.target,this.plate).clampLength(0,step*25)
    const movingTool = shift.lengthSq()>0 || this.nozzle !== gap
    this.plate.add(shift)
    this.nozzle += Math.max(-step*8,Math.min(step*8,gap-this.nozzle))
    const {up,outlet} = this
    const head = this.nozzle/up.y
    outlet.copy(up).multiplyScalar(head)

    if (this.pending) {
      this.lipRemaining -= step
      if (this.lipRemaining<=0) {
        closeValve(this.pending,outlet)
        this.pending = null
      }
    }
    if (this.active) {
      const strand = this.active
      const speed = flow / area
      this.seconds += step
      this.volume += step * flow
      strand.length += step * speed
      // Bound the radius by the metered volume until the bore fills.
      strand.radius = Math.min(radius,Math.cbrt(.75*radius**2*strand.length))
      strand.feed += step * speed
      if (!strand.nodes.length || strand.feed >= spacing) {
        const length = strand.nodes.length ? spacing : 0
        strand.feed -= length
        const fresh = node(outlet.clone(),length,speed)
        if (up.x) fresh.v.copy(up).multiplyScalar(-speed)
        strand.nodes.push(fresh)
      }
    }

    const nodes = []
    for (const strand of this.strands) {
      const landing = cone && strand.finish && strand.nodes.some(n=>n.contact)
      for (const [i,n] of strand.nodes.entries()) {
        if (n.tip && n.tip.age<tipRecovery) retractTip(n)
        // Read both neighbors before prediction. A vertical segment bends
        // under an axial load, while a horizontal one can also flatten.
        const a = strand.nodes[i-1]?.old ?? n.p, b = strand.nodes[i+1]?.p ?? n.p
        n.lateral.set(b.z-a.z,0,a.x-b.x)
        const horizontal = n.lateral.lengthSq()
        n.height = strand.nodes.length===1 ? 1-n.flatten :
          1-n.flatten*horizontal/Math.max(.01,a.distanceToSquared(b))
        n.lateral.normalize()
        n.load = 0
        n.old.copy(n.p)
        n.lambda = 0
        n.bend.setScalar(0)
        if (cone) {
          // Folds can slide past each other under the rim. Beyond the
          // lip, a long unsupported fold yields before a short curl does.
          const r = Math.hypot(n.p.x-this.plate.x,n.p.z-this.plate.z)
          n.overhang = Math.min(1,Math.max(0,(r-coneRadius-.2)/radius))
          const depth = Math.min(1,Math.max(0,-n.p.y/radius))
          // Ease shear under the stream so loaded layers can slide apart.
          // Measure from the tilted outlet axis and fade near the wafer.
          n.softness = 0
          if (this.settling && !n.inBore && n.p.y>0) {
            const x = n.p.x*up.y-n.p.y*up.x
            const weight = Math.max(0,1-(x*x+n.p.z*n.p.z)/(3*radius)**2)
            n.softness = this.settling*weight*Math.min(1,n.p.y/radius)
          }
          n.gripScale = (1-.7*depth)*(1-.96*n.overhang)*(1-.9*n.softness)
        }
        n.v.addScaledVector(up,-gravity*step)
        // Resist a fast collapse of the released column over the bowl.
        // Slow settling and free spills retain their usual damping.
        if (landing && n.p.y>0 && n.v.y < -6) {
          n.v.y *= 1-(1-n.overhang)*Math.min(.2,(-n.v.y-6)*.04)
        }
        n.v.multiplyScalar(.965)
        n.p.addScaledVector(n.v,step)
        n.index = i
        n.strand = strand
        n.contact = false
        nodes.push(n)
      }
    }
    // On tall servings, skip whole stretches outside the contact distance.
    // Keep the same pair order for the iterative solver and movie replay.
    const block = 16
    const bands = nodes.length>limit ? [] : null
    if (bands) {
      for (let i=0;i<nodes.length;i+=block) {
        let low = Infinity, high = -Infinity
        for (let j=i;j<Math.min(i+block,nodes.length);j++) {
          low = Math.min(low,nodes[j].p.y)
          high = Math.max(high,nodes[j].p.y)
        }
        bands.push(low-2,high+2)
      }
    }
    const pairs = []
    const compression = .825+.11*hard
    for (let i=0; i<nodes.length; i++) {
      const a = nodes[i]
      for (let j=0; j<i; j++) {
        if (bands && j%block===0) {
          const band = 2*j/block
          if (a.p.y<bands[band] || a.p.y>bands[band+1]) {
            j += block-1
            continue
          }
        }
        const b = nodes[j]
        if (a.strand === b.strand && a.index-b.index < 4) continue
        if (a.p.distanceToSquared(b.p) < 4) pairs.push(a,b)
      }
    }

    // Discard disabled or removed contacts before they can exert a force.
    for (let i=this.bonds.length-1; i>=0; i--) {
      const {a,b} = this.bonds[i]
      if (!bonding || !stick || !this.strands.includes(a.strand) || !this.strands.includes(b.strand)) {
        unbond(this.bonds,i)
      }
    }
    const attached = this.active ?? this.pending
    const tip = attached?.nodes.at(-1)
    const neck = attached?.nodes.at(-2)
    const bendAlpha = 14 * Math.pow(.025,hard)
    for (let pass=0; pass<10; pass++) {
      for (const strand of this.strands) solveLinks(strand.nodes,bendAlpha)
      for (const bond of this.bonds) solveBond(bond)
      for (let i=0; i<pairs.length; i+=2) {
        const a = pairs[i], b = pairs[i+1]
        projectContact(a,b,compression,stick)
      }
      for (const n of nodes) {
        const p = n.p
        // A severed end can be pressed sideways inside the opening.
        // Ease it past the lip before applying the outer wall constraint.
        const clearance = n.strand.radius
        if (n.inBore) {
          const height = p.dot(up)
          if (n.strand !== attached && height > head-clearance) {
            p.addScaledVector(up,Math.min(0,Math.max(head-clearance,n.old.dot(up)-step*8)-height))
          }
          if (p.dot(up)<=head-clearance ||
              (n.strand === attached && (p.x*up.y-p.y*up.x)**2+p.z*p.z > .09)) n.inBore = false
        }
        if (!n.inBore && n !== tip && n !== neck) {
          const y = p.y
          if (up.x) avoidTiltedNozzle(p,up,head,clearance)
          else avoidNozzle(p,this.nozzle,clearance)
          n.load += Math.max(0,y-p.y)
        }
        if (cone) projectCone(n,this.plate,shift,hard,stick)
        else projectPlate(n,this.plate,shift,hard,stick)
      }
      for (const strand of this.strands) projectNeck(strand,this.plate,cone)
      if (tip) {
        // A slight outlet imperfection breaks the symmetry of an exactly
        // vertical column. No lateral path, folding period or angle is prescribed.
        const depth = attached.feed
        // A small start-up deflection decays over the first few cm.
        // A perfectly fixed inclination locks successive folds in one plane.
        const tiltX = cone ? .004+.028*Math.exp(-attached.length/2)+this.exitBias.x : .012
        const tiltZ = cone ? -.012+this.exitBias.z : .004
        tip.p.copy(outlet).addScaledVector(up,-depth)
        tip.p.x += tiltX*depth
        tip.p.z = tiltZ*depth
        if (neck) {
          const length = depth + spacing
          delta.copy(outlet).addScaledVector(up,-length)
          delta.x += tiltX*length
          delta.z = tiltZ*length
          neck.p.lerp(delta,1-depth/spacing)
        }
      }
    }
    for (const n of nodes) {
      settleNode(n,movingTool || n === tip || n === neck)
    }
    if (bonding && stick) updateBonds(this.bonds,pairs,compression,stick,cone ? this.plate : null)
    for (let i=this.strands.length-1; i>=0; i--) {
      const strand = this.strands[i]
      deform(strand.nodes,hard)
      yieldBends(strand.nodes,hard)
      this.updateFinish(strand)
      const cut = findTear(strand,this.plate,hard,rim)
      if (cut>=0) this.strands.splice(i,0,splitStrand(strand,cut))
    }
    // Count only live material. Never trim a strand still carrying tension
    // across the rim. Bonds below the vessel have already been released.
    let live = nodes.length
    for (let i=this.strands.length-1; i>=0; i--) {
      const strand = this.strands[i]
      if (strand===this.active || strand===this.pending ||
          !strand.nodes.every(n=>n.p.y<recycleBelow)) continue
      this.discardedVolume += strand.length*area
      live -= strand.nodes.length
      this.strands.splice(i,1)
    }
    this.full = live >= this.nodeLimit
    if (this.full) this.release()
  }
}
