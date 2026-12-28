// Two opposite passes damp short ripples without steadily shrinking the
// whole serving. Follow triangles only, never bridge two separate folds.
export function smoothFinish(geometry) {
  const {position,normal} = geometry.attributes
  const count = geometry.drawRange.count
  const indices = geometry.index.array
  let vertices = 0
  for (let i=0;i<count;i++) vertices = Math.max(vertices,indices[i]+1)
  const degree = new Uint16Array(vertices)
  for (let i=0;i<count;i++) degree[indices[i]]++
  const temp = new Float32Array(vertices*3)
  function pass(src,dst,amount) {
    dst.fill(0)
    // Each face contributes its next neighbour in winding order.
    for (let i=0;i<count;i+=3) {
      const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3
      for (let k=0;k<3;k++) {
        dst[a+k] += src[b+k]
        dst[b+k] += src[c+k]
        dst[c+k] += src[a+k]
      }
    }
    for (let i=0;i<vertices;i++) {
      const n = degree[i]
      for (let j=i*3;j<i*3+3;j++) dst[j] = n ? src[j]+amount*(dst[j]/n-src[j]) : src[j]
    }
  }
  function filter(attr) {
    const result = attr.array.slice(0,vertices*3)
    for (let repeat=0;repeat<6;repeat++) {
      pass(result,temp,.62)
      pass(temp,result,-.58)
    }
    return result
  }
  const points = filter(position), normals = filter(normal)
  // Keep the wafer intersection and limit displacement near sharp tips.
  for (let i=0;i<points.length;i+=3) {
    const x = points[i]-position.array[i], y = points[i+1]-position.array[i+1], z = points[i+2]-position.array[i+2]
    const distance = Math.sqrt(x*x+y*y+z*z)
    const weight = Math.min(1,Math.max(0,position.array[i+1]/.18),.035/Math.max(.035,distance))
    for (let j=i;j<i+3;j++) {
      points[j] = position.array[j]+weight*(points[j]-position.array[j])
      normals[j] = normal.array[j]+weight*(normals[j]-normal.array[j])
    }
  }
  const original = [position,normal].map(attr=>attr.array.slice(0,vertices*3))
  return smooth=>{
    const data = smooth ? [points,normals] : original
    for (const [i,attr] of [position,normal].entries()) {
      attr.array.set(data[i])
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,data[i].length)
      attr.needsUpdate = true
    }
  }
}
