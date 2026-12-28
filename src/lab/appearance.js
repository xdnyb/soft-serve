import { CatmullRomCurve3, DoubleSide, Float32BufferAttribute, MathUtils, MeshStandardMaterial, Uint16BufferAttribute, Vector3 } from 'three'
import { radius } from './rod.js'
import { creamSurface, defaultProfile, sides } from './surface.js'
import { liveShell } from './live-shell.js'

function area(points) {
  return points.reduce((sum,[x,y],i)=>{
    const [u,v] = points[(i+1)%points.length]
    return sum+(x*v-y*u)/2
  },0)
}

// Keep the section area fixed when changing just the depth of the flutes.
const star = Array.from({length:sides},(_,i)=>{
  const angle = i*2*Math.PI/sides
  const r = 1+.225*Math.cos(6*angle)+.045*Math.cos(12*angle)
  return [r*Math.cos(angle),r*Math.sin(angle)]
})
const scale = Math.sqrt(area(defaultProfile)/area(star))
export const starProfile = star.map(([x,y])=>[x*scale,y*scale])

// Fixed path in cm relative to the lip. No sensor samples or physics steps.
function swirl() {
  const points = []
  for (let i=0;i<=96;i++) {
    const t = i/28, a = 2*Math.PI*t-1.5
    const r = 1.58-.12*t-.65*MathUtils.smoothstep(t,1.5,3.6)
    const y = .22+1.16*Math.max(0,t-.2)+.045*Math.sin(2*a)
    points.push(new Vector3(r*Math.cos(a),y,r*Math.sin(a)))
  }
  points.push(new Vector3(-.59,4.18,.25),new Vector3(-.46,4.36,-.16),new Vector3(-.12,4.57,-.32))
  const curve = new CatmullRomCurve3(points)
  return curve.getSpacedPoints(Math.ceil(curve.getLength()/.22)).map((p,i,path)=>({
    p,length:i ? p.distanceTo(path[i-1]) : 0,flatten:.12,width:1,draw:1
  }))
}

// Approximate contact shade once per static mesh. A nearby coil facing
// the surface blocks more light than one behind the surface normal.
function contactShade(geometry,nodes,size) {
  const {position,normal} = geometry.attributes
  const color = new Float32BufferAttribute(new Float32Array(position.count*3),3)
  const point = new Vector3(), axis = new Vector3(), delta = new Vector3()
  for (let i=0;i<position.count;i++) {
    point.fromBufferAttribute(position,i)
    axis.fromBufferAttribute(normal,i).normalize()
    let shade = 0
    for (const {p} of nodes) {
      delta.subVectors(p,point)
      const d2 = delta.lengthSq()
      if (d2>4*size*size || d2<1e-8) continue
      const d = Math.sqrt(d2)
      const facing = Math.max(0,axis.dot(delta)/d)
      shade += facing*(1-MathUtils.smoothstep(d,size*.8,size*2))
    }
    const occlusion = 1-Math.exp(-.12*shade)
    color.setXYZ(i,1-.34*occlusion,1-.41*occlusion,1-.48*occlusion)
  }
  geometry.setAttribute('color',color)
}

export function sampleGeometry(fluted,thick) {
  const nodes = swirl()
  const size = radius*(thick ? 1.18 : 1)
  const finish = {peak:true,pinch:1,offset:new Vector3(.58,1.56,.14)}
  return fusedSample({nodes,size,finish,profile:fluted ? starProfile : defaultProfile})
}

export function fusedSample({nodes,size,finish,profile,form,cell=.135,samples=2}) {
  const plate = new Vector3()
  const base = creamSurface(profile)
  base.update({container:'cone',plate,strands:[{nodes,radius:size,finish}]},{normals:false})
  form?.(base.mesh.geometry.attributes.position,0,base.mesh.geometry.drawRange.count/6)
  const shell = liveShell({cell,samples})
  const ok = shell.update(base.mesh.geometry,plate,true)
  base.mesh.geometry.dispose()
  base.mesh.material.dispose()
  if (!ok) throw new Error('N16 sample exceeded shell capacity')
  // Drop the live solver's unused buffer space before caching the sample.
  const g = shell.geometry
  const indices = g.index.array.slice(0,g.drawRange.count)
  const count = g.attributes.position.updateRanges[0].count
  for (const name of ['position','normal']) {
    g.setAttribute(name,new Float32BufferAttribute(g.attributes[name].array.subarray(0,count),3))
  }
  g.setIndex(new Uint16BufferAttribute(indices,1))
  contactShade(g,nodes,size)
  return g
}

export function sampleMaterial(soft,texture) {
  const material = new MeshStandardMaterial({
    color:soft ? 0xfff1dc : 0xfff6e8,roughness:soft ? .36 : .62,
    vertexColors:soft,side:DoubleSide
  })
  if (!soft && !texture) return material
  material.customProgramCacheKey = ()=>`cream-${soft}-${texture}`
  material.onBeforeCompile = shader=>{
    if (soft) {
      // Warm the unlit side without boosting the white peaks. Roll off
      // the strongest reflections before the game's normal tone mapping.
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 milkFill = vec3(.13,.083,.046) * (1.0-smoothstep(.36,1.05,totalDiffuse.r));
        outgoingLight = totalDiffuse + milkFill * diffuseColor.rgb +
          totalSpecular / (1.0 + 1.6*totalSpecular);
        #include <opaque_fragment>`)
    }
    if (texture) {
      shader.vertexShader = 'varying vec3 creamPoint;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\ncreamPoint = position;')
      // Surface-locked microtexture. Fade below pixel size during zoom-out.
      shader.fragmentShader = `
        varying vec3 creamPoint;
        float creamGrain(vec3 p) {
          vec3 q = fract(floor(p) * vec3(.1031,.1030,.0973));
          q += dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z)-.5;
        }
      `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 cells = creamPoint*39.0;
        float visibleGrain = 1.0-smoothstep(.55,1.7,length(fwidth(cells)));
        float grain = visibleGrain*(creamGrain(cells)+.38*creamGrain(cells*.48));
        diffuseColor.rgb *= 1.0+.095*grain;
        roughnessFactor += .12*grain;`)
    }
  }
  return material
}
