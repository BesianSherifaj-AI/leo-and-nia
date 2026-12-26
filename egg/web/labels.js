// Written words in the world: signs and displays show the text that stands on them.
import * as T from './vendor/three.module.min.js'
import {B} from './grid.js'
import {lines} from './furniture.js'

const PI=Math.PI,turns=[0,-PI/2,PI,PI/2]
export function createLabels(parent,{keep}){
  const all=new Map(),plane=keep(new T.PlaneGeometry(1,1))
  let mark=''
  const drop=k=>{const o=all.get(k);o.root.removeFromParent();o.map.dispose();o.mat.dispose();all.delete(k)}
  function make(k,cell,text){
    const image=document.createElement('canvas');image.width=384;image.height=cell[0]==='sign'?238:314
    const c=image.getContext('2d'),sign=cell[0]==='sign';c.textAlign='center';c.textBaseline='middle'
    let size=text.length<8?112:text.length<24?66:text.length<60?46:34,rows
    for(;;size-=6){c.font=(sign?'700 ':'600 ')+size+'px '+(sign?'"Segoe UI",sans-serif':'Consolas,monospace');rows=lines(c,text,350,8).map(r=>r.trim());if(size<24||rows.length*size*1.12<image.height-20&&rows.every(r=>c.measureText(r).width<=356))break}
    c.fillStyle=sign?'#3a2415':'#8dffcf';rows.forEach((r,i)=>c.fillText(r,192,image.height/2+(i-(rows.length-1)/2)*size*1.12))
    const map=new T.CanvasTexture(image);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
    const mat=sign?new T.MeshStandardMaterial({map,transparent:true,roughness:.8,depthWrite:false}):new T.MeshBasicMaterial({map,transparent:true,toneMapped:false,depthWrite:false}),root=new T.Group(),[x,y,z]=k.split(',').map(Number)
    root.position.set((x+.5)*B,(y+.5)*B,(z+.5)*B);// A counter shows its number on the dark panel behind its button.
    const panel=cell[0]==='counter';
    if(cell[1]===4)root.rotation.x=PI/2;else if(cell[1]===5)root.rotation.x=-PI/2;else root.rotation.y=turns[cell[1]]||0
    // Words are read from the front, a sign also from behind.
    for(const back of sign?[false,true]:[false]){const m=new T.Mesh(plane,mat);m.rotation.y=back||panel?0:PI;m.position.set(0,(sign?.14:panel?.06:0)*B,(back||panel?1:-1)*(sign?.042:panel?.522:.482)*B);m.scale.set((sign?.94:panel?.7:.86)*B,(sign?.58:panel?.57:.7)*B,1);root.add(m)}
    parent.add(root);all.set(k,{root,map,mat,id:cell[0]+cell[1]+text})
  }
  return {
    animate(s){
      const id=(s.news?.n||0)+'/'+(s.noteRev||0);if(id===mark)return
      mark=id;const cells=s.blocks||{},notes=s.notes||{},want=new Map()
      for(const [k,c] of Object.entries(cells)){if(c[0]==='sign'&&notes[k])want.set(k,notes[k]);else if(c[0]==='display'||c[0]==='counter')want.set(k,notes[k]||String(c[2]||0));if(want.size>=260)break}
      for(const k of [...all.keys()])if(!want.has(k)||all.get(k).id!==cells[k][0]+cells[k][1]+want.get(k))drop(k)
      for(const [k,text] of want)if(!all.has(k))make(k,cells[k],text)
    },
    dispose(){for(const k of [...all.keys()])drop(k)}
  }
}
