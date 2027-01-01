import { milkShader } from './milk-shader.js'
import { coneRadius } from './cone-contact.js'

export function vanillaShader(shader,{live=false,warmShadows=true,reflection=1.45}={}) {
  milkShader(shader,'C')
  shader.uniforms.rimRadius={value:coneRadius}
  // The raw surface and fused serving are in dispenser coordinates.
  // spill.xy tracks the horizontal rim centre for both, including replay.
  const origin=live?'position - vec3(spill.x,0.,spill.y)':'position'
  const rotation=live?'normalMatrix / length(normalMatrix[0])':'mat3(viewMatrix)'
  shader.vertexShader='varying vec3 onCup;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\nonCup = '+origin+';')
  shader.fragmentShader=(live?'uniform mat3 normalMatrix;\n':'')+
    'varying vec3 onCup; uniform float rimRadius;\n'+
    shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 milkBody = outgoingLight - totalSpecular;
      float lightness = dot(milkBody,vec3(.2126,.7152,.0722));
      float shadeSide = 1.0 - smoothstep(.53,.88,lightness);
      float middle = 1.0 - smoothstep(.0,.31,abs(lightness-.76));
      // A small cool component remains in the shaded planes. The soft
      // warm transition is broad so it cannot draw a line around a fold.
      milkBody *= vec3(1.032,1.022,.98) + vec3(-.052,.0,.103)*shadeSide
                + vec3(.027,.014,-.047)*middle;
      // Approximate reflected biscuit colour. Locate the closest point on
      // the lip in cup space, then weight by distance and surface facing.
      float r = length(onCup.xz);
      vec3 towards = vec3(onCup.x,0.,onCup.z)*(rimRadius/max(r,.001)-1.);
      towards.y = -onCup.y - .12;
      float reach = dot(towards,towards);
      // Carry roll into view space without changing the distance in cm.
      vec3 toRim = (${rotation})*towards;
      float facingRim = dot(normal,toRim*inversesqrt(.001+dot(toRim,toRim)));
      float bounce = smoothstep(-.42,.92,facingRim)/(1.+1.7*reach);
      milkBody *= 1.0 + vec3(.168,.044,-.155)*bounce*${reflection.toFixed(2)};
      ${warmShadows?`
        // A little warm fill where the shaded milk loses its colour.
        // Protect already warm folds, the reflected lip and the highlights.
        float coolFold = (1.0-smoothstep(.56,.82,lightness))
                       * clamp(.226-(milkBody.r-milkBody.b),0.,.19);
        milkBody += vec3(.64,.27,-.32)*coolFold;
      `:''}
      outgoingLight = milkBody + totalSpecular + reflectedLight.directSpecular * 8.0;
      #include <opaque_fragment>
    `)
}

// Keep the approved crumb, toasted edges, diamond pattern and texture.
// Use the same output curve on cream and biscuit.
export function litBiscuit(original,gain='vec3(1.15,1.27,1.76)') {
  const copy=original.clone()
  copy.toneMapped=true
  copy.onBeforeCompile=shader=>{
    original.onBeforeCompile(shader)
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight *= ${gain};
      #include <opaque_fragment>
    `)
  }
  copy.customProgramCacheKey=()=>original.customProgramCacheKey()+'-sun-'+gain
  return copy
}
