import { pressedGrip, thickEdges } from './wafer-shape.js'
import { DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  MeshStandardMaterial, RepeatWrapping } from 'three'

// A single tile wrapped around the cone. Bake once, then let mipmaps
// average the smallest crumbs when the camera pulls away.
function waferTextures(shapeTrial) {
  const width = 1024, height = 512
  let state = 163
  function random() {
    state = (Math.imul(1664525,state)+1013904223)>>>0
    return state/4294967296
  }
  const ease = t=>t*t*(3-2*t)
  function layer(size) {
    const nx = width/size
    const nodes = Float32Array.from({length:nx*(height/size+1)},()=>random()-.5)
    return (x,y)=>{
      const i = Math.floor(x/size), j = Math.floor(y/size)
      const u = ease(x/size-i), v = ease(y/size-j)
      const a = j*nx+i, b = j*nx+(i+1)%nx
      return (1-v)*((1-u)*nodes[a]+u*nodes[b])+v*((1-u)*nodes[a+nx]+u*nodes[b+nx])
    }
  }
  const broad = layer(128), patch = layer(32), fleck = layer(8), crumb = layer(2)
  if (shapeTrial) {
    // G preserves the smooth reference. The remaining channels share
    // broken, irregular flakes rather than a scatter of round dots.
    const fibres = layer(4)
    const pixels = new Uint8ClampedArray(width*height*4)
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const i = 4*(x+y*width), h = (y+.5)*3/height-1.5
      const grip = Math.min(.14,Math.max(0,(.22-h)*.32))
      pixels[i+1] = 255*(.355+grip+.145*broad(x,y)+.065*patch(x,y)+.036*fleck(x,y))
      const warp = fleck(x,y)*3+crumb(x,y)*1.5
      const u = (x+warp+width)%width
      const v = Math.min(height-1,Math.max(0,y+warp))
      const grain = random()-.5
      const body = .68*patch(x,y)+.36*fleck(x,y)
      const fibre = fibres(u,v)+.68*crumb(u,v)+.38*grain
      const crack = Math.max(0,Math.min(1,(-fibre-.26)*3.1))
      const flakes = .55*fibre+.42*grain-.32*crack
      pixels[i] = 144+110*flakes
      pixels[i+2] = 128+170*flakes
      pixels[i+3] = 128+135*body+54*fibre
    }
    return [makeTexture(pixels,width,height)]
  }
  // Scatter pores independently of the colour grid. Wrap pits that cross
  // the seam so the two sides of the handle meet.
  const pits = new Float32Array(width*height)
  for (let n=0;n<18000;n++) {
    const cx = random()*width, cy = random()*height
    const radius = .6+1.42*random()**3
    for (let y=Math.max(0,Math.ceil(cy-radius));y<=cy+radius && y<height;y++) {
      for (let x=Math.ceil(cx-radius);x<=cx+radius;x++) {
        const r2 = ((x-cx)**2+(y-cy)**2)/(radius*radius)
        if (r2>=1) continue
        const i = y*width+(x+width)%width
        pits[i] = Math.max(pits[i],1-r2)
      }
    }
  }
  const pixels = new Uint8ClampedArray(width*height*4)
  const previous = new Uint8ClampedArray(pixels.length)
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i = 4*(x+y*width), h = (y+.5)*3/height-1.5
    const a = broad(x,y), b = patch(x,y), c = fleck(x,y), d = crumb(x,y)
    const grain = random()-.5
    // Keep the old central band only for the press-and-hold comparison.
    const grip = Math.min(.14,Math.max(0,(.22-h)*.32))
    const rim = Math.exp(-(((h-1.38+.025*c)/.026)**2))
    const band = (h-.78-.29*a-.13*b-.045*c)/.23
    const old = .31+grip+(.47+.38*b)*Math.exp(-band*band)+.36*a+.22*b+.22*c+.19*d+.2*rim
    // No preferred latitude on the bowl. Most variation is in the crumb.
    const toast = .365+grip+.055*a+.085*b+.155*c+.21*d+.1*rim
    const pit = pits[i/4]
    previous[i] = pixels[i] = 155+32*d+104*grain-108*pit
    previous[i+1] = 255*old
    pixels[i+1] = 255*toast
    previous[i+2] = pixels[i+2] = 128+150*grain+80*d
    previous[i+3] = pixels[i+3] = 255*pit
  }
  return [pixels,previous].map(pixels=>makeTexture(pixels,width,height))
}

function makeTexture(pixels,width,height) {
  const texture = new DataTexture(new Uint8Array(pixels.buffer),width,height)
  texture.wrapS = RepeatWrapping
  texture.channel = 1
  texture.generateMipmaps = true
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

// All finishes start with the same golden dough, including the midtone
// correction that keeps the smooth reference warm.
const waferBase = `
      vec4 bake = texture2D(map, vMapUv);
      vec3 flour = vec3(.988,.765,.46);
      vec3 crust = vec3(.735,.33,.072);
      diffuseColor.rgb = mix(flour,crust,bake.g) - vec3(.0,.13,.32) * bake.g * (1.0-bake.g);
`

function biscuit(texture,pores) {
  const material = new MeshStandardMaterial({
    map:texture, roughness:.88, toneMapped:false,
    bumpMap:pores ? texture : null, bumpScale:.48
  })
  material.customProgramCacheKey = ()=>pores ? 'wafer-pore' : 'wafer-toast'
  material.onBeforeCompile = shader=>{
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',`
      ${waferBase}
      ${pores ? 'diffuseColor.rgb *= 1.0 + .30*(bake.b-.5) - vec3(.065,.19,.31)*bake.a;' : ''}
    `)
  }
  return material
}

function mapWafer(geometry,flatBase=false) {
  const {uv,position} = geometry.attributes
  // Use actual height, since the lathe profile rings are unevenly spaced.
  const coords = new Float32BufferAttribute(new Float32Array(uv.count*2),2)
  for (let i=0;i<uv.count;i++) coords.setXY(i,uv.getX(i),.5+position.getY(i)/3)
  // The bottom disk needs its own UVs at the shared edge. On this
  // unindexed foot the side keeps its original wrap and smooth normals.
  if (flatBase) {
    const bevelTop = -1.35 // include the rounded underside up to the vertical wall
    for (let i=0;i<position.count;i+=3) {
      if (Math.max(position.getY(i),position.getY(i+1),position.getY(i+2))>bevelTop) continue
      for (let j=i;j<i+3;j++) coords.setXY(j,.5+position.getX(j)/6,.22+position.getZ(j)/3)
    }
  }
  geometry.setAttribute('uv1',coords)
}

export function shapeModes(cone) {
  const [texture] = waferTextures(true)
  const material = biscuit(texture,false)
  const edges = thickEdges()
  edges.foot = edges.foot.toNonIndexed()
  const diamond = pressedGrip()
  const parts = ['grip','foot','collar','lip'].map(name=>{
    const mesh = cone.getObjectByName(name)
    const A = mesh.geometry, B = edges[name] ?? A
    const shapes = {A,B,C:name==='grip' ? diamond : B}
    for (const geometry of new Set(Object.values(shapes))) mapWafer(geometry,geometry===edges.foot)
    return {mesh,shapes}
  })
  return mode=>{
    for (const {mesh,shapes} of parts) {
      mesh.geometry = shapes[mode]
      mesh.material = material
    }
  }
}

export function waferModes(cone) {
  const [texture,previous] = waferTextures()
  const oldC = biscuit(previous,false), oldD = biscuit(previous,true)
  const toasted = biscuit(texture,false), porous = biscuit(texture,true)
  const parts = ['grip','foot','collar','lip'].map(name=>{
    const mesh = cone.getObjectByName(name)
    mapWafer(mesh.geometry)
    const original = mesh.material
    let plain = original
    if (name==='collar') {
      plain = original.clone()
      plain.onBeforeCompile = original.onBeforeCompile
      plain.vertexColors = false
      plain.color.setHex(0xf3bd75)
    }
    return {mesh,materials:{A:original,B:plain,C:toasted,D:porous,oldC,oldD}}
  })
  return mode=>{
    for (const {mesh,materials} of parts) mesh.material = materials[mode]
  }
}

// The browning follows actual ridges and exposed rim bevels. Leave the
// broad face of the bowl free of any painted horizontal highlight.
function edgeWeights(geometry,name) {
  const {position,uv} = geometry.attributes
  const weights = new Float32BufferAttribute(new Float32Array(position.count),1)
  for (let i=0;i<position.count;i++) {
    const y = position.getY(i)
    const r = Math.hypot(position.getX(i),position.getZ(i))
    let w = 0
    if (name==='grip') w = (r-.546-.135*uv.getY(i))/.056
    if (name==='lip') w = Math.max(.56,(y-1.32)/.084)
    if (name==='collar') w = y<.35 ? Math.max(.56,(r-.75)/.065) : .56
    if (name==='foot') w = Math.max(0,(-y-1.32)/.088)
    weights.setX(i,Math.max(0,Math.min(1,w)))
  }
  geometry.setAttribute('waferEdge',weights)
}

function dryBiscuit(texture,edges,mode='A') {
  const warm = mode==='B' || mode==='D'
  const bright = mode==='C' || mode==='D'
  const material = new MeshStandardMaterial({
    map:texture, bumpMap:texture, bumpScale:.24, roughness:.88, toneMapped:false
  })
  material.customProgramCacheKey = ()=>edges ? 'wafer-crust-'+mode : 'wafer-dry'
  material.onBeforeCompile = shader=>{
    if (edges) {
      shader.vertexShader = 'attribute float waferEdge; varying float vEdge;\n'+
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = waferEdge;')
      shader.fragmentShader = 'varying float vEdge;\n'+shader.fragmentShader
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',`
      ${waferBase}
      ${mode==='D' ? 'vec3 quietBase = diffuseColor.rgb * (1.0 - vec3(.115,.34,.54)*vEdge*.60);' : ''}
      // Caramel flecks absorb more blue than red. Avoid grey darkening
      // across the whole surface and preserve clean, pale crumbs.
      float flakes = bake.b-.5;
      float caramel = smoothstep(-.035,.43,-flakes);
      diffuseColor.rgb *= 1.0 + .12*max(flakes,0.0) - vec3(.04,.20,.43)*caramel${bright ? ' * .45' : ''};
      ${edges ? `
        float roast = vEdge * (.20 + .80*smoothstep(.26,.76,bake.a));
        diffuseColor.rgb *= 1.0 - vec3(.115,.34,.54)*roast;
      ` : ''}
      ${bright ? `
        float paleCrumb = smoothstep(.025,.25,flakes);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(1.,.88,.61),.19*paleCrumb);
      ` : ''}
    `)
    // Divide out biscuit colour so a toasted spot in sunlight stays sunlit.
    if (warm) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 illumination = totalDiffuse / max(diffuseColor.rgb,vec3(.001));
      float warmth = 1.0 - smoothstep(.61,1.12,illumination.g);
      vec3 waferDiffuse = totalDiffuse;
      ${mode==='D' ? `
        float midtone = smoothstep(.52,.82,illumination.g)*(1.0-smoothstep(.95,1.26,illumination.g));
        waferDiffuse = mix(waferDiffuse,quietBase*illumination,mix(.68,.22,midtone));
      ` : ''}
      outgoingLight += waferDiffuse * (1.0 + vec3(.14,-.012,-.20)*warmth) - totalDiffuse;
      #include <opaque_fragment>
    `)
  }
  return material
}

export function crustModes(cone,{colors=false}={}) {
  const shape = shapeModes(cone)
  shape('C')
  const meshes = ['grip','foot','collar','lip'].map(name=>cone.getObjectByName(name))
  for (const mesh of meshes) edgeWeights(mesh.geometry,mesh.name)
  const A = meshes[0].material
  const materials = colors
    ? Object.fromEntries(['A','B','C','D'].map(mode=>[mode,dryBiscuit(A.map,true,mode)]))
    : {A,B:dryBiscuit(A.map,false),C:dryBiscuit(A.map,true)}
  return mode=>{
    for (const mesh of meshes) mesh.material = materials[mode]
  }
}

// Install the same approved wafer once for the sample and the live serving.
// Keep the existing meshes so shadows and the movie clone use the same parts.
export function applyGoldenWafer(cone) {
  crustModes(cone,{colors:true})('D')
}
