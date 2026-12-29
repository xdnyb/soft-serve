import { Vector2, Vector3 } from 'three'
import { createFreeTracker, trackingOptions } from '../free.js'
import { advanceGesture } from '../gesture.js'
import { servingOffset } from '../dispenser.js'

// Share the game's initial axes, polarity and stationary bias. From then on
// the baseline integrates every sample, even when the player seems still.
export function createComparison() {
  const velocity=new Vector2(), bare=new Vector2(), right=new Vector3(), toward=new Vector3()
  const world=new Vector3(), acceleration=new Vector2(), target=new Vector2(), display=new Vector2(), current=new Vector2()
  const held=new Vector2(), speed=new Vector2(), window=[]
  let still=false
  let last,renderTime,reference,source
  const game=createFreeTracker(trackingOptions('size'),calibration=>{
    reference=calibration
    right.copy(reference.right)
    toward.copy(reference.toward)
    source=reference.raw?'accelerationIncludingGravity':'acceleration'
  })
  function receive(event,time,pose) {
    if (!pose) return
    if (last!==undefined && (time-last>150 || time<last)) return 'gap'
    const reading=game(event,time,pose,false)
    if (!reading) return reference?'gap':'waiting'
    if (!reference) return 'waiting'
    target.copy(reading)
    const a=event[source]
    if (![a?.x,a?.y,a?.z].every(Number.isFinite)) return 'gap'
    const dt=last===undefined?0:(time-last)/1000
    last=time
    world.set(a.x,a.y,a.z).applyQuaternion(pose)
    acceleration.set(world.dot(right),world.dot(toward)).sub(reference.bias).multiplyScalar(reference.polarity)
    bare.addScaledVector(velocity,dt).addScaledVector(acceleration,.5*dt*dt)
    velocity.addScaledVector(acceleration,dt)
    // Zero velocity only. Low acceleration alone can also mean coasting.
    window.push({time,energy:acceleration.lengthSq()})
    while (window.length>1 && window[1].time<=time-160) window.shift()
    still=time-window[0].time>=160 && window.length>=5 &&
      window.reduce((sum,s)=>sum+s.energy,0)<window.length*.12**2
    if (still) speed.set(0,0)
    else {
      held.addScaledVector(speed,dt).addScaledVector(acceleration,.5*dt*dt)
      speed.addScaledVector(acceleration,dt)
    }
    return 'ready'
  }
  function frame(time) {
    if (last===undefined) return
    advanceGesture(display,target,renderTime===undefined?16:time-renderTime,20)
    renderTime=time
    servingOffset(display,game.yaw,current,true)
    // Game output is nozzle relative to cone. Plot cone direction for both.
    // Use the existing integrator's 50 scene units per metre for comparison.
    return [bare.x*50,bare.y*50,-current.x,-current.y,held.x*50,held.y*50]
  }
  return {receive,frame,get still(){ return still }}
}
