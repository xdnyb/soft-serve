import { Vector3, MathUtils, CatmullRomCurve3 } from 'three'
import { radius, plateRadius } from './rod.js'
import { creamSurface, sides } from './surface.js'
import { commonShell } from './shell.js'

// Fixed centerlines, in extrusion order. Use the lab's actual cross
// sections, caps, ridge smoothing and plate contact for the reference.
function sampleModel(sample) {
  const plate = new Vector3()
  const strands = []
  function strand(points,flatten,tip) {
    const curve = new CatmullRomCurve3(points)
    const nodes = curve.getSpacedPoints(Math.ceil(curve.getLength()/.22)).map((p,i,path)=>({
      p, length:i ? p.distanceTo(path[i-1]) : 0, flatten, width:1, draw:1
    }))
    const finish = tip && {pinch:1,offset:new Vector3(...tip)}
    strands.push({nodes,radius,finish})
  }
  if (sample==='layers') {
    // Overlap only part of the bottom strip. Its free end is a control.
    strand([[-2.3,.55,.12],[-1,.55,.28],[.5,.55,.25],[2.3,.55,-.12]].map(p=>new Vector3(...p)),.19)
    strand([[-1.2,1.61,-.12],[-.3,1.6,.16],[.8,1.62,.36],[1.6,1.74,.18]].map(p=>new Vector3(...p)),.1,[.71,.32,-.12])
  } else if (sample==='edge') {
    plate.z = -plateRadius
    strand([[-2,.55,-.7],[-.7,.55,-.62],[.55,.55,-.76],[1.9,.55,-.8]].map(p=>new Vector3(...p)),.18)
    strand([[-1.82,1.65,-.7],[-.75,1.6,-.56],[.12,1.51,-.34],[.96,1.17,.06],
      [1.36,.62,.38],[1.44,-.18,.52],[1.34,-.87,.57]].map(p=>new Vector3(...p)),.08,[-.24,-.76,.06])
  } else {
    const points = []
    for (let i=0;i<=84;i++) {
      const turn = i/28, a = turn*2*Math.PI-1.5
      const r = 1.56-.13*turn-.29*MathUtils.smoothstep(turn,1.75,3)
      const y = .56+1.07*Math.max(0,turn-.38)+.06*Math.sin(2*a)
      points.push(new Vector3(r*Math.cos(a)+.07*Math.sin(3*a),y,r*Math.sin(a)))
    }
    points.push(new Vector3(.68,3.48,-.46),new Vector3(.83,3.55,.06),
      new Vector3(.56,3.66,.59),new Vector3(.05,3.85,.73))
    strand(points,.14,[-.69,.81,-.2])
  }
  return {plate,strands}
}

// The surface traverses each strand backwards from the nozzle. Recover
// the order and distance along each strand so a fold can touch itself
// without treating neighboring sections of the same bend as a contact.
function sections(model,position) {
  const rings = []
  let order = 0
  for (const strand of model.strands) {
    const count = strand.nodes.length*2+3+(strand.finish ? 1 : 0)
    let distance = 0
    for (let i=0;i<count;i++) {
      const start = rings.length*sides
      const center = new Vector3(), vertex = new Vector3()
      for (let j=start;j<start+sides;j++) center.add(vertex.fromBufferAttribute(position,j))
      center.divideScalar(sides)
      if (i) distance += center.distanceTo(rings.at(-1).center)
      const cap = i<(strand.finish ? 3 : 2) || i>=count-2
      rings.push({center,start,strand,order:order+count-i,distance,cap})
    }
    order += count
  }
  return rings
}

function contactMap(rings,position) {
  const contacts = []
  const point = new Vector3(), toward = new Vector3(), contact = new Vector3()
  for (const ring of rings) {
    if (ring.cap) continue
    const neighbors = rings.filter(other=>
      !other.cap &&
      (other.strand!==ring.strand || Math.abs(other.distance-ring.distance)>2.5*radius) &&
      other.center.distanceToSquared(ring.center)<(2.08*radius)**2)
    if (!neighbors.length) continue
    for (let i=ring.start;i<ring.start+sides;i++) {
      point.fromBufferAttribute(position,i)
      // Average nearby sections to avoid a step as the nearest ring
      // changes. The weights vanish smoothly at the edge of the patch.
      contact.setScalar(0)
      let total = 0, order = 0
      for (const other of neighbors) {
        const d = point.distanceToSquared(other.center)
        if (d>=1.12**2) continue
        const influence = (1.12**2-d)**4
        total += influence
        contact.addScaledVector(other.center,influence)
        order += other.order*influence
      }
      if (!total) continue
      contact.divideScalar(total)
      const axis = toward.subVectors(contact,ring.center).normalize()
      const distance = ring.center.distanceTo(contact)
      const gap = point.distanceTo(contact)
      const radial = point.sub(ring.center)
      const depth = radial.dot(axis)
      if (depth<=0) continue
      // Use the facing sector only. Fade out towards the exposed ridges.
      const facing = depth/radial.length()
      const weight = MathUtils.smoothstep(facing,.18,.84)*
        (1-MathUtils.smoothstep(gap,.72,1.12))*
        (1-MathUtils.smoothstep(distance,1.21,1.47))
      if (!weight) continue
      const outward = radial.addScaledVector(axis,-depth)
      outward.divideScalar(Math.sqrt(outward.lengthSq()+.04))
      contacts.push({i,axis:axis.clone(),outward,depth,weight,distance,older:ring.order<order/total})
    }
  }
  return contacts
}

function localSurface(base,contacts,shape,lighting,older) {
  const geometry = base.clone()
  const {position,normal} = geometry.attributes
  const v = new Vector3()
  if (shape) {
    for (const c of contacts) {
      const w = c.weight*(older ? (c.older ? 1.16 : .84) : 1)
      // Flatten the contacting faces and spread the shoulder sideways.
      const overlap = MathUtils.clamp(c.depth-c.distance*.5,0,.2)
      v.fromBufferAttribute(position,c.i)
        .addScaledVector(c.axis,-.72*w*overlap)
        .addScaledVector(c.outward,.20*w*(1-MathUtils.smoothstep(c.depth,.55,.76)))
      position.setXYZ(c.i,v.x,v.y,v.z)
    }
    geometry.computeVertexNormals()
  }
  if (lighting) {
    for (const c of contacts) {
      // Reduce the opposing normal components at the seam. Keep the
      // groove visible even when both pieces meet at a steep angle.
      v.fromBufferAttribute(normal,c.i).lerp(c.outward,.77*c.weight).normalize()
      normal.setXYZ(c.i,v.x,v.y,v.z)
    }
  }
  return geometry
}

export function comparisonSample(sample) {
  const model = sampleModel(sample)
  const {mesh,update} = creamSurface()
  update(model)
  mesh.material.dispose()
  const base = mesh.geometry
  const rings = sections(model,base.attributes.position)
  const contacts = contactMap(rings,base.attributes.position)
  const cache = new Map([['original',base]])
  return {
    plate:model.plate,
    target:new Vector3(0,sample==='swirl' ? 2.38 : sample==='edge' ? .36 : 1.18,0),
    geometry(mode,older=false) {
      const shape = mode==='shape' || mode==='both'
      const key = mode+(shape && older ? '-older' : '')
      if (!cache.has(key)) {
        cache.set(key,mode==='shell' ? commonShell(base) :
          localSurface(base,contacts,shape,mode==='light' || mode==='both',older))
      }
      return cache.get(key)
    },
    dispose() { for (const geo of cache.values()) geo.dispose() }
  }
}
