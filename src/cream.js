import { createStrand } from './strand.js'
import { compression, createSurface } from './surface.js'
import { fallingStream } from './stream.js'
import { gripY } from './dispenser.js'
import { innerProfile } from './cone.js'
import { Vector3, MathUtils, Group } from 'three'

const mouth = innerProfile[0][0]
// Nominal stream diameter is about a third of the wafer opening.
const width = mouth * .34
const maxOverhang = mouth + .07

// The inside slopes down to the wafer partitions. Outside the opening
// there is no floor: only a previously caught layer can catch more cream.
function floorAt(distance) {
  if (distance > mouth) return -Infinity
  for (let i=1; i<innerProfile.length; i++) {
    const [r0,y0] = innerProfile[i-1], [r1,y1] = innerProfile[i]
    if (distance >= r1) return Math.max(.16,y0+(y1-y0)*(r0-distance)/(r0-r1))
  }
  return .16
}

// Exclude the newest part of the same strand. A slow-moving fold becomes
// load-bearing after settling even when the hand hasn't moved very far.
export function supportHeight(samples, x, z, radius, path, time = 0) {
  const distance = Math.hypot(x,z)
  if (distance > maxOverhang) return -Infinity
  let limit = floorAt(distance) + .58*radius
  for (let i=samples.length-1; i>=0; i--) {
    const s = samples[i]
    if (s.radius < .06 || (path - s.path < Math.max(radius,s.radius)*1.9 && time - (s.time ?? time) < (s.y < 1.18 ? .28 : .85))) continue
    const dx = x-s.x, dz = z-s.z
    // Inside the rim both cross-sections contribute to support. At
    // the outer lip require direct support to prevent runaway shelves.
    const lateral = dx*dx + dz*dz
    if (distance > mouth && lateral > (s.radius*.9)**2) continue
    if (distance > mouth && (s.y < innerProfile[0][1] || Math.hypot(s.x,s.z) > mouth)) continue
    const reach = (radius+s.radius)*.94
    const overlap = reach*reach - lateral
    if (overlap <= 0) continue
    const top = s.y + compression*(.78/.94)*Math.sqrt(overlap)
    if (distance <= mouth || top > 1.45) limit = Math.max(limit,top)
  }
  return limit
}

export function createCream({meshInterval = 0, hideStream = false} = {}) {
  const mesh = new Group()
  const surface = createSurface(meshInterval)
  const stream = fallingStream()
  mesh.add(surface.mesh,stream.mesh)
  const strand = createStrand()
  let center
  const contact = new Vector3()
  const samples = []
  let elapsed = 0, path = 0, curedHeight = 0, highest = 0, stillTime = 0, connected = false
  let lastX, lastZ, speed = 0, strokeTime = 0
  function commit(node) {
    curedHeight = Math.max(curedHeight,node.y+node.radius*compression)
    surface.commit(node)
    const last = samples.at(-1)
    if (!last || node.path-last.path > .055 || node.time-last.time > .10) samples.push(node)
  }
  function disconnect() {
    strand.settle(commit,true)
    connected = false
    stillTime = strokeTime = 0
    surface.disconnect()
  }
  function pause() {
    disconnect()
    lastX = lastZ = undefined
    speed = 0
    stream.stop()
  }
  function tiltedLanding(frame,z) {
    // Trace the vertical source through the tilted stack. A miss at
    // the top can still hit a lower fold or the opening. Keep the
    // rim as the entry test before following the line into the bowl.
    const slope = Math.tan(frame.roll)
    const base = frame.sourceX/Math.cos(frame.roll)
    const at = y => base+(y-gripY)*slope
    const rim = innerProfile[0][1]
    let level = rim
    for (let i=samples.length-1;i>=0;i--) {
      const s = samples[i]
      if (s.y <= level || s.radius < .06) continue
      const d = Math.hypot(at(s.y)-s.x,z-s.z)
      if (d < s.radius+width && Math.hypot(at(s.y),z)<=maxOverhang) level = s.y
    }
    if (connected && center.y > level && Math.hypot(at(center.y)-center.x,z-center.z)<width)
      level = center.y
    let x = at(level)
    if (level === rim && Math.hypot(x,z)<=mouth) {
      const depth = connected ? Math.min(rim,center.y) : .16
      // Where the line would strike the wall, stop at that wall.
      let lo = depth, hi = rim
      if (floorAt(Math.hypot(at(lo),z)) > lo || Math.hypot(at(lo),z)>mouth) {
        for (let i=0;i<7;i++) {
          const mid = (lo+hi)/2
          const r = Math.hypot(at(mid),z)
          if (r>mouth || floorAt(r)>mid) lo = mid
          else hi = mid
        }
        x = at(hi)
      } else x = at(depth)
    }
    return x
  }
  function step(point, dt, pressed, frame = {top:5.2}) {
    if (!pressed) return pause()
    if (dt <= 0) return
    dt = Math.min(dt,.05)
    // Use both coordinates directly. No winding count, prescribed radius
    // or height-dependent taper. Fast strokes lay a thinner ribbon.
    const z = point.y
    const x = frame.roll ? tiltedLanding(frame,z) : point.x
    const distance = lastX === undefined ? 0 : Math.hypot(x-lastX,z-lastZ)
    lastX = x
    lastZ = z
    // Estimate sweep speed over several sensor samples. At roughly fixed
    // flow, cross-sectional area falls inversely with laying speed.
    speed += (Math.min(12,distance/dt)-speed)*(1-Math.exp(-dt/.09))
    const slow = 1-MathUtils.smoothstep(speed,.18,2.6)
    const radius = Math.min(width*1.32, width*Math.sqrt(5.1/Math.max(.1,speed)))
    const nextPath = path + Math.min(.3,distance)
    if (distance > .45) disconnect()
    // Start each new contact with a small tip resting on its support.
    const incoming = radius*MathUtils.smoothstep(strokeTime+dt,0,.38)
    const floor = floorAt(Math.hypot(x,z))
    const pool = Number.isFinite(floor) ? Math.min(1.26,floor+strokeTime*1.1) : -Infinity
    const support = Math.max(pool,supportHeight(samples,x,z,incoming,nextPath,elapsed))
    const missed = !Number.isFinite(support)
    // A compressed fold spreads a fixed flow over a wider area on a
    // faster sweep. Limit lift, never the direction or radius of a stroke.
    const hidden = connected ? 1-MathUtils.smoothstep(center.y,.98,1.26) : 1
    const rise = dt*(.19 + .18*slow + hidden*1.05)
    const bed = connected ? Math.max(floor+.3*incoming,Math.min(support,center.y+rise)) : support
    // The stream stays attached to the moving tail during a loss of
    // support. Gravity acts on those nodes instead of restarting the pour.
    contact.set(x,missed ? -frame.top-3 : connected ? Math.max(bed,center.y) : bed,z)
    const landed = stream.update(dt,contact,width,frame,missed)
    if (hideStream) stream.mesh.visible = false
    if (!landed || missed) {
      disconnect()
      return
    }
    elapsed += dt
    strokeTime += dt
    stillTime = slow > .7 ? stillTime+dt : Math.max(0,stillTime-4*dt)
    // Local buckling is confined to the footprint of a stationary stream.
    const fold = Math.min(.12,Math.max(0,mouth-Math.hypot(x,z)))*MathUtils.smoothstep(stillTime,.1,.75)
    const px = x+fold*Math.sin(elapsed*7)
    const pz = z+fold*.55*Math.sin(elapsed*4)
    path = nextPath
    center = strand.add(px,pz,incoming,bed,dt)
    center.path = path
    center.time = elapsed
    strand.settle(commit)
    highest = curedHeight
    for (const node of strand.live) highest = Math.max(highest,node.y+node.radius*compression)
    contact.y = center.y
    surface.show(strand.live,dt,contact,width)
    connected = true
  }
  return {
    mesh, step, pause,
    get started() { return elapsed > 0 },
    get height() { return highest },
    get contactY() { return connected ? center.y : null },
    dispose() {
      mesh.removeFromParent()
      for (const child of mesh.children) {
        child.geometry.dispose()
        child.material.dispose()
      }
    }
  }
}
