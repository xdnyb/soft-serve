import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, BoxGeometry, PerspectiveCamera, Vector3, BufferGeometry, Float32BufferAttribute } from 'three'
import { createCone } from '../src/cone.js'
import { photoBounds, photoLayout, createPhoto, setupShare } from '../src/share.js'

test('only visible active triangles determine framing, independent of zoom', () => {
  const camera = new PerspectiveCamera(), cup = new Group()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute([0,0,0, 1,0,0, 0,2,1, 5,99,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setDrawRange(0,3)
  const shadow = new Mesh(new BoxGeometry(200,200,200))
  const old = shadow.clone()
  old.visible = false
  cup.add(new Mesh(geometry),shadow,old)
  const size = () => photoBounds(cup,camera,shadow).getSize(new Vector3())
  assert.deepEqual(size().toArray(),[1,2,1])
  camera.position.z = 12
  assert.deepEqual(size().toArray(),[1,2,1])
  camera.rotation.x = -Math.PI/2
  assert.ok(Math.abs(size().y-1)<1e-6)
})

test('one continuous height rule with a bounded pixel budget for long photos', () => {
  const cup = createCone(), camera = new PerspectiveCamera()
  const bounds = photoBounds(cup,camera)
  const at = y => {
    bounds.max.y = y
    return photoLayout(bounds)
  }
  const a = at(3), b = at(5), c = at(7)
  assert.equal(a.width,c.width)
  assert.ok(b.height>a.height)
  assert.ok(Math.abs(b.height-a.height-(c.height-b.height))<=1)
  const tall = at(60)
  assert.ok(tall.height/tall.width>15)
  assert.ok(tall.height<=12000 && tall.width*tall.height<=10000000)
})

test('PNG strips join without gaps and restore renderer size and player camera on retry', async t => {
  const camera = new PerspectiveCamera(), cup = createCone()
  camera.position.set(1,3,9)
  camera.lookAt(0,0,0)
  const pose = camera.quaternion.clone()
  const rows = []
  let size = [390,750,2], restored = 0
  const renderer = {
    getSize: out => out.set(size[0],size[1]),
    getPixelRatio: () => size[2],
    setDrawingBufferSize(...args) { size = args },
    render(scene,view) {
      if (view===camera) {
        assert.deepEqual(size,[390,750,2])
        restored++
      } else {
        assert.ok(view.isOrthographicCamera)
        assert.ok(view.quaternion.equals(pose))
        assert.equal(view.view.offsetY,rows.at(-1))
      }
    }
  }
  const ctx = {
    drawImage(_,sx,sy,w,h,x,y) {
      assert.equal(y,rows.at(-1))
      rows[rows.length-1]+=h
    },
    fillRect(){}, fillText(){}
  }
  globalThis.document = {createElement() {
    rows.push(0)
    return {
      getContext:()=>ctx,
      toBlob(done,type) {
        assert.equal(type,'image/png')
        done(rows.length===1 ? null : new Blob(['png'],{type}))
      }
    }
  }}
  t.after(()=>{ delete globalThis.document })
  const result = await createPhoto({renderer,camera,cup})
  assert.equal(result.type,'image/png')
  assert.ok(camera.quaternion.equals(pose))
  assert.equal(restored,2)
  assert.deepEqual(rows,[1200,800].map(w=>photoLayout(photoBounds(cup,camera),w).photoHeight))
})

test('system share receives the full PNG, cancellation keeps the thumbnail available', async t => {
  const tab = () => ({
    querySelector(){return this},
    setAttribute(key,value){this[key]=value},
    removeAttribute(key){delete this[key]}
  })
  const elements = {
    '#postcard': {querySelector: id=>elements[id],showModal(){ this.open=true },close(){ this.open=false; this.onclose() }},
    '#share': {}, '#close-card': {}, '#send-card': tab(),
    '#movie':tab(), '#photo-tab':tab(), '#formats':{}, '#movie-progress':{}, '#download-card':tab(),
    video:{pause(){},load(){},removeAttribute(){}},
    img:{removeAttribute(key){delete this[key]}}, p:{}
  }
  const original = new Blob(['original PNG'],{type:'image/png'})
  globalThis.document = {
    querySelector:id=>elements[id],
    createElement:()=>({
      getContext:()=>({drawImage(){},fillRect(){},fillText(){}}),
      toBlob:done=>done(original)
    })
  }
  let shared
  navigator.canShare = data=>data.files[0].type==='image/png'
  navigator.share = async data=>{
    shared = data.files[0]
    throw new DOMException('Cancelled','AbortError')
  }
  t.after(()=>{
    delete globalThis.document
    delete navigator.share
    delete navigator.canShare
  })
  const renderer = {
    getSize:out=>out.set(400,800),getPixelRatio:()=>2,
    setDrawingBufferSize(){},render(){}
  }
  setupShare({cup:createCone(),camera:new PerspectiveCamera(),renderer,take:{ready:true}})
  const send = elements['#send-card']
  await elements['#share'].onclick()
  assert.equal(send.hidden,false)
  assert.match(elements.p.textContent,/长按.*存储图像/)
  assert.equal(elements['#download-card'].href,elements.img.src)
  assert.equal(elements['#download-card'].download,'冰？冰冰冰！.png')
  assert.equal(elements['#photo-tab']['aria-pressed'],'true')
  assert.equal(elements['#formats'].hidden,false)
  await elements['#movie'].onclick()
  assert.equal(elements['#formats'].hidden,true)
  assert.match(elements.p.textContent,/MP4/)
  assert.equal(send.hidden,false)
  assert.equal(shared,undefined,'viewing the PNG does not open the share sheet')
  await send.onclick()
  assert.equal(shared.name,'冰？冰冰冰！.png')
  assert.equal(await shared.text(),await original.text())
  assert.equal(elements.img.hidden,false)
  assert.equal(elements['#postcard'].open,true)
  elements['#close-card'].onclick()
  assert.equal(elements.img.src,undefined)
  assert.equal(elements['#download-card'].href,undefined)
  navigator.canShare = ()=>false
  await elements['#share'].onclick()
  assert.equal(send.hidden,true)
  assert.equal(elements.img.hidden,false)
  assert.match(elements.p.textContent,/长按/)
  elements['#close-card'].onclick()
})
