// Keep just the in-game operations, never sensor events or pixels.
// A new cone discards the previous take. Stop collecting on unusually long runs.
export const movieSeconds = 10
export const revealMs = 2650
const makingMs = movieSeconds*1000-revealMs

export function createTake({recordSteps=true}={}) {
  const steps = []
  let elapsed, idle, sealed, settings, firstVisible, receipt
  // Sample the simulated contact only while dispensing. Keep this small even
  // when the optional physics replay reaches its frame limit. Never retain raw sensor events.
  let samples, stride, stroke, trace
  function reset(physical,flowMode,look) {
    steps.length = elapsed = idle = 0
    receipt = undefined
    samples = stroke = 0
    stride = 1
    trace = []
    sealed = false
    firstVisible = undefined
    settings = {physical,flowMode,look}
  }
  function add(op) {
    if (steps.length>=12000) {
      steps.length = 0
      sealed = true
      return
    }
    steps.push(op)
  }
  return {
    reset,
    pour(point,dt,held,frame,height) {
      if (held && samples++ % stride===0) {
        if (trace.length===1024) {
          trace = trace.filter((_,i)=>i%2===0)
          stride *= 2
        }
        trace.push({x:point.x,y:point.y,stroke})
      }
      if (!recordSteps || sealed || (!steps.length && !held)) return
      const ms = Math.max(0,Math.min(dt*1000,80))
      if (held) idle = 0
      elapsed += held ? ms : Math.min(ms,Math.max(0,700-idle))
      if (!held) idle += ms
      if (height>=1.24) firstVisible ??= elapsed
      add({at:elapsed,point:{x:point.x,y:point.y},dt,held,frame:{...frame},roll:frame.roll})
    },
    pause() {
      stroke++
      if (!sealed && steps.length) steps.at(-1).pause = true
    },
    complete(stats, date) {
      const two = value => String(value).padStart(2,'0')
      const breaks = []
      const path = trace.map(({x,y,stroke},i)=>{
        if (i && stroke!==trace[i-1].stroke) breaks.push(i)
        return [x,y]
      })
      receipt = {
        ...stats, samples, path, breaks,
        date: [date.getFullYear(),two(date.getMonth()+1),two(date.getDate())].join('.'),
        time: two(date.getHours())+':'+two(date.getMinutes())
      }
    },
    get receipt() { return receipt },
    reveal(ms,dt,roll) {
      if (sealed || !steps.length) return
      add({at:elapsed+ms,dt,roll})
      if (ms>=revealMs) sealed = true
    },
    get ready() { return sealed && steps.length>0 },
    playback(cream) {
      let next = 0
      // Compress the initial fill inside the opaque wafer, but still solve it.
      const start = Math.max(0,(firstVisible ?? 0)-300)
      return fraction => {
        const time = fraction*movieSeconds*1000
        const target = time<makingMs ? start+(elapsed-start)*time/makingMs : elapsed+(time-makingMs)
        // Resample only the rendered frames. Physics still gets every original step.
        while (next<steps.length && (next===0 || steps[next].at<=target+1e-6 || fraction>=1)) {
          const op = steps[next++]
          if (op.frame) cream.step(op.point,op.dt,op.held,op.frame)
          else if (op.dt!==null) cream.settle(op.dt,op.roll)
          if (op.pause) cream.pause()
        }
        return Math.max(0,(time-makingMs)/revealMs)
      }
    },
    get settings() { return settings }
  }
}
