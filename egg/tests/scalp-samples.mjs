// Orthographic bind-space sampling of the loaded, opaque skin and hair.
export const angles=[0,45,90,135,180,225,270,315,360]
export const regions={
  'detailed leo':{top:[-44,-89,44,35],rear:[-46,1665,46,1793],sideFloor:1763,fine:{0:[-87,1700,-45,1760],90:[-55,1700,12,1760],135:[-30,1620,15,1683],225:[-29,1600,15,1668],270:[-12,1700,55,1760],315:[-62,1700,-17,1760]}},
  'standard leo':{top:[-44,-38,44,74],rear:[-46,1674,46,1814],sideFloor:1789,fine:{0:[-63,1756,63,1790],135:[-125,1650,-74,1730],225:[74,1650,125,1730],315:[32,1754,73,1794]}},
  'detailed nia':{top:[-42,-74,42,30],rear:[-52,1627,52,1671],sideFloor:1629,fine:{0:[-49,1618,49,1665],45:[-56,1615,-15,1656],135:[-14,1490,33,1560],225:[-33,1490,14,1560],360:[-7,45,34,86]}},
  'standard nia':{top:[-42,-37,42,79],rear:[-48,1620,48,1680],sideFloor:1645,fine:{0:[-47,1604,47,1650],45:[-116,1611,-75,1652],135:[-122,1510,-69,1590],225:[69,1510,122,1590]}}
}

export function scalpMeshes(model,who){
  const skin=[],hair=[]
  model.traverse(m=>{
    if(!m.isMesh)return
    if(m.material.name==='Face and hands'||m.name==='Near_Head')skin.push(m)
    if(m.material.name==='Hair'||m.name.startsWith(who+'_hair'))hair.push(m)
  })
  return {skin,hair}
}

export function project({skin,hair},who,angle,elevation=0){
  const rad=angle*Math.PI/180,cs=Math.cos(rad),sn=Math.sin(rad),top=angle===360
  const tilt=elevation*Math.PI/180,up=Math.cos(tilt),near=Math.sin(tilt)
  return [...skin,...hair].map((m,i)=>{
    const {index,attributes:{position:p}}=m.geometry,xyz=new Float32Array(p.count*3)
    for(let j=0;j<p.count;j++){
      const x=p.getX(j)*1000,y=p.getY(j)*1000,z=p.getZ(j)*1000,k=j*3
      const depth=sn*x+cs*z
      xyz[k]=cs*x-sn*z;xyz[k+1]=top?z:up*y-near*depth;xyz[k+2]=top?y:near*y+up*depth
    }
    // The V4 Hair material also contains brows, lashes, glints and stubble.
    const ids=m.material.name==='Hair'?index.array.filter(j=>who==='Leo'?j<52650||j>=64695:j>=7005):index.array
    return {xyz,ids,skin:i<skin.length}
  })
}

export function raster(parts,rect,step,mask){
  const [left,bottom,right,top]=rect,w=Math.round((right-left)/step)+1,h=Math.round((top-bottom)/step)+1,size=w*h
  const skinDepth=new Float32Array(size).fill(-Infinity),hairDepth=new Float32Array(size).fill(-Infinity),cover=new Float32Array(size)
  for(const {xyz,ids,skin} of parts){
    const depth=skin?skinDepth:hairDepth
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3
      const x=xyz[a],y=xyz[a+1],bx=xyz[b],by=xyz[b+1],cx=xyz[c],cy=xyz[c+1]
      const lo=Math.max(0,Math.ceil((Math.min(x,bx,cx)-left)/step)),hi=Math.min(w-1,Math.floor((Math.max(x,bx,cx)-left)/step))
      const low=Math.max(0,Math.ceil((Math.min(y,by,cy)-bottom)/step)),high=Math.min(h-1,Math.floor((Math.max(y,by,cy)-bottom)/step))
      if(lo>hi||low>high)continue
      const dx=bx-x,dy=by-y,ex=cx-x,ey=cy-y,area=dx*ey-dy*ex
      if(!area)continue
      for(let j=low;j<=high;j++)for(let l=lo;l<=hi;l++){
        const X=left+l*step-x,Y=bottom+j*step-y,s=(X*ey-Y*ex)/area,t=(dx*Y-dy*X)/area
        if(s<0||t<0||s+t>1)continue
        const z=xyz[a+2]+s*(xyz[b+2]-xyz[a+2])+t*(xyz[c+2]-xyz[a+2]),k=j*w+l
        if(z<=depth[k])continue
        depth[k]=z
        if(skin)cover[k]=(1-s-t)*mask[a/3]+s*mask[b/3]+t*mask[c/3]
      }
    }
  }
  return {skinDepth,hairDepth,cover,w,h,left,bottom,step}
}

export const exposed=({skinDepth,hairDepth},i)=>Number.isFinite(skinDepth[i])&&hairDepth[i]<=skinDepth[i]

// Exact squared Euclidean distance to the nearest visible hair sample, or a
// supplied set of samples. The row sweep feeds the parabola envelope in each column.
export function distanceToHair({skinDepth,hairDepth,w,h},visible=i=>hairDepth[i]>skinDepth[i]){
  const dist=new Float32Array(w*h),row=new Float64Array(h),sites=new Int32Array(h),edge=new Float64Array(h+1),missing=(w+h)**2
  for(let y=0;y<h;y++){
    const start=y*w;let last=-w-h
    for(let x=0;x<w;x++){
      const i=start+x
      if(visible(i))last=x
      dist[i]=(x-last)**2
    }
    last=w+w+h
    for(let x=w-1;x>=0;x--){
      const i=start+x
      if(visible(i))last=x
      dist[i]=Math.min(dist[i],(x-last)**2,missing)
    }
  }
  for(let x=0;x<w;x++){
    let k=0;sites[0]=0;edge[0]=-Infinity;edge[1]=Infinity
    for(let y=0;y<h;y++)row[y]=dist[y*w+x]
    for(let y=1;y<h;y++){
      let cut
      do{
        const p=sites[k]
        cut=(row[y]+y*y-row[p]-p*p)/(2*(y-p))
        if(cut>edge[k])break
        k--
      }while(k>=0)
      sites[++k]=y;edge[k]=cut;edge[k+1]=Infinity
    }
    k=0
    for(let y=0;y<h;y++){
      while(edge[k+1]<y)k++
      dist[y*w+x]=(y-sites[k])**2+row[sites[k]]
    }
  }
  return dist
}

// A component never gets closer than 1 mm to a strand. Only components
// reaching 12 mm clearance count as exterior, excluding gaps within a lock.
export function exterior({w,h,step},dist){
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),near=(1/step)**2,broad=(12/step)**2
  for(let i=0;i<seen.length;i++){
    if(seen[i]||dist[i]<=near)continue
    let n=1,bare=false;queue[0]=i;seen[i]=1
    for(let j=0;j<n;j++){
      const k=queue[j],x=k%w
      if(dist[k]>=broad)bare=true
      if(x&&!seen[k-1]&&dist[k-1]>near){seen[k-1]=1;queue[n++]=k-1}
      if(x<w-1&&!seen[k+1]&&dist[k+1]>near){seen[k+1]=1;queue[n++]=k+1}
      if(k>=w&&!seen[k-w]&&dist[k-w]>near){seen[k-w]=1;queue[n++]=k-w}
      if(k+w<seen.length&&!seen[k+w]&&dist[k+w]>near){seen[k+w]=1;queue[n++]=k+w}
    }
    if(bare)for(let j=0;j<n;j++)seen[queue[j]]=2
  }
  return seen
}

export function inExterior(grid,i,wide,outer){
  const x=Math.round((grid.left+i%grid.w*grid.step-wide.left)/wide.step)
  const y=Math.round((grid.bottom+Math.floor(i/grid.w)*grid.step-wide.bottom)/wide.step)
  return outer[y*wide.w+x]===2
}
