import test from 'node:test'
import assert from 'node:assert/strict'
import { createTake } from '../src/replay.js'
import { build } from 'vite'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { setupServing, servingDefaults } from '../src/serve.js'
import { setupPlaytest } from '../src/playtest.js'

test('local player preview skips playtest UI and recording before touching the DOM', () => {
  assert.equal(setupPlaytest('?preview=1'),null)
})

test('Pages and phone share the approved serving defaults',()=>{
  assert.deepEqual(servingDefaults,{algorithm:'follow',flowMode:'fixed10-pack'})
})

test('Pages excludes the lab and recording tools, phone builds retain them', async () => {
  for (const mode of ['production','phone']) {
    const { output } = await build({ mode, logLevel:'silent', build:{ write:false } })
    const page = output.find(file=>file.fileName==='index.html').source
    const scripts = output.filter(file=>file.type==='chunk').map(file=>file.code).join('\n')
    assert.match(page,/<title>冰？冰冰冰！<\/title>/)
    assert.match(page,/<h1 data-label="title">\s*<span id="wordmark">冰？冰冰冰！<\/span>/)
    assert.match(page,/把手机当作手中的甜筒/)
    assert.match(page,/开始制作/)
    assert.match(page,/保存与分享/)
    assert.match(page,/分享图片/)
    assert.match(page,/id="download-card" download/)
    assert.match(page,/制作 10 秒影片/)
    assert.match(page,/<details class="locale" id="language"/)
    assert.doesNotMatch(page,/<select/)
    assert.doesNotMatch(page,/photo-scroll/)
    assert.match(page,/拖动旋转 · 双指缩放 · 轻点隐藏界面/)
    assert.match(page,/再做一支/)
    assert.match(page,/<button id="fit-result" data-i18n="fit">重置视角<\/button>/)
    assert.doesNotMatch(page,/id="backdrops"/)
    assert.doesNotMatch(page,/开启体感|复位视角|view-mode/)
    assert.doesNotMatch(page+scripts,/brake-toggle|换向辅助|跟手铺料|自适应出料/)
    const css = output.filter(file=>file.fileName.endsWith('.css')).map(file=>file.source).join('\n')
    for (const selector of ['#debug','#trace','#snapshot','#playtest-tools','#working-view','#live-milk','#finish-edges','#turn-lab']) {
      assert.equal(css.includes(selector),mode==='phone',mode+' '+selector)
    }
    for (const shader of ['float facingKey','float coolFold','waferDiffuse']) {
      assert.ok(scripts.includes(shader),mode+' '+shader)
    }
    for (const text of ['换成三圈','奶油造型对照','测三档帧率','测四档帧率','材质对照','切换暖影与原版材质','成品边缘对照','标准圆实验','威化实验','减法实验','同一次顺时针画圈','摄像头实验','getUserMedia','威化材质对照','粗菱格','按住看细边','按住看柔光','B 淡彩','C 柔光','D 亮泽','看筒底','aim-sample.js','petal-middle','奶油对照','调试模式','奶油实验室','前后 ×1.25','纯旋转','自由转向','连续跟手','上版大小圈','原地挤压','C 正俯视','D 高塔','转向回看','落点俯视图','喷口投影','投影在筒外','复制轨迹','保存文件','Soft Serve v2','soft-serve-v2-']) {
      assert.equal((page+scripts).includes(text),mode==='phone',mode+' '+text)
    }
  }
})

function servingPage(t) {
  const elements = new Map()
  for (const selector of ['h1','canvas','footer','#home','#trial','#status','#pour',
    '#dispense','#finish','#recenter','#inspect-hint','#share','#result-header',
    '#result-actions','#go-home','#fit-result','#again']) {
    elements.set(selector,Object.assign(new EventTarget(),{parentElement:{},dataset:{}}))
  }
  const get = key => elements.get(key)
  for (const key of ['#result-header','#result-actions','#inspect-hint']) get(key).hidden = true
  const body = {dataset:{},toggleAttribute(){
    if ('clean' in this.dataset) delete this.dataset.clean
    else this.dataset.clean = ''
  }}
  globalThis.document = Object.assign(new EventTarget(),{querySelector:get,body})
  globalThis.window = new EventTarget()
  t.after(()=>{
    delete globalThis.document
    delete globalThis.window
  })
  const camera = new PerspectiveCamera(32,.55,.1,250)
  const cup = new Group(), controls = {object:camera,target:new Vector3(),maxDistance:17,update(){}}
  const noop = ()=>{}
  const take = createTake()
  const update = setupServing(cup,controls,noop,noop,new Group(),null,take)
  const key = type=>window.dispatchEvent(Object.assign(new Event(type),{code:'Space'}))
  return {get,update,take,camera,cup,controls,key,body}
}

test('returning during calibration clears sensor callbacks and reuses granted permissions',async t=>{
  const {get} = servingPage(t)
  const calls = []
  globalThis.isSecureContext = true
  Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:1})
  t.after(()=>{delete globalThis.isSecureContext; delete navigator.maxTouchPoints})
  for (const key of ['DeviceMotionEvent','DeviceOrientationEvent']) {
    window[key] = {requestPermission:async()=>{calls.push(key);return 'granted'}}
  }
  for(let round=0;round<2;round++) {
    await get('#trial').onclick()
    assert.equal(get('#dispense').disabled,true)
    const orient = ()=>window.dispatchEvent(Object.assign(new Event('deviceorientation'),{alpha:0,beta:77,gamma:0}))
    orient()
    assert.equal(get('#recenter').hidden,false)
    get('#finish').onclick()
    orient()
    assert.equal(get('#recenter').hidden,true)
    assert.equal(get('#home').hidden,false)
  }
  assert.deepEqual(calls,['DeviceMotionEvent','DeviceOrientationEvent'])
})

test('empty cone returns home, an airborne drop waits, then a short serving is shown from above',async t=>{
  const {get,update,cup,camera,key,take} = servingPage(t)
  await get('#trial').onclick()
  assert.equal(get('#finish').textContent,'返回')
  get('#finish').onclick()
  assert.equal(cup.children.length,0)
  assert.equal(get('#home').hidden,false)
  assert.equal(get('#result-actions').hidden,true)
  assert.equal(take.ready,false)
  await get('#trial').onclick()
  key('keydown')
  const time = performance.now()+25
  update(camera,time)
  key('keyup')
  update(camera,time+16)
  assert.equal(get('#finish').disabled,true)
  get('#finish').onclick()
  assert.equal(get('#pour').hidden,false)
  for(let i=2;i<60;i++) update(camera,time+i*16)
  assert.equal(get('#finish').textContent,'完成')
  get('#finish').onclick()
  for(let i=60;i<240;i++) update(camera,time+i*16)
  assert.equal(get('#result-actions').hidden,false)
  assert.ok(camera.rotation.x < -1)
  get('#go-home').onclick()
  assert.equal(get('#home').hidden,false)
})

test('a complete miss offers another pour or a return, not an empty share',async t=>{
  const {get,update,camera,key} = servingPage(t)
  await get('#trial').onclick()
  globalThis.innerWidth=320
  globalThis.innerHeight=568
  t.after(()=>{delete globalThis.innerWidth;delete globalThis.innerHeight})
  const move = Object.assign(new Event('pointermove'),{pointerId:2,clientX:0,clientY:284})
  Object.defineProperty(move,'target',{value:get('canvas')})
  window.dispatchEvent(move)
  const time=performance.now()
  for(let i=0;i<40;i++) update(camera,time+i*16)
  key('keydown')
  for(let i=40;i<90;i++) update(camera,time+i*16)
  key('keyup')
  for(let i=90;i<220;i++) update(camera,time+i*16)
  assert.match(get('#status').textContent,/没接住/)
  assert.equal(get('#finish').textContent,'返回')
  assert.equal(get('#finish').disabled,false)
  get('#finish').onclick()
  assert.equal(get('#home').hidden,false)
})

test('one full orbit precedes manual control, including after a direct restart', async t => {
  const {get,update,camera,key,take,cup,controls,body} = servingPage(t)
  assert.equal(update(camera,0),false)
  await get('#trial').onclick()
  for (const step of [16,40]) {
    assert.equal(get('#home').hidden,true)
    assert.equal(update(camera,16),false)
    assert.equal(get('h1').hidden,true)
    assert.equal(get('#dispense').hidden,false)
    assert.equal(get('#finish').textContent,'返回')
    key('keydown')
    const start=performance.now()
    for(let i=1;i<=210;i++) update(camera,start+16*i)
    key('keyup')
    const end=start+16*211
    update(camera,end)
    assert.equal(get('#finish').textContent,'完成')
    get('#finish').onclick()
    assert.equal(get('h1').hidden,false)
    assert.equal(get('#pour').hidden,true)
    assert.equal(get('#recenter').hidden,true)
    assert.equal(get('#inspect-hint').hidden,true)
    let previous = 0, angle = 0
    const startHeight = camera.position.y
    const duration = Math.ceil(2650/step)*step
    for (let elapsed=step;elapsed<=duration;elapsed+=step) {
      if (elapsed===720) {
        get('canvas').dispatchEvent(new Event('pointerdown'))
        assert.equal(controls.enabled,false)
      }
      assert.equal(get('footer').hidden,true)
      assert.equal(get('#inspect-hint').hidden,true)
      assert.equal(update(camera,end+elapsed),elapsed===duration)
      assert.equal(get('#result-actions').hidden,elapsed<duration)
      const yaw = Math.atan2(camera.position.x,camera.position.z)
      if (elapsed===step) {
        assert.ok(yaw>0, 'orbit starts on first frame')
        assert.ok(camera.position.y<startHeight, 'camera starts pulling back immediately')
      }
      if (elapsed===1440) assert.ok(camera.position.y>2, 'framing still changing mid-turn')
      const delta = Math.atan2(Math.sin(yaw-previous),Math.cos(yaw-previous))
      assert.ok(delta >= -1e-8 && delta < .2)
      angle += delta
      previous = yaw
    }
    assert.ok(Math.abs(angle-2*Math.PI)<1e-8)
    assert.equal(get('footer').hidden,false)
    assert.equal(get('#inspect-hint').hidden,false)
    const pointer = (type,x=100,primary=true)=>get('canvas').dispatchEvent(Object.assign(
      new Event(type),{pointerId:primary?1:2,isPrimary:primary,button:0,clientX:x,clientY:0}))
    pointer('pointerdown')
    pointer('pointermove',130)
    pointer('pointerup',130)
    assert.equal(update(camera,end+2912),true)
    assert.equal(get('#inspect-hint').hidden,true)
    assert.equal(body.dataset.clean,undefined)
    pointer('pointerdown')
    pointer('pointerdown',120,false)
    pointer('pointerup',120,false)
    pointer('pointerup')
    assert.equal(body.dataset.clean,undefined)
    pointer('pointerdown')
    pointer('pointerup')
    assert.equal(body.dataset.clean,'')
    pointer('pointerdown')
    pointer('pointerup')
    assert.equal(body.dataset.clean,undefined)
    const pose = camera.position.clone()
    camera.position.set(4,0,3)
    get('#fit-result').onclick()
    assert.ok(camera.position.distanceTo(pose)<.01)
    assert.equal(take.ready,true)
    if (step===16) {
      get('#again').onclick()
      assert.equal(get('#home').hidden,true)
      assert.equal(get('#dispense').disabled,false)
      assert.equal(cup.children.length,1)
    } else {
      get('#go-home').onclick()
      assert.equal(get('#home').hidden,false)
      assert.equal(get('#trial').textContent,'开始制作')
      assert.equal(cup.children.length,0)
    }
    assert.equal(take.ready,false)
    assert.equal(get('#result-actions').hidden,true)
    assert.equal(update(camera,end+2928),false)
  }
})
