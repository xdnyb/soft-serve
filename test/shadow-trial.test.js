import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, Vector3 } from 'three'
import { sceneLights, studioLights } from '../src/lighting.js'
import { shadowModes, frameStats } from '../src/lab/shadow-trial.js'

test('N16.7 switches only the active key and receivers and restores either baseline',()=>{
  for (const studio of [true,false]) {
    const lights = new Group(), alternate = new Group(), cup = new Group()
    const shadow = new Mesh(), otherShadow = new Mesh(), cream = new Mesh()
    const cone = new Group(), wafer = new Mesh(), renderer = {shadowMap:{}}
    cone.add(wafer)
    cup.add(cone,cream,shadow,otherShadow)
    studioLights(studio ? lights : alternate)
    sceneLights(studio ? alternate : lights)
    const keys = [lights,alternate].map(g=>g.getObjectByProperty('isDirectionalLight',true))
    const before = keys.map(key=>key.position.clone().normalize())
    const apply = shadowModes(cup,{lights,alternate,shadow,otherShadow,renderer,studio})
    const floor = cup.children.find(o=>o.material?.isShadowMaterial)
    for (const useStudio of [true,false]) {
      for (const mode of ['A','B','C','model','A']) {
        apply(mode,useStudio)
        const live = mode!=='A'
        assert.equal(renderer.shadowMap.enabled,live)
        assert.equal(floor.visible,live && mode!=='model')
        assert.ok(floor.receiveShadow && !floor.castShadow)
        assert.deepEqual([shadow.visible,otherShadow.visible],
          [!live && useStudio===studio,!live && useStudio!==studio])
        for (const part of [cream,wafer]) {
          assert.equal(part.castShadow,live)
          assert.equal(part.receiveShadow,mode==='C' || mode==='model')
        }
        keys.forEach((key,i)=>{
          assert.equal(key.castShadow,live && (i===0)===(useStudio===studio))
          assert.ok(new Vector3().copy(key.position).normalize().distanceTo(before[i])<1e-8)
        })
      }
    }
  }
})

test('frame rate uses elapsed time and P95 reports slower intervals',()=>{
  const intervals = [...Array(18).fill(16),32,80]
  assert.deepEqual(frameStats(intervals),{fps:50,p95:32})
})
