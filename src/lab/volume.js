// Rasterize oriented triangles into columns of sorted z crossings. Each
// sub-ray has a linked list in reusable typed storage, usually 2–6 hits.
// Coordinates are in cells relative to a padded grid with positive z.
export function volumeSampler(samples = 3) {
  let heads = new Int32Array(0), next = new Int32Array(16384)
  let depth = new Float32Array(next.length), points = new Float32Array(0)
  let width, used

  function insert(ray,z) {
    if (++used === depth.length) {
      const more = new Float32Array(used*2), links = new Int32Array(used*2)
      more.set(depth)
      links.set(next)
      depth = more
      next = links
    }
    let prev = 0, hit = heads[ray]
    while (hit && Math.abs(depth[hit])<Math.abs(z)) {
      prev = hit
      hit = next[hit]
    }
    depth[used] = z
    next[used] = hit
    if (prev) next[prev] = used
    else heads[ray] = used
  }

  function triangle(i,j,k) {
    const x0 = points[i], y0 = points[i+1], z0 = points[i+2]
    const x1 = points[j], y1 = points[j+1], x2 = points[k], y2 = points[k+1]
    const bx = x1-x0, by = y1-y0, cx = x2-x0, cy = y2-y0
    const area = bx*cy-by*cx
    if (Math.abs(area)<1e-10) return
    const left = Math.ceil(Math.min(x0,x1,x2)), right = Math.max(x0,x1,x2)
    const bottom = Math.ceil(Math.min(y0,y1,y2)), top = Math.max(y0,y1,y2)
    const sign = Math.sign(area)
    for (let y=bottom;y<=top;y++) for (let x=left;x<=right;x++) {
      const u = ((x-x0)*cy-(y-y0)*cx)/area
      const v = ((y-y0)*bx-(x-x0)*by)/area
      if (u<0 || v<0 || u+v>1) continue
      insert(x+width*y,sign*(z0+u*(points[j+2]-z0)+v*(points[k+2]-z0)))
    }
  }

  return function fill(base,field,nx,ny,nz,origin,cell,vertices=base.attributes.position.count,floor=-Infinity) {
    const layer = nx*ny, count = layer*nz
    width = nx*samples
    const rays = layer*samples*samples
    if (heads.length<rays) heads = new Int32Array(rays*2)
    else heads.fill(0,0,rays)
    used = 0
    if (points.length<vertices*3) points = new Float32Array(vertices*6)
    const pos = base.attributes.position.array, idx = base.index.array
    for (let i=0;i<vertices*3;i+=3) {
      points[i] = ((pos[i]-origin.x)/cell+.5)*samples-.5
      points[i+1] = ((Math.max(floor,pos[i+1])-origin.y)/cell+.5)*samples-.5
      points[i+2] = (pos[i+2]-origin.z)/cell
    }
    for (let i=0;i<base.drawRange.count;i+=3) {
      triangle(idx[i]*3,idx[i+1]*3,idx[i+2]*3)
    }
    // During valve closure the first ring can tilt. Cap it for the
    // volume scan alone, otherwise a ray could enter and never exit.
    for (const start of base.userData.openRings ?? []) {
      for (let j=1;j<base.userData.sides-1;j++) triangle(start*3,(start+j+1)*3,(start+j)*3)
    }

    // Merge occupied intervals before averaging their coverage. Overlaps
    // count only once. Accumulate fractional endpoints as z differences.
    field.fill(0,0,count)
    const weight = 1/(samples*samples)
    for (let j=0;j<rays;j++) {
      if (!heads[j]) continue
      const column = Math.floor((j%width)/samples)+nx*Math.floor(j/(width*samples))
      let winding = 0, entry = 0
      for (let h=heads[j];h;h=next[h]) {
        if (!winding) entry = Math.abs(depth[h])+.5
        winding += Math.sign(depth[h])
        // Only emit complete intervals. A tangent hit on a triangle
        // edge must never leave a streak reaching the back of the grid.
        if (winding) continue
        const exit = Math.abs(depth[h])+.5
        const a = Math.floor(entry), b = Math.floor(exit)
        const start = column+layer*a, end = column+layer*b
        field[start] += weight*(1-entry+a)
        field[start+layer] += weight*(entry-a)
        field[end] -= weight*(1-exit+b)
        field[end+layer] -= weight*(exit-b)
      }
    }
    for (let k=layer;k<count;k++) field[k] += field[k-layer]
  }
}
