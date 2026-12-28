import { MathUtils, Vector3 } from 'three'
import { radius, spacing } from './rod.js'
import { sides } from './surface.js'
import { middleProfile } from './petal-profile.js'

const { smoothstep } = MathUtils
const scale = 1.18
export const petalSize = radius*scale
export const petalFinish = {color:0xf9fbfb,roughness:.46}

// Widen only the rendered cross section, including the column and caps.
// The metered length, contact solver and phone tracking stay unchanged.
export function livePetals(refine=true) {
  return {
    ...petalFinish,
    restCell:refine ? .09 : undefined,
    profile:middleProfile.map(([x,y])=>[x*scale,y*scale]),
    form:createBendShaper(spacing/2)
  }
}

// Ring spacing differs between the fixed paths and the live solver.
// Sample the same physical distances. Reuse scratch space across frames.
export function createBendShaper(step) {
  const size = petalSize
  const rings = cm=>Math.max(1,Math.round(cm/step))
  const span = rings(.4), fadeEnd = rings(1.5)
  const stride = rings(.2), separation = rings(2.2)
  const centers = [], other = new Vector3()
  const v = new Vector3(), direction = new Vector3(), inward = new Vector3()
  const tangent = new Vector3(), up = new Vector3(), delta = new Vector3()
  return function shapeBends(position,start,end) {
    const count = (end-start)/sides
    if (count<=2*(span+1)) return
    for (let i=0;i<count;i++) {
      const index = start+i*sides
      const center = centers[i] ??= new Vector3()
      center.fromBufferAttribute(position,index)
        .lerp(other.fromBufferAttribute(position,index+sides/2),.5)
    }
    for (let i=span+1;i<count-span-1;i++) {
      const c = centers[i]
      const fade = smoothstep(c.y,.82,1.42)*smoothstep(i,span+1,fadeEnd)
      if (!fade) continue
      const a = centers[i-span], b = centers[i+span]
      tangent.subVectors(b,a).normalize()
      inward.addVectors(a,b).addScaledVector(c,-2)
      inward.addScaledVector(tangent,-inward.dot(tangent))
      const curvature = 4*inward.length()/Math.max(.01,a.distanceToSquared(b))
      const bend = fade*smoothstep(size*curvature,.15,1.05)
      inward.normalize()
      up.set(0,1,0).addScaledVector(tangent,-tangent.y).normalize()

      // Only nearby *other* turns can squeeze this one. Let the uncovered
      // shoulder flare out while broadening the face on the loaded side.
      let above = 0, below = 0
      for (let j=0;j<count;j+=stride) {
        if (Math.abs(i-j)<separation) continue
        delta.subVectors(centers[j],c)
        if (Math.abs(delta.y)<=.5 || delta.lengthSq()>=1.68*1.68) continue
        const load = (1-smoothstep(delta.length(),1.02,1.68))*smoothstep(Math.abs(delta.y),.5,1)
        if (delta.y>0) above = Math.max(above,load)
        else below = Math.max(below,load)
      }
      if (!bend && !above && !below) continue
      for (let k=0;k<sides;k++) {
        const index = start+i*sides+k
        v.fromBufferAttribute(position,index).sub(c)
        const length = v.length()
        // A stretching neck must never grow back to the full core radius.
        const strength = smoothstep(length/size,.35,.65)
        if (!strength) continue
        direction.copy(v).normalize()
        const side = direction.dot(inward)
        const vertical = direction.dot(up)
        const inner = strength*bend*smoothstep(side,-.18,.9)
        const outer = strength*bend*smoothstep(-side,.15,.95)
        const pressure = strength*fade*(vertical>0 ? above : below)
        const crest = smoothstep(length/size,.97,1.28)
        // Ease the ridges into the tight inside radius, keeping their
        // identity on the outside. Curl the thin lip toward the free side.
        v.lerp(delta.copy(direction).multiplyScalar(size*.85),inner*.78)
        v.multiplyScalar(1+outer*(.05+.105*crest)+pressure*.09*(1-vertical*vertical))
        v.addScaledVector(up,size*(.16*outer*crest*(below-above-.45)-.17*pressure*vertical))
        v.add(c)
        position.setXYZ(index,v.x,v.y,v.z)
      }
    }
  }
}
