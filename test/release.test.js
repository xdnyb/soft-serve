import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { Group, Vector3 } from 'three'
import { setupServing } from '../src/serve.js'

test('Pages excludes the lab and recording tools, phone builds retain them', async () => {
  for (const mode of ['production','phone']) {
    const { output } = await build({ mode, logLevel:'silent', build:{ write:false } })
    const page = output.find(file=>file.fileName==='index.html').source
    const scripts = output.filter(file=>file.type==='chunk').map(file=>file.code).join('\n')
    for (const text of ['奶油实验室','落点俯视图','复制轨迹','Soft Serve v2','soft-serve-v2-']) {
      assert.equal((page+scripts).includes(text),mode==='phone',mode+' '+text)
    }
  }
})

test('start, finish and restart work without any playtest controls', async t => {
  const elements = new Map()
  for (const selector of ['h1','canvas','footer span','#trial','#motion','#status','#pour',
    '#dispense','#finish','#recenter','#view-mode']) {
    elements.set(selector,Object.assign(new EventTarget(),{parentElement:{},dataset:{}}))
  }
  const get = key => elements.get(key)
  globalThis.document = Object.assign(new EventTarget(),{querySelector:get})
  globalThis.window = new EventTarget()
  t.after(()=>{
    delete globalThis.document
    delete globalThis.window
  })
  const cup = new Group(), controls = {target:new Vector3(),update(){}}
  const noop = ()=>{}
  setupServing(cup,controls,noop,noop,noop,{},null)
  for (let i=0;i<2;i++) {
    await get('#trial').onclick()
    assert.equal(get('h1').hidden,true)
    assert.equal(get('#dispense').hidden,false)
    assert.equal(get('#finish').textContent,'完成')
    get('#finish').onclick()
    assert.equal(get('h1').hidden,false)
    assert.equal(get('#finish').textContent,'重新制作')
    get('#finish').onclick()
    assert.equal(get('#trial').parentElement.hidden,false)
    assert.equal(cup.children.length,0)
  }
})
