import { DirectionalLight, Group, HemisphereLight } from 'three'

// Reference lighting for the original phone comparison.
export function sceneLights(scene) {
  const key = new DirectionalLight(0xfffaf3,2.45)
  key.position.set(-4,5,3)
  const rim = new DirectionalLight(0xfff5ed,1.5)
  rim.position.set(3,3,-4)
  scene.add(new HemisphereLight(0xfffaff,0xfff1e3,1.75),key,rim)
}

const original = {key:0xfffaf6,power:1.2,sky:0xfffdfb,floor:0xbab5af,fill:3.15}
export const sunlight = {key:0xfff5e6,power:2.32,sky:0xfffdfe,floor:0xc2af9e,fill:2.35}
export const warmStudioLights = scene=>studioLights(scene,sunlight)

// Treat camera orbits as turning the serving in a fixed studio. Transform
// the light directions into the orbit's coordinates, without changing the
// camera, the solver's axes, or the cup's transform used for photo framing.
export function studioLights(scene,light=original) {
  const rig = new Group()
  // A broad, continuous gradient across the wafer instead of two nearly
  // opposite directional lights with a strip lit only by the ambient term.
  const fill = new HemisphereLight(light.sky,light.floor,light.fill)
  fill.position.set(-.8,.72,.05).normalize()
  const key = new DirectionalLight(light.key,light.power)
  key.position.set(-.55,.62,.95).normalize()
  rig.add(fill,key)
  scene.add(rig)
  return camera=>rig.quaternion.copy(camera.quaternion)
}
