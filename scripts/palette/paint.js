import { DoubleSide, MeshStandardMaterial } from 'three'
import { softShader, softRoughness } from '../../src/lab/milk-shader.js'
import { petalFinish } from '../../src/lab/petal-shape.js'
import { vanillaShader, litBiscuit } from '../../src/lab/warm-light.js'
import { sunlight } from '../../src/lighting.js'

// One studio, constant key direction. B uses a near-white window and a
// soft biscuit bounce. C favours the warm key and deepens the folds.
export const studies={
  A:{key:0xfffaf6,power:1.2,sky:0xfffdfb,floor:0xbab5af,fill:3.15},
  B:{key:0xfffbf6,power:1.52,sky:0xfffcff,floor:0xbeb4b1,fill:2.96},
  C:sunlight
}

export function creamFinish(mode) {
  const material=new MeshStandardMaterial({...petalFinish,side:DoubleSide,
    roughness:softRoughness('D')})
  material.customProgramCacheKey=()=>'palette-'+mode
  material.onBeforeCompile=shader=>mode==='A'?softShader(shader,'D'):vanillaShader(shader,{warmShadows:mode==='D',reflection:mode==='B'?1:1.45})
  return material
}

export function palette(lights,cone,cream) {
  const key=lights.getObjectByProperty('isDirectionalLight',true)
  const fill=lights.getObjectByProperty('isHemisphereLight',true)
  const parts=cone.children.filter(part=>part.isMesh)
  const sets={}
  for (const mode of Object.keys(studies)) {
    const biscuits=new Map()
    const materials=parts.map(({material})=>{
      if (mode==='A') return material
      if (!biscuits.has(material)) {
        biscuits.set(material,litBiscuit(material,mode==='B'?'vec3(1.14,1.22,1.50)':undefined))
      }
      return biscuits.get(material)
    })
    sets[mode]={materials,milk:creamFinish(mode),light:studies[mode]}
  }
  sets.D={...sets.C,milk:creamFinish('D')}
  return mode=>{
    const {materials,milk,light}=sets[mode]
    key.color.setHex(light.key)
    key.intensity=light.power
    fill.color.setHex(light.sky)
    fill.groundColor.setHex(light.floor)
    fill.intensity=light.fill
    parts.forEach((part,i)=>part.material=materials[i])
    cream.material=milk
  }
}
