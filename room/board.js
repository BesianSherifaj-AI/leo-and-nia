import * as THREE from 'three';

// The board faces into the room along -X. Coordinates on its surface are (world Z, world Y).
const V=THREE.Vector3;
const X=6.27,W=2.38,H=1.19,Y=1.444, scale=1536/W;
const point=(u,v,d=0)=>new V(X-d,v,u);
const paint=(color,roughness=.58)=>new THREE.MeshStandardMaterial({color,roughness});
function mesh(parent,g,m,x,y,z) {
  const part=new THREE.Mesh(g,m);
  part.position.set(x,y,z);
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}
const box=(p,m,x,y,z,w,h,d)=>mesh(p,new THREE.BoxGeometry(w,h,d),m,x,y,z);
const tube=(p,m,y,r,h,r2=r)=>mesh(p,new THREE.CylinderGeometry(r,r2,h,32),m,0,y,0);

export function makeBoard(scene){
  const frame=new THREE.Group();
  scene.add(frame);
  frame.position.x=X;
  frame.rotation.y=-Math.PI/2;
  const silver=paint(0xa9bac1,.33), trim=paint(0x33454b),wood=paint(0xc78954);
  const white=paint(0xf1f0e6), ink=paint(0x1240c7), amber=paint(0xffa521),rubber=paint(0x25394b);
  // Stand-offs meet the curved egg wall behind the flat writing surface.
  for(const side of [-1,1]){
    box(frame,trim,side*.95,Y,-.245,.095,.89,.4);
    box(frame,silver,side*(W/2+.023),Y,-.02,.052,H+.074,.082);
    box(frame,silver,0,Y+side*(H/2+.022),-.02,W+.095,.05,.082);
    for(const t of [-1,1]){
      box(frame,trim,side*(W/2+.019),Y+t*(H/2+.019),-.02,.06,.06,.09);
      const screw=mesh(frame,new THREE.CylinderGeometry(.01,.01,.006,18),silver,side*(W/2+.02),Y+t*(H/2+.02),.026);
      screw.rotation.x=Math.PI/2;
    }
  }
  box(frame,trim,0,Y,-.033,W+.016,H+.016,.06);
  box(frame,wood,0,.823,.115,2.22,.036,.248);
  box(frame,trim,0,.801,.106,2.16,.012,.213);

  const paper=document.createElement('canvas');
  paper.width=1536; paper.height=768;
  const ctx=paper.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#f9fcfc';
  ctx.fillRect(0,0,paper.width,paper.height);
  ctx.strokeStyle='#1545bf';ctx.lineWidth=scale*.011;
  ctx.lineJoin=ctx.lineCap='round';
  const texture=new THREE.CanvasTexture(paper);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const face=mesh(frame,new THREE.PlaneGeometry(W,H),new THREE.MeshBasicMaterial({map:texture}),0,Y,0);
  face.castShadow=false;
  const board={key:'board',name:'whiteboard',group:frame,pos:point(0,Y),y:Y,radius:.1,fixture:true,size:new V(.08,H,W)};
  function makeTool(key,u,mat){
    const pen=key==='pen', group=new THREE.Group();
    const home=point(u,.971,.169), tip=pen?.147:.139;
    group.position.copy(home);
    group.rotation.y=Math.PI/2;
    // Same cylindrical grip on both tools. The nib and felt pad have different contact footprints.
    tube(group,mat,-.007,.025,.192);
    tube(group,white,.061,.0255,.041);
    tube(group,rubber,-.094,.026,.019);
    if(pen){
      tube(group,ink,.102,.014,.034,.025);
      tube(group,rubber,.123,.009,.012,.014);
      tube(group,ink,.138,.008,.018);
      for(const y of [-.068,-.053,-.038])tube(group,ink,y,.026,.004);
    }else{
      box(group,amber,0,.102,0,.166,.038,.14);
      box(group,rubber,0,.13,0,.158,.018,.134);
    }
    box(frame,trim,u,.854,.169,.104,.026,.08);
    for(const s of [-1,1])box(frame,silver,u+s*.034,.887,.169,.013,.055,.053);
    scene.add(group);
    return {key,name:pen?'blue pen':'orange eraser',home,group,pos:group.position,
      radius:.032,movable:true,tip,owner:null,size:new V(.05,tip+.104,.05)};
  }
  const pen=makeTool('pen',-.75,ink),eraser=makeTool('eraser',.755,amber);
  // Store physical strokes, including interruptions. The observer and saved room
  // replay precisely these marks, without needing a drawing prompt or a template.
  const brushes=new Map();
  let wall=null, version=0, rows=[], dirty=false, marks='blank';
  let wallParts=null;
  function configureWall(inner,lower,roof){
    wallParts={inner,lower,roof};
  }
  function wallCanvas(){
    if(wall)return wall;
    const surface=document.createElement('canvas');
    surface.width=4096;surface.height=1024;
    const brush=surface.getContext('2d');
    brush.fillStyle='white';brush.fillRect(0,0,surface.width,surface.height);
    const map=new THREE.CanvasTexture(surface);
    map.colorSpace=THREE.SRGBColorSpace;
    map.minFilter=THREE.LinearFilter;
    map.generateMipmaps=false;
    map.wrapS=THREE.RepeatWrapping;
    const {inner,lower,roof}=wallParts||{};
    if(inner){
      // Under the opening the angular seam falls in empty space. Above it the
      // duplicate last vertex must be u=1 to prevent a long stripe at the seam.
      for(const group of [lower,roof]) for(const face of group?.children||[]){
        if(face.material!==inner)continue;
        const p=face.geometry.attributes.position,uv=[];
        for(let i=0;i<p.count;i++){
          let u=Math.atan2(p.getX(i),p.getZ(i))/(2*Math.PI);
          if(u<0)u++;
          uv.push(u,p.getY(i)/10.62);
        }
        face.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      }
      inner.map=map;
      inner.needsUpdate=true;
    }
    return (wall={brush,map});
  }
  const opNames={pen:1,eraser:2,spray:3};
  function paintLine(row){
    const [surface,mode,x0,y0,x1,y1,r]=row;
    const brush=surface?wallCanvas().brush:ctx;
    brush.save();
    brush.lineCap='round';
    brush.lineWidth=2*r;
    let color=mode===2?(surface?'#ffffff':'#f9fcfc'):mode===3?'#07926a':'#1545bf';
    if(mode===3){
      const mist=brush.createRadialGradient(x1,y1,0,x1,y1,r);
      mist.addColorStop(0,'rgba(0,150,104,.8)');
      mist.addColorStop(.68,'rgba(0,150,104,.49)');
      mist.addColorStop(1,'rgba(0,150,104,0)');
      color=mist;
    }
    brush.strokeStyle=brush.fillStyle=color;
    brush.beginPath();
    if(mode===3 || (x0===x1 && y0===y1)){
      brush.arc(x1,y1,r,0,2*Math.PI);
      brush.fill();
    }else{
      brush.moveTo(x0,y0);brush.lineTo(x1,y1);brush.stroke();
    }
    brush.restore();
    if(surface)wall.map.needsUpdate=true;
    else{
      texture.needsUpdate=true;
      if(mode===2)dirty=true;
      else marks=mode===3?'green paint':'blue ink';
    }
  }
  function breakStroke(tool){
    if(tool)brushes.delete(tool.key);
    else brushes.clear();
  }
  function mark(tool,surface,p,radius){
    const mode=opNames[tool.key];
    if(!mode)return;
    const id=surface==='wall'?1:0;
    const u=(Math.atan2(p.x,p.z)/(2*Math.PI)+1)%1;
    const x=Math.round(id?u*4096:(p.z+W/2)*scale);
    const y=Math.round(id?(1-p.y/10.62)*1024:(Y+H/2-p.y)*scale);
    if(!id && (x<0 || x>paper.width || y<0 || y>paper.height))return breakStroke(tool);
    const r=Math.max(1,Math.round(radius*(id?97:scale)));
    const prev=brushes.get(tool.key);
    const delta=prev && prev.id===id?Math.hypot(x-prev.x,y-prev.y):Infinity;
    if(delta<Math.max(1,r*(mode===1?.22:.16)))return;
    const link=mode!==3 && delta<(id?10:64);
    const row=[id,mode,link?prev.x:x,link?prev.y:y,x,y,r];
    paintLine(row);
    rows.push(row);
    version++;
    brushes.set(tool.key,{id,x,y});
  }
  function inspect(){
    if(!dirty)return marks;
    dirty=false;
    const pixels=ctx.getImageData(0,0,paper.width,paper.height).data;
    marks='blank';
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i]<160){marks=pixels[i+1]>pixels[i+2]?'green paint':'blue ink';break;}
    }
    return marks;
  }
  function load(rowsIn=[],revision=0){
    const samePrefix=rowsIn.length>=rows.length && rows.every((r,i)=>r.every((value,j)=>value===rowsIn[i]?.[j]));
    if(!samePrefix){
      ctx.fillStyle='#f9fcfc';ctx.fillRect(0,0,paper.width,paper.height);
      texture.needsUpdate=true;
      if(wall){
        wall.brush.fillStyle='white';wall.brush.fillRect(0,0,4096,1024);wall.map.needsUpdate=true;
      }
      rows=[];marks='blank';dirty=false;
    }
    for(let i=rows.length;i<rowsIn.length;i++){
      const row=rowsIn[i];
      if(!Array.isArray(row)||row.length!==7||!row.every(Number.isFinite)||row[6]<1)continue;
      paintLine(row);
      rows.push([...row]);
    }
    version=revision;
    breakStroke();
  }
  return {point,board,pen,eraser,configureWall,mark,inspect,breakStroke,
    bounds:{x:X,y:Y,w:W,h:H},load,
    get marks(){return marks;},get ink(){return rows;}, get inkVersion(){return version;}};
}


