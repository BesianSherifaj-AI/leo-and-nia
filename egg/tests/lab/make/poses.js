// Four 1024 px views per pose. Only the contact sheet is reduced for review.
// These fixtures are confined to the lab. No action is installed in a resident.
import * as T from '../../../web/vendor/three.module.min.js'
import {cases,fixture,pose} from './pose-set.mjs'

const q=new URLSearchParams(location.search),page=Number(q.get('page')||0)
const report={page,views:0,contact:{palm:0,sole:0},poses:[],peaks:{},crossings:[],issues:[]}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.04,18)
const gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
gl.setSize(1024,1024)
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
canvas.width=innerWidth
canvas.height=innerHeight
const sheet=q.has('sheet'),single=q.has('single'),columns=sheet?6:single?1:4
const width=canvas.width/columns,height=canvas.height/columns
const key=new T.DirectionalLight(0xfff4e1,2.15),rim=new T.DirectionalLight(0xf2f6ff,1.05)
key.position.set(-4,7,-4)
rim.position.set(5,4,5)
scene.background=new T.Color(0xe1dbd1)
scene.add(key,rim,new T.HemisphereLight(0xf6fbff,0xf3e9e0,1.92))
if(single){
  gl.shadowMap.enabled=true
  gl.shadowMap.type=T.PCFSoftShadowMap
  key.castShadow=true
  Object.assign(key.shadow.camera,{left:-2.4,right:2.4,top:2.4,bottom:-2.4,near:.2,far:15})
  key.shadow.mapSize.set(1536,1536)
  key.shadow.normalBias=.006
  const plane=new T.Mesh(new T.PlaneGeometry(24,24),new T.ShadowMaterial({opacity:.21}))
  plane.rotation.x=-Math.PI/2
  plane.receiveShadow=true
  scene.add(plane)
}
if(q.has('joined'))T.DefaultLoadingManager.setURLModifier(url=>
  url.includes('/models/head-')&&url.includes('.glb')?new URL('./joined-'+url.split('/models/head-')[1].split('?')[0],import.meta.url).href:url)
const pair=await fixture(scene,q.get('outfit')||'casual',sheet?{createHair:null}:undefined)
async function test(){
  for(let i=0;i<(sheet?36:columns);i++){
    const row=sheet?Math.floor(i/6):i
    const id=sheet?i:single?Number(q.get('single')):4*page+row
    const entry=cases[id],label=entry[0],low=entry[2]==='sit'||entry[2]==='sitdown'||entry[2]==='crouch'
    const shifts=pair.map((who,i)=>pose(who,entry,i,report,q.has('cloth')))
    report.poses.push(label)
    for(let side=sheet?i%6:0;side<(sheet?i%6+1:columns);side++){
      const angle=sheet?(i%2?.39:-.26):single?Number(q.get("angle")||0)*Math.PI/180:side*Math.PI/2,dx=Math.sin(angle),dz=Math.cos(angle)
      const wide=id<4||(id>=12&&id<24)||label==='High step'
      const lying=entry[2]==='lie'
      const lateral=lying&&Math.abs(dx)>.68
      const distance=lateral?8.45:lying?2.56:wide?4.96:entry[2]==='sit'?4.46:low?3.65:4.24
      for(const shift of shifts)shift(.49*dz,(lateral?1.09:.49)*dx)
      camera.position.set(dx*distance,lying?4.31:low?1.19:1.21,-dz*distance)
      camera.lookAt(0,lying?.16:low?.75:wide?1.087:.94,0)
      gl.render(scene,camera)
      ctx.drawImage(gl.domElement,side*width,row*height,width,height)
      ctx.font='bold '+Math.max(12,Math.round(width/30))+'px sans-serif'
      ctx.fillStyle='#373537'
      ctx.fillText(single||sheet?label:label+' / '+['front','right','back','left'][side],side*width+9,row*height+21)
      report.views++
    }
    await new Promise(requestAnimationFrame)
  }
  report.error=gl.getContext().getError()
}
try{await test()}catch(e){report.issues.push(String(e.stack).slice(0,420))}
window.lab={info:()=>report,step(){}}
document.title='ready'
