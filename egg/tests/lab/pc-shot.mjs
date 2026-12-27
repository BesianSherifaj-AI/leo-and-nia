import {openApp} from '../../web/deskedit.js'
import {profile} from '../../web/deskstate.js'
import {store} from '../../web/deskdrive.js'
import {apply} from '../../web/workshop.js'
import {batches,carData} from '../rig.js'
import {musicCommand,musicDoc} from '../../web/band.js'
import {stepProgram} from '../../web/deskprogram.js'
import fixture from './desk-shot.mjs'
export default function setup(s,tools){
  const {query}=tools,id=query.get('app')||'files',p=profile(s,'Nia')
  fixture(s,tools)
  for(const name of ['Documents','Projects','Drawings','Plans','Audio','Archive'])store(p,name,'folder','',s.time)
  for(const name of ['Architecture','Campaigns','Design system','Research','Motion','Illustration','Photography','Music']){
    store(p,'Projects/'+name,'folder','',s.time)
    for(let i=1;i<=name.length-4;i++)store(p,'Projects/'+name+'/Brief '+i,'text','# '+name+'\nField journal and project notes.',s.time)
  }
  p.folder='Projects'
  p.favorites=['Projects/Research','Projects/Architecture']
  const lines=[]
  const line=(a,b,x,y,c,d=.004)=>lines.push([a,b,x,y,c,d,'marker'])
  for(let i=0;i<65;i++){
    const u=i/64,t=u*2*Math.PI
    line(.5,.51,.5+.35*Math.sin(t),.51+.43*Math.cos(t),i%2?'#b9d7cc':'#df9854',.003)
    line(.5+.235*Math.sin(t),.51+.32*Math.cos(t),.5+.235*Math.sin(t+1.7),.51+.32*Math.cos(t+1.7),'#16463b',.004)
  }
  s.gallery=[{by:'Nia',title:'Solstice',lines}]
  const article='# The hillside garden\nA south-facing clearing above the pond.\n\n> The upper path stays dry after rain.\n\n- Check the soil before planting.\n- Leave a clear route to the water.\n- Mark the western edge with stone.'
  if(id==='paint')s.lines=lines
  if(id==='camera')s.deskPhotos=[{by:'Nia',title:'Solstice',lines}]
  if(id==='messages')s.messages=[{id:1,from:'Leo',to:['Nia'],text:'Are the brass rails ready?',at:1,read:{}},{id:2,from:'Nia',to:['Leo'],text:'Both rails are on the table.',at:2,read:{}}]
  if(id==='printer')s.deskQueue=[{name:'Hinge',by:'Nia',done:21,total:36},{name:'Glass roof',by:'Leo',done:3,total:52}]
  if(id==='monitor'){s.grid.radio={roof:1,pressure:3.7,lights:0};s.things=[{id:'test',name:'Hinge drive',done:5,parts:carData().parts}]}
  if(id==='workshop'){
    Object.assign(s.people.Nia,{x:-5.22,z:-1.15})
    for(const ops of [...batches('Cart',carData()).slice(0,-1),[{op:'look',mode:'exploded'}]]){
      const r=apply(s,'Nia',{rev:s.work.drafts.Nia?.rev||0,ops})
      if(!r.ok)throw Error(r.text)
    }
  }
  if(id==='model')s.work.shelf.test={name:'Hinge housing',kind:'solid',by:'Nia'}
  if(id==='music'){
    musicCommand(s,'Nia',{action:'write',abc:'Q:108\nK:Am\n[Ace]2 z6 | z8 |',title:'Level check'})
    s.deskWindows.music=musicDoc(s,'Nia',true)
  }
  if(id==='home')p.notices=['A drawing was saved to the gallery.','Reminder · Inspect the roof hinge.']
  const examples={
    text:['write '+article,'save Field notes'],notes:[article,'# Workshop\nMeasure the window opening twice.\n\nBrass rod, glass and a hinge.'],
    table:['write Part\tCount\tUnit (g)\tTotal (g)\nOak\t6\t280\t=B2*C2\nGlass\t4\t230\t=B3*C3\nBrass\t8\t65\t=B4*C4\nSteel\t3\t560\t=B5*C5\nTotal\t=SUM(B2:B5)\t\t=SUM(D2:D5)','save Materials'],
    database:['write Species | Habitat | Count | Season\nAlder | Pond | 8 | Spring\nBeech | Woodland | 16 | Autumn\nOak | Hilltop | 12 | Summer\nPine | Woodland | 24 | Winter\nWillow | Pond | 3 | Spring','sort Species','save Tree survey'],
    calendar:['15m Inspect the test piece','2h Meet at the pond','1d Review the drawings'],
    wiki:['write # Solstice\nA study in radial symmetry by the [[pond]].\n![Solstice]','save Studies'],
    diary:['entry I measured the slope from the top of the hill.\nThe pond is visible above the low trees.'],
    slides:['write # Building a glass roof\n- Span the opening with two oak beams.\n- Fit the glass between brass rails.\n- Check the hinge clearance.\n---\nThe test rig\n- Measure the load.','present'],
    terminal:['whoami','pwd','ls','time'],map:['find pond'],
    maker:['write ###########\n#S..#.....#\n###.#.###.#\n#...#...#.#\n#.#####.#.#\n#.......#G#\n###########'],
    calculator:['sin(x) + cos(2*x)'],settings:['theme Ocean'],home:['side Notes'],pictures:['show Solstice']
  }
  for(const body of query.has('body')?[query.get('body')]:examples[id]||[''])openApp(s,'Nia',id,body)
  if(id==='games'){
    openApp(s,'Nia','maker',examples.maker[0]);openApp(s,'Nia','maker','play')
    for(let i=0;i<4&&!s.monitor.frames;i++)stepProgram(s,.04)
  }
  s.time+=5
}
