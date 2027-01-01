import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, BoxGeometry, PerspectiveCamera, Vector3, BufferGeometry, Float32BufferAttribute } from 'three'
import { createCone } from '../src/cone.js'
import { photoBounds, photoLayout, captureReceipt, setupShare } from '../src/share.js'

import { drawMovieReceipt } from '../src/receipt.js'
import { spinPose, spinSeconds } from '../src/spin.js'
import { spinCamera } from '../src/movie.js'
import { createTake } from '../src/replay.js'

const measureText = text => ({width:text.length*32})
const receiptData = {date:'2026.12.31',time:'16:35',angle:null,samples:50,path:[],breaks:[]}

test('the movie draws the angle behind the cone and the details over it without a QR', t => {
  const back = mockPrint(t), front = {...back}
  const title = [], details = []
  back.fillText = text=>title.push(text)
  front.fillText = text=>details.push(text)
  back.fillRect = (x,y,w,h)=>assert.ok(y<1594 || w>50 || h>50,'no QR modules below the tear')
  drawMovieReceipt(back,front,{...receiptData,lang:'zh-CN'},1)
  assert.deepEqual(title.slice(0,5),['冰','?','冰冰冰','!','手作香草甜筒'])
  assert.ok(title.includes('xdnyb.github.io/soft-serve/'))
  assert.ok(details.includes('出料时长'))
  assert.ok(!title.includes('出料时长'))
})

test('one spin enters and leaves an empty frame with a small downward anticipation', () => {
  for (const fps of [60,30]) {
    const frames = spinSeconds*fps
    const poses = Array.from({length:frames},(_,n)=>spinPose(n/(frames-1)))
    assert.ok(poses[0].y-poses[0].blur/2>1920)
    assert.ok(poses.at(-1).y+poses.at(-1).blur/2 < -1920)
    assert.ok(poses.every((p,i)=>!i || p.yaw<poses[i-1].yaw))
    assert.ok(poses[1].blur>100 && poses.at(-2).blur>100)
  }
  const at = n=>spinPose(n/113)
  assert.equal(at(57).y,0)
  assert.ok(at(57).blur<2)
  assert.equal(at(98).y-at(88).y,105)
  assert.ok(at(103).y<at(98).y && at(110).y<at(103).y-700)
})

test('movie frames an off-centre serving throughout the spin without mutating the cup',()=>{
  const cup = new Group(), stats = {}
  const peak = new Mesh(new BoxGeometry(1,6,1))
  peak.position.set(1,2,1)
  cup.add(createCone(),peak)
  const {camera,width,height} = spinCamera(cup,stats,1)
  assert.equal(cup.rotation.y,0)
  assert.ok(width<height && stats.height>100)
  camera.updateMatrixWorld()
  for (let i=0;i<12;i++) {
    cup.rotation.y = i*Math.PI/6
    const bounds = photoBounds(cup,camera)
    assert.ok(bounds.max.x<camera.right && bounds.min.x>camera.left)
    assert.ok(bounds.max.y<camera.position.y*Math.cos(camera.rotation.x)+camera.position.z*Math.sin(camera.rotation.x)+camera.top)
  }
})

test('the finished ticket retains its statistics without recording physics steps',()=>{
  const take = createTake({recordSteps:false})
  take.reset()
  take.pour({x:1,y:2},1/60,true,{roll:0},2)
  take.complete({angle:0},new Date())
  assert.equal(take.receipt.samples,1)
  assert.deepEqual(take.receipt.path,[[1,2]])
  take.playback({})(1)
})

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
  const stats = {}
  const size = () => photoBounds(cup,camera,shadow,stats).getSize(new Vector3())
  assert.deepEqual(size().toArray(),[1,2,1])
  camera.position.z = 12
  assert.deepEqual(size().toArray(),[1,2,1])
  camera.rotation.x = -Math.PI/2
  assert.ok(Math.abs(size().y-1)<1e-6)
  assert.deepEqual(stats,{height:45,totalFaces:1})
})

test('receipt grows with the product without stretching the photographed cone', () => {
  const cup = createCone(), camera = new PerspectiveCamera()
  const bounds = photoBounds(cup,camera)
  const at = y => {
    bounds.max.y = y
    const layout = photoLayout(bounds)
    const size = bounds.getSize(new Vector3())
    assert.ok(Math.abs(layout.photoHeight*size.x/size.y-layout.photoWidth)<=1)
    return layout
  }
  const a = at(3), b = at(5), c = at(7)
  assert.equal(a.width,c.width)
  assert.ok(b.height>a.height)
  assert.ok(c.height>b.height)
  const tall = at(60)
  assert.ok(tall.photoHeight/tall.photoWidth>15)
  assert.ok(tall.height<=12000 && tall.width*tall.height<=10000000)
})

function mockPrint(t) {
  const gradient = ()=>({addColorStop(){}})
  const ctx = {
    save(){}, restore(){}, translate(){}, rotate(){}, scale(){}, clip(){}, closePath(){},
    setLineDash(){}, arc(){}, drawImage(){}, strokeText(){}, fillText(){}, fillRect(){},
    createLinearGradient:gradient, createRadialGradient:gradient, measureText,
    fill(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, resetTransform(){}
  }
  const old = {Path2D:globalThis.Path2D,DOMMatrix:globalThis.DOMMatrix}
  globalThis.Path2D = class { addPath(){} }
  globalThis.DOMMatrix = class {}
  t.after(()=>Object.assign(globalThis,old))
  return ctx
}

test('PNG strips join without gaps, restore the renderer and reuse the cutout on a smaller retry', async t => {
  const camera = new PerspectiveCamera(), cup = createCone()
  const peak = new Mesh(new BoxGeometry(.5,4,.5))
  peak.position.y = 4
  cup.add(peak)
  camera.position.set(1,3,9)
  camera.lookAt(0,0,0)
  const pose = camera.quaternion.clone()
  const rows = [], widths = []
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
        assert.equal(view.view.offsetY,rows.reduce((sum,n)=>sum+n,0))
      }
    }
  }
  const ctx = mockPrint(t)
  ctx.drawImage = (...args)=>{
    if (args.length!==9) return
    assert.equal(args[6],rows.reduce((sum,n)=>sum+n,0))
    rows.push(args[4])
  }
  globalThis.document = {documentElement:{lang:'zh-CN'},createElement() {
    return {
      getContext:()=>ctx,
      toBlob(done,type) {
        assert.equal(type,'image/png')
        widths.push(this.width)
        done(widths.length===1 ? null : new Blob(['png'],{type}))
      }
    }
  }}
  t.after(()=>{ delete globalThis.document })
  const receipt = captureReceipt({renderer,camera,cup,take:{receipt:receiptData}})
  const result = await receipt.print(false,new AbortController().signal)
  receipt.dispose()
  assert.equal(result.type,'image/png')
  assert.ok(camera.quaternion.equals(pose))
  assert.equal(restored,1)
  assert.deepEqual(widths,[1200,800])
  assert.ok(rows.length>1)
  assert.equal(rows.reduce((sum,n)=>sum+n,0),photoLayout(photoBounds(cup,camera)).photoHeight)
})

function shareFixture(t) {
  const tab = () => ({
    querySelector(){return this},
    setAttribute(key,value){this[key]=value},
    removeAttribute(key){delete this[key]}
  })
  const buttons = [tab(),tab()]
  const ctx = mockPrint(t)
  const elements = {
    '#receipt-styles': {querySelectorAll:()=>buttons},
    '#postcard': {querySelector: id=>elements[id],showModal(){ this.open=true },close(){ this.open=false; this.onclose() }},
    '#share': {}, '#close-card': {}, '#send-card': tab(),
    '#wechat-hint':tab(), '#more-ways':tab(), '#share-actions':tab(),
    '#movie':tab(), '#photo-tab':tab(), '#formats':{}, '#movie-progress':{}, '#download-card':tab(),
    video:{pause(){},load(){},removeAttribute(){}},
    img:tab(), p:{}
  }
  const prints = []
  globalThis.document = {
    documentElement:{lang:'zh-CN'},
    querySelector:id=>elements[id],
    createElement:()=>({
      getContext:()=>ctx,
      toBlob:done=>{
        prints.push(new Blob(['full PNG '+prints.length],{type:'image/png'}))
        done(prints.at(-1))
      }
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
  const view = {cup:createCone(),camera:new PerspectiveCamera(),renderer,take:{ready:true,receipt:receiptData}}
  return {view,elements,buttons,prints,get shared(){return shared}}
}

test('system share receives the full PNG, cancellation keeps the thumbnail available', async t => {
  const fixture = shareFixture(t)
  const {view,elements,buttons,prints} = fixture
  setupShare({...view,compareReceipts:true})
  const send = elements['#send-card']
  await elements['#share'].onclick()
  assert.equal(send.hidden,false)
  assert.match(elements.p.textContent,/长按.*存储图像/)
  assert.equal(elements['#download-card'].href,elements.img.src)
  assert.equal(elements['#download-card'].download,'冰？冰冰冰！.png')
  assert.equal(elements['#photo-tab']['aria-pressed'],'true')
  assert.equal(elements['#formats'].hidden,true)
  const plain = elements.img.src
  assert.equal(elements['#receipt-styles'].hidden,false)
  await buttons[1].onclick()
  const reversed = elements.img.src
  assert.notEqual(reversed,plain)
  assert.equal(buttons[1]['aria-pressed'],'true')
  assert.equal(elements['#download-card'].href,reversed)
  await buttons[0].onclick()
  assert.equal(elements.img.src,plain)
  await buttons[1].onclick()
  assert.equal(elements.img.src,reversed)
  assert.equal(prints.length,2)
  await elements['#movie'].onclick()
  assert.equal(elements['#formats'].hidden,true)
  assert.match(elements.p.textContent,/MP4/)
  assert.equal(send.hidden,false)
  assert.equal(fixture.shared,undefined,'viewing the PNG does not open the share sheet')
  await send.onclick()
  const {shared} = fixture
  assert.equal(shared.name,'冰？冰冰冰！.png')
  assert.equal(await shared.text(),await prints[1].text())
  assert.equal(elements.img.hidden,false)
  assert.equal(elements['#postcard'].open,true)
  elements['#close-card'].onclick()
  assert.equal(elements['#receipt-styles'].hidden,true)
  assert.equal(elements.img.src,undefined)
  assert.equal(elements['#download-card'].href,undefined)
  navigator.canShare = ()=>false
  await elements['#share'].onclick()
  assert.equal(prints.length,3)
  assert.equal(buttons[1]['aria-pressed'],'true')
  assert.equal(send.hidden,true)
  assert.equal(elements.img.hidden,false)
  assert.match(elements.p.textContent,/长按/)
  elements['#close-card'].onclick()

  setupShare(view)
  await elements['#share'].onclick()
  assert.equal(elements['#receipt-styles'].hidden,true)
  assert.equal(buttons[0]['aria-pressed'],'true')
  assert.equal(buttons[1].onclick,null)
  elements['#close-card'].onclick()
})

function openTestLink(t,search='') {
  globalThis.location = {search}
  t.after(()=>{ delete globalThis.location })
}

test('WeChat uses long press on the homepage, localized links and former trial links',async t=>{
  openTestLink(t)
  t.mock.getter(navigator,'userAgent',()=> 'Mobile MicroMessenger/8.0.56')
  const {view,elements} = shareFixture(t)
  for (const search of ['', '?lang=zh-CN', '?wechat=1&lang=zh-CN', '?tim=1']) {
    location.search = search
    setupShare(view)
    await elements['#share'].onclick()
    assert.equal(elements['#wechat-hint'].hidden,false)
    assert.equal(elements['#share-actions'].hidden,true)
    assert.equal(elements.img['data-wechat'],'')
    assert.equal(elements.img['data-tim'],undefined)
    assert.equal(elements['#send-card'].textContent,'系统分享')
    elements['#close-card'].onclick()
  }
})

test('iOS TIM trial fits the image and preserves the standard actions and original PNG',async t=>{
  openTestLink(t,'?tim=1&lang=zh-CN')
  t.mock.getter(navigator,'userAgent',()=> 'Mozilla/5.0 (iPhone) Mobile QQ/8.9 TIM/3.5')
  const fixture = shareFixture(t)
  const {view,elements,prints} = fixture
  setupShare(view)
  await elements['#share'].onclick()
  assert.match(document.title,/ · TIM$/)
  assert.equal(elements.img['data-tim'],'')
  assert.equal(elements.img['data-wechat'],undefined)
  assert.equal(elements['#wechat-hint'].hidden,true)
  assert.equal(elements['#share-actions'].hidden,false)
  assert.equal(elements['#send-card'].textContent,'分享图片')
  assert.equal(elements['#download-card'].href,elements.img.src)
  await elements['#send-card'].onclick()
  assert.equal(await fixture.shared.text(),await prints[0].text())
  elements['#close-card'].onclick()
})

test('TIM trial requires both the opt-in link and an iOS TIM identifier',async t=>{
  openTestLink(t)
  const {view,elements} = shareFixture(t)
  let agent
  t.mock.getter(navigator,'userAgent',()=>agent)
  for (const [ua,search] of [
    ['iPhone TIM/3.5',''], ['iPhone TIM/3.5','?wechat=1'], ['iPhone TIM/3.5','?tim=10'],
    ['iPhone QQ/8.9','?tim=1'],
    ['iPhone Mobile Safari/604.1','?tim=1'], ['Android TIM/3.5','?tim=1']
  ]) {
    agent = ua
    location.search = search
    setupShare(view)
    assert.equal(elements.img['data-tim'],undefined,ua)
    assert.equal(elements.img['data-wechat'],undefined,ua)
    assert.equal(document.title,undefined,ua)
  }
})

test('WeChat receipt prioritizes a long press and keeps download and system share available', async t => {
  openTestLink(t)
  t.mock.getter(navigator,'userAgent',()=> 'Mozilla/5.0 (iPhone) MicroMessenger/8.0.56 Mobile')
  const fixture = shareFixture(t)
  const {view,elements,prints} = fixture
  const more = elements['#more-ways'], actions = elements['#share-actions']
  setupShare(view)
  await elements['#share'].onclick()
  assert.equal(elements['#wechat-hint'].hidden,false)
  assert.equal(elements.img['aria-describedby'],'press-instruction save-hint')
  assert.equal(elements.img['data-wechat'],'')
  assert.equal(elements.p.textContent,'')
  assert.equal(actions.hidden,true)
  assert.equal(more['aria-expanded'],'false')
  more.onclick()
  assert.equal(actions.hidden,false)
  assert.equal(more['aria-expanded'],'true')
  assert.equal(elements['#download-card'].href,elements.img.src)
  assert.equal(elements['#download-card'].hidden,false)
  assert.equal(elements['#send-card'].hidden,false)
  assert.equal(elements['#send-card'].textContent,'系统分享')
  assert.equal(fixture.shared,undefined)
  await elements['#send-card'].onclick()
  assert.equal(await fixture.shared.text(),await prints[0].text())
  more.onclick()
  assert.equal(actions.hidden,true)
  more.onclick()
  elements['#close-card'].onclick()
  navigator.canShare = ()=>false
  await elements['#share'].onclick()
  assert.equal(actions.hidden,true)
  assert.equal(more['aria-expanded'],'false')
  more.onclick()
  assert.equal(elements['#send-card'].hidden,true)
  assert.equal(elements['#download-card'].hidden,false)
  elements['#close-card'].onclick()
})

test('switching to movie generation and back restores the collapsed WeChat hint', async t => {
  openTestLink(t)
  t.mock.getter(navigator,'userAgent',()=> 'Android MicroMessenger/8.0.56')
  if (!globalThis.VideoEncoder) {
    globalThis.VideoEncoder = class {}
    t.after(()=>{ delete globalThis.VideoEncoder })
  }
  const {view,elements} = shareFixture(t)
  setupShare(view)
  await elements['#share'].onclick()
  elements['#more-ways'].onclick()
  const generation = elements['#movie'].onclick()
  assert.equal(elements['#wechat-hint'].hidden,true)
  assert.equal(elements['#movie-progress'].hidden,false)
  elements['#photo-tab'].onclick()
  await generation
  assert.equal(elements['#wechat-hint'].hidden,false)
  assert.equal(elements['#movie-progress'].hidden,true)
  assert.equal(elements['#share-actions'].hidden,true)
  elements['#close-card'].onclick()
})

test('other browsers and embedded webviews keep the regular receipt actions', async t => {
  openTestLink(t)
  const {view,elements} = shareFixture(t)
  let agent
  t.mock.getter(navigator,'userAgent',()=>agent)
  for (agent of ['Version/18.1 Mobile Safari/604.1','QQ/8.9.1','aweme/32.0',
    'MicroMessenger/8.0.55 WindowsWechat/3.9','MicroMessenger/8.0.55 MacWechat/3.8',
    'MicroMessenger/8.0.55 wxwork/4.1.1','MicroMessenger/8.0.55 miniProgram/wx123']) {
    setupShare(view)
    await elements['#share'].onclick()
    assert.equal(elements['#wechat-hint'].hidden,true,agent)
    assert.equal(elements.img['data-wechat'],undefined,agent)
    assert.equal(elements['#share-actions'].hidden,false,agent)
    assert.equal(elements['#send-card'].textContent,'分享图片',agent)
    assert.match(elements.p.textContent,/长按.*存储图像/,agent)
    elements['#close-card'].onclick()
  }
})
