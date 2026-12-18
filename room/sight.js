import {Box3,Vector3,Matrix4,Ray,Mesh,BackSide,DoubleSide} from 'three';

// Rigid meshes share a local triangle tree across poses and eyes. Only
// distance, object and world point are used by the two visibility tests.
const trees=new WeakMap();
function split(tris){
  const box=new Box3();
  for(const {a,b,c} of tris)box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  box.expandByScalar(1e-9);
  if(tris.length<=12)return {box,tris};
  const {x,y,z}=box.getSize(new Vector3());
  const axis=x>y&&x>z?'x':y>z?'y':'z';
  const center=t=>t.a[axis]+t.b[axis]+t.c[axis];
  tris.sort((a,b)=>center(a)-center(b));
  const mid=tris.length>>1;
  return {box,left:split(tris.slice(0,mid)),right:split(tris.slice(mid))};
}
function tree(mesh){
  const g=mesh.geometry,p=g.attributes.position,idx=g.index;
  if(!p||p.count<60||mesh.raycast!==Mesh.prototype.raycast||Array.isArray(mesh.material)
    ||g.morphAttributes.position||g.drawRange.start!==0||isFinite(g.drawRange.count))return null;
  let cache=trees.get(g);
  if(!cache||cache.p!==p||cache.idx!==idx||cache.version!==p.version||cache.iv!==idx?.version){
    const vs=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i));
    const at=i=>vs[idx?idx.getX(i):i],tris=[];
    for(let i=0,n=(idx||p).count;i+2<n;i+=3)tris.push({a:at(i),b:at(i+1),c:at(i+2)});
    cache={p,idx,version:p.version,iv:idx?.version,root:split(tris)};
    trees.set(g,cache);
  }
  return cache.root;
}
// Reuse each mesh's world-space bound across rays from both eyes. The final
// hit still comes from the original triangles, including the observer's hand.
export function sightFilter(){
  const index=[],targets=[],hits=[];
  let count=0;
  const local=new Ray(),inverse=new Matrix4(),point=new Vector3(),world=new Vector3();
  const best={object:null,distance:Infinity,point:new Vector3()};
  function trace(node,mesh,ray){
    if(!local.intersectsBox(node.box))return;
    if(!node.tris){
      trace(node.left,mesh,ray);
      trace(node.right,mesh,ray);
      return;
    }
    const side=mesh.material.side;
    for(const {a,b,c} of node.tris){
      if(!(side===BackSide?local.intersectTriangle(c,b,a,true,point):
          local.intersectTriangle(a,b,c,side!==DoubleSide,point)))continue;
      world.copy(point).applyMatrix4(mesh.matrixWorld);
      const d=ray.ray.origin.distanceTo(world);
      if(d<ray.near||d>ray.far||d>=best.distance)continue;
      best.distance=d;best.object=mesh;best.point.copy(world);
    }
  }
  function indexMesh(mesh){
    if(!mesh.isMesh || !mesh.visible || mesh.material?.transparent)return;
    const g=mesh.geometry;
    if(!g.boundingSphere)g.computeBoundingSphere();
    const {center,radius}=g.boundingSphere;
    const m=mesh.matrixWorld,v=m.elements,{x,y,z}=center;
    const t=index[count]??={};
    t.x=v[0]*x+v[4]*y+v[8]*z+v[12];
    t.y=v[1]*x+v[5]*y+v[9]*z+v[13];
    t.z=v[2]*x+v[6]*y+v[10]*z+v[14];
    t.r=radius*m.getMaxScaleOnAxis()+1e-6;
    t.mesh=mesh;
    count++;
  }
  return {
    build(roots){
      count=0;
      for(const root of roots)root.traverse(indexMesh);
    },
    first(ray){
      const {origin:o,direction:d}=ray.ray;
      targets.length=hits.length=0;
      best.distance=Infinity;
      for(let i=0;i<count;i++){
        const t=index[i],x=t.x-o.x,y=t.y-o.y,z=t.z-o.z;
        const along=x*d.x+y*d.y+z*d.z;
        if(along+t.r<ray.near||along-t.r>ray.far)continue;
        if(x*x+y*y+z*z-along*along>t.r*t.r)continue;
        const mesh=t.mesh;
        if(!mesh.layers.test(ray.layers)||along-t.r>best.distance)continue;
        const root=tree(mesh);
        if(!root){targets.push(mesh);continue;}
        local.copy(ray.ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
        trace(root,mesh,ray);
      }
      const other=ray.intersectObjects(targets,false,hits)[0];
      return other && other.distance<=best.distance ? other : best.distance<Infinity?best:undefined;
    }
  };
}