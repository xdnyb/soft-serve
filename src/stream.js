import { gripY } from './dispenser.js'
import * as THREE from 'three'
import { wallRadius, outerLipRadius } from './cone.js'

// The head accelerates downwards. Each ridge travels from the top of the
// viewport to the contact point, where the strand widens under compression.
export function fallingStream() {
  const rows = 64, sides = 36
  const geometry = new THREE.PlaneGeometry(1,1,sides,rows)
  const { position } = geometry.attributes
  const color = new THREE.BufferAttribute(new Float32Array(position.count*3),3)
  geometry.setAttribute('color',color)
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    color: 0xefe0c6, roughness:.71, vertexColors:true, side:THREE.BackSide, transparent:true
  }))
  // The wrapped plane winds inward. Render only the exterior to avoid
  // blending the far wall through the near one during a fade.
  mesh.name = 'falling-cream'
  mesh.visible = false
  mesh.frustumCulled = false
  let travel = 0, front, velocity
  function update(dt, contact, width, {top, visibility = 1, roll = 0, sourceX = contact.x}, missed = false) {
    mesh.visible = visibility > 0
    mesh.material.opacity = visibility
    // The first tip crosses the empty space promptly. Keep the ridge
    // motion and subsequent flow independent of this initial flight.
    const sin = Math.sin(roll), cos = Math.cos(roll)
    const landingY = gripY+(contact.y-gripY)*cos+contact.x*sin
    if (travel === 0) {
      front = top
      velocity = Math.max(4.6,(top-Math.max(0,landingY))/.48)
    }
    travel += dt
    if (velocity < 4.6) velocity = Math.min(4.6,velocity+3*dt)
    front = Math.max(landingY,front-velocity*dt)
    const bottom = front
    const landed = !missed && bottom <= landingY
    if (landed) velocity = 3.2
    else if (bottom < 0) velocity = Math.min(velocity,4.6)
    if (!mesh.visible) return landed
    for (let i=0; i<=rows; i++) {
      // Allocate extra rings near the foot regardless of the visible
      // length, including when the camera is looking down from above.
      const u = (rows-i)/rows
      const distance = (top-bottom)*u*(landed ? u : 1)
      const worldY = bottom+distance
      const phase = (top-worldY)*2.8 - travel*5.6
      const tip = THREE.MathUtils.smoothstep(distance,0,width)
      // A rounded foot widens briefly on contact. Its rings share the
      // axis and update clock of the falling strand, even between mesh scans.
      const foot = THREE.MathUtils.smoothstep(distance,0,width*.58)
      const spread = 1-THREE.MathUtils.smoothstep(distance,width*.38,width*1.22)
      const radius = width * (landed ? Math.sqrt(foot)*(1+.12*spread) : Math.sqrt(tip))
      // Only compress the part of a grazing cross-section that touches
      // the wafer. Never steer the free stream around the cone.
      for (let j=0; j<=sides; j++) {
        const a = j*Math.PI*2/sides
        const ridge = Math.cos(6*a + phase)
        const fluting = landed ? THREE.MathUtils.smoothstep(distance,width*1.04,width*2.35) : 1
        const r = radius*(1+fluting*(.14*ridge+.025*Math.cos(phase)))
        const k = i*(sides+1)+j
        // Construct horizontal rings in world space, then unrotate into
        // the grip frame for the wafer constraints and scene graph.
        const worldX = sourceX+r*Math.cos(a)
        const x = worldX*cos+(worldY-gripY)*sin, z = contact.z+r*Math.sin(a)
        const y = gripY+(worldY-gripY)*cos-worldX*sin
        const limit = missed ? Infinity : wallRadius(y)
        const outside = missed ? outerLipRadius*(1-THREE.MathUtils.smoothstep(y,1.405,1.55)) : 0
        const d = Math.max(.001,Math.hypot(x,z))
        const clip = Math.min(limit,Math.max(d,outside ? outside+.001 : 0))/d
        position.setXYZ(k,x*clip,y,z*clip)
        const light = 1+fluting*(.07*ridge-.055)
        color.setXYZ(k,light,light,light)
      }
    }
    geometry.computeVertexNormals()
    position.needsUpdate = color.needsUpdate = true
    return landed
  }
  function stop() {
    travel = 0
    mesh.visible = false
  }
  return {mesh,update,stop}
}
