import { LatheGeometry, MathUtils, PlaneGeometry, Vector2, Vector3 } from 'three'

function turn(profile) {
  return new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),128)
}

// Keep the existing inner lip, bowl and height. Extra wafer extends
// outwards and down from the mouth, away from the sample cream.
export function thickEdges() {
  return {
    lip:turn([[1.003,1.105],[1.03,1.119],[1.064,1.152],[1.105,1.221],
      [1.133,1.304],[1.135,1.345],[1.125,1.379],[1.103,1.399],
      [1.074,1.404],[1.034,1.404],[1.017,1.386],[.994,1.31],[.932,1.2]]),
    collar:turn([[.644,.072],[.704,.071],[.757,.084],[.797,.112],
      [.815,.148],[.813,.19],[.794,.237],[.754,.306],[.743,.342],
      [.756,.38],[.811,.448],[.884,.55],[.947,.686],[.986,.85],
      [1.003,1.02],[1.003,1.105]]),
    foot:turn([[0,-1.408],[.49,-1.408],[.527,-1.404],[.548,-1.391],
      [.559,-1.36],[.579,-1.156],[.595,-1.123],[.596,-1.099],
      [.582,-1.078],[.536,-1.072]])
  }
}

// Form intersecting rounded ridges directly on the tapered handle.
export function pressedGrip() {
  const columns = 9
  const width = columns*24
  const g = new PlaneGeometry(1,1,width,80)
  const {position,uv,normal} = g.attributes
  const rib = t=>1-MathUtils.smoothstep(Math.abs(t-Math.round(t)),.045,.23)
  for (let i=0;i<position.count;i++) {
    const u = uv.getX(i), v = uv.getY(i)
    const a = rib(u*columns+v*3)
    const b = rib(u*columns-v*3)
    const relief = a+b-a*b
    const angle = u*2*Math.PI
    const r = .546+.135*v+.056*relief*(.7+.3*MathUtils.smoothstep(v,0,.045))
    position.setXYZ(i,r*Math.sin(angle),-1.108+1.21*v,r*Math.cos(angle))
  }
  g.computeVertexNormals()
  const left = new Vector3(), right = new Vector3()
  for (let i=0;i<position.count;i+=width+1) {
    left.fromBufferAttribute(normal,i).add(right.fromBufferAttribute(normal,i+width)).normalize()
    normal.setXYZ(i,left.x,left.y,left.z)
    normal.setXYZ(i+width,left.x,left.y,left.z)
  }
  return g
}
