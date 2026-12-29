import { workingDistance } from '../dispenser.js'

// The normal camera is rebuilt every frame. Rotate only the rendered view
// around its current target, preserving both horizontal follow offsets.
export function showWorkingView(camera,focus,mode) {
  if (mode==='A') return
  const pitch = mode==='B' ? -75*Math.PI/180 : -Math.PI/2
  camera.position.z += workingDistance*(Math.cos(pitch)-Math.cos(camera.rotation.x))
  camera.position.y = focus-workingDistance*Math.sin(pitch)
  camera.rotation.x = pitch
}
