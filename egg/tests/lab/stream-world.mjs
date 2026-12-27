// Silent, authored test lines for a local /live connection. No model or saved room.
import {eyePoint} from '../../web/motion/eyes.js'
import {createWorld,enqueue,snapPose,tick} from '../../web/engine.js'
import {stirPot,stirStation} from '../../web/motion/stir.js'

const lines={
  day:[
    'Did you hear the rain on the glass last night?',
    'I did. It sounded like someone playing the piano with one finger.',
    'Then the wind joined in and suddenly we had a whole band.',
    'I nearly got up to open the door and listen.',
    'Look at the meadow now. Even the little path has turned green.',
    'We could try planting mint by that path.',
    'I like that. Every time we walk past, we’ll smell the leaves.',
    'Let’s leave some room for the bees, too.'
  ],
  evening:[
    'I can smell the soup from the other side of the room.',
    'I’m trying something different with the herbs tonight.',
    'Was that the last bit of mint from the garden?',
    'Almost. I saved a few leaves for tea.',
    'We should write this one down while we remember it.',
    'First I want to see what you think of it.',
    'I’ve been waiting for you to say that.',
    'I hope you’re hungry. I made enough for four.'
  ]
}

export function streamWorld(which='day'){
  const s=createWorld(),evening=which==='evening',leo=s.people.Leo,nia=s.people.Nia
  Object.assign(s,{open:true,show:{title:'Leo & Nia',bodies:'real',captions:true,
    goal:{label:'Garden beds',now:3,target:5}},events:[],requests:[],credits:[],notes:{},shots:[],gear:{},blocks:{}})
  s.people.You.away=true
  // A summer evening in the southern hemisphere, with the ordinary
  // astronomical clock and the same lighting used on the live page.
  if(evening)s.place={name:'',lat:-34,lon:15}
  Object.assign(leo,evening?stirStation:{x:-.84,z:1.26,yaw:1.64})
  Object.assign(nia,evening?{x:2.55,z:4.43,yaw:1.85}:{x:.84,z:1.38,yaw:-1.50})
  for(const n of ['Leo','Nia']){
    const m=s.minds[n],cook=evening&&n==='Leo'
    m.label=cook?'Cooking':'Talking'
    m.doing={kind:cook?'cook':'talk',title:cook?'Herb soup':evening?'Dinner':'The garden'}
    snapPose(s,n)
  }
  if(evening)enqueue(s,'Leo',[{op:'cook',put:['water','salt'],seconds:70}])
  // The long edit is one uninterrupted world. Each three-minute segment
  // starts with a conversation, then the two resume work at their stations.
  const hour=which==='hour',start=s.time
  function schedule(t){
    if(t===65){
      s.minds.Leo.doing={kind:'cook'};s.minds.Nia.doing={kind:'computer'}
      enqueue(s,'Leo',[{op:'approach',target:'kitchen'},{op:'cook',put:['water','salt'],seconds:94},{op:'drop'}])
      enqueue(s,'Nia',[{op:'approach',target:'computer'},{op:'sit',target:'computer'},
        {op:'type',text:'Garden notes. '.repeat(45),seconds:94}])
    }
    if(t===169){
      for(const [n,x] of [['Leo',-.84],['Nia',.84]]){
        s.minds[n].doing={kind:'talk'}
        enqueue(s,n,[{op:'stand'},{op:'go',to:{x,z:1.3},near:.09},{op:'look',target:n==='Leo'?'Nia':'Leo'}])
      }
    }
  }
  let frame=0
  function update(){
    const t=frame/30,turn=Math.floor((t-2)/8),elapsed=t-2-turn*8
    if(hour&&frame%30===0)schedule(t%180)
    s.sky.hour=(evening?18.5:14.5)+t/3600
    const who=turn%2?'Leo':'Nia',text=lines[hour?'day':which][turn%8]
    // Include quiet periods in the hour, including the end of each exchange.
    const talking=turn>=0&&elapsed<6.85&&(!hour||t%180<65)
    const at=start+2+turn*8
    s.caption=talking?{who,at,until:at+6.85,elapsed,seconds:6.85,text,part:text}:null
    for(const n of ['Leo','Nia']){
      const p=s.people[n],speaks=p.speaking=talking&&who===n
      const smile=[.14,.71,.54,.1,.02,.48,.86,.7][Math.max(0,turn%8)]
      const amount=speaks?smile:.17
      const curious=speaks&&[0,2,4].includes(turn%8),warm=speaks&&[1,5,6,7].includes(turn%8)
      // The scripted speakers request looks with these test lines only.
      const glance=evening&&n==='Leo'&&(turn===5||turn===7)&&elapsed>2.1&&elapsed<6.7
      const soup=evening&&n==='Nia'&&turn===2
      const focus=glance?eyePoint(s,'Nia'):soup?stirPot:null
      p.face={...p.face,gaze:focus,v:{mouthSmileLeft:amount,mouthSmileRight:amount,
        browInnerUp:curious?.52:.06,browOuterUpLeft:curious?.52:.08,browOuterUpRight:curious?.31:.06,
        eyeSmileLeft:warm?.34:0,eyeSmileRight:warm?.36:0,jawOpen:speaks?.19+.14*Math.sin(t*21):0}}
    }
  }
  update()
  return {s,step(){tick(s,1/30);frame++;update()}}
}
