import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { volumeSampler } from './volume.js'

// Smooth the union in three separable passes, then extract one outer
// skin. Keep only the resulting triangles in the comparison cache.
export function commonShell(base) {
  const n = 96
  const bounds = new Box3()
  const point = new Vector3()
  for (let i=0;i<base.drawRange.count;i++) {
    bounds.expandByPoint(point.fromBufferAttribute(base.attributes.position,base.index.getX(i)))
  }
  const size = bounds.getSize(point)
  const cell = Math.max(size.x,size.y,size.z)/(n-12)
  // A tiny off-grid shift avoids double counting symmetric edge hits.
  const center = bounds.getCenter(new Vector3()).addScaledVector(new Vector3(.0123,.0231,0),cell)
  const mc = new MarchingCubes(n,undefined,false,false,100000)
  const {field} = mc
  const origin = center.clone().addScalar(-n*cell/2)
  volumeSampler()(base,field,n,n,n,origin,cell)
  const tmp = new Float32Array(field.length)
  for (const stride of [1,n,n*n]) {
    tmp.set(field)
    for (let j=2*stride;j<field.length-2*stride;j++) {
      field[j] = (tmp[j-2*stride]+4*tmp[j-stride]+6*tmp[j]+4*tmp[j+stride]+tmp[j+2*stride])/16
    }
  }
  mc.isolation = .48
  mc.update()
  const geometry = new BufferGeometry()
  for (const key of ['position','normal']) {
    const data = mc.geometry.attributes[key].array.slice(0,mc.count*3)
    geometry.setAttribute(key,new BufferAttribute(data,3))
  }
  mc.geometry.dispose()
  mc.material.dispose()
  const scale = cell*n/2
  return geometry.scale(scale,scale,scale).translate(center.x,center.y,center.z)
}
