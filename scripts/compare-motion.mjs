import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { replay } from './motion-replay.mjs'

// Use complete replays to preserve calibration and history. With no explicit
// window, include only held runs and never connect two different presses.
export function summarize(frames, {start,end}={}) {
  const timed = start!==undefined || end!==undefined
  if (timed && !(Number.isFinite(start) && Number.isFinite(end) && start>=0 && end>start))
    throw Error('请提供有效的起止毫秒数')
  let n=0, fast=0, cw=0, ccw=0, radius=0, previous
  let sx=0, sz=0, xx=0, zz=0, xz=0
  for (const frame of frames) {
    if (frame.manual || !(timed ? frame.ms>=start && frame.ms<end : frame.held)) {
      previous=undefined
      continue
    }
    const {replayX:x,replayZ:z,ms}=frame
    n++
    sx+=x
    sz+=z
    xx+=x*x
    zz+=z*z
    xz+=x*z
    radius+=Math.hypot(x,z)
    if (previous && ms>previous.ms) {
      const {replayX:u,replayZ:v}=previous
      if (Math.hypot(x-u,z-v)>.00599*(ms-previous.ms)) fast++
      // Angle is ill-defined near the centre. Keep both directions so a
      // planned reversal is not counted as an error.
      if (Math.min(Math.hypot(x,z),Math.hypot(u,v))>.2) {
        const degrees=Math.atan2(u*z-v*x,u*x+v*z)*180/Math.PI
        cw+=Math.max(0,degrees)
        ccw+=Math.max(0,-degrees)
      }
    }
    previous=frame
  }
  if (n<2) throw Error('该区间没有足够的体感帧，请检查按键或起止时间')
  // Ratio of standard deviations along the narrow and wide principal axes.
  xx-=sx*sx/n
  zz-=sz*sz/n
  xz-=sx*sz/n
  const sum=xx+zz, diff=Math.hypot(xx-zz,2*xz)
  const spread=sum>1e-10 ? Math.sqrt(Math.max(0,sum-diff)/(sum+diff)) : 0
  return {n,fast,cw,ccw,radius:radius/n,spread}
}

function compare(path,from,to,label) {
  const cases=JSON.parse(readFileSync(path,'utf8'))
  const rows=[]
  for (const [name,sample] of Object.entries(cases)) {
    try {
      const text=readFileSync(resolve(dirname(path),sample.file),'utf8')
      const run=algorithm=>summarize(replay(text,algorithm).frames,sample)
      const a=run(from), b=run(to)
      const pair=(key,digits=0)=>a[key].toFixed(digits)+' → '+b[key].toFixed(digits)
      rows.push({样本:name,帧数:a.n,高速帧:pair('fast'),宽窄比:pair('spread',2),
        平均半径:pair('radius',2),顺时针度数:pair('cw'),逆时针度数:pair('ccw')})
    } catch (error) {
      throw Error(name+' · '+error.message)
    }
  }
  console.log(label)
  console.table(rows)
}

if (import.meta.main) {
  try {
    const args=process.argv.slice(2)
    const path=args.find(arg=>!arg.startsWith('--')) ?? '.motion-local/cases.json'
    if (args.includes('--size')) compare(path,'light','size','轻起步 → 大小圈')
    else if (args.includes('--light')) compare(path,'smooth','light','柔和换向 → 轻起步')
    else compare(path,'natural','smooth','自然跟手 → 柔和换向')
  } catch (error) {
    console.error(error.message)
    process.exitCode=1
  }
}
