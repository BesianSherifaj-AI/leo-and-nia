import {sightFilter} from './sight.js';
import {Vector3,Raycaster} from 'three';
const V=Vector3;
// Only the actor's eye buffers supply ink evidence. Reproject blue samples
// through the same camera. Reject hits on clothing, tools, fingers or the wall.
export function retina({capture,film,kit,people,objects},a){
  const paper=kit.board.group.children.find(c=>c.geometry.type==='PlaneGeometry');
  const blockers=[...objects.map(o=>o.group),...people.filter(o=>o!==a).map(o=>o.person),
     ...a.person.children.filter(c=>c!==a.head)];
  const ray=new Raycaster(),filter=sightFilter();
  const p=new V();
  return ()=>{
    const pts=[];
    if(!a.sight.board)return pts;
    a.lastEye=capture(a);
    filter.build(blockers);
    const w=film.width,h=film.height/2;
    const data=film.getContext('2d').getImageData(0,0,w,h*2).data;
    for(let k=0;k<2;k++){
      a.eye.position.x=k?-.062:.062;
      a.eye.updateWorldMatrix(true,false);
      const candidates=[];
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=((y+h*k)*w+x)*4,b=data[i+2];
        if(b>=182&&b<=221&&data[i]<120&&data[i+1]>58&&data[i+1]<140&&b>1.53*data[i+1])candidates.push([x,y]);
      }
      const n=Math.max(1,Math.ceil(candidates.length/130));
      for(let i=0;i<candidates.length;i+=n){
        const [x,y]=candidates[i];
        ray.setFromCamera({x:2*(x+.5)/w-1,y:1-2*(y+.5)/h},a.eye);
        ray.near=.008;ray.far=14;
        const surface=ray.intersectObject(paper,false)[0];
        if(!surface)continue;
        ray.far=surface.distance+.001;
        // Depth test, including the same hand whose tool is doing the work.
        const hit=filter.first(ray);
        if(hit?.object!==paper)continue;
        p.copy(hit.point);
        if(pts.every(v=>v.distanceToSquared(p)>.00009))pts.push(p.clone());
      }
    }
    a.eye.position.x=0;a.eye.updateWorldMatrix(true,false);
    return pts;
  };
}