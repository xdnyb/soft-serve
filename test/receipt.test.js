import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptLayout, drawReceipt } from '../src/receipt.js'
import { gameQR } from '../src/game-qr.js'

test('the receipt grows with the cone and stays within the mobile export budget',()=>{
  for (const aspect of [0, -1, Infinity, NaN]) assert.throws(()=>receiptLayout(aspect),RangeError)
  let last = 0
  for (const aspect of [.5, 1, 1.8, 2.15, 3, 9, 17.42, 18.69, 60]) {
    const {width,height,photoWidth,photoHeight} = receiptLayout(aspect)
    assert.ok(height/width > last, 'aspect '+aspect)
    last = height/width
    assert.ok(width*height<=10000000 && height<=12000)
    assert.ok(photoWidth>0 && photoWidth<width && photoHeight<height)
    assert.ok(Math.abs(photoHeight/aspect-photoWidth)<=1)
  }
  assert.equal(receiptLayout(2,480).width,480)
})

// Record the poster paths, printed text and pixel-aligned QR modules only.
function print(data,inverted=false) {
  const text = [], modules = [], strokes = [], digits = []
  let qr = false, path = ''
  const gradient = ()=>({addColorStop(){}})
  const ctx = {
    save(){}, restore(){}, translate(){}, rotate(){}, scale(){}, clip(){}, closePath(){},
    setLineDash(){}, arc(){}, drawImage(){}, strokeText(){},
    createLinearGradient:gradient, createRadialGradient:gradient,
    measureText:s=>({width:s.length*25,actualBoundingBoxLeft:0,actualBoundingBoxRight:400,
      actualBoundingBoxAscent:150,actualBoundingBoxDescent:5}),
    fillText(s){ text.push({s,color:this.fillStyle}) },
    fill(shape){ if (shape instanceof Path2D) digits.push(...shape.parts) },
    beginPath(){ path='' }, moveTo(){ path+='M' }, lineTo(){ path+='L' }, stroke(){ strokes.push(path) },
    resetTransform(){ qr=true },
    fillRect(...r){ if (qr) modules.push(r) }
  }
  drawReceipt(ctx,receiptLayout(2),{},{
    date:'2026.12.31', time:'16:35', seconds:8.5, samples:510,
    caughtMl:78, lostMl:7, height:126, totalFaces:108988, ...data
  },inverted)
  return {digits,strokes,modules,words:text.map(t=>t.s),color:s=>text.find(t=>t.s===s)?.color}
}

test('direction, interrupted strokes and receipt styles use the actual serving data',t=>{
  const old = {Path2D:globalThis.Path2D, DOMMatrix:globalThis.DOMMatrix}
  t.after(()=>Object.assign(globalThis,old))
  globalThis.DOMMatrix = class { constructor(v){ this.values=v } }
  globalThis.Path2D = class {
    constructor(svg){ this.svg=svg; this.parts=[] }
    addPath(p,m){ this.parts.push([p.svg,...m.values]) }
    rect(){ this.parts.push('-') }
  }
  const a = print({angle:0,path:[[0,0],[1,1],[2,2],[3,3]],breaks:[2]})
  const b = print({angle:9},true)
  assert.equal(a.digits.length,3)
  assert.deepEqual(b.digits.slice(0,2),a.digits.slice(0,2))
  assert.notDeepEqual(b.digits[2],a.digits[2])
  assert.deepEqual(print({angle:111}).digits,print({angle:-249}).digits)
  assert.deepEqual(print({angle:null}).digits,['-','-','-'])
  assert.ok(a.strokes.includes('MLML'))
  assert.ok(a.color('收') && b.color('收') && a.color('收')!==b.color('收'))
  assert.deepEqual(a.words,b.words)
  for (const word of ['手作香草甜筒','8.50 s','78 mL','7 mL','126 mm','108,988 面','1 支']) {
    assert.ok(a.words.includes(word),word)
  }
  assert.ok(print({lang:'zh-TW'}).words.includes('掃碼，接下一支'))
  const english = print({lang:'en',angle:315})
  assert.ok(english.words.includes('TIP ANGLE') && english.words.includes('Scan to make yours'))
  assert.deepEqual(a.modules,b.modules)
  assert.deepEqual(a.modules,english.modules)
  const [left,top,pitch] = a.modules[0]
  assert.ok(Number.isInteger(pitch) && pitch>0)
  const expected = []
  gameQR.forEach((row,y)=>[...row].forEach((bit,x)=>{
    if (bit==='1') expected.push([left+(x-4)*pitch,top+(y-4)*pitch,pitch,pitch])
  }))
  assert.deepEqual(a.modules,expected)
})
