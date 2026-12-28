import { milkShader, softShader, softRoughness } from './milk-shader.js'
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

// The ramp follows lit milk, including cast shadows and contact colour.
// Keep the original modelling and add the specular reflection back unchanged.
export function snowCream(mode) {
  if (mode==='A') return creamTemperature('D')
  const material = creamFinish('C')
  material.customProgramCacheKey = ()=>'milk-snow-'+mode
  material.onBeforeCompile = shader=>{
    milkShader(shader,'C',true)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 body = outgoingLight - totalSpecular;
      float level = dot(body,vec3(.2126,.7152,.0722));
      vec3 ice = mix(vec3(.87,.88,1.23),vec3(.80,.97,1.27),smoothstep(.38,.67,level));
      vec3 ivory = vec3(1.025,1.,.946);
      ${mode==='B' ? `
        vec3 tint = mix(ice,ivory,smoothstep(.51,.85,level));
        outgoingLight = mix(body,level*tint,.60) + totalSpecular;
      ` : `
        // Widen narrow transitions on distant surfaces to soften pixel stair-steps.
        float width = .022 + min(.032,fwidth(level)*.7);
        float boundary = level - .755;
        float butter = 1.0-smoothstep(.0,width*1.45,abs(boundary));
        vec3 tint = mix(ice,ivory,smoothstep(-width,width,boundary));
        tint = mix(tint,vec3(1.14,1.01,.73),butter);
        ${mode==='D' ? `
          float snowBand = smoothstep(-width,width,boundary);
          float painted = mix(level*.91,.925+.40*(level-.925),snowBand);
          outgoingLight = painted*tint + totalSpecular;
        ` : `
          outgoingLight = mix(body,level*tint,.82) + totalSpecular;
        `}
      `}
      #include <opaque_fragment>
    `)
  }
  return material
}

// A keeps the snow palette. B–D share the same soft colour transition.
// Only reflections from actual direct lights get a boost, including shadowing.
export function softCream(mode) {
  if (mode==='A') return snowCream('C')
  const material = creamFinish('C')
  material.roughness = softRoughness(mode)
  material.customProgramCacheKey = ()=>'milk-soft-'+mode
  material.onBeforeCompile = shader=>softShader(shader,mode,true)
  return material
}
