// Rear camera, portrait. Track small textured patches in luminance pixels.
const median = values => values.sort((a,b)=>a-b)[values.length >> 1]

function detail(a,w,i) {
  let xx=0, yy=0, xy=0
  for (let y=-3;y<=3;y++) for (let x=-3;x<=3;x++) {
    const k=i+y*w+x, u=a[k+1]-a[k-1], v=a[k+w]-a[k-w]
    xx+=u*u
    yy+=v*v
    xy+=u*v
  }
  // Reject flat areas and single edges whose motion is ambiguous.
  return (xx*yy-xy*xy)/(xx+yy||1)
}

function match(a,b,w,i) {
  function error(dx,dy) {
    let sum=0, squares=0
    const offset=dy*w+dx
    for (let y=-3;y<=3;y++) {
      const start=i+y*w-3
      for (let k=start;k<start+7;k++) {
        const d=a[k]-b[k+offset]
        sum+=d
        squares+=d*d
      }
    }
    return squares-sum*sum/49
  }
  let best=Infinity, dx=0, dy=0
  for (let y=-10;y<=10;y++) for (let x=-10;x<=10;x++) {
    const e=error(x,y)
    if (e<best) { best=e; dx=x; dy=y }
  }
  if (best>49*18*18 || Math.abs(dx)===10 || Math.abs(dy)===10) return
  if (best===0) return [dx,dy]
  function refine(l,r) {
    return (l-r)/(2*(l+r-2*best)||1)
  }
  return [dx+refine(error(dx-1,dy),error(dx+1,dy)),
          dy+refine(error(dx,dy-1),error(dx,dy+1))]
}

// First-order rotational image motion. beta/gamma/alpha about device X/Y/Z.
// Image Y points down. Focal length is an estimate, not a camera calibration.
export function rotationFlow(x,y,f,{beta,gamma,alpha}) {
  return [gamma*(f+x*x/f)+beta*x*y/f-alpha*y,
          beta*(f+y*y/f)+gamma*x*y/f+alpha*x]
}

export function track(a,b,w,h,rotation,stats={}) {
  const points=[]
  stats.vectors=[]
  stats.features=stats.matches=stats.consistent=0
  // Search each tile for a corner before doing the expensive patch match.
  for (let top=14;top<h-13;top+=16) for (let left=14;left<w-13;left+=16) {
    let x,y,best=180
    for (let j=top;j<Math.min(top+16,h-13);j+=4) {
      for (let i=left;i<Math.min(left+16,w-13);i+=4) {
        const score=detail(a,w,j*w+i)
        if (score>best) { best=score; x=i; y=j }
      }
    }
    if (x===undefined) continue
    stats.features++
    const flow=match(a,b,w,y*w+x)
    const vector={x,y,dx:flow?.[0],dy:flow?.[1],used:false}
    stats.vectors.push(vector)
    if (!flow) continue
    const [u,v]=rotation ? rotationFlow(x-w/2,y-h/2,.86*Math.max(w,h),rotation) : [0,0]
    points.push([flow[0],flow[1],flow[0]-u,flow[1]-v,vector])
  }
  stats.matches=points.length
  const centre=[0,1].map(i=>median(points.map(p=>p[i])))
  const good=points.filter(p=>Math.hypot(p[0]-centre[0],p[1]-centre[1])<2.4)
  stats.consistent=good.length
  if (good.length<Math.max(5,points.length*.45)) return null
  for (const p of good) p[4].used=true
  // Scene motion is opposite to phone motion.
  const average=i=>-good.reduce((s,p)=>s+p[i],0)/good.length
  return {count:good.length, raw:[average(0),average(1)],
    corrected:rotation ? [average(2),average(3)] : null}
}

export function integrate(samples,start,end) {
  if (!(end>start) || end-start>150) return null
  const angle={alpha:0,beta:0,gamma:0}
  let t=start
  for (const rate of samples) {
    if (rate.time<=start) continue
    if (rate.time-t>60) return null
    const next=Math.min(end,rate.time)
    for (const axis of Object.keys(angle)) {
      if (!Number.isFinite(rate[axis])) return null
      angle[axis]+=rate[axis]*(next-t)*Math.PI/180000
    }
    t=next
    if (t===end) return angle
  }
  return null
}

// Compare directly with the starting view. The previous estimate only narrows
// the search. Never add a measured displacement to the last output position.
export function fixedView(reference,w,h) {
  let x=0,y=0
  const samples=[]
  for (let j=8;j<h-8;j+=7) for (let i=8;i<w-8;i+=7) {
    const k=j*w+i
    if (detail(reference,w,k)>180) samples.push(k)
  }
  function error(frame,dx,dy) {
    let sum=0,square=0,n=0
    for (const k of samples) {
      const u=k%w+dx,v=Math.floor(k/w)+dy
      if (u<0 || u>=w || v<0 || v>=h) continue
      const d=reference[k]-frame[k+dy*w+dx]
      sum+=d
      square+=d*d
      n++
    }
    return n<Math.max(16,samples.length*.5) ? Infinity : (square-sum*sum/n)/n
  }
  return frame=>{
    if (samples.length<16) return null
    let best=error(frame,0,0),u=0,v=0
    for (let j=y-8;j<=y+8;j++) for (let i=x-8;i<=x+8;i++) {
      if (Math.max(Math.abs(i),Math.abs(j))>38) continue
      const e=error(frame,i,j)
      if (e<best) { best=e; u=i; v=j }
    }
    if (best>18*18) return null
    function refine(a,b) {
      const l=error(frame,u-a,v-b),r=error(frame,u+a,v+b)
      if (!Number.isFinite(l+r) || l<best || r<best) return null
      return best===0 ? 0 : (l-r)/(2*(l+r-2*best)||1)
    }
    const dx=refine(1,0),dy=refine(0,1)
    if (dx===null || dy===null) return null
    x=u
    y=v
    return [-u-dx,-v-dy]
  }
}
