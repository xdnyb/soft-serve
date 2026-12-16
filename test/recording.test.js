import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecording } from '../src/recording.js'

test('motion log aligns event times, sensor axes, target, drawn position and frame gaps',()=>{
  const log=createRecording(500)
  const sample={acceleration:{x:0,y:1,z:-.23}}
  const pose={alpha:0,beta:88,gamma:-3}
  log.mark('down',520)
  log.frame(530)
  log.frame(556)
  for(const t of [560,570,660]) log.sample(t,sample,pose,'平移',{x:.2,y:.3},{x:.1,y:.2},true,1)
  log.mark('up',680)
  const text=log.exportText(700)
  assert.match(text,/20 down .*180 up/)
  assert.match(text,/60,A,平移,1,0,1,-0.23,0,88,-3,,,,0.2,0.3,0.1,0.2,1,2,26/)
  assert.equal(text.split('\n').length,6)
})
