import * as T from 'three'
import { radius } from './rod.js'

const sides = 36
const profile = Array.from({length:sides}, (_,i) => {
  const a = 2*Math.PI*i/sides
  const r = 1 + .105*Math.cos(6*a) + .018*Math.cos(12*a)
  return [r*Math.cos(a), r*Math.sin(a)]
})

// One tube per connected piece. Each point keeps its own orientation over
// time so a bend near the nozzle can't rotate the flutes on the whole pile.
export function creamSurface() {
  const geometry = new T.BufferGeometry()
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
      frames.set(node,{ tangent:tangent.clone(), normal:normal.clone() })
      return 0
    }
    frame.normal.applyQuaternion(rotation.setFromUnitVectors(frame.tangent,tangent))
    frame.tangent.copy(tangent)
    // Connect the nearest equivalent ridge of the sixfold profile.
    const angle = Math.atan2(binormal.crossVectors(normal,frame.normal).dot(tangent),
      normal.dot(frame.normal))
    const period = Math.PI/3
    const twist = angle - period*Math.round(angle/period)
    normal.applyAxisAngle(tangent,twist)
    return twist
  }
  let count, indices, positions
  function allocate(rings) {
    if (positions?.count >= rings*sides) return
    geometry.dispose()
    positions = new T.BufferAttribute(new Float32Array(rings*sides*3),3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',positions)
    geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(positions.array.length),3))
    indices = new T.BufferAttribute(new Uint16Array(rings*sides*6),1).setUsage(T.DynamicDrawUsage)
    geometry.setIndex(indices)
  }
  function ring(p,size,first=false,axis=tangent,radial=normal) {
    binormal.crossVectors(axis,radial)
    for (let i=0; i<sides; i++) {
      const [u,v] = profile[i]
      offset.copy(radial).multiplyScalar(u*size).addScaledVector(binormal,v*size)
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

  function drawStrand(strand, pouring, height) {
    const nodes = strand.nodes
    if (!nodes.length) return
    const tail = nodes.at(-1).p
    const size = strand.radius
    tangent.copy(up).negate()
    normal.set(1,0,0)
    if (pouring) {
      center.set(0,height+.08,0)
      ring(center,radius,true)
    } else {
      if (nodes.length>1) align(side.subVectors(nodes.at(-2).p,tail))
      transport(nodes.at(-1))
      const cap = size*nodes.at(-1).width
      ring(center.copy(tail).addScaledVector(tangent,-cap*.7),0,true)
      ring(center.copy(tail).addScaledVector(tangent,-cap*.45),cap*.7)
    }
    let previousSize
    for (let i=nodes.length-1;i>=0;i--) {
      const p = nodes[i].p
      const a = nodes[i+1]?.p ?? p, b = nodes[i-1]?.p ?? p
      const distance = p.distanceTo(a)+p.distanceTo(b)
      const rest = (nodes[i+1]?.length ?? 0) + nodes[i].length
      const scale = nodes[i].width*(distance ? T.MathUtils.clamp(Math.sqrt(rest/distance),.72,1.13) : 1)
      // Uniform quadratic spline, sampled at knots and half-knots.
      if (i<nodes.length-1) {
        align(side.subVectors(p,a))
        midTangent.copy(tangent)
        midNormal.copy(normal)
      }
      align(side.subVectors(b,a))
      const twist = transport(nodes[i])
      if (i<nodes.length-1) {
        midNormal.applyAxisAngle(midTangent,twist*.5)
        ring(center.lerpVectors(p,a,.5),(previousSize+size*scale)*.5,false,midTangent,midNormal)
      }
      center.copy(p).multiplyScalar(.75).addScaledVector(a,.125).addScaledVector(b,.125)
      if (i===0 || i===nodes.length-1) center.copy(p)
      ring(center,size*scale)
      previousSize = size*scale
    }
    const cap = size*nodes[0].width
    ring(center.copy(nodes[0].p).addScaledVector(tangent,cap*.5),cap*.78)
    ring(center.copy(nodes[0].p).addScaledVector(tangent,cap*.75),0)
  }

  function update(model) {
    count = 0
    const rings = model.strands.reduce((sum,s)=>sum+2*s.nodes.length+3,0)
    if (rings) {
      allocate(Math.ceil(rings/64)*64)
      for (const strand of model.strands) drawStrand(strand,strand===model.active,model.nozzle)
      indices.array.fill(0,count*6)
      indices.needsUpdate = positions.needsUpdate = true
      geometry.computeVertexNormals()
      geometry.setDrawRange(0,count*6)
    }
    mesh.visible = count>0
  }
  return {mesh,update}
}
