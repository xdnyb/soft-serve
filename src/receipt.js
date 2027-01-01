import { gameQR } from './game-qr.js'
import { drawReceiptValue, receiptSans as sans } from './receipt-type.js'
import { drawWordmark } from './receipt-wordmark.js'

const ink = '#171615'
const mono = 'Menlo,"SF Mono",monospace'
const labels = {
  'zh-CN': {
    item:'手作香草甜筒', direction:'收尖方向', missingTip:'未找到收尖', scan:'扫码，接下一支',
    rows:['出料时长','动作采样','接住奶油','奶油损耗','成品高度','模型三角面','合计'],
    point:'点', face:'面', total:'1 支'
  },
  'zh-TW': {
    item:'手作香草甜筒', direction:'收尖方向', missingTip:'未找到收尖', scan:'掃碼，接下一支',
    rows:['出料時長','動作取樣','接住奶油','奶油損耗','成品高度','模型三角面','合計'],
    point:'點', face:'面', total:'1 支'
  },
  en: {
    item:'Vanilla cone', direction:'TIP ANGLE', missingTip:'TIP NOT FOUND', scan:'Scan to make yours',
    rows:['Pour time','Motion samples','Cream caught','Cream lost','Height','Triangles','Total'],
    point:'', face:'', total:'1 cone'
  }
}

// All artwork uses a 1080-unit sheet. Only the product area grows with the
// serving. Leave more room below wide views for the date and time.
export function receiptLayout(aspect, requestedWidth=1200) {
  if (!Number.isFinite(aspect) || aspect<=0) throw new RangeError('Invalid photo aspect')
  const w = Math.min(614,Math.max(362,638-120*aspect),9200/aspect)
  const h = w*aspect
  const top = Math.max(405,720-.38*h)
  const base = Math.round(top+h+Math.min(62,Math.max(0,w-382)*.48))
  const ratio = (base+967)/1080
  const width = Math.floor(Math.min(requestedWidth,12000/ratio,Math.sqrt(10000000/ratio)))
  const scale = width/1080
  return {
    width, height:Math.floor(width*ratio), scale, top, base,
    photoWidth:Math.max(1,Math.round(w*scale)), photoHeight:Math.max(1,Math.round(h*scale))
  }
}

function paper(ctx,base,scale) {
  const tear = base+560, bottom = base+846
  ctx.beginPath()
  ctx.moveTo(51,40)
  for (let x=51; x+8<1029; x+=16) {
    ctx.lineTo(x+8,47)
    ctx.lineTo(Math.min(x+16,1029),40)
  }
  ctx.arc(1029,tear,28,-Math.PI/2,Math.PI/2,true)
  ctx.lineTo(1029,bottom)
  for (let x=1029; x-8>51; x-=16) {
    ctx.lineTo(x-8,bottom-7)
    ctx.lineTo(Math.max(x-16,51),bottom)
  }
  ctx.arc(51,tear,28,Math.PI/2,-Math.PI/2,true)
  ctx.closePath()
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.shadowColor = 'rgba(59,45,30,.16)'
  ctx.shadowOffsetX = 6*scale
  ctx.shadowOffsetY = 16*scale
  ctx.shadowBlur = 32*scale
  ctx.fill()
  ctx.restore()
  ctx.clip()
  const tint = ctx.createLinearGradient(51,0,1029,0)
  tint.addColorStop(0,'#e4e1dd')
  tint.addColorStop(.025,'#fcfcfa')
  tint.addColorStop(.08,'#fffffd')
  tint.addColorStop(.68,'#f6f5f3')
  tint.addColorStop(.96,'#fffefb')
  tint.addColorStop(1,'#f4f3f1')
  ctx.fillStyle = tint
  ctx.fillRect(0,0,1080,bottom)
  const fold = ctx.createLinearGradient(0,tear-8,0,tear+35)
  fold.addColorStop(0,'#ffffff00')
  fold.addColorStop(.15,'#ffffff88')
  fold.addColorStop(.2,'#51371716')
  fold.addColorStop(1,'#51371700')
  ctx.fillStyle = fold
  ctx.fillRect(0,tear-8,1080,44)
}

function rule(ctx,y,dashed=false) {
  ctx.save()
  if (dashed) ctx.setLineDash([13,10])
  ctx.strokeStyle = ink
  ctx.lineWidth = dashed ? 2.5 : 3.2
  ctx.beginPath()
  ctx.moveTo(110,y)
  ctx.lineTo(970,y)
  ctx.stroke()
  ctx.restore()
}

function text(ctx,str,x,y,size,align='left',font=sans,weight=500,color=ink) {
  ctx.font = weight+' '+size+'px '+font
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.textAlign = align
  ctx.fillText(str,x,y)
  return ctx.measureText(str).width
}

function header(ctx,copy) {
  if (copy===labels.en) {
    text(ctx,'Soft Serve',110,131,51,'left',sans,850)
  } else {
    let x = 108
    for (const token of ['冰','?','冰冰冰','!']) {
      const accent = token==='?' || token==='!'
      ctx.save()
      ctx.translate(x,accent ? 126 : 131)
      if (accent) ctx.rotate(.14)
      x += text(ctx,token,0,0,accent ? 50 : 53,'left',sans,850)
      x += token==='?' ? 8 : 1
      ctx.restore()
    }
  }
  text(ctx,copy.item,972,131,53,'right',sans,850)
  rule(ctx,198)
}

// Draw the same condensed figures on every phone, including devices with
// no heavy display font. Each outline fits in 100 × 200 (the 1 is narrower).
const figures = [
  'M0 47Q0 0 50 0T100 47V153Q100 200 50 200T0 153ZM42 44Q42 32 50 32T58 44V156Q58 168 50 168T42 156Z',
  'M0 33Q29 26 42 2H74V198H30V56H0Z',
  'M0 72V47Q0 0 50 0T100 48C100 83 76 110 42 163H98V198H2V168C31 116 58 77 58 48Q58 32 50 32T42 48V72Z',
  'M0 66V48Q0 0 50 0T100 49V60Q100 87 79 94Q100 99 100 127V151Q100 200 50 200T0 153V122H42V156Q42 168 50 168T58 155V124Q58 108 44 108H32V78H43Q58 78 58 64V44Q58 32 50 32T42 44V66Z',
  'M0 112L28 2H90V113H100V148H90V198H49V148H0ZM31 113H49V37Z',
  'M4 2H98V34H42V64Q50 53 68 53Q100 53 100 90V151Q100 200 50 200T0 154V125H42V156Q42 168 50 168T58 155V97Q58 85 50 85T42 97V107H1Z',
  'M100 59H58V45Q58 32 50 32T42 45V80Q51 68 68 68Q100 68 100 104V151Q100 200 50 200T0 151V49Q0 0 50 0T100 46ZM42 112Q42 100 50 100T58 112V155Q58 168 50 168T42 155Z',
  'M0 2H100V42L64 198H17L58 37H0Z',
  'M0 47Q0 0 50 0T100 47V63Q100 85 81 94Q100 103 100 126V153Q100 200 50 200T0 153V126Q0 103 19 94Q0 85 0 63ZM42 44Q42 32 50 32T58 44V67Q58 79 50 79T42 67ZM42 123Q42 111 50 111T58 123V156Q58 168 50 168T42 156Z'
]

function trace(ctx,points,breaks) {
  if (!points || points.length<2) return
  let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity
  for (const [x,y] of points) {
    left = Math.min(left,x)
    right = Math.max(right,x)
    top = Math.min(top,y)
    bottom = Math.max(bottom,y)
  }
  const span = Math.max(right-left,bottom-top)
  if (!(span>.01)) return
  ctx.translate(489,460)
  ctx.rotate(-.205)
  ctx.scale(1,.399)
  ctx.strokeStyle = '#fdfcf9'
  ctx.lineWidth = 23
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  const starts = new Set(breaks)
  for (let i=0; i<points.length; i++) {
    const x = (points[i][0]-(left+right)/2)*706/span
    const y = (points[i][1]-(top+bottom)/2)*706/span
    if (i===0 || starts.has(i)) ctx.moveTo(x,y)
    else ctx.lineTo(x,y)
  }
  ctx.stroke()
}

function direction(ctx,data,copy,inverted) {
  const valid = Number.isFinite(data.angle)
  // 404 is a printed message only. Keep it outside the bearing calculation.
  const angle = valid ? ((Math.round(data.angle)%360)+360)%360 : 404
  const digits = String(angle).padStart(3,'0')
  const label = valid ? copy.direction : copy.missingTip
  const sx = 748/(312-26*[...digits].filter(d=>d==='1').length)
  const sy = 461/200
  let x = 103
  const shape = new Path2D()
  for (const d of digits) {
    const width = d==='1' ? 74 : 100
    const path = new Path2D(figures[d==='9' ? 6 : d])
    const matrix = d==='9' ? [-sx,0,0,-sy,x+100*sx,689] : [sx,0,0,sy,x,228]
    shape.addPath(path,new DOMMatrix(matrix))
    x += (width+6)*sx
  }
  ctx.fillStyle = ink
  ctx.fill(shape,'evenodd')
  ctx.save()
  ctx.clip(shape,'evenodd')
  trace(ctx,data.path,data.breaks)
  ctx.restore()
  ctx.beginPath()
  ctx.arc(921,286,57,0,2*Math.PI)
  ctx.arc(921,286,25,0,2*Math.PI)
  ctx.fill('evenodd')
  // Lift the vertical label slightly above the curved bottom of the type.
  if (inverted) ctx.fillRect(882,390,78,270)
  const color = inverted ? '#fffefa' : ink
  ctx.save()
  if (copy===labels.en) {
    ctx.translate(921,525)
    ctx.rotate(-Math.PI/2)
    if (!valid) {
      ctx.font = '900 41px '+sans
      ctx.scale(Math.min(1,(inverted ? 246 : 278)/ctx.measureText(label).width),1)
    }
    text(ctx,label,0,0,41,'center',sans,900,color)
  } else {
    ctx.lineWidth = 2.3
    ctx.strokeStyle = color
    const size = valid ? 51 : inverted ? 44 : 48
    const step = valid ? (inverted ? 64 : 68) : (inverted ? 50 : 55)
    for (const [i,ch] of [...label].entries()) {
      const y = (inverted ? 525 : 540)+(i-(label.length-1)/2)*step
      text(ctx,ch,921,y,size,'center',sans,900,color)
      ctx.strokeText(ch,921,y)
    }
  }
  ctx.restore()
}

function product(ctx,photo,layout) {
  const {top,scale} = layout
  const w = layout.photoWidth/scale, h = layout.photoHeight/scale
  ctx.save()
  ctx.translate(540,top+h-4)
  ctx.scale(1,.118)
  const shadow = ctx.createRadialGradient(14,0,0,14,0,174)
  shadow.addColorStop(0,'#4c2c0530')
  shadow.addColorStop(1,'#4c2c0500')
  ctx.fillStyle = shadow
  ctx.fillRect(-170,-180,380,370)
  ctx.restore()
  ctx.save()
  ctx.shadowColor = 'rgba(76,41,9,.095)'
  ctx.shadowOffsetX = 4*scale
  ctx.shadowOffsetY = 6*scale
  ctx.shadowBlur = 12*scale
  ctx.drawImage(photo,540-w/2,top,w,h)
  ctx.restore()
}

export function receiptValues(data) {
  const copy = labels[data.lang] ?? labels['zh-CN']
  const unit = (n,suffix,decimals=0) => Number.isFinite(n)
    ? n.toLocaleString('en-US',{minimumFractionDigits:decimals,maximumFractionDigits:decimals})+(suffix ? ' '+suffix : '')
    : '—'
  return [
    unit(data.seconds,'s',2), unit(data.samples,copy.point),
    unit(data.caughtMl,'mL'), unit(data.lostMl,'mL'),
    unit(data.height,'mm'), unit(data.totalFaces,copy.face), copy.total
  ]
}

function details(ctx,y,data,copy) {
  ctx.fillStyle = ink
  drawReceiptValue(ctx,data.date,110,y-17,33,{left:true,bold:true})
  drawReceiptValue(ctx,data.time,970,y-17,33,{bold:true})
  rule(ctx,y+43)
  const values = receiptValues(data)
  rule(ctx,y+445,true)
  copy.rows.forEach((key,i)=>{
    const center = y+(i===6 ? 494 : 89+i*61)
    const start = 110+text(ctx,key,110,center,37)+24
    const end = 970-drawReceiptValue(ctx,values[i],970,center,37)-22
    for (let x=start; x<end; x+=13) ctx.fillRect(x,center+6,3.4,3.4)
  })
}

function stub(ctx,y,copy,scale) {
  rule(ctx,y,true)
  ctx.fillStyle = ink
  drawWordmark(ctx,114,y+48,590.4,108)
  text(ctx,copy.scan,112,y+214,38,'left',sans,650)
  ctx.strokeStyle = ink
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(578,y+216)
  ctx.lineTo(701,y+216)
  ctx.moveTo(680,y+195)
  ctx.lineTo(701,y+216)
  ctx.lineTo(680,y+237)
  ctx.stroke()
  // Snap modules to pixels and leave the four-module margin unpainted.
  ctx.save()
  ctx.resetTransform()
  const pitch = Math.max(1,Math.round(5.6667*scale))
  const half = pitch*gameQR.length/2
  const left = Math.round(872*scale-half), top = Math.round((y+145)*scale-half)
  gameQR.forEach((row,i)=>{
    for (let j=0; j<row.length; j++) {
      if (row[j]==='1') ctx.fillRect(left+j*pitch,top+i*pitch,pitch,pitch)
    }
  })
  ctx.restore()
}

export function drawReceipt(ctx,layout,photo,data,inverted=false) {
  const {width,height,base,scale} = layout
  const copy = labels[data.lang] ?? labels['zh-CN']
  ctx.save()
  ctx.fillStyle = '#f1f0ed'
  ctx.fillRect(0,0,width,height)
  ctx.scale(scale,scale)
  ctx.save()
  paper(ctx,base,scale)
  header(ctx,copy)
  direction(ctx,data,copy,inverted)
  product(ctx,photo,layout)
  details(ctx,base,data,copy)
  stub(ctx,base+560,copy,scale)
  ctx.restore()
  text(ctx,'xdnyb.github.io/soft-serve/',540,base+910,29,'center',mono,500,'#85837e')
  ctx.restore()
}

// The moving ticket has a fixed 9:16 composition. Cache the ink separately
// so only the small print crosses the rotating cone, never the large angle.
export function drawMovieReceipt(back,front,data,scale) {
  const copy = labels[data.lang] ?? labels['zh-CN']
  const base = 1034
  back.save()
  back.scale(scale,scale)
  paper(back,base,scale)
  header(back,copy)
  direction(back,data,copy,false)
  rule(back,base+560,true)
  back.fillStyle = ink
  drawWordmark(back,122,1637,836,153)
  text(back,'xdnyb.github.io/soft-serve/',540,1831,31,'center',mono,500,ink)
  back.translate(540,1486)
  back.scale(1,.112)
  const shadow = back.createRadialGradient(3,0,0,3,0,170)
  shadow.addColorStop(0,'#58300d38')
  shadow.addColorStop(.5,'#58300d13')
  shadow.addColorStop(1,'#58300d00')
  back.fillStyle = shadow
  back.fillRect(-172,-172,350,344)
  back.restore()
  front.save()
  front.scale(scale,scale)
  details(front,base,data,copy)
  front.restore()
}
