export const spinSeconds = 1.9

// The approved motion was timed on a 114-frame strip at 60 fps.
function glide(n) {
  const u = (57-n)/57
  return 54*u+200*u**5+706*Math.sign(u)*Math.abs(u)**16+1280*Math.max(0,1-n/13)**3.6
}

function offset(n) {
  if (n<82) return glide(n)
  // Ease out of the upward drift, pull down 105 units, then whip off the top.
  if (n<88) {
    const t = (n-82)/6
    const start = glide(82), slope = (glide(82.01)-glide(81.99))/.02
    return start+(-37-start)*t*t*(3-2*t)+6*slope*t*(1-t)**2
  }
  if (n<98) {
    const t = (n-88)/10
    return -37+105*t*t*(3-2*t)
  }
  const t = (n-98)/15
  return 68-677*t*t-1660*t**4.5
}

export function spinPose(fraction) {
  const n = fraction*113
  const x = (n-57)/57
  return {
    yaw:-Math.PI*(.19*x+.81*Math.sign(x)*Math.abs(x)**3.7),
    y:offset(n),
    blur:Math.min(630,Math.abs(offset(n-.6)-offset(n+.6)))
  }
}
