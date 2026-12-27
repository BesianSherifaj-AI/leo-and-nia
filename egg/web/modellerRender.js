// Orthographic proof renderer. No GPU context on the desktop or resident's camera.
import {add,sub,mul,unit,cross,dot,shade,xyz} from './modellerMesh.js'
const clamp=x=>Math.max(0,Math.min(1,x)),rad=Math.PI/180
function basis(a,b){
  a*=rad;b*=rad
  const x=[Math.cos(a),0,-Math.sin(a)],z=[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)]
  return [x,cross(z,x),z]
}
export function camera(model,w,h,{az=32,el=19,zoom=1}={}){
  const [x,y,z]=basis(az,el),{center,size}=model.box
  const ext=v=>v.reduce((s,t,j)=>s+Math.abs(t)*size[j],0)
  const scale=.86*zoom*Math.min(w/ext(x),h/ext(y))
  const at=(i,j,d=0)=>add(center,add(add(mul(x,(i-w/2)/scale),mul(y,(h/2-j)/scale)),mul(z,d/scale)))
  return {x,y,z,center,scale,w,h,at}
}
function raster(meshes,cam,depthOnly=false){
  const {x,y,z,center,scale,w,h}=cam
  const depth=new Float32Array(w*h).fill(-1e7),norm=depthOnly?null:new Float32Array(w*h*3),ids=depthOnly?null:new Uint8Array(w*h)
  for(const [id,{positions:p,normals:n,indices:ix}] of meshes.entries()){
    const xy=new Float32Array(p.length)
    for(let j=0;j<p.length;j+=3){
      const a=p[j]-center[0],b=p[j+1]-center[1],c=p[j+2]-center[2]
      xy[j]=w/2+scale*(x[0]*a+x[1]*b+x[2]*c)
      xy[j+1]=h/2-scale*(y[0]*a+y[1]*b+y[2]*c)
      xy[j+2]=scale*(z[0]*a+z[1]*b+z[2]*c)
    }
    for(let k=0;k<ix.length;k+=3){
      const a=3*ix[k],b=3*ix[k+1],c=3*ix[k+2],ax=xy[a],ay=xy[a+1]
      const u=xy[b]-ax,v=xy[b+1]-ay,s=xy[c]-ax,t=xy[c+1]-ay,D=u*t-s*v
      if(D>=-1e-7)continue
      const left=Math.max(0,Math.ceil(ax+Math.min(0,u,s))),right=Math.min(w-1,Math.floor(ax+Math.max(0,u,s)))
      const top=Math.max(0,Math.ceil(ay+Math.min(0,v,t))),bottom=Math.min(h-1,Math.floor(ay+Math.max(0,v,t)))
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const B=((i-ax)*t-(j-ay)*s)/D,C=(u*(j-ay)-v*(i-ax))/D,A=1-B-C
        if(A< -1e-5||B< -1e-5||C< -1e-5)continue
        const d=A*xy[a+2]+B*xy[b+2]+C*xy[c+2],q=j*w+i
        if(d<=depth[q])continue
        depth[q]=d
        if(depthOnly)continue
        ids[q]=id+1
        for(let r=0;r<3;r++)norm[q*3+r]=A*n[a+r]+B*n[b+r]+C*n[c+r]
      }
    }
  }
  return {depth,norm,ids}
}
const samples=Array.from({length:24},(_,i)=>[Math.cos(i*2.4)*Math.sqrt(i/24),Math.sin(i*2.4)*Math.sqrt(i/24)])
export function renderModel(model,w,h,view={},meshes=model.parts.map(p=>shade(p))){
  const cam=camera(model,w,h,view),{depth,norm,ids}=raster(meshes,cam),{z,scale}=cam
  const warm=view.light==='warm',night=view.light==='night',light=camera(model,768,768,{az:warm?48:-46,el:night?31:56,zoom:.78})
  const map=raster(meshes,light,true).depth
  const data=new Uint8ClampedArray(w*h*4),mat=model.parts.map(({material,finish:f})=>({...f,
    wood:/oak|walnut|wood/.test(material),rgb:[1,3,5].map(i=>parseInt(f.color.slice(i,i+2),16))}))
  const glow=model.parts.find(p=>p.material==='opal light')
  const ground=model.box.lo[1],span=model.box.span,base=night?[43,51,64]:warm?[236,214,186]:[225,223,217]
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const q=j*w+i,fg=ids[q],k=4*q,d=depth[q]
    data[k+3]=255
    let px=(i-w/2)/scale,py=(h/2-j)/scale,pz=fg?d/scale:(ground-cam.center[1]-py*cam.y[1])/(z[1]||.0001)
    const a=px*cam.x[0]+py*cam.y[0]+pz*z[0],b=py*cam.y[1]+pz*z[1],c=px*cam.x[2]+py*cam.y[2]+pz*z[2]
    const X=384+light.scale*(a*light.x[0]+c*light.x[2]),Y=384-light.scale*(a*light.y[0]+b*light.y[1]+c*light.y[2])
    const Z=light.scale*(a*light.z[0]+b*light.z[1]+c*light.z[2])
    let shadow=0
    if(X>0&&Y>0&&X<768&&Y<768){
      const radius=fg?4:19
      for(const [u,v] of samples){
        const sx=Math.round(X+u*radius),sy=Math.round(Y+v*radius)
        if(sx<0||sy<0||sx>=768||sy>=768)continue
        const diff=map[sy*768+sx]-Z
        shadow+=clamp((diff-radius*.8)/8)
      }
      shadow/=samples.length
    }
    const grain=((Math.sin(q*87.1733)*43758.5453%1)+1)%1-.5
    const halo=glow?.7*Math.exp(-((px/span)**2*5+(py/span-.04)**2*12)):0
    if(!fg){
      const floor=Math.exp(-16*(a*a+c*c)/span**2)
      const f=1.015-.095*((i/w-.5)**2+(j/h-.53)**2)-.21*shadow-.20*floor
      for(let t=0;t<3;t++)data[k+t]=base[t]*f+grain*4+halo*[66,33,5][t]
      continue
    }
    const f=mat[fg-1],n=unit(xyz(norm,q)),l=clamp(dot(n,light.z)),eye=clamp(dot(n,z))
    const refl=sub(mul(n,2*eye),z),up=refl[1],gloss=1-f.rough
    const highlight=Math.pow(clamp(dot(refl,light.z)),8+gloss**3*95)
    const window=Math.exp(-((Math.abs(dot(refl,cam.x))-.62)**2*50+(up-.44)**2*16))
    let ao=0
    for(const [u,v] of samples){
      const x=Math.round(i+u*w*.038),y=Math.round(j+v*w*.038)
      if(x<0||y<0||x>=w||y>=h)continue
      const dz=depth[x+y*w]-d
      if(dz>0&&dz<w*.24){
        const dx=x-i,dy=j-y,dist=Math.sqrt(dx*dx+dy*dy+dz*dz)
        ao+=clamp((dx*dot(n,cam.x)+dy*dot(n,cam.y)+dz*dot(n,z))/dist-.07)*(1-dist/(w*.35))
      }
    }
    const occ=Math.max(.25,1-1.8*ao/samples.length-.18*Math.exp(-55*(b+cam.center[1]-ground)/span))
    const wood=f.wood?1+.032*Math.sin(590*(a+.03*b+.18*c)/span+2*Math.sin(18*b/span))+.043*Math.sin(140*(a+.06*b+.34*c)/span+4*Math.sin(7*b/span)):1
    const diffuse=(.58+.20*n[1]+.48*l*(1-shadow))*(night?.76:1)
    const satin=.018*Math.sin(650*Math.hypot(a,b)/span)+.105*Math.sin(5*a/span+7*b/span)
    const metal=.58+.26*up+.20*Math.sin(5.4*up)+.38*window+satin
    const pane=Math.exp(-((dot(refl,cam.x)-.32)**4*280+(up-.5)**4*410))
    const spec=(highlight*(1-shadow)*.7+window*.28+(f.rough<.3?pane*.18:0))*gloss+.145*(1-eye)**3
    for(let t=0;t<3;t++){
      if(model.parts[fg-1].material==='opal light'){data[k+t]=[255,235,167][t];continue}
      const tint=warm?[1.07,.98,.86][t]:night?[.89,.97,1.12][t]:1
      data[k+t]=(f.rgb[t]*wood*(diffuse*(1-f.metal)+metal*f.metal)+spec*240)*occ*tint+grain*(f.rough*13+1)+halo*[75,39,4][t]
    }
  }
  return {data,depth,ids,cam}
}
export const views=[{az:30,el:18},{az:0,el:0},{az:90,el:0},{az:0,el:90}]
export function projectModel(model){
  const n=48,cam=camera(model,n,n,views[0])
  const {ids,norm}=raster(model.parts.map(p=>shade(p)),cam)
  const rows=[],colors={},palette=new Map()
  for(let y=0;y<n;y++){
    let row=''
    for(let x=0;x<n;x++){
      const q=y*n+x,id=ids[q]-1
      if(id<0){row+='.';continue}
      const col=model.parts[id].finish.color
      const level=Math.round(clamp(dot(unit(xyz(norm,q)),[-.3,.8,.52]))*3)
      const key=col+level
      if(!palette.has(key)){
        const code=String.fromCharCode(256+palette.size)
        palette.set(key,code)
        colors[code]='#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(col.slice(i,i+2),16)*(.67+.13*level))).toString(16).padStart(2,'0')).join('')
      }
      row+=palette.get(key)
    }
    rows.push(row)
  }
  return {rows,colors}
}
