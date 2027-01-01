// Hand-drawn SOFT SERVE lettering on a 656 × 120 grid. Round letters
// extend slightly beyond the flat cap line and baseline.
const s = 'M68 39H38V30Q38 21 34 21T30 30C30 39 33 40 48 49C67 61 71 67 71 89C71 111 61 120 36 120C11 120 1 110 1 87V75H31V91Q31 100 35.5 100T40 90C40 80 39 79 21 67C4 56 0 51 0 32C0 9 10 0 35 0C59 0 68 8 68 30Z'
const e = 'M0 3H53V27H33V47H51V70H33V93H55V118H0Z'
const letters = [
  [0, s],
  [77, 'M0 40Q0 0 36 0T72 40V80Q72 120 36 120T0 80ZM33 32Q33 22 36.5 22T40 32V89Q40 99 36.5 99T33 89Z'],
  // The F and T share a continuous top bar.
  [158, 'M0 3H121V27H103V118H71V27H32V47H51V70H32V118H0Z'],
  [307, s],
  [385, e],
  [446, 'M0 3H37C62 3 70 10 70 34Q70 55 56 58Q70 62 70 81V118H39V78Q39 66 32 66V118H0ZM32 24V48Q39 48 39 40V32Q39 24 32 24Z'],
  [518, 'M0 3H34L40.5 67L46 3H81L66 118H18Z'],
  [601, e]
]

export function drawWordmark(ctx,x,y,width,height) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(width/656,height/120)
  let previous = 0
  for (const [left,outline] of letters) {
    ctx.translate(left-previous,0)
    ctx.fill(new Path2D(outline),'evenodd')
    previous = left
  }
  ctx.restore()
}
