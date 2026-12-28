// Keep the light direction unchanged. Grow the orthographic coverage in
// steps so a tall serving doesn't cross the edge of the shadow map.
export function modelShadow(lights) {
  const key = lights.getObjectByProperty('isDirectionalLight',true)
  const map = key.shadow
  map.mapSize.set(1024,1024)
  map.bias = -.00008
  map.normalBias = .015
  map.radius = 1.4
  let extent
  function fit(height) {
    const radius = Math.max(4.5,Math.ceil(height+1))
    if (extent===radius) return
    extent = radius
    key.position.setLength(Math.max(10,radius+3))
    Object.assign(map.camera,{left:-radius,right:radius,bottom:-radius,top:radius,
      near:.1,far:Math.max(32,2*radius+6)})
    map.camera.updateProjectionMatrix()
  }
  fit(0)
  return {key,fit}
}

export function enableModelShadow(renderer,lights,cone) {
  const {key,fit} = modelShadow(lights)
  key.castShadow = renderer.shadowMap.enabled = true
  cone.traverse(part=>{
    if (part.isMesh) part.castShadow = part.receiveShadow = true
  })
  return fit
}
