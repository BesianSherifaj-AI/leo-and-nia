// A second proof, using the actual world materials and LOD instead of the software preview.
import * as T from '../../web/vendor/three.module.min.js'
import {modelObject} from '../../web/modellerView.js'
import {runModel} from '../../web/modellerRun.js'
import {trials} from './model-trials.js'
export async function studio(canvas,results,params){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(innerWidth,innerHeight)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.VSMShadowMap
  renderer.setClearColor(0xffffff);renderer.clear()
  const stage=document.createElement('canvas');stage.width=1024;stage.height=512
  const g=stage.getContext('2d')
  g.fillStyle='#594f42';g.fillRect(0,0,1024,512)
  g.fillStyle='#a69f96';g.fillRect(0,282,1024,230)
  for(const [x,y,w,h] of [[20,80,220,127],[490,68,116,190],[734,88,122,96],[869,88,64,96]]){
    g.fillStyle='white';g.fillRect(x,y,w,h)
  }
  const env=new T.CanvasTexture(stage);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace
  const pmrem=new T.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(env)
  const names=params.has('art')?[params.get('art')]:Object.keys(trials)
  const w=innerWidth/(names.length===1?1:3),h=innerHeight/(names.length===1?1:2)
  renderer.setScissorTest(true)
  for(const [i,key] of names.entries()){
    const model=await runModel({source:trials[key]}),scene=new T.Scene()
    scene.background=new T.Color('#ded4c7');scene.environment=environment.texture;scene.environmentIntensity=1.1
    scene.fog=new T.Fog(scene.background,3.6,6)
    const {object}=modelObject(scene,model,1,'proof')
    const box=new T.Box3().setFromObject(object),target=box.getCenter(new T.Vector3())
    const az=({fox:-48,chair:-36,pot:-19,bridge:-39,gear:-42}[key]||17)*Math.PI/180,el=(key==='lamp'?-4:key==='bridge'?6:12)*Math.PI/180
    const camera=new T.PerspectiveCamera(22,w/h,.05,25)
    camera.position.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(key==='bridge'?2.62:key==='chair'?3.25:3.08).add(target)
    camera.lookAt(target);camera.updateMatrixWorld()
    const floor=new T.Mesh(new T.PlaneGeometry(40,40),new T.MeshStandardMaterial({color:'#b9ab9d',roughness:.85}))
    floor.rotateX(-Math.PI/2);floor.receiveShadow=true;scene.add(floor)
    const sun=new T.DirectionalLight(0xffedd9,1.95)
    sun.position.set(-1.8,5.4,2.2);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.002
    Object.assign(sun.shadow.camera,{left:-1.2,right:1.2,bottom:-1.2,top:1.2,near:.5,far:10})
    sun.shadow.radius=14;sun.shadow.blurSamples=12;scene.add(sun,new T.HemisphereLight(0xf4f5ff,0xf5d3aa,.86))
    const rim=new T.DirectionalLight(0xfff5df,1.1)
    rim.position.set(3,2,-3);scene.add(rim)
    if(key==='lamp'){
      const lamp=new T.PointLight(0xffaf54,.64,1.4)
      lamp.position.set(0,.58,0);scene.add(lamp)
    }
    const x=i%3*w,y=innerHeight-h*(Math.floor(i/3)+1)
    renderer.setViewport(x,y,w,h);renderer.setScissor(x+4,y+4,w-8,h-8)
    renderer.render(scene,camera)
    results.push([key,model.triangles,renderer.info.render.calls])
    scene.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}})
    sun.shadow.dispose()
  }
  environment.dispose();pmrem.dispose();env.dispose()
}
