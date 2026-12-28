import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Vector3 } from 'three'
import { triTable } from 'three/addons/objects/MarchingCubes.js'
import { volumeSampler } from './volume.js'
import { coneBottom, coneDistance, coneRadius } from './cone-contact.js'
import { shellFloor as floor } from './rod.js'

// The grid follows the plate in whole cells. Use a fixed spacing during
// motion. A settled serving can reuse the same buffers for a finer pass.
const level = .48
const margin = 4
const maxCells = 1400000
const maxVertices = 64000
const maxIndices = maxVertices*6
const offsetX = .0123, offsetY = .0231

// Smoothing can grow the shell through a thin wafer. Intersect the
// smoothed field with the free space around the cone. The grid moves
// with the container, so its mask can be sampled once and reused.
function coneMask(cell) {
  const radius = Math.ceil(coneRadius/cell)+1, bottom = Math.floor(coneBottom/cell)-1
  const size = 2*radius+1, height = 2-bottom
  const mask = new Float32Array(size*size*height)
  const normal = {}
  let i = 0
  for (let z=-radius;z<=radius;z++) for (let y=bottom;y<=1;y++) {
    for (let x=-radius;x<=radius;x++) {
      const r = Math.hypot(x+offsetX,z)*cell
      // Reserve a small fraction of a cell for interpolation at the lip.
      mask[i++] = Math.max(0,level+coneDistance(r,(y+offsetY)*cell,normal)/cell-.12)
    }
  }
  return (field,nx,ny,nz,origin,center)=>{
    const dx = Math.round((origin.x-center.x)/cell)+radius
    const dy = Math.round(origin.y/cell)-bottom
    const dz = Math.round((origin.z-center.z)/cell)+radius
    const start = Math.max(0,-dx), end = Math.min(nx,size-dx)
    for (let z=Math.max(0,-dz);z<Math.min(nz,size-dz);z++) {
      for (let y=Math.max(0,-dy);y<Math.min(ny,height-dy);y++) {
        const row = (z*ny+y)*nx
        const src = ((z+dz)*height+y+dy)*size+dx
        for (let x=start;x<end;x++) field[row+x] = Math.min(field[row+x],mask[src+x])
      }
    }
  }
}

function smooth(src,dst,count,stride) {
  // One short binomial pass per axis. Padding leaves empty border cells.
  for (let i=stride;i<count-stride;i++) dst[i] = .25*(src[i-stride]+2*src[i]+src[i+stride])
}

// Indexed Marching Cubes on a rectangular grid. The 12 cube edges are
// identified by their lower endpoint (corner bits xyz) and their axis.
const corner = [0,1,2,0,4,5,6,4,0,1,3,2]
const axis = [0,1,0,1,0,1,0,1,2,2,2,2]
export function liveShell({cell=.115,samples=3,restCell}={}) {
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(maxVertices*3),3)
  const normal = new BufferAttribute(new Float32Array(maxVertices*3),3)
  const index = new BufferAttribute(new Uint16Array(maxIndices),1)
  geometry.setAttribute('position',position).setAttribute('normal',normal).setIndex(index)
  geometry.setDrawRange(0,0)
  for (const attr of [position,normal,index]) attr.setUsage(DynamicDrawUsage)
  const live = {cell,fill:volumeSampler(samples)}
  const detail = restCell && {cell:restCell,fill:volumeSampler(3)}
  const origin = new Vector3()
  let volume = new Float32Array(0), field = new Float32Array(0)
  let edges = new Uint16Array(0)

  function extract(nx,ny,nz,cell) {
    const layer = nx*ny
    const strides = [1,nx,layer]
    const offsets = corner.map(c=>(c&1)+((c>>1)&1)*nx+(c>>2)*layer)
    let vertices = 0, count = 0
    // Cache only the two slices that share vertices with the next cube.
    edges.fill(0,0,layer*3)
    for (let z=1;z<nz-2;z++) {
      const front = (z-1)%2*layer, back = layer-front
      edges.fill(0,back*3,(back+layer)*3)
      for (let y=1;y<ny-2;y++) for (let x=1;x<nx-2;x++) {
        const xy = y*nx+x, q = z*layer+xy
        const r = q+layer
        const mask = (field[q]<level) | (field[q+1]<level)<<1 |
          (field[q+nx+1]<level)<<2 | (field[q+nx]<level)<<3 |
          (field[r]<level)<<4 | (field[r+1]<level)<<5 |
          (field[r+nx+1]<level)<<6 | (field[r+nx]<level)<<7
        if (!mask || mask===255) continue
        for (let i=mask*16;triTable[i]!==-1;i++) {
          const edge = triTable[i], dir = axis[edge], c = corner[edge]
          const start = offsets[edge]
          const key = (xy+start+(c&4 ? back-layer : front))*3+dir
          if (!edges[key]) {
            if (vertices===maxVertices) return false
            const a = q+start, b = a+strides[dir]
            const t = (level-field[a])/(field[b]-field[a])
            const u = 1-t
            position.setXYZ(vertices,
              origin.x+cell*(x+(c&1)+(dir===0 ? t : 0)),
              origin.y+cell*(y+((c>>1)&1)+(dir===1 ? t : 0)),
              origin.z+cell*(z+(c>>2)+(dir===2 ? t : 0)))
            normal.setXYZ(vertices,
              u*(field[a-1]-field[a+1])+t*(field[b-1]-field[b+1]),
              u*(field[a-nx]-field[a+nx])+t*(field[b-nx]-field[b+nx]),
              u*(field[a-layer]-field[a+layer])+t*(field[b-layer]-field[b+layer]))
            edges[key] = ++vertices
          }
          if (count===maxIndices) return false
          index.array[count++] = edges[key]-1
        }
      }
    }
    for (const attr of [position,normal,index]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,attr===index ? count : vertices*3)
      attr.needsUpdate = true
    }
    geometry.setDrawRange(0,count)
    return count>0
  }

  function build(base,plate,cone,grid) {
    const {cell,fill} = grid
    geometry.setDrawRange(0,0)
    const vertices = base.drawRange.count/6
    if (!vertices) return false
    const points = base.attributes.position.array
    let x0 = Infinity, y0 = Infinity, z0 = Infinity
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i=0;i<vertices*3;i+=3) {
      const x = points[i], y = Math.max(floor,points[i+1]), z = points[i+2]
      x0 = Math.min(x,x0); x1 = Math.max(x,x1)
      y0 = Math.min(y,y0); y1 = Math.max(y,y1)
      z0 = Math.min(z,z0); z1 = Math.max(z,z1)
    }
    if (y1<=floor) return true
    origin.set(plate.x+cell*(Math.floor((x0-plate.x)/cell)-margin+offsetX),
      cell*(Math.floor(y0/cell)-margin+offsetY),
      plate.z+cell*(Math.floor((z0-plate.z)/cell)-margin))
    const nx = Math.ceil((x1-origin.x)/cell)+margin+1
    const ny = Math.ceil((y1-origin.y)/cell)+margin+1
    const nz = Math.ceil((z1-origin.z)/cell)+margin+1
    const count = nx*ny*nz
    if (count>maxCells) return false
    if (count>field.length) {
      const size = Math.min(maxCells,Math.ceil(count*1.5))
      volume = new Float32Array(size)
      field = new Float32Array(size)
    }
    if (edges.length<6*nx*ny) edges = new Uint16Array(9*nx*ny)
    fill(base,volume,nx,ny,nz,origin,cell,vertices,floor)
    field.fill(0,0,count)
    smooth(volume,field,count,1)
    smooth(field,volume,count,nx)
    smooth(volume,field,count,nx*ny)
    if (cone && origin.y<cell) {
      grid.excludeWafer ??= coneMask(cell)
      grid.excludeWafer(field,nx,ny,nz,origin,plate)
    }
    return extract(nx,ny,nz,cell)
  }
  function update(base,plate,cone=false,resting=false) {
    // Large servings may exceed the fine grid or index budget. Retry the
    // regular fused surface before falling back to separate strands.
    if (resting && detail && build(base,plate,cone,detail)) return true
    return build(base,plate,cone,live)
  }
  return {geometry,update}
}
