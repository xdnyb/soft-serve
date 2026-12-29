import test from 'node:test'
import assert from 'node:assert/strict'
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
    assert.match(page,/<h1>冰？冰冰冰！<\/h1>/)
    assert.match(page,/把手机当作手中的甜筒/)
    assert.match(page,/开始制作/)
    assert.match(page,/保存与分享/)
    assert.match(page,/分享图片/)
    assert.match(page,/id="download-card" download/)
    assert.match(page,/制作 10 秒影片/)
    assert.match(page,/<details class="locale" id="language"/)
    assert.doesNotMatch(page,/<select/)
    assert.doesNotMatch(page,/photo-scroll/)
    assert.match(page,/单指拖动旋转，双指缩放/)
    assert.doesNotMatch(page,/开启体感|复位视角|view-mode/)
    assert.doesNotMatch(page+scripts,/brake-toggle|换向辅助|跟手铺料|自适应出料/)
    const css = output.filter(file=>file.fileName.endsWith('.css')).map(file=>file.source).join('\n')
    for (const selector of ['#debug','#trace','#working-view','#live-milk','#finish-edges','#turn-lab']) {
      assert.equal(css.includes(selector),mode==='phone',mode+' '+selector)
    }
    for (const shader of ['float facingKey','float creamGold','waferDiffuse']) {
      assert.ok(scripts.includes(shader),mode+' '+shader)
    }
    for (const text of ['换成三圈','奶油造型对照','测三档帧率','测四档帧率','材质对照','切换亮泽与原版材质','成品边缘对照','标准圆实验','威化实验','减法实验','同一次顺时针画圈','摄像头实验','getUserMedia','威化材质对照','粗菱格','按住看细边','按住看柔光','B 淡彩','C 柔光','D 亮泽','看筒底','aim-sample.js','petal-middle','奶油对照','调试模式','奶油实验室','前后 ×1.25','纯旋转','自由转向','连续跟手','上版大小圈','原地挤压','C 正俯视','转向回看','落点俯视图','喷口投影','投影在筒外','复制轨迹','保存文件','Soft Serve v2','soft-serve-v2-']) {
      assert.equal((page+scripts).includes(text),mode==='phone',mode+' '+text)
    }
  }
})

test('one full orbit precedes manual control, including after restart', async t => {
  const elements = new Map()
  for (const selector of ['h1','canvas','footer','#home','#trial','#status','#pour',
    '#dispense','#finish','#recenter','#inspect-hint','#share']) {
    elements.set(selector,Object.assign(new EventTarget(),{parentElement:{},dataset:{}}))
  }
  const get = key => elements.get(key)
  get('#inspect-hint').hidden = true
  get('#share').hidden = true
  globalThis.document = Object.assign(new EventTarget(),{querySelector:get})
  globalThis.window = new EventTarget()
  t.after(()=>{
    delete globalThis.document
    delete globalThis.window
  })
  const camera = new PerspectiveCamera()
  const cup = new Group(), controls = {object:camera,target:new Vector3(),maxDistance:17,update(){}}
  const noop = ()=>{}
  const update = setupServing(cup,controls,noop,noop,new Group(),null)
  for (const step of [16,40]) {
    assert.equal(update(camera,0),false)
    await get('#trial').onclick()
    assert.equal(get('#home').hidden,true)
    assert.equal(update(camera,16),false)
    assert.equal(get('h1').hidden,true)
    assert.equal(get('#dispense').hidden,false)
    assert.equal(get('#finish').textContent,'完成')
    get('#finish').onclick()
    assert.equal(get('h1').hidden,false)
    assert.equal(get('#finish').textContent,'重新制作')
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
      assert.equal(update(camera,16+elapsed),elapsed===duration)
      assert.equal(get('#share').hidden,elapsed<duration)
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
    get('canvas').dispatchEvent(Object.assign(new Event('pointermove'),{buttons:1}))
    assert.equal(update(camera,2912),true)
    assert.equal(get('#inspect-hint').hidden,true)
    get('#finish').onclick()
    assert.equal(get('#home').hidden,false)
    assert.equal(get('#share').hidden,true)
    assert.equal(get('#trial').textContent,'开始制作')
    assert.equal(update(camera,2928),false)
    assert.equal(cup.children.length,0)
  }
})
