import { gridTop, innerProfile, outerProfile, outerLipRadius, wallRadius } from '../cone.js'

// Lab units are cm. Align the open mouth with y=0 (the old plate plane).
export const coneScale = 2.25
export const lipY = innerProfile[0][1]
export const coneRadius = outerLipRadius*coneScale
export const bowlFloor = (gridTop-lipY)*coneScale
export const coneBottom = (outerProfile[0][1]-lipY)*coneScale
const innerRim = innerProfile[0][0]*coneScale
const inner = innerProfile.filter(([,y])=>y>gridTop)
const gridRadius = wallRadius(gridTop,0)

// Revolve the section of the wafer, including the hollow bowl. Treat the
// fine lattice as a supporting disk. No vertical wall on the rotation axis.
const path = [[0,outerProfile[0][1]],...outerProfile,...inner,[gridRadius,gridTop],[0,gridTop]]
  .map(([r,y])=>[r*coneScale,(y-lipY)*coneScale])
const walls = path.slice(1).map(([r1,y1],i)=>{
  const [r,y] = path[i]
  const dr = r1-r, dy = y1-y, length = Math.hypot(dr,dy)
  return {r,y,dr,dy,minY:Math.min(y,y1),maxY:Math.max(y,y1),
    inverse:1/(length*length),nx:dy/length,ny:-dr/length}
})

// Find the closest point in the radial cross section, including sloped
// walls and rounded corners. Positive distance means free space.
export function coneDistance(r,y,out) {
  let best = Infinity, inside = false, dx, dy, wall
  for (let i=0;i<walls.length;i++) {
    const w = walls[i]
    const u = r-w.r, v = y-w.y
    if (y>=w.minY && y<w.maxY && u<v*w.dr/w.dy) inside = !inside
    const t = Math.max(0,Math.min(1,(u*w.dr+v*w.dy)*w.inverse))
    const x = u-t*w.dr, h = v-t*w.dy
    const d = x*x+h*h
    if (d<best) {
      best = d
      dx = x
      dy = h
      wall = w
    }
  }
  const distance = Math.sqrt(best)*(inside ? -1 : 1)
  out.radial = best<1e-16 ? wall.nx : dx/distance
  out.vertical = best<1e-16 ? wall.ny : dy/distance
  return distance
}

const normal = {}
export function projectCone(n,center,shift,hard,stick) {
  const {p,old} = n
  const pad = n.strand.radius*n.width*(.81+.14*hard)*(1-.8*(1-n.height))
  const reach = pad+.02*stick
  if (p.y>reach || p.y<coneBottom-reach) return
  const x = p.x-center.x, z = p.z-center.z, r = Math.sqrt(x*x+z*z)
  if (r>coneRadius+reach) return
  const gap = coneDistance(r,p.y,normal)
  if (gap>reach) return
  const scale = r>1e-8 ? normal.radial/r : 0
  const nx = x*scale, ny = normal.vertical, nz = z*scale
  const supported = ny>.35 || (normal.radial<0 && p.y>=bowlFloor)
  // The outside of the cone deflects a miss but can't carry it along.
  const push = supported ? pad-gap : Math.max(0,pad-gap)
  p.x += nx*push
  p.y += ny*push
  p.z += nz*push
  if (!supported) return
  n.contact = true
  n.load += Math.max(0,ny*push)
  const grip = .01+.8*stick
  const dx = old.x+shift.x-p.x, dy = old.y-p.y, dz = old.z+shift.z-p.z
  const along = dx*nx+dy*ny+dz*nz
  p.x += (dx-along*nx)*grip
  p.y += (dy-along*ny)*grip
  p.z += (dz-along*nz)*grip
}

export function insideBowl(p,center) {
  return p.y>=bowlFloor && (p.x-center.x)**2+(p.z-center.z)**2<innerRim**2
}

// The fluted profile is wider than its collision proxy. Keep every
// section on its own side of the thin wafer, even when one ridge would
// otherwise reach through it and poke out of the opposite face.
export function fitCone(positions,start,sides,center) {
  const opposite = start+sides/2
  const cx = (positions.getX(start)+positions.getX(opposite))*.5-center.x
  const cy = (positions.getY(start)+positions.getY(opposite))*.5
  const cz = (positions.getZ(start)+positions.getZ(opposite))*.5-center.z
  if (cy>1.4 || cy<coneBottom-1.4) return
  const cr = Math.hypot(cx,cz)
  if (cr>coneRadius+1.4) return
  const inside = cr<innerRim && cy>bowlFloor
  for (let i=start;i<start+sides;i++) {
    let y = positions.getY(i)
    if (y>=0) continue
    const x = positions.getX(i)-center.x, z = positions.getZ(i)-center.z
    const r = Math.hypot(x,z)
    let target = r
    if (inside) {
      y = Math.max(y,bowlFloor)
      const limit = wallRadius(y/coneScale+lipY)*coneScale
      if (r>limit) {
        if (cy>=0 && r>innerRim) y = 0
        else target = limit
      }
    } else if (cy>=0 && r<coneRadius) {
      y = 0
    } else if (y>=coneBottom && cy>=coneBottom) {
      for (let k=1;k<=outerProfile.length;k++) {
        const [high,top] = path[k]
        if (y>top) continue
        const [low,bottom] = path[k-1]
        const edge = top===bottom ? high : low+(high-low)*(y-bottom)/(top-bottom)
        target = Math.max(r,edge+.022)
        break
      }
    }
    const scale = r>1e-8 ? target/r : 1
    positions.setXYZ(i,center.x+x*scale,y,center.z+z*scale)
  }
}
