import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector2, OrthographicCamera, Group, Vector3 } from 'three'
import { ServingModel } from '../src/physical-cream.js'
import { softFocus } from '../src/soft-focus.js'

test('only sustained stillness reduces flow and moving restores it',()=>{
  const m = new ServingModel('dwell')
  m.press()
  m.advance(1.2)
  assert.ok(Math.abs(m.volume-16.8)<1e-6)
  m.advance(4.8)
  assert.ok(m.volume<40 && m.volume>30)
  const point = new Vector2()
  for (let i=0;i<60;i++) {
    m.move(point.set(.55*Math.cos(i*.06),.55*Math.sin(i*.06)),0)
    m.advance(1/60)
  }
  assert.ok(m.settings.flow>=8.5)
  m.release()
  m.advance(.1)
  assert.equal(m.dwell,0)
})

test('local soft focus follows visible growth above the rim and fades after release',t=>{
  let painted = 0
  globalThis.document = {createElement:()=>({getContext:()=>({
    createRadialGradient:()=>({addColorStop(){}}),
    clearRect(){},drawImage(){},fillRect(){}
  })})}
  t.after(()=>{ delete globalThis.document })
  const camera = new OrthographicCamera(-2,2,4,-2)
  camera.position.z=10
  camera.updateMatrixWorld()
  const cream = {mesh:new Group(),growingEnd:new Vector3()}
  const fx = softFocus(720,1100)
  const ctx = {
    save(){},restore(){},beginPath(){},rect(){},clip(){},
    drawImage(_,x,y,size){painted++;assert.ok(size<300 && y>0 && y+size<1100)}
  }
  fx(ctx,cream,camera)
  assert.equal(painted,0)
  cream.growingEnd.y=2
  fx(ctx,cream,camera)
  assert.equal(painted,1)
  cream.growingEnd=null
  for(let i=0;i<5;i++)fx(ctx,cream,camera)
  assert.equal(painted,2)
})
