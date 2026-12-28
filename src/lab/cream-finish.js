import { milkShader } from './milk-shader.js'
import { petalMaterial } from './petal-sample.js'

// Static samples only. Keep the original vertex colours intact for instant A/B.
export function creamFinish(mode) {
  const material = petalMaterial()
  if (mode==='A') return material
  if (mode==='D') material.roughness = .29
  material.customProgramCacheKey = ()=>'milk-'+mode
  material.onBeforeCompile = shader=>milkShader(shader,mode,true)
  return material
}

// Keep the approved milk response. Only tint the diffuse component,
// so highlights and deep contact shadows keep their original character.
export function creamTemperature(mode) {
  const material = creamFinish('C')
  if (mode==='A') return material
  material.customProgramCacheKey = ()=>'milk-temperature-'+mode
  material.onBeforeCompile = shader=>{
    milkShader(shader,'C',true)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      ${mode==='B' || mode==='D' ? `
        float coolShade = smoothstep(.12,.4,totalDiffuse.g)*(1.0-smoothstep(.57,.92,totalDiffuse.g));
        outgoingLight += totalDiffuse * vec3(-.046,.003,.116) * coolShade;
      ` : ''}
      ${mode==='C' || mode==='D' ? `
        #if NUM_DIR_LIGHTS > 0
          float warmTransition = (1.0-smoothstep(.0,.52,abs(facingKey-.12)))
            * smoothstep(.5,.72,totalDiffuse.g)*(1.0-smoothstep(.85,1.12,totalDiffuse.g));
          outgoingLight += totalDiffuse * vec3(.061,.002,-.085) * warmTransition;
        #endif
      ` : ''}
      #include <opaque_fragment>
    `)
  }
  return material
}
