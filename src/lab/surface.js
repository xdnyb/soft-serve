import * as T from 'three'
import { breakRatio, plateRadius, plateThickness, radius } from './rod.js'
import { fitCone } from './cone-contact.js'

export const sides = 36
export const defaultProfile = Array.from({length:sides}, (_,i) => {
  const a = 2*Math.PI*i/sides
  const r = 1 + .105*Math.cos(6*a) + .018*Math.cos(12*a)
  return [r*Math.cos(a), r*Math.sin(a)]
})

// One tube per connected piece. Each point keeps its own orientation over
// time so a bend near the nozzle can't rotate the flutes on the whole pile.
export function creamSurface(profile=defaultProfile) {
  const geometry = new T.BufferGeometry()
  geometry.userData.openRings = []
  geometry.userData.sides = sides
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({
    color: 0xfff2d9, roughness:.4, side:T.DoubleSide
  }))
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  const tangent = new T.Vector3(), normal = new T.Vector3(), binormal = new T.Vector3()
  const center = new T.Vector3(), offset = new T.Vector3(), side = new T.Vector3()
  const up = new T.Vector3(0,1,0)
  const rotation = new T.Quaternion()
  const frames = new WeakMap()
  let form, preview = false
  const previewNormal = new T.Vector3()
  const midTangent = new T.Vector3(), midNormal = new T.Vector3()
  function align(direction) {
    if (direction.lengthSq() < 1e-9) return
    direction.normalize()
    normal.applyQuaternion(rotation.setFromUnitVectors(tangent,direction))
    tangent.copy(direction)
  }
  function transport(node) {
    const frame = frames.get(node)
    if (!frame) {
      if (!preview) frames.set(node,{ tangent:tangent.clone(), normal:normal.clone() })
      return 0
    }
    // The export-only cropped pass must not change the ridge orientation
    // carried over from the complete strand on the next simulation step.
    const radial = preview ? previewNormal.copy(frame.normal) : frame.normal
    radial.applyQuaternion(rotation.setFromUnitVectors(frame.tangent,tangent))
    if (!preview) frame.tangent.copy(tangent)
    // Connect the nearest equivalent ridge of the sixfold profile.
    const angle = Math.atan2(binormal.crossVectors(normal,radial).dot(tangent),
      normal.dot(radial))
    const period = Math.PI/3
    const twist = angle - period*Math.round(angle/period)
    normal.applyAxisAngle(tangent,twist)
    return twist
  }
  let count, indices, positions, scratch, plate
  function allocate(rings) {
    if (positions?.count >= rings*sides) return
    geometry.dispose()
    positions = new T.BufferAttribute(new Float32Array(rings*sides*3),3).setUsage(T.DynamicDrawUsage)
    scratch = new Float32Array(positions.array.length)
    geometry.setAttribute('position',positions)
    geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(positions.array.length),3))
    // Long servings can cross the 16-bit vertex range even on a single strand.
    const Index = rings*sides>65535 ? Uint32Array : Uint16Array
    indices = new T.BufferAttribute(new Index(rings*sides*6),1).setUsage(T.DynamicDrawUsage)
    geometry.setIndex(indices)
  }
  const flatUp = new T.Vector3()
  function ring(p,size,flatten=0,first=false,axis=tangent,radial=normal) {
    if (first && size>0) geometry.userData.openRings.push(count)
    binormal.crossVectors(axis,radial)
    // Project gravity onto the cross section. Scale the two axes by
    // reciprocal factors to keep its area and the six ridges intact.
    flatUp.copy(up).addScaledVector(axis,-axis.y)
    const height = 1-flatten*flatUp.lengthSq()
    const spread = 1/height
    flatUp.normalize()
    for (let i=0; i<sides; i++) {
      const [u,v] = profile[i]
      offset.copy(radial).multiplyScalar(u*size).addScaledVector(binormal,v*size)
      const vertical = offset.dot(flatUp)
      offset.multiplyScalar(spread).addScaledVector(flatUp,vertical*(height-spread))
      positions.setXYZ(count,p.x+offset.x,p.y+offset.y,p.z+offset.z)
      const next = i === sides-1 ? count-sides+1 : count+1
      const j = count*6, triangles = indices.array
      if (first) triangles.fill(0,j,j+6)
      else {
        triangles[j] = count-sides
        triangles[j+1] = triangles[j+3] = next-sides
        triangles[j+2] = triangles[j+5] = count
        triangles[j+4] = next
      }
      count++
    }
  }

  // The collision proxy is narrower than the six flutes. Use a common
  // supporting plane for the whole ring, rotating around the rim from
  // top to side to underside. A hanging flute can then stay below y=0.
  function fitPlate(start) {
    // Opposite vertices remain symmetric after lengthwise smoothing.
    center.fromBufferAttribute(positions,start)
      .lerp(offset.fromBufferAttribute(positions,start+sides/2),.5)
    const {x,y,z} = center.sub(plate)
    if (y>2*radius || y< -plateThickness-2*radius) return
    const r = Math.sqrt(x*x+z*z)
    const outside = r-plateRadius
    if (outside>2*radius) return
    const top = y>=-plateThickness/2
    const vertical = top ? y : -plateThickness-y
    // Turn the plane over the rounded lip, including the small rings
    // at a torn tip whose centers can come very close to the corner.
    const lip = .15
    if (outside> -lip && vertical> -lip) {
      side.set(x*(outside+lip)/r,(top ? 1 : -1)*(vertical+lip),z*(outside+lip)/r).normalize()
    } else if (outside>vertical) {
      side.set(x/r,0,z/r)
    } else {
      side.set(0,top ? 1 : -1,0)
    }
    // Leave 0.4 mm radially for the triangles spanning adjacent rings
    // to cut the corner. Contact on the flat top still sits at y=0.
    const plane = side.dot(plate)+(plateRadius+.04)*Math.hypot(side.x,side.z)
      + (top ? 0 : -plateThickness*side.y)
    for (let j=start;j<start+sides;j++) {
      offset.fromBufferAttribute(positions,j)
      const gap = side.dot(offset)-plane
      if (gap<0) {
        offset.addScaledVector(side,-gap)
        positions.setXYZ(j,offset.x,offset.y,offset.z)
      }
    }
  }

  // Smooth *along* each ridge, never around the star profile or across
  // a tear. Pin the narrowest ring so a nearly broken neck stays fine.
  function smoothRidges(start,end) {
    const stride = sides*3
    const data = positions.array
    for (let pass=0;pass<2;pass++) {
      const src = pass ? scratch : data, dst = pass ? data : scratch
      for (let i=start*3;i<end*3;i++) {
        dst[i] = i<(start+sides)*3 || i>=(end-sides)*3 ? src[i] :
          .25*(src[i-stride]+2*src[i]+src[i+stride])
      }
    }
    // Work within this continuous section only, before fitting the wafer.
    // The long offscreen extension and the other side of a tear are excluded.
    form?.(positions,start,end)
  }

  // A broken end points towards the former neck, not necessarily along
  // the last intact link. Keep the flutes aligned through that turn.
  function tornCap(node,size,first) {
    const {p,tip,width} = node
    const cap = size*width
    if (first) ring(center.copy(p).add(tip.offset),0,0,true)
    else ring(center.copy(p).addScaledVector(tip.offset,.32),cap*.73,node.flatten)
    ring(center.copy(p).addScaledVector(tip.offset,.68),cap*.34,node.flatten)
    if (first) ring(center.copy(p).addScaledVector(tip.offset,.32),cap*.73,node.flatten)
    else ring(center.copy(p).add(tip.offset),0)
  }

  // A single control point has no tangent or neighboring cross sections.
  // Give it a full fluted profile matching the collision ellipsoid. The
  // ordinary tube smoothing would shrink both caps into a tiny pellet.
  function drawDrop(strand,height,axis,extension) {
    const {p,height:h} = strand.nodes[0]
    const {finish,radius:r} = strand
    const pinch = finish?.pinch ?? 0
    const open = 1-T.MathUtils.smoothstep(pinch,0,1)
    const width = r/Math.sqrt(h), depth = r*h
    const pull = finish ? finish.offset.y : height-p.y
    const top = T.MathUtils.lerp(pull+.08,1.45*depth,pinch)
    tangent.copy(axis).negate()
    normal.set(axis.y,-axis.x,0)
    function slice(y,scale,first=false) {
      ring(center.copy(p).addScaledVector(axis,y),width*scale,0,first)
    }
    if (extension) slice(top+extension,open,true)
    slice(top,open,!extension)
    slice(top*.62,.93-.49*pinch)
    slice(top*.29,.98-.18*pinch)
    slice(0,1)
    slice(-.41*depth,.96)
    slice(-.8*depth,.68)
    slice(-depth,0)
  }

  function drawStrand(strand, pouring, model, extension) {
    const nodes = strand.nodes
    if (!nodes.length) return
    const axis = pouring ? model.up : up
    if (nodes.length===1) return drawDrop(strand,model.nozzle,axis,extension)
    const tail = nodes.at(-1).p
    const {finish} = strand
    const size = strand.radius
    let start = count
    tangent.copy(axis).negate()
    normal.set(axis.y,-axis.x,0)
    if (pouring) {
      // The game hides the nozzle. Extend the first ring of the same
      // strand beyond the viewport, without adding mass to the solver.
      if (extension) ring(center.copy(model.outlet).addScaledVector(axis,extension),radius,0,true)
      start = count
      ring(center.copy(model.outlet).addScaledVector(axis,.08),radius,0,!extension)
    } else if (finish) {
      const {offset:pull,pinch} = finish
      align(side.copy(pull).negate())
      // The hidden column narrows with the tip. Keep the long extension
      // out of the spline filter or it will pull the shoulder up with it.
      const opening = 1-T.MathUtils.smoothstep(pinch,0,1)
      if (extension) {
        ring(center.copy(model.outlet).addScaledVector(model.up,extension),size*opening,0,true)
        start = count
      }
      ring(center.copy(tail).add(pull).addScaledVector(up,.08*opening),size*opening,0,!extension)
      // Carry the last bend into the base before turning up into the pull.
      const curve = finish.peak ? pinch*T.MathUtils.smoothstep(pull.y,.5,1.8) : 0
      side.subVectors(tail,nodes.at(-2).p)
      side.y = 0
      ring(center.copy(tail).addScaledVector(pull,.63).addScaledVector(side,.38*curve),
        size*(1-.74*pinch+.08*curve))
      ring(center.copy(tail).addScaledVector(pull,.3).addScaledVector(side,.58*curve),
        size*(1-.5*pinch+.14*curve))
    } else if (nodes.at(-1).tip) {
      align(side.copy(nodes.at(-1).tip.offset).negate())
      tornCap(nodes.at(-1),size,true)
    } else {
      if (nodes.length>1) align(side.subVectors(nodes.at(-2).p,tail))
      transport(nodes.at(-1))
      const cap = size*nodes.at(-1).width
      ring(center.copy(tail).addScaledVector(tangent,-cap*.7),0,0,true)
      ring(center.copy(tail).addScaledVector(tangent,-cap*.45),cap*.7,nodes.at(-1).flatten)
    }
    let previousSize, previousFlatten
    for (let i=nodes.length-1;i>=0;i--) {
      const p = nodes[i].p
      const a = nodes[i+1]?.p ?? p, b = nodes[i-1]?.p ?? p
      const distance = p.distanceTo(a)+p.distanceTo(b)
      const rest = (nodes[i+1]?.length ?? 0) + nodes[i].length
      // The solver already accounts for stretching at a neck.
      let scale = nodes[i].width<1 ? nodes[i].width :
        distance ? T.MathUtils.clamp(Math.sqrt(rest/distance),.72,1.13) : 1
      if (finish && i===nodes.length-1) scale *= 1-.28*finish.pinch
      // Uniform quadratic spline, sampled at knots and half-knots.
      if (i<nodes.length-1) {
        align(side.subVectors(p,a))
        midTangent.copy(tangent)
        midNormal.copy(normal)
      }
      // Use the unextended lengths at a turn. One long link shouldn't
      // swing the entire end section or drag its center into the waist.
      const incoming = 1/(nodes[i+1]?.draw ?? 1), outgoing = 1/nodes[i].draw
      side.subVectors(p,a).multiplyScalar(incoming).addScaledVector(offset.subVectors(b,p),outgoing)
      if (nodes[i].tip) side.addScaledVector(nodes[i].tip.offset,i===0 ? 1 : -1)
      if (finish && i===nodes.length-1) side.sub(finish.offset)
      align(side)
      const twist = transport(nodes[i])
      if (i<nodes.length-1) {
        midNormal.applyAxisAngle(midTangent,twist*.5)
        const average = (previousSize+size*scale)*.5
        const flatten = (previousFlatten+nodes[i].flatten)*.5
        if (nodes[i+1].draw>1) {
          const ratio = Math.max(1,p.distanceTo(a)/nodes[i+1].length)
          const waist = size/Math.sqrt(ratio)
          // Ease into the two tapered caps before the mesh separates.
          const pinch = T.MathUtils.smoothstep(ratio,breakRatio*.6,breakRatio)
          const shoulder = T.MathUtils.lerp(waist,average*.44,pinch)
          ring(center.lerpVectors(a,p,.3),shoulder,flatten,false,midTangent,midNormal)
          ring(center.lerpVectors(a,p,.5),waist*waist/average*(1-.9*pinch),flatten,false,midTangent,midNormal)
          smoothRidges(start,count)
          start = count-sides
          ring(center.lerpVectors(a,p,.7),shoulder,flatten,false,midTangent,midNormal)
        } else ring(center.lerpVectors(p,a,.5),average,flatten,false,midTangent,midNormal)
      }
      center.copy(p).multiplyScalar(1-.125*(incoming+outgoing))
        .addScaledVector(a,.125*incoming).addScaledVector(b,.125*outgoing)
      if (i===0 || i===nodes.length-1) center.copy(p)
      ring(center,size*scale,nodes[i].flatten)
      previousSize = size*scale
      previousFlatten = nodes[i].flatten
    }
    if (nodes[0].tip) {
      align(side.copy(nodes[0].tip.offset))
      tornCap(nodes[0],size,false)
    } else {
      const cap = size*nodes[0].width
      ring(center.copy(nodes[0].p).addScaledVector(tangent,cap*.5),cap*.78,nodes[0].flatten)
      ring(center.copy(nodes[0].p).addScaledVector(tangent,cap*.75),0)
    }
    smoothRidges(start,count)
  }

  function update(model,{extension=0,normals=true,strands=model.strands,readOnly=false,shape}={}) {
    form = shape
    preview = readOnly
    count = 0
    geometry.userData.openRings.length = 0
    plate = model.plate
    const rings = strands.reduce((sum,s)=>sum+(s.nodes.length===1 ? 7 : 2*s.nodes.length+3+
      (s.neck!=null ? 2 : 0)+(s.nodes[0]?.tip ? 1 : 0)+(s.nodes.at(-1)?.tip || s.finish ? 1 : 0)),0)
    if (rings) {
      allocate(Math.ceil((rings+(extension ? 1 : 0))/64)*64)
      const attached = model.active ?? model.pending
      for (const strand of strands) {
        const closing = strand===model.strands.at(-1) && strand.finish?.peak && strand.finish.pinch<1
        drawStrand(strand,strand===attached,model,strand===model.active || closing ? extension : 0)
      }
      for (let i=0;i<count;i+=sides) {
        if (model.container==='cone') fitCone(positions,i,sides,plate)
        else fitPlate(i)
      }
      indices.array.fill(0,count*6)
      indices.needsUpdate = positions.needsUpdate = true
      if (normals) geometry.computeVertexNormals()
      geometry.setDrawRange(0,count*6)
    }
    if (!count) geometry.setDrawRange(0,0)
    mesh.visible = count>0
  }
  return {mesh,update}
}
