import { MathUtils } from 'three'

// Movie only. The solver keeps the entire falling column and its weight.
// Render a closed prefix of each strand, starting at the first catch.
// Remember contact across frames and tears so a sliding fold stays visible.
export function createGrowth() {
  const caught = new WeakSet()
  const fronts = new WeakMap()
  return function deposited(strands,dt) {
    const visible = []
    for (const strand of strands) {
      const {nodes,finish,radius} = strand
      let last = -1
      for (let i=nodes.length-1;i>=0;i--) {
        const n = nodes[i]
        if (caught.has(n) || (!n.inBore && (n.contact || n.neighbors.size || n.imprint>.01))) {
          last = i
          break
        }
      }
      if (last<0) continue
      // A fold can bridge two contacts. Once laid down it may still fall off.
      for (let i=last;i>=0 && !caught.has(nodes[i]);i--) caught.add(nodes[i])
      // Let the short, released tail settle onto its support before showing
      // the peak. A tall tail in free fall must never become a second stream.
      const end = nodes.at(-1)
      // The first node remains with the older piece when a strand tears.
      const first = nodes[0]
      let front = fronts.get(first)
      if (!front) {
        front = {index:0,age:0,tipAge:0}
        fronts.set(first,front)
      }
      front.age += dt
      const released = finish && finish.pinch===1 && !end.inBore &&
        (front.tipAge>0 || finish.done || (end.v.y>=-2 && end.p.y<=nodes[last].p.y+radius))
      if (released) last = nodes.length-1

      // Several links may touch down together. Ease along the actual fold
      // instead of popping in an entire arc or cutting across its bend.
      front.index = Math.min(front.index,last)
      front.index += (last-front.index)*(1-Math.exp(-dt/.072))
      if (last-front.index<.04 || finish?.done) front.index = last
      if (released && last-front.index<.5) {
        front.tipAge += dt
        const growth = MathUtils.smoothstep(front.tipAge,0,.18)
        visible.push(growth===1 || finish.done ? strand : {...strand,finish:{...finish,
          offset:finish.offset.clone().multiplyScalar(.15+.85*growth)}})
        continue
      }
      // Detaching the copy from the nozzle gives the new end a rounded cap.
      const next = Math.ceil(front.index)
      const laid = nodes.slice(0,next+1)
      if (next>front.index) {
        const p = nodes[next].p.clone().lerp(nodes[next-1].p,next-front.index)
        laid[next] = {...nodes[next],p}
      }
      visible.push({...strand,nodes:laid,
        radius:radius*MathUtils.smoothstep(front.age,0,.09),
        finish:next===0 ? {pinch:1,offset:{y:0}} : null})
    }
    return visible
  }
}

// A fixed, slightly elevated view. Leave space above short cones, then pull
// back only as taller layers need it. The base stays at the same screen height.
export function growthCamera(camera,aspect) {
  let span = 5.25
  const tilt = .23, base = -1.41*Math.cos(tilt)
  return (height,turn) => {
    const target = Math.max(5.25,(height-base+.65)/.85)
    span = Math.max(span,MathUtils.lerp(span,target,.2),height-base+.3)
    camera.left = -span*aspect/2
    camera.right = span*aspect/2
    camera.bottom = base-.105*span
    camera.top = camera.bottom+span
    camera.rotation.set(-tilt,2*Math.PI*MathUtils.smoothstep(turn,0,1),0,'YXZ')
    camera.position.set(0,0,50).applyQuaternion(camera.quaternion)
    camera.updateProjectionMatrix()
  }
}
