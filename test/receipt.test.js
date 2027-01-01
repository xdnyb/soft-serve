import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptLayout, drawReceipt, receiptValues } from '../src/receipt.js'
import { drawReceiptValue } from '../src/receipt-type.js'
import { drawWordmark } from '../src/receipt-wordmark.js'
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

const example = {
  date:'2026.12.31', time:'16:35', seconds:8.5, samples:510,
  caughtMl:78, lostMl:7, height:126, totalFaces:108988
}

test('receipt columns keep decimal precision, grouping and local units',()=>{
  assert.deepEqual(receiptValues(example),['8.50 s','510 点','78 mL','7 mL','126 mm','108,988 面','1 支'])
  assert.deepEqual(receiptValues({...example,lang:'en'}),['8.50 s','510','78 mL','7 mL','126 mm','108,988','1 cone'])
  assert.equal(receiptValues({...example,lang:'zh-TW'})[1],'510 點')
  assert.equal(receiptValues({seconds:0})[0],'0.00 s')
  assert.equal(receiptValues({})[2],'—')
})

test('small digits, units and separators use fixed outlines and equal advances without installed fonts',t=>{
  mockPaths(t)
  const outlines = []
  const ctx = {
    save(){}, restore(){}, translate(){}, scale(){}, fill(path){ outlines.push(path.svg) }
  }
  const width = str=>drawReceiptValue(ctx,str,0,0,100)
  assert.equal(width('000'),width('111'))
  const chars = '0123456789.,:smLcone—'
  outlines.length = 0
  width(chars)
  assert.equal(new Set(outlines).size,chars.length)
  assert.ok(outlines.every(Boolean))
  assert.equal(width('16.02 s'),width('1300 mL'))
})

test('the stub prints SOFT SERVE without text measurement or an installed display font',t=>{
  mockPaths(t)
  const letters = []
  const ctx = {
    save(){}, restore(){}, translate(){}, scale(){},
    fill(path){ letters.push(path.svg) }
  }
  drawWordmark(ctx,114,48,590.4,108)
  assert.ok(letters.every(Boolean))
  assert.equal(letters.length,8) // F and T share their top bar.
  assert.equal(letters[0],letters[3])
  assert.equal(letters[4],letters[7])
})

// Record the poster paths, printed text and pixel-aligned QR modules only.
function print(data,inverted=false) {
  const text = [], modules = [], strokes = [], digits = [], circles = []
  let qr = false, path = ''
  const gradient = ()=>({addColorStop(){}})
  const ctx = {
    save(){}, restore(){}, translate(){}, rotate(){}, scale(){}, clip(){}, closePath(){},
    setLineDash(){}, drawImage(){}, strokeText(){},
    arc(x,y,r,start,end){ if (end-start===2*Math.PI) circles.push([x,y,r]) },
    createLinearGradient:gradient, createRadialGradient:gradient,
    measureText:s=>({width:s.length*25}),
    fillText(s){ text.push({s,color:this.fillStyle}) },
    fill(shape){ if (shape instanceof Path2D) digits.push(...shape.parts) },
    beginPath(){ path='' }, moveTo(){ path+='M' }, lineTo(){ path+='L' }, stroke(){ strokes.push(path) },
    resetTransform(){ qr=true },
    fillRect(...r){ if (qr) modules.push(r) }
  }
  drawReceipt(ctx,receiptLayout(2),{},{...example,...data},inverted)
  return {digits,circles,strokes,modules,words:text.map(t=>t.s),color:s=>text.find(t=>t.s===s)?.color}
}

function mockPaths(t) {
  const old = {Path2D:globalThis.Path2D, DOMMatrix:globalThis.DOMMatrix}
  t.after(()=>Object.assign(globalThis,old))
  globalThis.DOMMatrix = class { constructor(v){ this.values=v } }
  globalThis.Path2D = class {
    constructor(svg){ this.svg=svg; this.parts=[] }
    addPath(p,m){ this.parts.push([p.svg,...m.values]) }
  }
}

test('a missing tip prints 404° and a localized label while keeping the trace',t=>{
  mockPaths(t)
  const zero = print({angle:0})
  const four = print({angle:4}).digits[2][0]
  const glyph = zero.digits[0][0]
  assert.notEqual(four,glyph)
  assert.deepEqual(zero.digits.map(d=>d[0]),[glyph,glyph,glyph])
  assert.equal(zero.circles.length,2)
  for (const [lang,normal,missing] of [
    ['zh-CN','收尖方向','未找到收尖'],
    ['zh-TW','收尖方向','未找到收尖'],
    ['en','TIP ANGLE','TIP NOT FOUND']
  ]) {
    assert.ok(print({lang,angle:0}).words.join('').includes(normal))
    for (const angle of [null,undefined,NaN]) {
      const card = print({lang,angle,path:[[0,0],[1,1],[2,2],[3,3]],breaks:[2]})
      assert.deepEqual(card.digits.map(d=>d[0]),[four,glyph,four])
      assert.deepEqual(card.circles,zero.circles)
      assert.ok(card.words.join('').includes(missing))
      assert.ok(!card.words.join('').includes(normal))
      assert.ok(card.strokes.includes('MLML'))
    }
  }
})

test('direction, interrupted strokes and receipt styles use the actual serving data',t=>{
  mockPaths(t)
  const a = print({angle:0,path:[[0,0],[1,1],[2,2],[3,3]],breaks:[2]})
  const b = print({angle:9},true)
  assert.equal(a.digits.length,3)
  assert.deepEqual(b.digits.slice(0,2),a.digits.slice(0,2))
  assert.notDeepEqual(b.digits[2],a.digits[2])
  assert.deepEqual(print({angle:111}).digits,print({angle:-249}).digits)
  assert.ok(a.strokes.includes('MLML'))
  assert.ok(a.color('收') && b.color('收') && a.color('收')!==b.color('收'))
  assert.deepEqual(a.words,b.words)
  for (const word of ['手作香草甜筒','点','面','支']) {
    assert.ok(a.words.includes(word),word)
  }
  assert.ok(print({lang:'zh-TW'}).words.includes('掃碼，接下一支'))
  const english = print({lang:'en',angle:315})
  assert.ok(english.words.includes('TIP ANGLE') && english.words.includes('Scan to make yours'))
  for (const sheet of [a,english]) {
    assert.ok(!sheet.words.some(s=>/\d|SOFT SERVE|mL|mm/.test(s)))
  }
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
