import { Group, MathUtils, Mesh, MeshDepthMaterial, Vector2, Vector3 } from 'three'
import { gripY, localLanding } from './dispenser.js'
import { CreamLab, defaults, radius, step } from './lab/rod.js'
import { coneRadius, coneScale, lipY } from './lab/cone-contact.js'
import { creamSurface } from './lab/surface.js'
import { liveShell } from './lab/live-shell.js'
import { creamStats } from './cream-stats.js'

// Only simulate the last few cm below the hidden outlet. The rest of
// the visible column is an extension of the same fluted cross section.
const clearance = 2.8
const emptyClearance = 1.6
const fadeEnd = coneRadius+2.5*radius
// Preserve the original 12 mL/s tag for existing recordings.
const fixedRates = new Map([['fixed',12],['fixed11',11],['fixed10',10],['fixed10-pack',10]])

// Look for a shelf below the very end, not just a full cone somewhere
// below it. Ignore the last few links of the same continuous column.
function peakSupport(model,strand,end) {
  let support = end.contact ? 1 : 0
  for (const s of model.strands) for (const n of s.nodes) {
    if (s===strand && end.index-n.index<4) continue
    const dy = end.p.y-n.p.y
    const reach = strand.radius+s.radius
    if (dy<=0 || dy>reach) continue
    const d = end.p.distanceTo(n.p)
    const below = MathUtils.smoothstep(dy/d,.18,.6)
    support = Math.max(support,below*(1-MathUtils.smoothstep(d/reach,.88,1.06)))
  }
  // A falling curl can still touch itself. Let it fall with its base.
  return support*(1-end.overhang)*(1-MathUtils.smoothstep(-end.v.y,2,8))
}

export class ServingModel extends CreamLab {
  constructor(flowMode='original',{shortStart=true}={}) {
    super('cone',Infinity)
    this.flowMode = flowMode
    this.fixedFeed = fixedRates.has(flowMode)
    if (this.fixedFeed) this.settings.flow = fixedRates.get(flowMode)
    if (flowMode==='low') this.settings.flow = 10
    this.initialGap = shortStart ? emptyClearance : clearance
    this.settings.gap = this.nozzle = this.outlet.y = this.initialGap
    this.rim = new Vector2()
    this.lastLink = new Vector3()
  }

  clear() {
    // CreamLab also calls clear() before the serving recipe is set.
    if (this.initialGap !== undefined) this.settings.gap = this.initialGap
    super.clear()
    this.caught = false
    this.hasDeposit = false
    this.travelSpeed = 0
    this.stillTime = 0
    this.dwell = 0
    this.restCenter = null
    this.settling = 0
    this.height = 0
    this.contactY = null
  }

  get receipt() { return creamStats(this) }

  release() {
    const s = this.active
    super.release()
    this.stillTime = 0
    this.restCenter = null
    this.settling = 0
    this.dwell = 0
    // Keep the ordinary cut for taps, misses and torn-off streams.
    if (s?.finish && s.nodes.length>=6 && s.neck==null &&
        s.nodes.some(n=>n.contact || n.neighbors.size)) {
      s.finish.peak = true
    }
  }

  updateFinish(strand) {
    const {finish:f,nodes} = strand
    if (!f?.peak) return super.updateFinish(strand)
    const end = nodes.at(-1)
    if (f.done) {
      // A later sweep can dislodge the supporting fold.
      if (end.overhang<1 || f.offset.y<=0) return
      f.age = 0
      f.done = false
    }
    f.age += step
    // Close the valve immediately. Only stretch the surface, leaving
    // the metered links free to fold and land under their own weight.
    if (f.pinch<1) {
      if (this.active) {
        f.interrupted = true
        f.pinch = 1
      } else {
        f.pinch = Math.min(1,f.age/.32)
        const length = MathUtils.lerp(strand.feed,2.35,1-(1-f.pinch)**2)
        f.offset.copy(this.up).multiplyScalar(length*(1-.6*end.overhang))
      }
      if (f.pinch<1) return
      f.age = 0
    }
    // A supported end keeps the upward pull and a little of the last
    // stroke. A hanging one follows the strand and droops instead.
    const support = f.interrupted ? 0 : peakSupport(this,strand,end)
    const along = this.lastLink.subVectors(end.p,nodes.at(-2).p).normalize()
    const target = along.multiplyScalar(.91-.26*support)
    target.y = MathUtils.lerp(Math.min(-.12,target.y-.52),2.04,support)
    f.offset.lerp(target,1-Math.exp(-step/.09))
    f.done = f.age>=.4
  }

  // The game moves the viewpoint around the grip. The lab moves a vessel
  // under a stationary source, in cm, with zero at the rim. Use the rim
  // intersection only once, even when the live landing is several layers up.
  move(source,roll,carry=false) {
    localLanding(source,roll,lipY,this.rim)
    this.target.set(-this.rim.x*coneScale,0,-this.rim.y*coneScale)
    this.up.set(Math.sin(roll),Math.cos(roll),0)
    if (carry) {
      // Resume at the current hand position without dragging the old
      // deposit across the wafer to catch up with the hidden outlet.
      const shift = new Vector3().subVectors(this.target,this.plate)
      for (const s of this.strands) for (const n of s.nodes) {
        n.p.add(shift)
        n.old.add(shift)
      }
    }
    if (carry || !this.strands.length) this.plate.copy(this.target)
  }

  // Interpolate between display frames so the solver sees a steady hand
  // velocity instead of one jump followed by several stationary ticks.
  advance(dt) {
    const ticks = Math.floor((this.remainder+dt+1e-10)/step)
    const {x,z} = this.target
    const dx = x-this.plate.x, dz = z-this.plate.z
    this.remainder += dt
    for (let i=ticks-1;i>=0;i--) {
      this.target.set(x-dx*i/ticks,0,z-dz*i/ticks)
      this.tick()
      this.remainder -= step
    }
    return ticks
  }

  // Measure excursion from a slowly following center, not the path length
  // of tiny back-and-forth hand motions. Units here are cm at the rim.
  meterRest() {
    if (!this.active) return
    this.restCenter ??= this.target.clone()
    const travel = this.target.distanceTo(this.restCenter)
    this.restCenter.lerp(this.target,1-Math.exp(-step/.32))
    const moving = MathUtils.smoothstep(travel,.14,.38)
    this.dwell = MathUtils.clamp(this.dwell+step*(1-8*moving),0,2.5)
    this.settling = MathUtils.smoothstep(this.dwell,1.2,2.5)*(1-moving)
    this.settings.flow = MathUtils.lerp(this.settings.flow,3.2,this.settling)
  }

  tick() {
    // A slowly starting circle can have almost no measured travel
    // during the initial fill. Once it registers, restore normal lift
    // even if the broader fold timer has yet to wind down.
    const hold = this.flowMode==='fixed10-pack' && this.active
      ? MathUtils.smoothstep(this.stillTime,1.2,1.8)*
        (1-MathUtils.smoothstep(this.travelSpeed,.1,.25))*
        MathUtils.smoothstep(this.seconds,2.2,2.6)
      : 0
    const fixed = this.fixedFeed
    const follow = fixed || this.flowMode==='follow'
    const adaptive = follow || this.flowMode==='adaptive'
    if (adaptive || this.flowMode==='dwell' || this.flowMode==='settle') {
      // The rim travels relative to the outlet, in cm/s. Average speed
      // (not direction) so a turn need not interrupt the feed.
      const speed = Math.min(14,this.target.distanceTo(this.plate)/step)
      this.travelSpeed = this.active
        ? MathUtils.lerp(this.travelSpeed,speed,1-Math.exp(-step/.23)) : 0
      // Historical recordings only. Fixed feed retains gap and fold behaviour.
      if (!fixed) {
        // Keep full flow when stationary. Meter less on slow arcs,
        // increasing again on fast sweeps so the strand can keep up.
        const folding = defaults.flow-2.5*this.travelSpeed
        const laying = 5+this.travelSpeed
        this.settings.flow = MathUtils.clamp(Math.max(folding,laying),8.5,defaults.flow)
        if (follow && this.active) {
          // Preserve the fill. Once above the rim, limit excess strand length
          // on slow arcs, allowing some slack for ridges and vertical rise.
          const above = MathUtils.smoothstep(this.height,lipY-.25,lipY+.16)
          const moving = MathUtils.smoothstep(this.travelSpeed,.55,1.8)
          const feed = Math.max(5.7,Math.PI*radius**2*this.travelSpeed*1.32)
          this.settings.flow = MathUtils.lerp(this.settings.flow,Math.min(this.settings.flow,feed),above*moving)
        }
      }
      if (adaptive && this.active) {
        // Vary the exit tangent, never the player's landing point. Unequal
        // wavelengths break repetitive buckling and replay without random state.
        const still = 1-MathUtils.smoothstep(this.travelSpeed,.45,1.45)
        this.stillTime = MathUtils.clamp(this.stillTime+step*(4*still-3),0,1.8)
        const bias = .095*still*MathUtils.smoothstep(this.stillTime,1.2,1.8)
        const length = this.active.length
        this.exitBias.x = bias*(Math.sin(length*1.43)+.45*Math.sin(length*.61))
        this.exitBias.z = bias*(Math.sin(length*.93)+.45*Math.cos(length*2.21))
      }
      if (this.flowMode==='settle') this.meterRest()
      if (this.flowMode==='dwell') {
        // Local experiment. Preserve the initial catch and short pauses.
        // Only sustained low travel eases the flow. Restore it on a sweep.
        const moving = MathUtils.smoothstep(this.travelSpeed,.65,1.8)
        this.dwell = this.active ? MathUtils.clamp(this.dwell+step*(1-7*moving),0,2.5) : 0
        const ease = MathUtils.smoothstep(this.dwell,1.2,2.5)*(1-moving)
        this.settings.flow = MathUtils.lerp(this.settings.flow,2.2,ease)
      }
    }
    super.tick()
    this.hasDeposit = false
    let high = -Infinity, near = -Infinity
    for (const strand of this.strands) {
      const feeding = strand===this.active || strand===this.pending
      for (const n of strand.nodes) {
        // A miss or a pause shouldn't count as the first catch. Once
        // supported, even a released drop ends the empty-cone approach.
        if (n.contact) this.hasDeposit = this.caught = true
        const {p} = n
        if (n.inBore || n.overhang>=1) continue
        // Only sections that have met a support can raise the outlet.
        // A stretched column over the rim can look almost stationary.
        if (feeding && !n.contact && !n.neighbors.size && n.imprint<.01) continue
        const lateral = p.x*this.up.y-p.y*this.up.x
        const distance = lateral*lateral+p.z*p.z
        if (!n.contact && n.v.dot(this.up)<-4) continue
        const surface = p.y+strand.radius*n.height
        high = Math.max(high,surface)
        if (distance<(2*radius)**2) near = Math.max(near,surface)
      }
      if (strand.finish?.peak && strand.finish.pinch>.6) {
        const end = strand.nodes.at(-1)
        const visible = MathUtils.smoothstep(strand.finish.pinch,.6,1)
        if (end.overhang<1 && end.v.y>=-4) high = Math.max(high,end.p.y+visible*strand.finish.offset.y)
      }
    }
    this.height = Math.max(0,lipY+high/coneScale)
    this.contactY = this.active && Number.isFinite(near) ? lipY+(near-radius)/coneScale : null
    // Leave clearance above nearby folds, with a little room to return
    // over a higher shelf. Limit vertical speed to avoid lifting the pile.
    if (this.active && (this.caught || this.initialGap===clearance)) {
      // Shorten the unsupported section while moving, keeping the
      // same target clearance. When pouring continuously on one spot,
      // give the exit less room to retreat. The existing nozzle contacts
      // then push new folds outwards. No height ceiling or loss of volume.
      const closer = follow ? MathUtils.smoothstep(this.travelSpeed,.55,1.8)*
        MathUtils.lerp(1.1,.7,MathUtils.smoothstep(this.travelSpeed,3,4.5)) : 0
      const gap = clearance-closer+Math.max(0,near,high-1)
      const change = gap-this.settings.gap
      const liftSpeed = MathUtils.lerp(2.5,.25,hold) // cm/s
      if (Math.abs(change)>.1) this.settings.gap += MathUtils.clamp(change,-1.6*step,liftSpeed*step)
    }
  }
}

// A broad turn can bring a missed stream back into view from behind.
// Keep the near overhangs solid. Coverage instead of alpha blending lets
// the opaque folds behind a fading spill pass the depth test.
function spillFade(material,fade,finish) {
  material.onBeforeCompile = shader => {
    shader.uniforms.spill = {value:fade}
    shader.vertexShader = 'uniform vec3 spill; varying float vPourAlpha;\n'+
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float edge = max(${fadeEnd}, length(spill.xy) - 1.5);
        float outside = smoothstep(edge - 1.1, edge, length(position.xz - spill.xy));
        vPourAlpha = mix(1.0, spill.z, outside);
      `)
    finish?.(shader)
    if (material.isMeshDepthMaterial) {
      shader.fragmentShader = 'varying float vPourAlpha;\n'+
        shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (vPourAlpha < .5) discard;
        `)
      return
    }
    shader.fragmentShader = 'varying float vPourAlpha;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        if (vPourAlpha < 0.001) discard;
        #include <opaque_fragment>
        gl_FragColor.a *= vPourAlpha;
      `)
  }
}

export function createPhysicalCream(flowMode,{deferFusion=false,deposited,look}={}) {
  const model = new ServingModel(flowMode)
  const mesh = new Group()
  // Reserve extra detail for the last update after all movement stops.
  const style = look?.()
  const base = creamSurface(style?.profile)
  const shell = liveShell({cell:.135,samples:2,restCell:style?.restCell})
  const material = base.mesh.material
  // Broader highlights on both the extruded strand and its fused surface.
  material.roughness = style?.roughness ?? .62
  material.color.setHex(style?.color ?? 0xfff6e8)
  const fade = new Vector3(0,0,1)
  material.alphaToCoverage = true
  spillFade(material,fade,style?.finishShader)
  const fused = new Mesh(shell.geometry,material)
  fused.frustumCulled = false
  if (style?.finishShader) {
    material.customProgramCacheKey = style.finishKey
    const depth = new MeshDepthMaterial()
    spillFade(depth,fade)
    base.mesh.customDepthMaterial = fused.customDepthMaterial = depth
    fused.castShadow = fused.receiveShadow = true
  }
  mesh.scale.setScalar(1/coneScale)
  mesh.add(base.mesh,fused)
  mesh.visible = false
  const source = new Vector2()
  let dirty = false, extension = 0, needsFusion = false, inspecting = false
  let visible, visibleHeight = 0
  function pause() {
    if (model.active) {
      model.release()
      dirty = true
    }
  }

  function update(dt,frame,extendStream=true) {
    if (!model.moving && !dirty) return
    const ticks = model.advance(MathUtils.clamp(dt,0,8*step))
    if (!ticks && !dirty) return
    dirty = false
    mesh.position.set(-model.plate.x/coneScale,lipY,-model.plate.z/coneScale)
    fade.set(model.plate.x,model.plate.z,frame?.visibility ?? fade.z)
    const finish = model.strands.at(-1)?.finish
    // Top views would see the enlarged cap of the offscreen display column.
    if (!extendStream || (!model.active && !(finish?.peak && finish.pinch<1))) extension = 0
    else if (frame) {
      const rimY = gripY+(lipY-gripY)*model.up.y+mesh.position.x*model.up.x
      extension = Math.max(0,(frame.top-rimY)*coneScale-model.nozzle/model.up.y)
    }
    // A fully hidden, disconnected miss can more than triple the grid
    // dimensions. Exclude it from meshing but let it keep falling.
    const reach = Math.max(fadeEnd,model.plate.length()-1.5)+2*radius
    const strands = fade.z ? model.strands : model.strands.filter(s=>s.nodes.some(({p})=>
      (p.x-model.plate.x)**2+(p.z-model.plate.z)**2<reach*reach))
    base.update(model,{extension,normals:false,strands,shape:deposited ? undefined : style?.form})
    if (deposited) {
      visible = deposited(strands,ticks*step)
      visibleHeight = 0
      for (const {nodes,radius,finish} of visible) {
        for (const n of nodes) visibleHeight = Math.max(visibleHeight,n.p.y+radius)
        if (finish) visibleHeight = Math.max(visibleHeight,nodes.at(-1).p.y+finish.offset.y)
      }
    }
    // During video export each step still transports the flute orientation.
    // Only the frames actually shown need the more expensive fused shell.
    needsFusion = true
    if (!deferFusion) fuse()
  }

  function fuse() {
    if (!needsFusion) return
    needsFusion = false
    if (visible) base.update(model,{strands:visible,normals:false,readOnly:true,shape:style?.form})
    mesh.visible = base.mesh.visible
    fused.visible = mesh.visible && shell.update(base.mesh.geometry,model.plate,true,!!style?.restCell && !model.moving)
    if (fused.visible) base.mesh.visible = false
    else if (mesh.visible) base.mesh.geometry.computeVertexNormals()
  }

  return {
    mesh, material, pause, fuse,
    get settledSurface() { return mesh.visible && fused.visible && !this.moving ? fused.geometry : null },
    step(contact,dt,held,frame,extendStream=true) {
      // Looking around after cutoff must not keep waking the deposit.
      // Still solve gravity, the relaxing peak and any falling pieces.
      if (style?.restCell && !held && model.caught && !model.active && !model.pending &&
          !model.strands.some(s=>s.finish?.pinch<1)) {
        inspecting = true
        model.target.copy(model.plate)
        model.up.set(Math.sin(frame.roll),Math.cos(frame.roll),0)
      } else {
        model.move(source.set(frame.sourceX,contact.y),frame.roll,inspecting)
        inspecting = false
      }
      if (held) model.press()
      else pause()
      update(dt,frame,extendStream)
    },
    settle(dt,roll) {
      model.up.set(Math.sin(roll),Math.cos(roll),0)
      update(dt)
    },
    get growingEnd() {
      if (!model.active) return
      const laid = visible?.find(s=>s.nodes[0]?.strand===model.active)
      return laid?.nodes.at(-1)?.p
    },
    get pouring() { return !!model.active },
    get volume() { return model.volume },
    get receipt() { return model.receipt },
    get discardedVolume() { return model.discardedVolume },
    get started() { return model.volume>0 },
    // Unlike the first catch, support can disappear if the entire pile falls.
    get hasDeposit() { return model.hasDeposit },
    get hasStrands() { return model.strands.length>0 },
    get height() { return deposited ? lipY+visibleHeight/coneScale : model.height },
    get contactY() { return model.contactY },
    get moving() { return dirty || model.moving },
    dispose() {
      mesh.removeFromParent()
      base.mesh.geometry.dispose()
      shell.geometry.dispose()
      fused.customDepthMaterial?.dispose()
      material.dispose()
    }
  }
}
