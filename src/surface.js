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
  mesh.scale.set(2.08,2.45,2.08)
  mesh.position.y = 2.3
  const width = 2*mesh.scale.x/n
  let dy = 2*mesh.scale.y/n
  const bottom = mesh.position.y-mesh.scale.y
  const previous = new Vector3()
  let previousRadius = 0, hasEnd = false

  // Regrid only for unusually tall servings. Keep the bottom anchored.
  function expand() {
    const old = mesh.field.slice()
    for (let z=0; z<n; z++) {
      for (let y=0; y<n; y++) {
        const index = z*n*n+y*n
        const source = z*n*n+Math.floor(y*1.25)*n
        const fraction = y*1.25%1
        for (let x=0; x<n; x++) {
          mesh.field[index+x] = y*1.25 >= n-1 ? -.25 :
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
          const ridge = flutes ? .105*Math.cos(6*Math.atan2(h*r/ry,lateral)) *
            Math.min(1,(lateral*lateral+h*h)/(r*r)) : 0
          const i = x+y*n+z*n*n
          const value = r*(1+ridge)-distance
          const old = mesh.field[i]
          // A small fillet at contact softens the seam between layers.
          const blend = Math.max(0,.014-Math.abs(value-old))
          mesh.field[i] = Math.min(limits[y-y0]-axisDistance,Math.max(old,value)+blend*blend/.056)
        }
      }
    }
  }
  // Build the contact in the same scalar field as the deposited folds.
  // Only the rendered mesh includes this short neck. It cannot support
  // later layers or survive a release, a gap or a miss.
  const saved = new Float32Array(mesh.field.length)
  let hasNeck = false
  function update(contact, streamRadius) {
    hasNeck = !!contact && streamRadius>0
    if (hasNeck) {
      saved.set(mesh.field)
      const r = streamRadius
      stamp(contact.x,contact.y+.42*r,contact.z,r*1.06,r*.87,false)
    }
    pending = 0
    mesh.normal_cache.fill(0)
    mesh.update()
    if (hasNeck) {
      mesh.field.set(saved)
      // Blend the neck normals into the vertical strand. Restrict the
      // change to the joint so neighbouring folds keep their shading.
      const {position,normal} = mesh.geometry.attributes
      const v = new Vector3()
      for (let i=0;i<mesh.count;i++) {
        const h = (position.getY(i)*mesh.scale.y+mesh.position.y-contact.y)/streamRadius
        if (h<.32 || h>1.32) continue
        const x = position.getX(i)*mesh.scale.x-contact.x
        const z = position.getZ(i)*mesh.scale.z-contact.z
        const d = Math.hypot(x,z)/streamRadius
        if (d>1.16 || d<.5) continue
        const weight = Math.min(1,(h-.32)*2.6,(1.16-d)*7)
        v.fromBufferAttribute(normal,i).normalize().multiplyScalar(1-weight)
        normal.setXYZ(i,v.x+weight*x/(d*streamRadius),v.y,v.z+weight*z/(d*streamRadius))
      }
    }
    for (const name of ['position','normal']) {
      const attribute = mesh.geometry.getAttribute(name)
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,mesh.count*3)
    }
  }
  // Never interpolate across an uncaught pass, even if the next drop
  // lands on the other side of the same cone.
  function disconnect() {
    if (pending > 0 || hasNeck) update()
    hasEnd = false
  }
  function append(center,radius,pool,dt = 0,contact,streamRadius = 0) {
    // Fill the hidden space under the strand without bridging open air.
    // The same bowl profile clips the pool and the visible layers.
    if (pool > .16 && radius > .01) {
      const half = (pool-.16)*.5
      stamp(center.x,.16+half,center.z,radius,half+radius*.4,false)
    }
    if (center.y+Math.max(radius*1.1,streamRadius*1.4) > bottom+(n-4)*dy) expand()
    if (!hasEnd) previous.copy(center)
    const steps = Math.max(1,Math.ceil(previous.distanceTo(center)/.065))
    for (let i=1; i<=steps; i++) {
      const t = i/steps
      const r = previousRadius+(radius-previousRadius)*t
      stamp(previous.x+(center.x-previous.x)*t,previous.y+(center.y-previous.y)*t,
        previous.z+(center.z-previous.z)*t,r,r*compression,true)
    }
    previous.copy(center)
    previousRadius = radius
    // Keep every deposit, but amortize the full volume scan across frames.
    pending += dt
    if (!hasEnd || pending+1e-6 >= meshInterval) update(contact,streamRadius)
    hasEnd = true
  }
  return { mesh, disconnect, append }
}
