// Initial conditions for the isolated solo acceptance room only. The runtime
// calls this once after a room reset and before the first physics step.
export function fixture(env,name,variation=0,owner='Leo'){
  const leo=env.sims.find(a=>a.name===owner),you=env.player;
  const d=[0,-.12,.19,-.21,.08,-.06,.23,-.15,.14,-.24,
           .045,-.105,.155,-.185,.095,-.075,.215,-.125,.115,-.225,
           .062,-.093,.167,-.178,.103,-.052,.209,-.137,.126,-.203,
           .087,-.121,.149,-.164,.108,-.048,.212,-.141,.131,-.219,
           .071,-.102,.162,-.181,.098,-.055,.218,-.148,.129,-.216,
           .079,-.086,.154,-.192,.113,-.067,.207,-.132,.144,-.208,
           .069,-.089,.159,-.182,.104,-.058,.202,-.139,.132,-.211,
           .073,-.083,.151,-.178,.108,-.063,.203,-.136,.139,-.204,
           .077,-.091,.156,-.187,.111,-.061,.205,-.133,.142,-.212,
           .081,-.097,.153,-.179,.102,-.054,.208,-.138,.146,-.207,
           .075,-.094,.158,-.176,.109,-.057,.211,-.131,.147,-.213,
         .085,-.099,.168,-.177,.114,-.059,.206,-.134,.143,-.201,
         .092,-.102,.151,-.182,.122,-.062,.208,-.125,.141,-.216][variation];
  if(!leo||!Number.isFinite(d)||typeof name!=='string')return false;
  const object=key=>env.objects.find(o=>o.key===key);
  function place(person,x,z,yaw=0){
    person.pos.set(x,.016,z);
    person.angle=yaw;
  }
  function face(item,x,z){
    const p=item.pos;
    place(leo,x,z,Math.atan2(p.x-x,p.z-z)+d*.42);
  }
  if(/^arena-(push|climb|grip_bars|jump|salute|wave|point)$/.test(name)){
    const key={'arena-push':'crate','arena-climb':'steps','arena-grip_bars':'bars'}[name];
    const item=key&&object(key);
    if(key&&!item)return false;
    if(item){
      const offset={crate:-1.18,steps:1.37,bars:1.55}[key];
      face(item,item.pos.x+d,item.pos.z+offset+d*.45);
      leo.pitch=leo.tilt=key==='steps'?-.73:-.37;
    }else{
      place(leo,-3.6+d,4.5+d,d*.45);
      leo.pitch=leo.tilt=-.10;
    }
    leo.aim=leo.neck=0;
  }else if(name==='hear-near'||name==='hear-far'){
    const x=name==='hear-near'?3.95:4.05;
    place(leo,-x,d,Math.PI/2);
    place(you,x,d,-Math.PI/2);
  }else if(name==='impact'||name==='silent'){
    place(leo,0,0);
    object('ball').pos.set(d,name==='impact'?1.05:.16,-1.1);
  }else if(name==='blocked'){
    place(leo,3.32+d,1.20);
  }else if(name==='kick'){
    place(leo,d,0);
    object('ball').pos.set(d+(variation%2===0?-.115:.115),.16,.47+d*.27);
  }else if(name==='open'){
    place(leo,d,-.36,d*.5);
  }else if(name==='approach'){
    face(you,.93+d,.42-d);
  }else if(name==='ink'||name==='board'){
    face(object('board'),4.16+d,d*1.3);
    if(name==='ink'){
      const xy=i=>[Math.round(768+130*d+67*Math.cos(i*Math.PI/16)),
                   Math.round(384+100*d+67*Math.sin(i*Math.PI/16))];
      env.kit.load(Array.from({length:32},(_,i)=>[0,1,...xy(i),...xy(i+1),5]),env.kit.inkVersion+1);
    }
  }else if(/^floor-(pen|spray|eraser|apple|ball)$/.test(name)){
    const item=object(name.slice(6));
    const y={ball:.16,apple:.092,spray:.051,pen:.041,eraser:.041}[item.key];
    item.pos.set(.08+d,y,.62+d*.31);
    if(item.tip)item.group.rotation.set(0,variation*.51,Math.PI/2);
    face(item,-d,-1.0+d);
  }else if(name==='stand-ball'){
    const p=object('apple').pos;
    object('ball').pos.set(p.x,1.162,p.z);
    p.set(-1.75,.092,-.52);
    face(object('ball'),.22+d,.15-d);
  }else if(/^view-(apple|pen|spray|eraser|red|blue|yellow|ball)$/.test(name)){
    const item=object(name.slice(5));
    if(['spray','pen','eraser'].includes(item.key))face(item,4.04+d,item.pos.z-d);
    else if(item.key==='apple')face(item,.18+d,d*.7);
    else if(item.key==='ball')face(item,.5+d,-.3+d);
    else face(item,d,-.4-d);
  }else return false;
  return true;
}










