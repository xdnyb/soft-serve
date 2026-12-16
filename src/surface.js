import { wallRadius } from './cone.js'
import { MeshStandardMaterial, Vector3 } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'

// Union the deposited cream in one volume. A turn can overlap an earlier
// pass without leaving any internal tube walls or inverted end caps.
export const compression = .72

export function createSurface(meshInterval = 0) {
  let pending = 0
  const n = 52
  const mesh = new MarchingCubes(n, new MeshStandardMaterial({
    color: 0xefe0c6, roughness: .71
  }), false, false, 36000)
  mesh.name = 'settled-cream'
  mesh.geometry.setDrawRange(0,0)
  mesh.isolation = 0
  mesh.field.fill(-.25)
  const cured = mesh.field.slice()
  let field = cured
  mesh.scale.set(2.08,2.45,2.08)
  mesh.position.y = 2.3
  const width = 2*mesh.scale.x/n
  let dy = 2*mesh.scale.y/n
  const bottom = mesh.position.y-mesh.scale.y
  const previous = new Vector3()
  let hasEnd = false

  // Regrid only for unusually tall servings. Keep the bottom anchored.
  function expand() {
    const old = cured.slice()
    for (let z=0; z<n; z++) {
      for (let y=0; y<n; y++) {
        const index = z*n*n+y*n
        const source = z*n*n+Math.floor(y*1.25)*n
        const fraction = y*1.25%1
        for (let x=0; x<n; x++) {
          cured[index+x] = y*1.25 >= n-1 ? -.25 :
            old[source+x]*(1-fraction)+old[source+n+x]*fraction
        }
      }
    }
    mesh.scale.y *= 1.25
    mesh.position.y = bottom+mesh.scale.y
    dy *= 1.25
  }

  function stamp(cx,cy,cz,r,ry,flutes) {
    if (r < .005) return
    const reach = r*1.1+.15
    const extent = ry*1.1+.15
    const x0 = Math.max(1, Math.floor((cx-reach)/width+n/2))
    const x1 = Math.min(n-2, Math.ceil((cx+reach)/width+n/2))
    const z0 = Math.max(1, Math.floor((cz-reach)/width+n/2))
    const z1 = Math.min(n-2, Math.ceil((cz+reach)/width+n/2))
    // MarchingCubes starts at row 1. Keep that row empty to close the underside.
    const y0 = Math.max(2, Math.floor((cy-extent-bottom)/dy))
    const y1 = Math.min(n-2, Math.ceil((cy+extent-bottom)/dy))
    const radial = Math.hypot(cx,cz)
    const limits = Array.from({length:y1-y0+1},(_,i)=>wallRadius(bottom+(i+y0)*dy))
    for (let z=z0; z<=z1; z++) {
      const dz = (z-n/2)*width-cz
      for (let x=x0; x<=x1; x++) {
        const dx = (x-n/2)*width-cx
        const d2 = dx*dx+dz*dz
        if (d2 > reach*reach) continue
        const axisDistance = Math.sqrt((dx+cx)**2+(dz+cz)**2)
        const lateral = (cx*dx+cz*dz)/Math.max(.1,radial)
        for (let y=y0; y<=y1; y++) {
          const h = bottom+y*dy-cy
          const distance = Math.sqrt(d2+(h*r/ry)**2)
          if (distance > reach) continue
          // cos(6a) = 4 cos³(2a) - 3 cos(2a), without two trig calls per voxel.
          const u2 = lateral*lateral, v2 = (h*r/ry)**2
          const c = (u2-v2)/Math.max(1e-12,u2+v2)
          const ridge = flutes ? .105*c*(4*c*c-3)*Math.min(1,(u2+h*h)/(r*r)) : 0
          const i = x+y*n+z*n*n
          const value = r*(1+ridge)-distance
          const old = field[i]
          // A small fillet at contact softens the seam between layers.
          const blend = Math.max(0,.014-Math.abs(value-old))
          field[i] = Math.min(limits[y-y0]-axisDistance,Math.max(old,value)+blend*blend/.056)
        }
      }
    }
  }
  // The moving contact belongs to the full-rate stream. Only extract
  // the deposited material here so a stale joint cannot trail the stream.
  function update() {
    mesh.normal_cache.fill(0)
    mesh.update()
    for (const name of ['position','normal']) {
      const attribute = mesh.geometry.getAttribute(name)
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,mesh.count*3)
    }
  }
  // Store only cured material permanently. Rebuild the deformable tail
  // from its solved positions so a sagging fold leaves no ghost surface.
  let dirty = false
  function stampSegment(a,b) {
    if (b.y <= 1.26 && b.y > .16 && b.radius > .01) {
      const half = (b.y-.16)*.5
      stamp(b.x,.16+half,b.z,b.radius,half+b.radius*.4,false)
    }
    const steps = Math.max(1,Math.ceil(a.distanceTo(b)/.11))
    for (let i=1; i<=steps; i++) {
      const t = i/steps
      const r = a.radius+(b.radius-a.radius)*t
      stamp(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t,r,r*compression,true)
    }
  }
  function commit(node) {
    stampSegment(hasEnd ? previous : node,node)
    previous.copy(node)
    previous.radius = node.radius
    hasEnd = dirty = true
  }
  function show(live,dt,contact,width) {
    pending += dt
    if (pending+1e-6 < meshInterval && dirty) return
    while (contact.y+width*2 > bottom+(n-4)*dy) expand()
    mesh.field.set(cured)
    field = mesh.field
    let last = hasEnd ? previous : live[0]
    for (const node of live) {
      stampSegment(last,node)
      last = node
    }
    update()
    pending = Math.max(0,pending-meshInterval)
    field = cured
    dirty = true
  }
  function disconnect() {
    if (dirty) {
      mesh.field.set(cured)
      update()
    }
    pending = 0
    dirty = hasEnd = false
  }
  return {mesh,disconnect,commit,show}
}
