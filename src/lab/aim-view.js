import { BufferGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial } from 'three'
import { milkLook } from './live-milk.js'
import { enableModelShadow } from './model-shadow.js'
import { applyGoldenWafer } from './wafer.js'
import './petal.css'

function decode(data,Type=Float32Array) {
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  return new BufferAttribute(new Type(bytes.buffer),Type===Float32Array?3:1)
}

export async function showAim(cup,controls,draw,{renderer,lights,cone,shadow}) {
  const canvas=controls.domElement
  document.body.classList.add('petals')
  canvas.insertAdjacentHTML('beforebegin',`
    <header class="petal-head"><a href="./">‹ 返回</a><strong>同一次顺时针画圈</strong><button>重置视角</button></header>`)
  canvas.insertAdjacentHTML('afterend',`
    <section class="petal-panel"><p aria-live="polite">正在打开四支成品…</p>
      <div class="petal-modes" hidden></div>
      <small>固定 12 mL/s · 单指旋转 · 双指缩放</small>
    </section>`)
  document.querySelector('.petal-head a').onclick=e=>{
    e.preventDefault()
    history.replaceState(null,'','./')
    location.reload()
  }
  shadow.visible=false
  applyGoldenWafer(cone)
  enableModelShadow(renderer,lights,cone)(5)
  controls.minDistance=3
  controls.enableDamping=false
  function reset() {
    controls.target.set(0,1.6,0)
    controls.object.position.set(0,2.65,12)
    controls.update()
    draw()
  }
  document.querySelector('.petal-head button').onclick=reset
  reset()
  const note=document.querySelector('.petal-panel p')
  const samples=await fetch('./assets/aim-sample.js').then(r=>r.json()).catch(()=>null)
  if (!samples) {
    note.textContent='本地样品已清除，请返回首页'
    return
  }
  const look=milkLook(true,()=> 'D')
  const material=new MeshStandardMaterial({color:look.color,roughness:look.roughness,side:DoubleSide})
  material.onBeforeCompile=look.finishShader
  material.customProgramCacheKey=look.finishKey
  const meshes=samples.map(s=>{
    if (!s) return null
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',decode(s.position))
    geometry.setAttribute('normal',decode(s.normal))
    geometry.setIndex(decode(s.index,Uint32Array))
    const mesh=new Mesh(geometry,material)
    mesh.position.fromArray(s.offset)
    mesh.scale.setScalar(s.scale)
    mesh.castShadow=mesh.receiveShadow=true
    cup.add(mesh)
    return mesh
  })
  const modes=document.querySelector('.petal-modes')
  modes.hidden=false
  const notes=['大小圈 · 原手感','大小圈 · 前后响应放大 25%','纯旋转 · 首次按下时的方向为中心','仅离线 · 事后用平均方向作中心']
  function select(i) {
    meshes.forEach((mesh,j)=>{
      if (mesh) mesh.visible=i===j
      modes.children[j].setAttribute('aria-pressed',String(i===j))
    })
    note.textContent=notes[i]+(meshes[i]?'':' · 未接住')
    draw()
  }
  for (const [i,label] of ['A 大小圈','B 前后','C 旋转','D 平均'].entries()) {
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>select(i)
    modes.append(button)
  }
  select(0)
}
