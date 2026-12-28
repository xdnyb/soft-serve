import { CatmullRomCurve3, DoubleSide, MathUtils, MeshStandardMaterial, Vector3 } from 'three'
import { fusedSample } from './appearance.js'
import { broadProfile, middleProfile, petalProfile } from './petal-profile.js'
import { createBendShaper, petalFinish, petalSize as size } from './petal-shape.js'
import { defaultProfile } from './surface.js'

const { smoothstep } = MathUtils

// The same slightly off-centre deposit in all three views. The last turn
// leans away from the base and lifts into the free end of the strand.
function samplePath() {
  const points = []
  for (let i=0;i<=104;i++) {
    const t = i/32, a = 2*Math.PI*(t-.25)
    const upper = smoothstep(t,1.85,3.4)
    const r = 1.55-.125*t-.44*upper+.075*Math.sin(a*2+.85*t)
    const x = r*Math.cos(a)-.21*upper+.08*Math.sin(1.7*t)
    const z = r*Math.sin(a)+.05*Math.cos(t*3)
    const y = -.11+1.26*t+.09*Math.sin(a+.9*t)+.04*Math.sin(2*a)
    points.push(new Vector3(x,y,z))
  }
  points.push(new Vector3(.28,4.15,.47),new Vector3(-.13,4.31,.62),
    new Vector3(-.48,4.54,.42),new Vector3(-.54,4.78,.16))
  return strand(points)
}

// A squat, uneven fold. The front sweeps back over itself, then the
// next pass pulls up toward the left. Approximate the silhouette only.
function foldedPath() {
  return strand([
    [-.97,-.49,-.38],[.08,-.35,-.76],[1.16,-.19,-.46],
    [1.59,.27,.27],[1.24,.76,1.02],[.5,.89,1.35],
    [-.45,.50,1.28],[-1.21,.55,1.03],[-1.61,1.12,.39],
    [-1.33,1.64,-.42],[-.53,1.78,-.8],[.43,1.55,-.75],
    [1.04,1.49,-.31],[1.24,1.83,.28],[.92,2.27,.58],
    [.29,2.64,.54]
  ].map(p=>new Vector3(...p)))
}

function strand(points) {
  const curve = new CatmullRomCurve3(points)
  return curve.getSpacedPoints(Math.ceil(curve.getLength()/.20)).map((p,i,path)=>({
    p,length:i ? p.distanceTo(path[i-1]) : 0,flatten:.09,width:1,draw:1
  }))
}

const profiles = {
  base:defaultProfile, petal:petalProfile, bend:petalProfile,
  middle:middleProfile, broad:broadProfile
}

export function petalGeometry(mode,folded=false) {
  const offset = folded ? new Vector3(-1.47,1.3,-.24) : new Vector3(.48,1.36,-.18)
  const finish = {peak:true,pinch:1,offset}
  return fusedSample({
    nodes:folded ? foldedPath() : samplePath(),size,finish,profile:profiles[mode],
    form:mode==='base' || mode==='petal' ? null : createBendShaper(.1),
    // Only these still samples can afford the denser fusion grid.
    cell:.068,samples:3
  })
}

export function petalMaterial() {
  return new MeshStandardMaterial({
    ...petalFinish,vertexColors:true,side:DoubleSide
  })
}
