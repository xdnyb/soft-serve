export function setupResult(canvas) {
  const {body} = document
  const header = document.querySelector('#result-header')
  const actions = document.querySelector('#result-actions')
  const hint = document.querySelector('#inspect-hint')
  const fit = document.querySelector('#fit-result')
  let tap
  function inspect() {
    if (header.hidden) return
    hint.hidden = true
    fit.hidden = false
  }

  // OrbitControls also receives these events. A pinch or drag must never
  // count as a tap, even if the last finger ends where it started.
  canvas.addEventListener('pointerdown',e=>{
    if (header.hidden) return
    if (!e.isPrimary) inspect()
    tap = e.isPrimary && e.button===0 ? e : undefined
  })
  canvas.addEventListener('pointermove',e=>{
    if (tap && Math.hypot(tap.clientX-e.clientX,tap.clientY-e.clientY)>6) {
      tap = undefined
      inspect()
    }
  })
  canvas.addEventListener('pointercancel',()=>{ tap = undefined })
  canvas.addEventListener('pointerup',e=>{
    if (tap && tap.pointerId===e.pointerId && !header.hidden) {
      body.toggleAttribute('data-clean')
      hint.hidden = true
    }
    tap = undefined
  })
  canvas.addEventListener('wheel',inspect,{passive:true})
  window.addEventListener('keydown',e=>{
    if (e.key==='Escape') delete body.dataset.clean
  })

  return {
    show() {
      fit.hidden = true
      actions.hidden = header.hidden = hint.hidden = false
    },
    fitted() { fit.hidden = true },
    clear() {
      tap = undefined
      actions.hidden = header.hidden = hint.hidden = true
      delete body.dataset.clean
    }
  }
}
