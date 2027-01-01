// Small, fixed-pitch outlines for the receipt's numeric columns. Each cell
// is 60.2 × 100, with the baseline at 74. The counters in 0 leave a slash.
export const receiptSans = '"PingFang SC",system-ui,sans-serif'
const glyphs = {
  0:'M30 -1C46 -1 54 12 54 37S46 75 30 75S6 62 6 37S14 -1 30 -1ZM17 49L39 12Q36 7 30 7Q16 7 16 37Q16 44 17 49ZM21 62Q24 67 30 67Q44 67 44 37Q44 30 43 25Z',
  1:'M12 74V66H27V11L11 19V9L28 1H37V66H52V74Z',
  2:'M8 74V65L33 38Q43 27 43 20Q43 8 30 8Q19 8 9 15V5Q20 -1 31 -1Q53 -1 53 19Q53 30 41 43L20 65H53V74Z',
  3:'M9 4Q18 -1 29 -1Q51 -1 51 18Q51 31 38 35Q54 38 54 53Q54 75 28 75Q16 75 7 70V60Q18 67 28 67Q44 67 44 53Q44 40 26 40H20V32H26Q41 32 41 19Q41 7 28 7Q19 7 9 13Z',
  4:'M34 1H46V49H56V57H46V74H36V57H4V47ZM36 12L12 49H36Z',
  5:'M10 1H51V10H19V29Q24 27 30 27Q54 27 54 50Q54 75 29 75Q17 75 7 70V60Q19 67 28 67Q44 67 44 51Q44 35 29 35Q18 35 10 41Z',
  6:'M51 3V12Q45 7 36 7Q17 7 16 36Q21 26 34 26Q54 26 54 50Q54 75 31 75Q6 75 6 40Q6 -1 36 -1Q45 -1 51 3ZM31 34Q17 34 17 50Q17 67 31 67Q44 67 44 50Q44 34 31 34Z',
  7:'M7 1H53V9L26 74H15L43 10H7Z',
  8:'M30 -1Q52 -1 52 18Q52 30 40 35Q54 40 54 54Q54 75 30 75T6 54Q6 40 20 35Q8 30 8 18Q8 -1 30 -1ZM30 7Q18 7 18 19T30 31T42 19T30 7ZM30 39Q16 39 16 53T30 67T44 53T30 39Z',
  9:'M9 71V62Q16 67 24 67Q43 67 44 38Q39 48 26 48Q6 48 6 24Q6 -1 29 -1Q54 -1 54 34Q54 75 24 75Q15 75 9 71ZM29 40Q43 40 43 24Q43 7 29 7Q16 7 16 24Q16 40 29 40Z',
  '.':'M24 59H36V74H24Z',
  ',':'M24 59H37V69L28 89H20L24 73Z',
  ':':'M24 19H36V34H24ZM24 59H36V74H24Z',
  '-':'M15 42H45V50H15Z',
  '—':'M0 42H60V50H0Z',
  s:'M49 21V30Q41 25 31 25Q19 25 19 32Q19 38 32 41Q51 45 51 58Q51 75 29 75Q18 75 9 71V61Q19 67 29 67Q41 67 41 59Q41 53 28 50Q9 46 9 33Q9 18 31 18Q41 18 49 21Z',
  m:'M4 19H12V24Q16 18 23 18Q30 18 33 25Q37 18 45 18Q56 18 56 33V74H47V34Q47 26 42 26Q35 26 35 39V74H26V34Q26 26 21 26Q13 26 13 39V74H4Z',
  L:'M11 1H21V65H55V74H11Z',
  c:'M51 22V32Q43 26 35 26Q17 26 17 47Q17 67 35 67Q43 67 51 61V71Q44 75 34 75Q7 75 7 47Q7 18 34 18Q44 18 51 22Z',
  o:'M30 18Q54 18 54 47Q54 75 30 75T6 47Q6 18 30 18ZM30 26Q16 26 16 47Q16 67 30 67T44 47Q44 26 30 26Z',
  n:'M8 19H17V27Q23 18 35 18Q52 18 52 39V74H43V40Q43 26 32 26Q17 26 17 43V74H8Z',
  e:'M54 49H16Q17 67 34 67Q43 67 52 62V71Q43 75 33 75Q6 75 6 47Q6 18 31 18Q54 18 54 44ZM16 41H44Q44 26 31 26Q18 26 16 41Z'
}

const paths = new Map()
const cell = 60.2

// The Chinese unit, if present, keeps its regular full-width cell. The
// dotted leaders and the drawing use the same advance, even without fonts.
export function drawReceiptValue(ctx,value,x,y,size,{bold=false,left=false}={}) {
  const chars = [...(value || '—')]
  const advance = ch => ch===' ' || glyphs[ch] ? cell : 100
  const width = chars.reduce((sum,ch)=>sum+advance(ch),0)*size/100
  ctx.save()
  ctx.translate(left ? x : x-width,y-size*.37)
  ctx.scale(size/100,size/100)
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle
  for (const ch of chars) {
    if (glyphs[ch]) {
      if (!paths.has(ch)) paths.set(ch,new Path2D(glyphs[ch]))
      const path = paths.get(ch)
      ctx.fill(path,'evenodd')
      if (bold) ctx.stroke(path)
    } else if (ch!==' ') {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '500 100px '+receiptSans
      ctx.fillText(ch,50,37)
    }
    ctx.translate(advance(ch),0)
  }
  ctx.restore()
  return width
}
