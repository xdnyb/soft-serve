import { workingDistance } from '../dispenser.js'

// Use the existing smoothed follow target, not the instantaneous peak.
// Above the ordinary framing, share the extra space between rim and tip.
export function towerFrame(focus) {
  const rise=Math.max(0,focus-3)
  return {centerY:focus-.6*rise,distance:workingDistance+2.5*rise}
}

// The normal camera is rebuilt every frame. Rotate only the rendered view
// around its current target, preserving both horizontal follow offsets.
export function showWorkingView(camera,focus,mode) {
  if (mode!=='B' && mode!=='C') return
  const pitch = mode==='B' ? -75*Math.PI/180 : -Math.PI/2
  camera.position.z += workingDistance*(Math.cos(pitch)-Math.cos(camera.rotation.x))
  camera.position.y = focus-workingDistance*Math.sin(pitch)
  camera.rotation.x = pitch
}
