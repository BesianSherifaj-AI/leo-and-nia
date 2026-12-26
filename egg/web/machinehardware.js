// The workshop, physical machine and printer use these same indexed parts.
import {casting} from './machinecasting.js'

const dark=0x1b2229,boot=0x313941,teal=0x326375,black=0x101419,red=0xbe422d
const steel=0xb9bebd,edge=0x707c82,brass=0xd3a155,ivory=0xe4ddc6
const origin=[0,0,0],both=[-1,1],pi=Math.PI
function radial(count,fn){
  for(let i=0;i<count;i++){
    const a=2*pi*i/count
    fn(Math.cos(a),Math.sin(a),a)
  }
}
function screw(g,x,y,z,r=.033,aspect=1){
  g.disk(steel,1,[x,y-.008,z],r,.015,10,aspect)
  g.disk(dark,1,[x,y,z],r*.52,.004,6,aspect)
}

function wheel(g,m){
  g.turn(dark,0,origin,[[-.37,.278],[-.42,.302],[-.459,.378],[-.435,.43],[-.36,.465],
    [-.27,.48],[.27,.48],[.36,.465],[.435,.43],[.459,.378],[.42,.302],[.37,.278],[-.37,.278]],40)
  // Staggered tread lands straddle the rain channel at the crown.
  for(const s of both){
    radial(32,(_,__,a)=>{
      const b=a+s*.026
      g.box(0x2c3237,[s*.199,.4709*Math.cos(b),.4709*Math.sin(b)],[.368,.04,.073],[b,0,s*-.042])
    })
    const side=(color,profile)=>(color===steel||color===edge?m:g).turn(color,0,origin,
      s===1?profile:profile.map(([h,r])=>[-h,r]).reverse(),32)
    side(0x393e42,[[.437,.342],[.453,.348],[.453,.356],[.442,.36]])
    side(steel,[[.29,.254],[.36,.285],[.428,.295],[.451,.29],[.451,.275],[.424,.263],[.29,.254]])
    side(edge,[[.24,.057],[.36,.057],[.41,.104],[.39,.126],[.28,.095],[.24,.057]])
    radial(6,(c,d,a)=>{
      m.box(steel,[s*.35,.183*c,.183*d],[.085,.186,.054],[a,0,s*.19])
      m.disk(dark,0,[s*.411,.082*c,.082*d],.018,.019,8)
      m.disk(brass,0,[s*.429,.082*c,.082*d],.013,.022,6)
    })
    m.disk(edge,0,[s*.445,0,0],.069,.062)
    m.disk(steel,0,[s*.479,0,0],.051,.029,8)
  }
  m.turn(edge,0,origin,[[-.35,.253],[-.35,.282],[.35,.282],[.35,.253],[-.35,.253]],32)
  m.disk(boot,0,origin,.112,.648)
}
function drive(g,m,kind){
  if(kind==='wheel')return wheel(g,m)
  if(kind==='axle'){
    g.turn(steel,0,origin,[[-.5,0],[-.5,.26],[-.488,.312],[.488,.312],[.5,.26],[.5,0]])
    for(const s of both){
      g.disk(brass,0,[s*.391,0,0],.5,.082,12)
      g.disk(dark,0,[s*.334,0,0],.332,.024)
      g.disk(edge,0,[s*.449,0,0],.39,.032)
      g.disk(dark,1,[s*.391,.485,0],.074,.03,6,.21)
    }
  }else if(kind==='motor'){
    m.turn(steel,0,origin,[[-.418,0],[-.418,.431],[-.386,.459],[.153,.459],[.17,.445],[.17,0]],32)
    g.turn(boot,0,origin,[[-.477,0],[-.477,.325],[-.466,.436],[-.45,.477],[-.379,.477],[-.362,.454],[-.362,0]],32)
    g.turn(teal,0,origin,[[.12,0],[.12,.468],[.14,.49],[.263,.49],[.304,.448],[.304,0]],32)
    m.disk(edge,0,[-.482,0,0],.298,.016,24)
    m.disk(boot,0,[-.492,0,0],.114,.016)
    radial(10,(c,d,a)=>g.box(black,[-.491,.207*c,.207*d],[.009,.129,.068],[a,0,.0]))
    for(const y of [-.356,.356])m.disk(steel,0,[-.47,y,0],.038,.029,8)
    for(const x of [-.348,.095])m.disk(edge,0,[x,0,0],.471,.026,32)
    radial(12,(c,d,a)=>{
      g.box(dark,[-.216,.454*c,.454*d],[.167,.015,.092],[a,0,0])
      m.box(edge,[-.23,.462*c,.462*d],[.109,.007,.014],[a,0,0])
      g.box(0x477c87,[.207,.483*c,.483*d],[.124,.027,.048],[a,0,0])
    })
    radial(4,(c,d)=>{
      m.disk(steel,0,[.314,.365*c,.365*d],.048,.024,12)
      m.disk(dark,0,[.327,.365*c,.365*d],.024,.006,6)
    })
    m.turn(brass,0,origin,[[.301,0],[.301,.253],[.325,.253],[.344,.227],[.36,.227],[.36,0]])
    m.disk(dark,0,[.362,0,0],.156,.018)
    m.turn(steel,0,origin,[[.365,0],[.365,.118],[.487,.118],[.5,.1],[.5,0]])
    m.box(edge,[.43,.114,0],[.116,.022,.049])
  }else if(kind==='servo'){
    g.box(0x273b45,[0,-.124,0],[.84,.749,.97])
    g.trim(boot,[0,-.38,0],[.863,.045,.99])
    g.box(dark,[0,.235,0],[.86,.18,1])
    for(const s of both){
      g.box(teal,[s*.442,.132,0],[.116,.096,.978])
      for(const z of [-.35,.35])screw(g,s*.451,.19,z,.032,1.5)
      for(const z of [-.27,-.09,.09,.27])g.box(boot,[s*.416,-.117,z],[.036,.416,.075])
    }
    m.disk(edge,1,[0,.349,0],.201,.058,24,1.5)
    m.disk(brass,1,[0,.413,0],.122,.107,20,1.5)
    m.box(steel,[0,.457,0],[.182,.057,.95])
    for(const z of [-.368,-.217,.217,.368])m.disk(dark,1,[0,.486,z],.026,.006,8,1.5)
    screw(m,0,.498,0,.065,1.5)
  }else{
    // The bare chassis stays flat where the saved mounting points seat.
    g.trim(0x345b68,[0,-.029,0],[.99,.81,.99])
    g.trim(dark,[0,-.418,0],[.968,.161,.975])
    g.trim(0x416d79,[0,.379,0],[1,.097,1])
    for(const s of both){
      m.trim(edge,[s*.45,.441,0],[.078,.085,.987])
      m.bar(dark,[s*.45,.484,0],[.044,.015,.969])
      for(let j=-4;j<=4;j++)screw(m,s*.45,.497,j*.11,.016,.72)
      for(const z of [-.435,.435]){
        m.trim(steel,[s*.305,.447,z],[.178,.067,.042])
        screw(m,s*.362,.495,z,.015,.72)
      }
      for(const z of [-.32,.32]){
        g.trim(boot,[s*.494,-.052,z],[.012,.39,.252])
        for(let i=-4;i<=4;i++)g.bar(black,[s*.5,-.056,z+i*.025],[.003,.294,.011])
      }
      g.bar(0x284856,[s*.374,.43,0],[.009,.013,.806])
      for(const z of [-.47,.47])m.trim(edge,[s*.163,.431,z],[.318,.023,.009])
    }
  }
}

function battery(g){
  g.box(dark,[0,-.079,0],[.975,.842,.97])
  g.trim(0xb86832,[0,-.067,0],[.991,.462,.984])
  g.trim(black,[0,.275,0],[.984,.061,.982])
  g.box(boot,[0,.349,0],[1,.115,1])
  for(const s of both){
    for(const x of [-.401,.401]){
      g.box(dark,[x,-.058,s*.488],[.055,.728,.024])
      screw(g,x,.419,s*.377,.022,1.8)
    }
    g.bar(ivory,[s*.28,.41,-.197],[.081,.012,.024])
    g.bar(ivory,[0,-.044,s*.494],[.23,.145,.006])
    for(let j=-4;j<=4;j++)g.bar(boot,[j*.021,-.044,s*.498],[j%3?.009:.016,.101,.003])
  }
  g.bar(ivory,[-.28,.41,-.197],[.014,.012,.134])
  g.trim(black,[0,.409,0],[.304,.027,.728])
  for(let i=-2;i<=2;i++)g.trim(edge,[0,.429,i*.12],[.252,.02,.033])
}

function board(g,kind){
  const radio=kind==='receiver'||kind==='transmitter',mask=kind==='tilt'?0x294e61:0x1e6359
  g.trim(mask,[0,-.377,0],[1,.246,1])
  g.trim(0x97a680,[0,-.399,0],[1.001,.023,1.001])
  for(const s of both){
    for(const d of both){
      g.disk(brass,1,[s*.443,-.244,d*.41],.032,.024,12,1.35)
      g.disk(black,1,[s*.443,-.232,d*.41],.021,.011,10,1.35)
    }
    for(let j=-2;j<=2;j++){
      const z=j*.075
      g.bar(0x529987,[s*.291,-.248,z],[.267,.016,.018])
      g.bar(brass,[s*.196,-.166,z],[.063,.153,.037])
      g.bar(steel,[s*.209,-.228,z],[.087,.041,.045])
    }
    for(const z of [-.309,.309]){
      g.trim(steel,[s*.11,-.184,z],[.111,.148,.065])
      g.trim(0x9d714e,[s*.11,-.178,z],[.061,.158,.068])
    }
  }
  g.box(black,[0,-.065,0],[.349,.299,.417])
  g.disk(edge,1,[-.127,.087,-.136],.018,.008,10)
  if(radio){
    g.box(steel,[0,.106,0],[.326,.126,.379])
    const dir=kind==='receiver'?1:-1
    for(let i=0;i<6;i++){
      const x=-.177+.071*i
      g.bar(brass,[x,-.235,-dir*.412],[.017,.042,.133])
      if(i<5)g.bar(brass,[x+.0355,-.235,-dir*(i%2?.47:.354)],[.071,.042,.017])
    }
    for(let i=0;i<(dir>0?2:3);i++)g.bar(edge,[-.071+i*.071,.171,0],[.024,.01,.195])
  }else if(kind==='tilt'){
    g.turn(steel,1,origin,[[.08,0],[.08,.153],[.173,.153],[.187,.127],[.187,0]],20,1.23)
    g.disk(boot,1,[0,.19,0],.109,.014,20,1.23)
    for(const a of [.25,-.25])g.bar(ivory,[0,.202,0],[.013,.012,.19],[0,a*pi,0])
  }else{
    for(const z of [-.07,0,.07])g.bar(0x98ada6,[.016,.086,z],[.174,.011,.018])
    g.box(steel,[.415,-.096,0],[.167,.347,.311])
    g.bar(black,[.499,-.049,0],[.002,.208,.231])
  }
}

function usb(g,m,kind){
  const cable=kind==='usbCable',socket=kind==='usbSocket'
  if(cable)g.disk(dark,0,origin,.151,.716,16)
  else{
    g.box(teal,[-.154,0,0],[.687,.975,.984])
    g.trim(boot,[.131,0,0],[.073,1,1])
    g.trim(edge,[-.445,0,0],[.052,.989,.993])
    for(let i=0;i<4;i++)g.box(boot,[.012-.067*i,0,0],[.026,.993,.999])
    g.bar(ivory,[-.293,.491,0],[.157,.015,.031])
    g.bar(ivory,[-.294,.492,.079],[.029,.016,.152])
  }
  for(const s of cable?both:[1]){
    const x=s*(cable?.456:.334),length=cable?.088:.332
    if(cable){
      g.box(boot,[s*.358,0,0],[.116,.942,.99])
      for(let i=0;i<3;i++)g.disk(dark,0,[s*(.24+.024*i),0,0],.186+i*.038,.016)
    }
    if(socket)g.box(boot,[.317,0,0],[.321,.923,.944])
    m.trim(steel,[x,0,0],[length,.67,.771])
    m.bar(black,[s*.499,0,0],[.003,.542,.675])
    m.bar(socket?teal:ivory,[s*.5,-.092,0],[.003,.161,.584])
    for(const z of [-.184,.184]){
      m.bar(dark,[x,.336,z],[length*.252,.009,.115])
      m.bar(brass,[s*.502,-.022,z],[.002,.05,.071])
    }
  }
}

function instrument(g,m,kind){
  if(kind==='screen'){
    g.box(boot,[0,0,.023],[.986,.975,.953])
    g.trim(dark,[0,0,-.392],[1,1,.204])
    g.bar(black,[0,0,-.495],[.923,.87,.009])
    for(const s of both){
      g.trim(edge,[s*.482,0,-.301],[.017,.932,.061])
      for(const d of both)g.disk(edge,2,[s*.475,d*.441,-.496],.009,.009,8,1.68)
    }
  }else if(kind==='distance'){
    g.box(teal,[0,0,.183],[1,1,.626])
    g.trim(boot,[0,0,-.104],[.969,.953,.155])
    for(const x of [-.236,.236]){
      m.disk(steel,2,[x,0,-.317],.215,.327,28,1.663)
      m.disk(dark,2,[x,0,-.481],.184,.026,28,1.663)
      for(let i=-4;i<=4;i++)m.bar(edge,[x+i*.035,0,-.498],[.007,3.26*Math.sqrt(.028-i*i*.001225),.004])
      m.disk(boot,2,[x,0,-.499],.053,.005,16,1.663)
    }
  }else{
    g.box(boot,[0,-.136,0],[1,.728,1])
    g.trim(dark,[0,.215,0],[.998,.12,.994])
    for(const s of both)for(const d of both)screw(g,s*.402,.288,d*.402)
    m.turn(edge,1,origin,[[.261,.359],[.261,.456],[.316,.456],[.348,.423],[.348,.359],[.261,.359]],32)
    g.turn(black,1,origin,[[.253,0],[.253,.388],[.362,.39],[.409,.372],[.413,.333],[.36,.30],[.282,.16],[.282,0]],32)
    g.turn(boot,1,origin,[[.273,0],[.273,.165],[.339,.157],[.391,.111],[.416,.063],[.421,0]],24)
  }
}

function controls(g,m,kind){
  const low=['lamp','joystick','lever'].includes(kind),y=low?-.17:.13
  g.box(teal,[0,(y-.5)/2,0],[1,y+.5,1])
  g.trim(dark,[0,y-.086,0],[1.002,.039,1.002])
  m.trim(edge,[0,y,0],[.958,.045,.963])
  for(const s of both)for(const d of both)screw(m,s*.412,y+.035,d*.412)
  if(kind==='slider'){
    g.box(black,[0,.176,0],[.904,.058,.163])
    for(let i=-5;i<=5;i++)m.bar(ivory,[i*.077,.156,-.245],[.009,.013,i%5?.112:.19])
  }else{
    const r=kind==='lever'?.225:kind==='button'?.256:.368
    m.turn(steel,1,[0,y,0],[[.018,0],[.018,r+.038],[.086,r+.038],[.112,r],[.112,0]],24)
    g.disk(black,1,[0,y+.118,0],r,.032,24)
    if(kind==='joystick'||kind==='lever'){
      for(let i=0;i<3;i++)g.disk(boot,1,[0,y+.139+i*.034,0],r*(.87-i*.201),.039,24)
    }
    if(kind==='lamp'){
      m.disk(brass,1,[0,-.022,0],.352,.056,32)
      g.disk(boot,1,[0,.011,0],.33,.026,32)
    }
  }
}

function grip(kind){
  const g=casting()
  if(kind==='lamp'){
    g.turn(0xffdf9a,1,origin,[[.016,0],[.016,.22],[.082,.218],[.289,.218],
      [.369,.21],[.43,.185],[.472,.127],[.493,.068],[.498,0]],32)
  }else if(kind==='slider'){
    g.box(dark,[0,.314,0],[.16,.308,.681])
    g.box(boot,[0,.453,0],[.165,.061,.686])
    g.bar(0xefad48,[0,.486,0],[.027,.015,.645])
    for(const s of both)g.bar(edge,[s*.053,.485,0],[.013,.009,.642])
  }else if(kind==='button'){
    g.turn(red,1,origin,[[.194,0],[.194,.217],[.435,.217],[.476,.191],[.491,.156],[.483,0]],32)
    g.disk(0x8f3228,1,[0,.35,0],.221,.018,32)
  }else{
    const lever=kind==='lever'
    g.turn(steel,1,origin,[[-.014,0],[-.014,.068],[.185,.068],[.204,.051],[.457,.051],[.457,0]])
    g.disk(brass,1,[0,.374,0],.076,.042)
    if(lever){
      g.turn(0x772e23,1,origin,[[.384,0],[.384,.094],[.405,.126],[.453,.154],[.549,.154],[.595,.128],[.617,.085],[.623,0]],24)
      g.disk(red,1,[0,.492,0],.157,.034,24)
    }else{
      g.turn(dark,1,origin,[[.383,0],[.383,.087],[.444,.134],[.465,.218],[.508,.236],[.578,.236],[.602,.208],[.611,.176],[.593,.131],[.58,0]],24)
      g.disk(red,1,[0,.513,0],.239,.023,24)
    }
  }
  return g.bake()
}

// Keep each pressure contact centred on its catalogue anchor. USB shells
// already terminate at the plug face, so no round jack covers the opening.
function contacts(g,kind,spec,board){
  for(const pin of Object.values(spec.ports)){
    if(pin.type==='mount'||pin.type==='shaft')continue
    if(pin.type==='usb')continue
    const [x,y,z]=pin.at.map((v,i)=>v/spec.size[i])
    if(pin.type==='signal'){
      if(kind==='screen'){
        g.disk(brass,2,[x,y,z+.007],.022,.014,12,1.7)
        continue
      }
      const h=board?-.262:['lamp','joystick','lever'].includes(kind)?-.183:.105
      g.trim(dark,[x,(h+y+.076)/2,z*.873],[.132,y+.076-h,.124])
      g.disk(brass,2,[x,y,z*.949],.048,.051,12)
      g.disk(black,2,[x,y,z*.991],.027,.01,10)
    }else{
      const base=board?-.269:kind==='battery'?.392:kind==='motor'?.26:kind.startsWith('usb')?.447:
        ['joystick','lever','lamp'].includes(kind)?-.171:.076
      const r=board?.052:kind==='battery'?.071:['button','lamp','lever','joystick'].includes(kind)?.043:.058
      g.disk(boot,1,[x,(base+.436)/2,z],r,.436-base,12)
      g.disk(pin.type==='power'?red:black,1,[x,.441,z],r*1.15,.061,12)
      g.disk(brass,1,[x,.482,z],r*.81,.033,10)
      g.disk(black,1,[x,.499,z],r*.39,.003,6)
    }
  }
}

function hardware(kind,spec){
  const g=casting(),m=casting(),pcb=['receiver','transmitter','chip','tilt'].includes(kind)
  if(['frame','motor','axle','wheel','servo'].includes(kind))drive(g,m,kind)
  else if(kind==='battery')battery(g)
  else if(pcb)board(g,kind)
  else if(kind.startsWith('usb'))usb(g,m,kind)
  else if(['screen','distance','speaker'].includes(kind))instrument(g,m,kind)
  else controls(g,m,kind)
  contacts(g,kind,spec,pcb)
  const set={body:g.bake()}
  if(m.count())set.metal=m.bake()
  if(['joystick','lever','button','slider','lamp'].includes(kind))set.handle=grip(kind)
  return set
}

// One normalized set per kind across simultaneous devices, previews and prints.
// The last view relinquishing a kind releases its buffers.
const catalogue=new Map()
export function acquireHardware(kind,spec,own){
  if(!catalogue.has(kind))catalogue.set(kind,{geometry:hardware(kind,spec),users:0})
  const entry=catalogue.get(kind)
  entry.users++
  own({dispose(){
    if(--entry.users)return
    for(const geometry of Object.values(entry.geometry))geometry.dispose()
    catalogue.delete(kind)
  }})
  return entry.geometry
}
