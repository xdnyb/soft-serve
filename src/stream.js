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
    color: 0xefe0c6, roughness:.71, vertexColors:true, side:THREE.DoubleSide
  }))
  mesh.name = 'falling-cream'
  mesh.visible = false
  mesh.frustumCulled = false
  let travel = 0, front, velocity
  function update(dt, contact, width, {top, bend = 0, pivot = 1.42}, missed = false) {
    mesh.visible = true
    // The first tip crosses the empty space promptly. Keep the ridge
    // motion and subsequent flow independent of this initial flight.
    if (travel === 0) {
      front = top
      velocity = Math.max(4.6,(top-Math.max(0,contact.y))/.48)
    }
    travel += dt
    if (velocity < 4.6) velocity = Math.min(4.6,velocity+3*dt)
    front = Math.max(contact.y,front-velocity*dt)
    const bottom = front
    const landed = !missed && bottom <= contact.y
    if (landed) velocity = 3.2
    else if (bottom < 0) velocity = Math.min(velocity,4.6)
    const radial = Math.hypot(contact.x,contact.z)
    for (let i=0; i<=rows; i++) {
      const y = THREE.MathUtils.lerp(top,bottom,i/rows)
      const distance = y-bottom
      const phase = (top-y)*2.8 - travel*5.6
      const tip = THREE.MathUtils.smoothstep(distance,0,width)
      // Round the end inside the shared contact volume instead of
      // leaving an open, flared tube cutting through adjacent folds.
      const join = THREE.MathUtils.smoothstep(distance,0,width*1.2)
      const radius = width * (landed ? Math.sqrt(join) : Math.sqrt(tip))
      // Spill past the outside of the rolled lip, not through its wall.
      const deflect = missed ? Math.max(0,outerLipRadius+width*1.17-radial)*(1-THREE.MathUtils.smoothstep(y,1.41,2.1)) : 0
      const limit = missed ? Infinity : wallRadius(y)
      const scale = 1+deflect/Math.max(.01,radial)
      // Circular arc above the highest contact, tangent to the vertical
      // at its base. Rotate the cross-section along with the centreline.
      const h = Math.max(0,y-Math.max(pivot,contact.y))
      const turn = Math.abs(bend) > .0001 ? bend : 0
      const arc = Math.min(1,h)
      const sin = Math.sin(turn*arc), cos = Math.cos(turn*arc)
      const lift = turn ? sin/turn-arc+(h-arc)*(cos-1) : 0
      const offset = turn ? (1-cos)/turn+(h-arc)*sin : 0
      for (let j=0; j<=sides; j++) {
        const a = j*Math.PI*2/sides
        const ridge = Math.cos(6*a + phase)
        const fluting = landed ? THREE.MathUtils.smoothstep(distance,width*.85,width*2.1) : 1
        const r = radius*(1+fluting*(.14*ridge+.025*Math.cos(phase)))
        const k = i*(sides+1)+j
        const x = contact.x*scale+r*Math.cos(a), z = contact.z*scale+r*Math.sin(a)
        const clip = limit === Infinity ? 1 : Math.min(1,limit/Math.max(.001,Math.hypot(x,z)))
        const side = r*Math.sin(a)
        position.setXYZ(k,x*clip,y+lift-side*sin,z*clip+offset+side*(cos-1))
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
