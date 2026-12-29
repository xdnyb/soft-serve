import { circles, createCircleRun } from '../src/lab/standard-circle.js'

const rows=[]
for (const pattern of Object.keys(circles)) for (const laps of [1,2,5]) for (const sign of [1,-1]) {
  const run=createCircleRun(pattern,sign,laps)
  while (!run.advance()) { /* fixed ticks until cutoff and settlement */ }
  const m=run.finish()
  rows.push({pattern,laps,sign,width:m?.width.toFixed(2),depth:m?.depth.toFixed(2),
    high:m?.high.toFixed(2),ratio:m?.width?(m.depth/m.width).toFixed(2):'–'})
  run.cream.dispose()
}
console.table(rows)
