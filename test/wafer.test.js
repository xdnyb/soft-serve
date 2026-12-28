import test from 'node:test'
import assert from 'node:assert/strict'
import { RepeatWrapping, ShaderLib } from 'three'
import { createCone } from '../src/cone.js'
import { waferModes, shapeModes, crustModes } from '../src/lab/wafer.js'

test('N16.11 isolates the collar palette and restores original materials on the same cone',()=>{
  const cone = createCone({joinSeam:true})
  const collar = cone.getObjectByName('collar')
  const original = cone.children.map(mesh=>mesh.material)
  const points = cone.children.map(mesh=>mesh.geometry.attributes.position.array.slice())
  const show = waferModes(cone)
  show('B')
  assert.equal(collar.material.vertexColors,false)
  cone.children.forEach((mesh,i)=>{
    if (mesh!==collar) assert.equal(mesh.material,original[i])
  })
  show('C')
  const toast = collar.material
  assert.equal(toast.bumpMap,null)
  show('D')
  const pore = collar.material
  assert.equal(pore.map,toast.map)
  assert.equal(pore.bumpMap,toast.map)
  assert.equal(pore.map.wrapS,RepeatWrapping)
  assert.ok(pore.map.generateMipmaps)
  for (const material of [toast,pore]) {
    const shader = {...ShaderLib.standard}
    material.onBeforeCompile(shader)
    assert.ok(shader.fragmentShader.includes('vec4 bake'))
    assert.equal(shader.fragmentShader.includes('bake.a'),material===pore)
  }
  for (const name of ['grip','foot','collar','lip']) {
    const {uv1,position} = cone.getObjectByName(name).geometry.attributes
    assert.equal(uv1.count,position.count)
    assert.ok(uv1.array.every(v=>v>=0 && v<=1))
  }
  show('A')
  cone.children.forEach((mesh,i)=>{
    assert.equal(mesh.material,original[i])
    assert.deepEqual(mesh.geometry.attributes.position.array,points[i])
  })
})

test('N16.11b removes the central brown band while preserving pores and grain',()=>{
  const cone = createCone()
  const show = waferModes(cone)
  const collar = cone.getObjectByName('collar')
  show('D')
  const {width,height,data} = collar.material.map.image
  show('oldD')
  const old = collar.material.map.image.data
  function mean(pixels,h) {
    const start = Math.floor((h+1.5)*height/3)*width*4
    let sum = 0
    for (let i=start;i<start+width*4;i+=4) {
      assert.equal(data[i],old[i])
      assert.equal(data[i+2],old[i+2])
      assert.equal(data[i+3],old[i+3])
      sum += pixels[i+1]
    }
    return sum/(255*width)
  }
  const contrast = p=>mean(p,.78)-(mean(p,.35)+mean(p,1.15))/2
  assert.ok(contrast(old)>.25)
  assert.ok(Math.abs(contrast(data))<.03)
})

test('N16.12 keeps the inner rim and keeps diamond relief without pore bumps', ()=>{
  const cone = createCone({joinSeam:true})
  const mesh = name=>cone.getObjectByName(name)
  const original = cone.children.map(part=>part.geometry)
  const oldGrip = mesh('grip').geometry
  const oldLip = mesh('lip').geometry
  const show = shapeModes(cone)
  show('B')
  const lip = mesh('lip').geometry
  assert.equal(mesh('grip').geometry,oldGrip)
  const profile = g=>g.parameters.points
  assert.deepEqual(profile(lip).slice(-4),profile(oldLip).slice(-4))
  assert.ok(profile(lip)[0].y<profile(oldLip)[0].y)
  {
    show('C')
    const grip = mesh('grip').geometry
    assert.notEqual(grip,oldGrip)
    assert.equal(mesh('lip').geometry,lip)
    const {normal,position,uv1} = grip.attributes
    const stride = grip.parameters.widthSegments+1
    assert.equal(position.count,uv1.count)
    for (let i=0;i<position.count;i+=stride) {
      for (const attr of [normal,position]) {
        const end = i+stride-1
        assert.ok(Math.abs(attr.getX(i)-attr.getX(end))<1e-6)
        assert.equal(attr.getY(i),attr.getY(end))
        assert.equal(attr.getZ(i),attr.getZ(end))
      }
    }
    assert.equal(mesh('grip').material.bumpMap,null)
    assert.equal(mesh('grip').material,mesh('lip').material)
  }
  show('A')
  cone.children.forEach((part,i)=>assert.equal(part.geometry,original[i]))
})

test('N16.12d keeps one golden base, colours the flakes and toasts the whole bowl',()=>{
  const cone = createCone({joinSeam:true})
  const select = crustModes(cone)
  const parts = ['grip','foot','collar','lip'].map(name=>cone.getObjectByName(name))
  const shapes = parts.map(p=>p.geometry)
  const tile = parts[0].material.map
  for (const mode of ['A','B','C','A']) {
    select(mode)
    for (const [i,part] of parts.entries()) {
      assert.equal(part.geometry,shapes[i])
      assert.equal(part.material.map,tile)
      assert.equal(part.material.bumpMap,mode==='A' ? null : tile)
      const {waferEdge,position} = part.geometry.attributes
      assert.equal(waferEdge.count,position.count)
      assert.ok(waferEdge.array.every(w=>w>=0 && w<=1))
      assert.ok(waferEdge.array.some(w=>w>.9))
      if (part.name==='collar') {
        for (let j=0;j<position.count;j++) {
          if (position.getY(j)>.35) assert.ok(Math.abs(waferEdge.getX(j)-.56)<1e-6)
        }
      }
    }
    const shader = {...ShaderLib.standard}
    parts[0].material.onBeforeCompile(shader)
    assert.equal(shader.vertexShader.includes('waferEdge'),mode==='C')
    assert.match(shader.fragmentShader,/mix\(flour,crust,bake.g\) - vec3\(.0,.13,.32\)/)
    assert.equal(shader.fragmentShader.includes('float caramel'),mode!=='A')
    assert.equal(shader.fragmentShader.includes('float roast'),mode==='C')
  }
})

test('N16.12e preserves the last roast and isolates light and crumb changes',()=>{
  const cone = createCone({joinSeam:true})
  const grip = cone.getObjectByName('grip')
  const compile = ()=>{
    const shader = {...ShaderLib.standard}
    grip.material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  crustModes(cone)('C')
  const baseline = compile()
  const select = crustModes(cone,{colors:true})
  const geometry = grip.geometry
  const tile = grip.material.map
  const keys = new Set()
  for (const mode of 'ABCD') {
    select(mode)
    assert.equal(grip.geometry,geometry)
    assert.equal(grip.material.map,tile)
    assert.equal(grip.material.bumpMap,tile)
    keys.add(grip.material.customProgramCacheKey())
    const shader = compile()
    if (mode==='A') assert.equal(shader,baseline)
    assert.equal(shader.includes('float warmth'),'BD'.includes(mode))
    assert.equal(shader.includes('float paleCrumb'),'CD'.includes(mode))
    assert.equal(shader.includes('float midtone'),mode==='D')
  }
  assert.equal(keys.size,4)
})

test('N16.13 maps the wafer base and bevel in two dimensions through the centre',()=>{
  const cone = createCone({joinSeam:true})
  crustModes(cone,{colors:true})('D')
  const {position,uv1} = cone.getObjectByName('foot').geometry.attributes
  let centres = 0
  for (let i=0;i<position.count;i++) {
    if (position.getY(i)>-1.37) continue
    const x = position.getX(i), z = position.getZ(i)
    if (x===0 && z===0) centres++
    assert.ok(Math.abs(uv1.getX(i)-.5-x/6)<1e-6)
    assert.ok(Math.abs(uv1.getY(i)-.22-z/3)<1e-6)
  }
  assert.ok(centres>1)
})

test('thick interior doubles both rib widths without raising the floor or changing the outside',()=>{
  const original = createCone()
  const thick = createCone({thickInterior:true})
  for (const name of ['partitions','braces']) {
    const vertices = cone=>cone.getObjectByName(name).geometry.attributes.position
    const before = vertices(original), after = vertices(thick)
    const width = attr=>Math.abs(attr.getX(0)-attr.getX(4))
    assert.ok(width(after)>=2*width(before))
    for (let i=0;i<after.count;i++) assert.equal(after.getY(i),before.getY(i))
  }
  for (const name of ['grip','collar','lip','foot']) {
    const positions = cone=>cone.getObjectByName(name).geometry.attributes.position.array
    assert.deepEqual(positions(thick),positions(original))
  }
})
