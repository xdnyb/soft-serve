import { DirectionalLight, Group, HemisphereLight } from 'three'

// Reference lighting for Pages and the original phone comparison.
export function sceneLights(scene) {
  const key = new DirectionalLight(0xfffaf3,2.45)
  key.position.set(-4,5,3)
  const rim = new DirectionalLight(0xfff5ed,1.5)
  rim.position.set(3,3,-4)
  scene.add(new HemisphereLight(0xfffaff,0xfff1e3,1.75),key,rim)
}

// Treat camera orbits as turning the serving in a fixed studio. Transform
// the light directions into the orbit's coordinates, without changing the
// camera, the solver's axes, or the cup's transform used for photo framing.
export function studioLights(scene) {
  const rig = new Group()
  // A broad, continuous gradient across the wafer instead of two nearly
  // opposite directional lights with a strip lit only by the ambient term.
  const fill = new HemisphereLight(0xfffdfb,0xbab5af,3.15)
  fill.position.set(-.8,.72,.05).normalize()
  const key = new DirectionalLight(0xfffaf6,1.2)
  key.position.set(-.55,.62,.95).normalize()
  rig.add(fill,key)
  scene.add(rig)
  return camera=>rig.quaternion.copy(camera.quaternion)
}
