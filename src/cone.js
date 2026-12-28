import * as THREE from 'three'

const lip = [[1.005,1.175],[1.056,1.24],[1.089,1.326],[1.095,1.383],[1.085,1.404],
    [1.034,1.404],[1.017,1.386],[.994,1.31],[.932,1.2]]
const bowl = [[.932,1.2],[.912,.91],[.876,.73],[.81,.59],[.63,.35],[.613,.15],
    [.464,-1.25],[0,-1.25]]
export const outerLipRadius = Math.max(...lip.map(([radius]) => radius))
export const innerProfile = [...lip.slice(5,-1), ...bowl]
export const gridTop = .165
const collar = [[.665,.11],[.74,.14],[.77,.16],[.776,.19],[.75,.235],[.715,.29],
  [.723,.324],[.81,.422],[.895,.55],[.96,.71],[.99,.87],[1.005,1.175]]
// Outer envelope includes the tips of the waffle ribs on the handle.
export const outerProfile = [[.53,-1.408],[.582,-1.12],[.715,.13],
  ...collar.slice(1),...lip.slice(1,5)]

// Keep both the incoming stream and the settled surface inside the bowl.
export function wallRadius(y,inset=.008) {
  if (y > innerProfile[0][1]) return Infinity
  for (let i=1; i<innerProfile.length; i++) {
    const [r0,y0] = innerProfile[i-1], [r1,y1] = innerProfile[i]
    if (y >= y1) return r0 + (r1-r0)*(y0-y)/(y0-y1) - inset
  }
  return 0
}

// Opposite helical ribs cross to form diamonds on the tapered handle.
function waferBody(joinSeam) {
  const columns = 10
  const rows = 3.5
  const geometry = new THREE.PlaneGeometry(1, 1, columns * 20, rows * 20)
  const { position, uv } = geometry.attributes
  const colors = []
  const rib = x => 1 - THREE.MathUtils.smoothstep(Math.abs(x - Math.round(x)), .02, .105)
  const base = new THREE.Color('#eab36b')
  const edge = new THREE.Color('#ffda94')
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    const angle = u * 2 * Math.PI
    const a = rib(u * columns + v * rows), b = rib(u * columns - v * rows)
    const relief = a + b - a*b
    const radius = .55 + .136*v + .029*relief
    position.setXYZ(i, radius*Math.sin(angle), -1.12 + 1.27*v, radius*Math.cos(angle))
    base.clone().lerp(edge, relief).multiplyScalar(1 - .34*v**14).toArray(colors, i*3)
  }
  geometry.computeVertexNormals()
  if (joinSeam) {
    // The plane wraps around the handle. Its two UV endpoints share one
    // position but would otherwise each see only half the adjoining faces.
    const {normal} = geometry.attributes
    const stride = geometry.parameters.widthSegments+1
    const left = new THREE.Vector3(), right = new THREE.Vector3()
    for (let first=0;first<position.count;first+=stride) {
      const last = first+stride-1
      left.fromBufferAttribute(normal,first).add(right.fromBufferAttribute(normal,last)).normalize()
      normal.setXYZ(first,left.x,left.y,left.z)
      normal.setXYZ(last,left.x,left.y,left.z)
    }
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

export function createCone({joinSeam=false,thickInterior=false}={}) {
  const ribWidth = thickInterior ? .082 : .038
  const cone = new THREE.Group()
  function add(geometry, colors, name='') {
    if (Array.isArray(colors)) {
      const palette = colors.map(color => new THREE.Color(color))
      const rgb = []
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        palette[i % palette.length].toArray(rgb, i*3)
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    }
    const material = new THREE.MeshStandardMaterial({
      roughness: .8, vertexColors: !!geometry.attributes.color,
      color: typeof colors === 'number' ? colors : 0xffffff
    })
    // Fine wafer crumbs anchored to the surface as the camera moves.
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec3 waferPoint;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nwaferPoint = position;')
      shader.fragmentShader = 'varying vec3 waferPoint;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        vec3 grain = fract(floor(waferPoint * 185.0) * vec3(.1031,.1030,.0973));
        grain += dot(grain, grain.yxz + 33.33);
        float crumb = fract((grain.x + grain.y) * grain.z) - .5;
        diffuseColor.rgb *= vec3(.99,1.09,1.30) * (1.0 + .22 * crumb);`)
    }
    const part = new THREE.Mesh(geometry,material)
    part.name = name
    cone.add(part)
  }
  function turn(profile, colors, name) {
    add(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 128), colors, name)
  }

  add(waferBody(joinSeam),undefined,'grip')
  // Flat base with a small bevel at the outer edge.
  turn([[0,-1.408],[.51,-1.408],[.522,-1.408],[.53,-1.398],
    [.552,-1.14],[.582,-1.12],[.582,-1.112],[.54,-1.11]], 0xefba74,'foot')

  // Rounded bowl, narrow collar and a thin lip that flares outwards.
  turn(collar,
    ['#c28742','#edb668','#ffda93','#ffd18a','#f5bf74','#e2a255',
     '#e4a65b','#efb568','#f5bd73','#faca81','#ffda93','#eeb164'],'collar')
  turn(lip,0xffcf83,'lip')
  turn(bowl,
    ['#efb56e','#dda256','#c89046','#b57a37','#a96932','#985622','#51250e','#41200e'])

  // Two sets of intersecting partitions. Their ends follow the handle taper.
  function grid(bottom, top, lowerRadius, upperRadius, thickness, spacing) {
    const positions = [], colors = [], indices = []
    for (const axis of [0, 1]) {
      for (const offset of [-spacing, spacing]) {
        const box = new THREE.BoxGeometry(1, 1, 1)
        const vertices = box.attributes.position
        const start = positions.length / 3
        for (let i = 0; i < vertices.count; i++) {
          const high = vertices.getY(i) > 0
          const radius = high ? upperRadius : lowerRadius
          const x = offset + vertices.getX(i) * thickness
          const z = vertices.getZ(i) * 2 * Math.sqrt(radius**2 - x**2)
          const y = (high ? top : bottom) + axis * .0005
          positions.push(axis ? z : x, y, axis ? -x : z)
          const tint = high ? 0xe7a95f : 0x57270e
          new THREE.Color(tint).toArray(colors, colors.length)
        }
        for (const index of box.index.array) indices.push(start + index)
      }
    }
    const mesh = new THREE.BufferGeometry()
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    add(mesh,undefined,'partitions')
  }
  grid(-1.255, gridTop, .47, .62, ribWidth, .20)

  // Short radial braces around the inside of the bowl.
  const braces = new THREE.InstancedMesh(new THREE.BoxGeometry(ribWidth,.27,.112),
    new THREE.MeshStandardMaterial({color: 0xe6a85c, roughness: .85}), 8)
  for (let i = 0; i < braces.count; i++) {
    const transform = new THREE.Matrix4().makeRotationY(i * 2 * Math.PI / braces.count)
    transform.multiply(new THREE.Matrix4().makeTranslation(0, .85, .867))
    braces.setMatrixAt(i, transform)
  }
  braces.name = 'braces'
  cone.add(braces)
  return cone
}
