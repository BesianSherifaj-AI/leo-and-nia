// Offline, synchronous readback for a visual comparison. No query timings
// include these samples. The four columns are adjacent, unscaled pixel crops.
import {Vector3} from '../../web/vendor/three.module.min.js'
import {views} from './room-review.mjs'

export async function glide(room,s,name,voices){
  const {gl,post}=room.picture,canvas=gl.domElement,W=canvas.width,H=canvas.height
  const [p,t,fov,kind]=views[name],pos=new Vector3(...p),target=new Vector3(...t)
  const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d',{willReadFrequently:true})
  const w=Math.floor(W/4),h=Math.floor(H/4)
  sheet.width=W;sheet.height=H
  const features=name==='window'?[[.22,.305],[.79,.375],[.548,.24],[.217,.55]]:
    [[.112,.43],[.88,.42],[.76,.715],[.39,.86]]
  const samples=[]
  for(let j=0;j<4;j++){
    // Both settings see identical camera displacement and no simulated time.
    const i=j%2
    post.setResolve(j>=2)
    target.x=t[0]+i*.00055*pos.distanceTo(target)
    room.setShot({pos,target,fov,kind})
    if(name==='window'){
      voices.Leo={shapes:{viseme_aa:i*.85,jawOpen:i*.7}}
      const leo=s.people.Leo
      leo.hand={x:leo.x-.13+.1*i,y:1.31+.052*i,z:leo.z+.4}
    }
    await new Promise(requestAnimationFrame)
    room.render(s,'Live',1/60)
    for(let k=0;k<4;k++){
      const [x,y]=features[k],l=Math.max(0,Math.min(W-w,Math.round(x*W-w*.5)))
      const a=Math.max(0,Math.min(H-h,Math.round(y*H-h*.5)))
      ctx.drawImage(canvas,l,a,w,h,k*w,j*h,w,h)
    }
    samples.push(ctx.getImageData(0,j*h,W,h).data)
  }
  function delta(a,b){
    const scores=[]
    for(let k=0;k<4;k++){
      let change=0
      for(let y=0;y<h;y++)for(let x=k*w;x<(k+1)*w;x++){
        const at=(y*W+x)*4
        change+=Math.abs(samples[a][at+1]-samples[b][at+1])
      }
      scores.push(+(change/(w*h)).toFixed(3))
    }
    return scores
  }
  Object.assign(sheet.style,{position:'fixed',inset:'0',zIndex:20})
  document.body.append(sheet)
  return {plain:delta(0,1),resolved:delta(2,3),error:gl.getContext().getError()}
}

export function drawProfile(room,draw){
  const {gl,light}=room.picture,world=light.scene,raw=gl.renderBufferDirect
  const totals={},frames=[]
  let nodes=0,visible=0
  world.traverse(()=>nodes++);world.traverseVisible(()=>visible++)
  gl.renderBufferDirect=function(cam,scene,g,m,o,group){
    const tag=!scene?'shadow':scene!==world?'other':o.isSkinnedMesh?'body':o.isInstancedMesh?'batch':m.type
    const a=totals[tag]??={calls:0,triangles:0}
    a.calls++;a.triangles+=Math.ceil((g.index||g.attributes.position).count*(o.isInstancedMesh?o.count:1)/3)
    return raw.call(this,cam,scene,g,m,o,group)
  }
  try{draw(1/60)}finally{gl.renderBufferDirect=raw}
  return {nodes,visible,totals}
}
