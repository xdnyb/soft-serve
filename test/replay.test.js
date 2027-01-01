import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, Vector2, Vector3 } from 'three'
import { createTake, movieSeconds, revealMs } from '../src/replay.js'
import { createPhysicalCream } from '../src/physical-cream.js'
import { createGrowth, growthCamera } from '../src/growth.js'
import { resolveLanguage } from '../src/i18n.js'

test('the receipt uses held frames, splits separate strokes and resets with the take',()=>{
  const take = createTake()
  const stamp = new Date(2026,0,2,3,4)
  take.reset(true,'fixed10-pack')
  const feed = (x,held)=>take.pour({x,y:-x},1/60,held,{roll:0},2)
  feed(1,true)
  feed(2,true)
  take.pause()
  feed(3,false)
  feed(4,true)
  take.complete({angle:0,seconds:.05},stamp)
  assert.deepEqual(take.receipt,{
    path:[[1,-1],[2,-2],[4,-4]],breaks:[2],samples:3,angle:0,seconds:.05,
    date:'2026.01.02',time:'03:04'
  })
  take.reset(true,'fixed10-pack')
  assert.equal(take.receipt,undefined)
  for (let i=0;i<13000;i++) feed(i,true)
  take.complete({angle:null},stamp)
  assert.equal(take.ready,false)
  assert.equal(take.receipt.samples,13000)
  assert.ok(take.receipt.path.length<=1024)
  assert.deepEqual(take.receipt.breaks,[])
})

test('language respects order, Chinese script, explicit preview and fallbacks', () => {
  assert.equal(resolveLanguage(['en-US','zh-CN']), 'en')
  assert.equal(resolveLanguage(['zh-hk','en']), 'zh-TW')
  assert.equal(resolveLanguage(['zh-Hant-US']), 'zh-TW')
  assert.equal(resolveLanguage(['zh-Hans-HK']), 'zh-CN')
  assert.equal(resolveLanguage(['fr','zh-SG']), 'zh-CN')
  assert.equal(resolveLanguage(['en'],'zh-CN'), 'zh-CN')
  assert.equal(resolveLanguage(['zh-CN'],'en'), 'en')
  assert.equal(resolveLanguage(['zh'],'invalid'), 'zh-CN')
  assert.equal(resolveLanguage(['fr']), 'en')
})

test('video replays releases, a second pour and the original reveal without a live sensor', () => {
  const take = createTake()
  const live = createPhysicalCream('adaptive')
  take.reset(true,'adaptive')
  const point = new Vector2()
  const frame = {roll:0,sourceX:0,visibility:1,top:5.2}
  take.pour(point,.01,false,frame)
  take.reveal(revealMs,null,0)
  assert.equal(take.ready,false)
  for (let i=0;i<68;i++) {
    frame.sourceX = point.x = .25*Math.cos(i*.16)
    point.y = .35*Math.sin(i*.16)
    const held = i<27 || i>35
    live.step(point,1/60,held,frame)
    take.pour(point,1/60,held,frame)
    if (i===26 || i===67) {
      live.pause()
      take.pause()
    }
  }
  for (let ms=50;ms<=revealMs;ms+=50) {
    const time = live.moving ? .05 : null
    if (time!==null) live.settle(time,0)
    take.reveal(ms,time,0)
  }
  assert.ok(take.ready)
  const replay = createPhysicalCream(take.settings.flowMode,{deferFusion:true})
  const show = take.playback(replay)
  assert.equal(movieSeconds,10)
  assert.equal(show(0),0)
  assert.ok(replay.pouring)
  assert.equal(show(.85),1150/revealMs)
  assert.equal(show(1),1)
  assert.ok(live.height>0)
  assert.equal(live.height,replay.height)
  assert.ok(replay.mesh.position.equals(live.mesh.position))
  replay.fuse()
  const surface = cream => cream.mesh.children.find(mesh=>mesh.visible).geometry
  const positions = cream => surface(cream).attributes.position.array
  assert.deepEqual(surface(live).drawRange,surface(replay).drawRange)
  const vertices = positions(replay), original = positions(live)
  const indices = surface(live).index.array
  for (let i=0;i<surface(live).drawRange.count;i++) {
    const j = 3*indices[i]
    for (let k=j;k<j+3;k++) assert.equal(vertices[k],original[k])
  }
  take.reset()
  assert.equal(take.ready,false)
  live.dispose()
  replay.dispose()
})

test('language link is temporary, a deliberate change replaces it and auto clears the preference', async test => {
  const {setupLanguage,t} = await import('../src/i18n.js')
  const original = new Map()
  const stub = (name,value) => {
    original.set(name,Object.getOwnPropertyDescriptor(globalThis,name))
    Object.defineProperty(globalThis,name,{configurable:true,value})
  }
  test.after(()=>{
    for (const [key,descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor)
      else delete globalThis[key]
    }
  })
  const saved = new Map([['soft-serve.language','zh-TW']])
  const options = ['auto','zh-CN','zh-TW','en'].map(value=>({
    value, textContent:value, setAttribute(name,v){this[name]=v}
  }))
  const picker = {querySelector:()=>({focus(){}}),querySelectorAll:()=>options,contains:()=>false}
  const events = {}
  const heading = {dataset:{label:'title'},setAttribute(name,v){this[name]=v}}
  const mark = {replaceChildren(...parts){this.parts=parts}}
  stub('document',{addEventListener:(name,handler)=>{events[name]=handler},documentElement:{},
    createElement:tag=>({tag}),querySelectorAll:selector=>selector==='[data-label]' ? [heading] : [],
    querySelector:selector=>selector==='#language' ? picker : selector==='#wordmark' ? mark : {}})
  stub('localStorage',{getItem:key=>saved.get(key),setItem:(key,v)=>saved.set(key,v),removeItem:key=>saved.delete(key)})
  stub('location',{href:'https://example.org/?preview=1&lang=en'})
  stub('history',{replaceState(_,title,url){location.href=url.href}})
  stub('navigator',{languages:['en-US']})
  setupLanguage()
  assert.equal(document.documentElement.lang,'en')
  assert.equal(document.title,'Soft Serve')
  assert.equal(heading['aria-label'],'Soft Serve')
  assert.deepEqual(mark.parts,[{tag:'span',textContent:'Soft Serve'}])
  assert.equal(t('downloadPhoto'),'Download')
  assert.equal(saved.get('soft-serve.language'),'zh-TW')
  assert.equal(options[3]['aria-pressed'],'true')
  assert.equal(t('guide').split('\n').length,2)
  picker.open=true
  options[1].onclick()
  assert.equal(picker.open,false)
  assert.equal(options[1]['aria-pressed'],'true')
  assert.equal(t('guide').split('\n').length,2)
  assert.equal(location.href,'https://example.org/?preview=1')
  assert.equal(saved.get('soft-serve.language'),'zh-CN')
  setupLanguage()
  assert.equal(document.title,'冰？冰冰冰！')
  assert.equal(heading['aria-label'],'冰？冰冰冰！')
  assert.deepEqual(mark.parts.map(p=>p.textContent),['冰','?','冰冰冰','!'])
  picker.open=true
  picker.onkeydown({key:'Escape'})
  assert.equal(picker.open,false)
  picker.open=true
  events.pointerdown({})
  assert.equal(picker.open,false)
  options[2].onclick()
  assert.equal(t('guide').split('\n').length,2)
  assert.deepEqual(mark.parts.map(p=>p.textContent),['冰','?','冰冰冰','!'])
  options[0].onclick()
  assert.equal(saved.size,0)
  assert.equal(document.documentElement.lang,'en')
  assert.deepEqual(mark.parts,[{tag:'span',textContent:'Soft Serve'}])
})

test('growth shows no falling stream and ends on the actual settled cone', () => {
  const live = createPhysicalCream('adaptive')
  const film = createPhysicalCream('adaptive',{deferFusion:true,deposited:createGrowth()})
  const point = new Vector2()
  const frame = {roll:.06,sourceX:0,visibility:1,top:12}
  function top(cream) {
    const visible = cream.mesh.children.find(child=>child.visible)
    if (!visible) return -Infinity
    const g = visible.geometry
    let maxY = -Infinity
    for (let i=0;i<g.drawRange.count;i++) maxY = Math.max(maxY,g.attributes.position.getY(g.index.getX(i)))
    return maxY*cream.mesh.scale.y+cream.mesh.position.y
  }
  for (let i=0;i<145;i++) {
    frame.sourceX = point.x = .42*Math.cos(i*.07)
    point.y = .42*Math.sin(i*.07)
    for (const cream of [live,film]) cream.step(point,1/60,true,frame)
    if (i%3) continue
    film.fuse()
    if (i===12) {
      assert.ok(live.mesh.visible)
      assert.ok(!film.mesh.visible)
    }
    assert.ok(top(film)<3)
  }
  assert.ok(top(film)>.3)
  for (const cream of [live,film]) cream.pause()
  for (let i=0;i<90;i++) {
    for (const cream of [live,film]) cream.settle(1/60,0)
    if (i%3===0) film.fuse()
  }
  film.fuse()
  assert.ok(Math.abs(top(film)-top(live))<.001)
  live.dispose()
  film.dispose()
})

test('movie stays upright and anchored during growth, then turns one full circle', () => {
  const camera = new OrthographicCamera()
  const frame = growthCamera(camera,720/1100)
  let angle=0, previous=0
  for (let i=0;i<=100;i++) {
    const height = 1.4+Math.min(i,60)*.16
    const turn = Math.max(0,(i-60)/40)
    frame(height,turn)
    camera.updateMatrixWorld()
    const base = new Vector3(0,-1.41,0).project(camera)
    assert.ok(Math.abs(base.x)<1e-6 && Math.abs(base.y+.79)<1e-6)
    assert.ok(new Vector3(0,height,0).project(camera).y<1)
    const yaw = Math.atan2(camera.position.x,camera.position.z)
    if (!turn) assert.equal(yaw,0)
    angle+=Math.atan2(Math.sin(yaw-previous),Math.cos(yaw-previous))
    previous=yaw
  }
  assert.ok(Math.abs(angle-2*Math.PI)<1e-6)
})
