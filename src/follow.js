import { Vector2 } from 'three'

// Estimate short displacements relative to the fixed nozzle. Both axes use
// one continuous response, with no decision about lines, arcs or winding.
export function createFollowResponse() {
  const mean = new Vector2(), bias = new Vector2()
  const velocity = new Vector2(), position = new Vector2()
  const smooth = new Vector2(), output = new Vector2()

  function reset() {
    for (const v of [mean,bias,velocity,position,smooth,output]) v.set(0,0)
  }

  function update(acceleration,dt,active) {
    // Two slow averages in series reject a persistent sensor offset while
    // keeping much less of each 1–2 s hand orbit in the bias estimate.
    const slow = 1-Math.exp(-dt)
    mean.lerp(acceleration,slow)
    bias.lerp(mean,slow)
    if (!active) {
      velocity.set(0,0)
      return output
    }

    // Taper the final coast while the shared rest detector is still waiting.
    // Keep the same gain in all directions, including through a reversal.
    const elapsed = dt*Math.min(1,acceleration.length()/.11)**2
    const decay = 1.5 // per second, bounds the drift of both integrals
    const damp = Math.exp(-elapsed*decay)
    const weight = (1-damp)/decay
    // The nozzle moves opposite the hand in cone coordinates.
    velocity.multiplyScalar(damp).addScaledVector(bias,weight).addScaledVector(acceleration,-weight)
    position.multiplyScalar(damp).addScaledVector(velocity,weight)
    smooth.lerp(position,1-Math.exp(-elapsed/.07))

    // A 5 cm hand radius gives about half a scene unit. Reduce sensitivity
    // farther out without clipping the path or preventing deliberate misses.
    output.copy(smooth).multiplyScalar(12)
    const excess = output.length()-.5
    if (excess>0) output.setLength(.5+.84*.32*Math.tanh(excess/.32)+.16*excess)
    return output
  }
  return {reset,update}
}
