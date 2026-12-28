import { defaultProfile } from './surface.js'

// One petal in polar coordinates [degrees, radius]. Concentrate samples
// at the turned lip. A short, steep return leaves the rest of the sector
// for a broad face that rolls out towards the next lip.
const petal = [
  [0, 1.31], [3, 1.25], [7, .98],
  [17, .85], [33, .89], [53, 1.14]
]

// Spread the peak over both shoulders and let the groove reach farther
// into the core. The thin lip now tapers over most of the face.
const broad = [
  [0, 1.18], [8, 1.16], [18, .94],
  [28, .72], [38, .82], [51, 1.13]
]

// Match the actual polygon area, including the unequal angular spacing.
function area(path) {
  return path.reduce((sum,[x,y],i)=>{
    const [u,v] = path[(i+1)%path.length]
    return sum+(x*v-y*u)/2
  },0)
}
function profile(points) {
  const section = Array.from({length:6*points.length},(_,i)=>{
    const [degrees,r] = points[i%points.length]
    const a = (degrees+60*Math.floor(i/points.length))*Math.PI/180
    return [r*Math.cos(a),r*Math.sin(a)]
  })
  const scale = Math.sqrt(area(defaultProfile)/area(section))
  return section.map(([x,y])=>[x*scale,y*scale])
}

export const petalProfile = /* @__PURE__ */ profile(petal)
// Split the angle and radius of each matching landmark before matching area.
export const middleProfile = /* @__PURE__ */ profile(/* @__PURE__ */ petal.map(([angle,r],i)=>{
  const [wideAngle,wideR] = broad[i]
  return [(angle+wideAngle)/2,(r+wideR)/2]
}))
export const broadProfile = /* @__PURE__ */ profile(broad)
