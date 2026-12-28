// Static meshes have precomputed contact colours. Live surfaces use the
// same lighting response without computing per-vertex occlusion each frame.
export function milkShader(shader,mode,vertexColors=false) {
  if (mode==='A') return
  if (vertexColors) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb = mix(diffuse, diffuseColor.rgb, .45);
    `)
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      // Lift only dim areas, leaving room for neutral highlights.
      float shade = 1.0 - smoothstep(.32, 1.05, totalDiffuse.g);
      outgoingLight += vec3(.118, .092, .072) * shade * diffuseColor.rgb;
      ${mode==='C' || mode==='D' ? `
        #if NUM_DIR_LIGHTS > 0
          // Approximate light spreading across the light/shade boundary.
          // The first directional light is the shadow-casting key in both rigs.
          float facingKey = dot(normal, directionalLights[0].direction);
          float wrap = 1.0 - smoothstep(.0, .72, abs(facingKey));
          float edge = 1.0 - saturate(dot(normal, geometryViewDir));
          vec3 milk = vec3(.132, .093, .052) * diffuseColor.rgb;
          outgoingLight += milk * (wrap + .48 * edge * edge) * shade;
        #endif
      ` : ''}
      ${mode==='D' ? `
        // Analytic reflection of a soft vertical strip in view space.
        // No environment texture or extra light pass.
        vec3 ray = reflect(-geometryViewDir, normal);
        vec3 offset = (ray - vec3(-.94,.24,.24)) * vec3(3.8,1.6,6.0);
        float gloss = exp2(-dot(offset, offset));
        outgoingLight += vec3(.67) * gloss * diffuseColor.rgb;
      ` : ''}
      #include <opaque_fragment>
    `)
}
