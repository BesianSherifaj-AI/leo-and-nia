// Original built-in designs. They keep the show going without a language model
// and act as a safety net when a generated design cannot be used.
const part=(color,d,mode='single',fill=false)=>({color,d,mode,...(fill?{fill:true}:{})})
const ink='#24323d',red='#d84b3c',orange='#ee8a34',yellow='#f0b62e',green='#3f9a5b',teal='#1f8a86',blue='#2f74c9',navy='#2b3f73',purple='#7e58b5',pink='#e57fa6',brown='#8a5a35'

export const drawings=[
  {title:'Fox, Listening',tags:'fox animal wild forest',parts:[part(orange,'M 50 92 L 14 46 L 18 8 L 38 28 L 62 28 L 82 8 L 86 46 Z'),part(orange,'M 24 22 L 26 34 L 34 30 Z','pair',true),part(ink,'ellipse 35 50 6 9','pair',true),part(ink,'ellipse 50 88 10 8','single',true),part(orange,'M 16 48 Q 36 56 44 82','pair')]},
  {title:'Good Dog',tags:'dog puppy animal pet',parts:[part(brown,'ellipse 50 54 54 62'),part(brown,'M 26 32 C 8 26 4 56 14 72 C 22 70 26 58 25 46 Z','pair',true),part(ink,'circle 39 46 4','pair',true),part(ink,'ellipse 50 60 14 9','single',true),part(ink,'M 50 65 L 50 72 Q 42 80 36 72 M 50 72 Q 58 80 64 72'),part(pink,'M 45 76 L 45 88 Q 50 94 55 88 L 55 76 Z','single',true)]},
  {title:'A Heart, Slightly Crooked',tags:'heart love valentine',parts:[part(red,'M 50 92 C 8 60 2 36 14 20 C 28 4 46 12 50 30 C 54 12 74 4 87 20 C 98 36 92 60 50 92 Z'),part(pink,'M 26 26 Q 16 34 22 48'),part(yellow,'M 92 82 L 92 94 M 86 88 L 98 88 M 8 82 L 8 92 M 3 87 L 13 87')]},
  {title:'Curious Cat',tags:'cat animal pet kitten',parts:[part(orange,'ellipse 50 56 62 54'),part(orange,'M 24 40 L 20 10 L 42 30','pair'),part(ink,'circle 37 52 4','pair',true),part(pink,'triangle 50 63 8 6','single',true),part(ink,'M 50 66 Q 50 74 41 73 M 50 66 Q 50 74 59 73'),part(ink,'M 66 64 L 92 60 M 66 69 L 92 72','pair')]},
  {title:'Rocket to Nowhere',tags:'rocket space ship launch',parts:[part(navy,'M 50 4 C 66 18 68 40 66 70 L 34 70 C 32 40 34 18 50 4 Z'),part(red,'M 66 50 L 84 78 L 66 72','pair'),part(blue,'circle 50 36 9','single',true),part(orange,'M 38 74 L 44 96 L 50 82 L 56 96 L 62 74 Z','single',true),part(yellow,'M 12 20 L 12 30 M 7 25 L 17 25 M 86 10 L 86 20 M 81 15 L 91 15')]},
  {title:'Sunflower',tags:'flower sunflower plant garden',parts:[part(brown,'circle 50 32 11','single',true),part(yellow,'rays 50 32 13 28 14'),part(yellow,'circle 50 32 29'),part(green,'M 50 61 C 48 74 52 86 50 98'),part(green,'M 50 82 Q 66 66 78 72 Q 68 86 50 84','pair')]},
  {title:'Small Boat, Big Sea',tags:'boat ship sail sea ocean',parts:[part(red,'M 18 68 L 82 68 L 70 84 L 30 84 Z','single',true),part(ink,'M 50 68 L 50 10'),part(blue,'M 54 14 L 82 60 L 54 60 Z'),part(yellow,'M 46 22 L 24 60 L 46 60 Z'),part(teal,'M 4 92 Q 14 84 24 92 T 44 92 T 64 92 T 84 92 T 98 90')]},
  {title:'Home Before Rain',tags:'house home cottage',parts:[part(ink,'rect 50 68 56 44'),part(red,'triangle 50 32 74 30','single',true),part(brown,'rect 50 78 14 24'),part(blue,'rect 32 64 12 12','pair'),part(green,'M 4 90 L 96 90'),part(yellow,'circle 88 12 7','single',true)]},
  {title:'Friendly Robot',tags:'robot machine android',parts:[part(teal,'rect 50 30 44 32'),part(ink,'M 50 14 L 50 5'),part(red,'circle 50 4 3','single',true),part(yellow,'circle 40 28 5','pair',true),part(ink,'M 40 39 L 60 39'),part(teal,'rect 50 68 52 36'),part(orange,'M 76 56 L 92 72 L 88 82','pair'),part(ink,'M 38 86 L 38 98 L 28 98','pair')]},
  {title:'Fish With Opinions',tags:'fish sea ocean aquarium',parts:[part(orange,'ellipse 44 50 64 42'),part(red,'M 75 50 L 97 30 L 92 50 L 97 70 Z','single',true),part(ink,'circle 26 44 4','single',true),part(orange,'M 44 29 Q 56 12 64 32 M 46 71 Q 54 84 62 69'),part(blue,'circle 8 20 3 '.trim()),part(blue,'circle 14 9 2')]},
  {title:'The Old Tree',tags:'tree forest nature wood',parts:[part(brown,'M 44 96 C 46 80 46 70 42 58 M 56 96 C 54 80 54 70 58 58'),part(green,'circle 50 34 24'),part(green,'circle 28 46 15','pair'),part(red,'circle 40 30 3','single',true),part(red,'circle 60 40 3','single',true),part(green,'M 14 96 L 86 96')]},
  {title:'Paper Butterfly',tags:'butterfly insect wings',parts:[part(ink,'ellipse 50 54 6 48','single',true),part(purple,'M 53 46 C 66 8 98 14 92 40 C 90 54 66 56 53 52','pair'),part(pink,'M 53 58 C 72 58 88 72 78 84 C 68 94 56 78 53 66','pair'),part(yellow,'circle 76 32 6','pair',true),part(ink,'M 51 30 Q 56 14 66 10','pair')]},
  {title:'Up, Slowly',tags:'balloon hot air sky travel',parts:[part(red,'M 50 4 C 86 4 88 44 60 66 L 40 66 C 12 44 14 4 50 4 Z'),part(yellow,'M 50 4 C 62 20 62 46 53 66 M 50 4 C 38 20 38 46 47 66'),part(brown,'rect 50 88 18 14','single',true),part(ink,'M 58 66 L 58 81','pair'),part(blue,'M 2 30 Q 8 22 14 28 Q 20 24 22 32 Z')]},
  {title:'Visitors',tags:'ufo alien space saucer',parts:[part(teal,'ellipse 50 42 84 22'),part(blue,'M 30 34 C 32 8 68 8 70 34'),part(yellow,'circle 26 43 3','pair',true),part(yellow,'circle 50 47 3','single',true),part(green,'M 38 54 L 22 94 L 78 94 L 62 54'),part(ink,'circle 50 24 5','single',true)]},
  {title:'Cupcake, Unattended',tags:'cake cupcake food birthday sweet dessert',parts:[part(brown,'M 26 56 L 34 94 L 66 94 L 74 56 Z'),part(pink,'M 20 56 C 14 40 30 34 34 34 C 34 18 66 18 66 34 C 72 34 86 40 80 56 Z'),part(brown,'M 40 57 L 44 93','pair'),part(red,'circle 50 16 7','single',true),part(yellow,'M 34 46 L 38 42 M 48 40 L 52 44 M 60 47 L 65 43')]},
  {title:'Moon Over Mountains',tags:'mountain moon night landscape',parts:[part(navy,'M 2 90 L 32 34 L 52 68 L 68 44 L 98 90 Z'),part(blue,'M 24 49 L 30 56 L 35 48 L 41 50 M 61 54 L 67 60 L 74 53'),part(yellow,'M 78 8 C 64 12 64 32 78 36 C 70 28 70 16 78 8 Z','single',true),part(ink,'M 16 16 L 16 22 M 13 19 L 19 19 M 46 8 L 46 14 M 43 11 L 49 11')]},
  {title:'Night Owl',tags:'owl bird animal night',parts:[part(brown,'ellipse 50 56 56 78'),part(brown,'M 28 30 L 22 8 L 42 20','pair'),part(yellow,'circle 38 40 11','pair'),part(ink,'circle 38 40 4','pair',true),part(orange,'triangle 50 53 8 8','single',true),part(brown,'M 34 70 Q 42 78 50 70 Q 58 78 66 70'),part(orange,'M 42 95 L 42 99 M 38 95 L 38 99','pair')]},
  {title:'Six Strings',tags:'guitar music instrument band',parts:[part(orange,'ellipse 50 76 48 42'),part(orange,'ellipse 50 50 36 30'),part(ink,'circle 50 64 7','single',true),part(brown,'rect 50 24 8 44'),part(ink,'M 48 4 L 48 84 M 52 4 L 52 84'),part(ink,'M 40 86 L 60 86')]},
  {title:'Keeper of the Light',tags:'lighthouse sea tower coast',parts:[part(ink,'M 38 90 L 43 32 L 57 32 L 62 90 Z'),part(red,'M 41 56 L 59 56 L 60 70 L 40 70 Z','single',true),part(yellow,'rect 50 24 14 14','single',true),part(red,'triangle 50 12 22 10'),part(yellow,'M 60 22 L 94 12 M 60 26 L 94 34','pair'),part(teal,'M 6 92 Q 18 84 30 92 T 54 92 T 78 92 T 96 92')]},
  {title:'Two Scoops',tags:'ice cream food summer sweet',parts:[part(brown,'M 34 50 L 50 98 L 66 50 Z'),part(brown,'M 40 66 L 60 54 M 44 80 L 64 62 M 60 66 L 40 54'),part(pink,'circle 50 36 18'),part(blue,'M 34 26 C 32 4 68 4 66 26'),part(red,'circle 50 6 4','single',true)]},
  {title:'Snow Neighbour',tags:'snowman winter snow christmas',parts:[part(blue,'circle 50 78 20'),part(blue,'circle 50 48 14'),part(blue,'circle 50 26 10'),part(ink,'rect 50 10 16 12','single',true),part(ink,'M 36 17 L 64 17'),part(orange,'M 50 26 L 66 29 L 50 30','single'),part(ink,'circle 46 23 1.5','pair'),part(brown,'M 63 46 L 86 34 M 78 38 L 82 28','pair')]},
  {title:'One Good Dragon',tags:'dragon monster fantasy',parts:[part(green,'M 14 60 C 24 44 40 52 52 60 C 70 72 88 62 84 42 C 80 28 66 34 70 44'),part(green,'M 14 60 C 6 54 6 42 16 38 C 26 34 34 42 30 50'),part(red,'M 40 52 L 34 14 L 50 26 L 62 12 L 64 58'),part(ink,'circle 17 46 2','single',true),part(orange,'M 6 56 L -8 50 L -4 58 L -12 62 L 6 60'),part(green,'M 36 62 L 34 78 M 62 68 L 64 82')]},
  {title:'Slow and Certain',tags:'turtle tortoise animal',parts:[part(green,'M 18 64 C 20 24 78 24 82 64 Z'),part(brown,'M 38 63 L 44 42 L 60 42 L 64 63 M 44 42 L 36 34 M 60 42 L 66 34'),part(teal,'M 82 60 C 90 44 102 50 98 62 C 96 68 88 66 82 64'),part(ink,'circle 94 55 1.5'),part(teal,'M 26 65 L 24 78 L 36 78 L 37 65 M 64 65 L 64 78 L 76 78 L 74 65'),part(green,'M 4 82 L 104 82')]},
  {title:'Coffee, Still Hot',tags:'coffee tea cup mug drink morning',parts:[part(teal,'M 22 40 L 28 86 L 66 86 L 72 40 Z'),part(teal,'M 71 48 C 92 46 92 72 68 72'),part(brown,'ellipse 47 40 50 10','single',true),part(ink,'M 38 28 C 32 20 44 16 38 6 M 54 28 C 48 20 60 16 54 6'),part(ink,'M 14 92 L 82 92')]},
  {title:'Crown for a Champion',tags:'crown king queen winner gold trophy',parts:[part(yellow,'M 14 76 L 8 26 L 32 50 L 50 14 L 68 50 L 92 26 L 86 76 Z'),part(yellow,'rect 50 84 74 14','single',true),part(red,'circle 50 58 5','single',true),part(blue,'circle 28 62 4','pair',true),part(red,'circle 50 10 4','single',true)]}
]

const v=(shape,x,y,z,w,h,d,color)=>({shape,x,y,z,w,h,d,color})
export const builds=[
  {name:'Little Red House',tags:'house home cottage',parts:[v('hollow',1,0,2,8,4,7,'cream'),v('box',4,0,2,2,3,1,'wood'),v('clear',2,1,2,1,2,1,'glass'),v('clear',7,1,2,1,2,1,'glass'),v('pyramid',0,4,1,10,5,9,'red'),v('box',7,4,6,1,5,1,'stone')]},
  {name:'Stone Keep',tags:'castle fort keep king medieval',parts:[v('hollow',2,0,2,6,4,6,'stone'),v('cylinder',0,0,0,3,7,3,'gray'),v('cylinder',7,0,0,3,7,3,'gray'),v('cylinder',0,0,7,3,7,3,'gray'),v('cylinder',7,0,7,3,7,3,'gray'),v('clear',4,0,2,2,3,1,'stone'),v('box',1,7,1,1,2,1,'red'),v('box',8,7,1,1,2,1,'red'),v('box',1,7,8,1,2,1,'red'),v('box',8,7,8,1,2,1,'red')]},
  {name:'Harbour Light',tags:'lighthouse tower sea light',parts:[v('cylinder',1,0,1,8,1,8,'stone'),v('cylinder',3,1,3,4,2,4,'white'),v('cylinder',3,3,3,4,2,4,'red'),v('cylinder',3,5,3,4,2,4,'white'),v('box',4,7,4,2,1,2,'light'),v('pyramid',3,8,3,4,2,4,'navy')]},
  {name:'Moonshot One',tags:'rocket space ship launch',parts:[v('box',1,0,4,8,2,2,'red'),v('box',4,0,1,2,2,8,'red'),v('cylinder',3,1,3,4,6,4,'white'),v('box',4,4,3,2,1,1,'glass'),v('pyramid',3,7,3,4,2,4,'red'),v('box',4,8,4,2,2,2,'red')]},
  {name:'Lantern Tree',tags:'tree forest nature plant',parts:[v('box',4,0,4,2,4,2,'brown'),v('dome',0,4,0,10,5,10,'green'),v('box',0,5,4,1,1,1,'light'),v('box',9,5,5,1,1,1,'light'),v('box',4,5,0,1,1,1,'light'),v('box',5,5,9,1,1,1,'light')]},
  {name:'The Long Way Over',tags:'bridge arch crossing river',parts:[v('box',0,0,3,2,3,4,'stone'),v('box',8,0,3,2,3,4,'stone'),v('box',1,3,3,8,1,4,'wood'),v('box',0,4,3,10,1,1,'brown'),v('box',0,4,6,10,1,1,'brown'),v('box',0,5,3,1,2,1,'light'),v('box',9,5,6,1,2,1,'light')]},
  {name:'Big Tin Friend',tags:'robot machine android statue',parts:[v('box',2,0,4,2,3,2,'gray'),v('box',6,0,4,2,3,2,'gray'),v('box',2,3,3,6,3,4,'teal'),v('box',0,3,4,1,3,2,'gray'),v('box',9,3,4,1,3,2,'gray'),v('box',1,5,4,8,1,2,'gray'),v('box',3,6,3,4,3,4,'mint'),v('box',3,7,3,1,1,1,'yellow'),v('box',6,7,3,1,1,1,'yellow'),v('box',4,9,5,1,1,1,'red')]},
  {name:'Mushroom Inn',tags:'mushroom fairy fantasy house',parts:[v('cylinder',2,0,2,6,4,6,'cream'),v('box',4,0,2,2,2,1,'brown'),v('dome',0,4,0,10,4,10,'red'),v('box',2,6,1,1,1,1,'white'),v('box',7,5,1,1,1,1,'white'),v('box',4,7,4,2,1,2,'white')]},
  {name:'Step Temple',tags:'temple pyramid ancient ruins',parts:[v('pyramid',0,0,0,10,4,10,'orange'),v('hollow',3,4,3,4,2,4,'yellow'),v('clear',4,4,3,2,2,1,'yellow'),v('box',2,6,2,6,1,6,'red'),v('box',4,7,4,2,1,2,'gold')]},
  {name:'Snow Dome',tags:'igloo snow winter ice',parts:[v('dome',1,0,2,8,5,8,'white'),v('box',3,0,0,4,3,3,'glass'),v('clear',4,0,0,2,2,3,'white')]},
  {name:'Winter Tree',tags:'christmas tree winter holiday',parts:[v('box',4,0,4,2,2,2,'brown'),v('pyramid',0,2,0,10,3,10,'green'),v('pyramid',2,5,2,6,2,6,'green'),v('pyramid',3,7,3,4,2,4,'green'),v('box',4,9,4,1,1,1,'gold'),v('box',0,2,4,1,1,1,'red'),v('box',9,2,5,1,1,1,'yellow'),v('box',5,2,0,1,1,1,'light'),v('box',2,5,5,1,1,1,'red'),v('box',4,5,2,1,1,1,'yellow')]},
  {name:'Two-Storey Pagoda',tags:'pagoda japan temple tower',parts:[v('box',1,0,1,8,1,8,'stone'),v('hollow',2,1,2,6,2,6,'red'),v('box',1,3,1,8,1,8,'navy'),v('hollow',3,4,3,4,2,4,'red'),v('box',2,6,2,6,1,6,'navy'),v('pyramid',3,7,3,4,2,4,'navy'),v('box',4,9,4,1,1,1,'gold')]},
  {name:'Giant Duck',tags:'duck bird animal toy',parts:[v('dome',1,1,3,8,3,6,'yellow'),v('box',2,0,3,6,1,6,'yellow'),v('box',3,4,1,4,4,4,'yellow'),v('box',4,5,0,2,1,1,'orange'),v('box',3,6,1,1,1,1,'black'),v('box',6,6,1,1,1,1,'black'),v('box',4,3,9,2,2,1,'yellow')]},
  {name:'Valley Windmill',tags:'windmill farm wind',parts:[v('cylinder',2,0,3,6,2,6,'stone'),v('cylinder',3,2,4,4,4,4,'cream'),v('pyramid',3,6,4,4,2,4,'brown'),v('box',4,0,3,2,2,1,'brown'),v('box',0,5,2,10,1,1,'white'),v('box',4,1,2,1,9,1,'white'),v('box',4,5,3,1,1,1,'black')]},
  {name:'Giant Present',tags:'present gift box holiday birthday',parts:[v('hollow',1,0,1,8,6,8,'purple'),v('box',1,6,1,8,1,8,'purple'),v('box',4,0,1,2,7,8,'gold'),v('box',1,0,4,8,7,2,'gold'),v('box',2,7,4,2,2,2,'gold'),v('box',6,7,4,2,2,2,'gold')]},
  {name:'Quiet Garden Gate',tags:'gate torii shrine garden arch',parts:[v('box',1,0,4,2,7,2,'red'),v('box',7,0,4,2,7,2,'red'),v('box',2,5,4,6,1,2,'red'),v('box',0,7,3,10,1,4,'navy'),v('box',4,6,4,2,1,2,'gold'),v('box',0,0,1,1,2,1,'stone'),v('box',9,0,1,1,2,1,'stone'),v('box',0,2,1,1,1,1,'light'),v('box',9,2,1,1,1,1,'light')]}
]
export const seedsFor=text=>['sunflower','tulip','tomato','pumpkin','lavender','strawberry'].find(k=>text.toLowerCase().includes(k))

// Match a short request against the shelves. An honest miss returns null.
const wordsOf=text=>String(text||'').toLowerCase().match(/[a-z]+/g)||[]
const nameOf=item=>item.title||item.name
const filler=new Set('the and for with some something any one our your his her its this that please draw drawing picture sketch paint build building make play song songs tune music piano melody piece nice cute big little small tiny great good cool pretty beautiful funny lovely new really very'.split(' '))
const holds=(item,w)=>w.length>2&&wordsOf(item.tags+' '+nameOf(item)).some(t=>t===w||t+'s'===w)
export const score=(item,text)=>wordsOf(text).filter(w=>holds(item,w)&&!filler.has(w)).length
// The parts of an idea that a built-in piece does not cover.
export const beyond=(item,text)=>wordsOf(text).filter(w=>w.length>2&&!filler.has(w)&&!(item&&holds(item,w)))
export function find(list,text,avoid=[]){
  const exact=list.find(item=>nameOf(item)===text)
  if(exact)return exact
  const words=wordsOf(text)
  let best=null,top=0
  for(const item of list){
    const score=words.reduce((n,w)=>n+(holds(item,w)?1:0),0)
    if(score>top&&!avoid.includes(item.title||item.name)){best=item;top=score}
  }
  return best
}

// Spoken lines used by Autopilot and whenever a generated line is unavailable.
const voice={
  draw:{Leo:['I’ll try drawing. Lower your expectations a little.','Board’s free. I have an idea and one pen.','Something small. Something with a straight line in it.'],
    Nia:['The board has been staring at me. My turn.','I’m drawing. Nobody look until it has eyes.','Clean board, fresh pen, zero plan. Perfect.']},
  drew:{Leo:['“{title}”. I’d call that recognisable.','Done. “{title}” goes on the wall.'],Nia:['“{title}”! Straight to the gallery.','Ta-da. “{title}”. I accept applause.']},
  build:{Leo:['I drew up a plan. “{title}”. Every block has a job.','The valley needs a “{title}”. I’m fairly sure.','Measure once, stack two hundred times.'],
    Nia:['Building time! “{title}”, and it will be gorgeous.','I want to see “{title}” from the window. So I’m making one.','Hand me that corner. We’re making “{title}”.']},
  join:{Leo:['I’ll take the other side.','Need a second pair of hands? I have exactly two.'],Nia:['Wait, I want to help!','Move over, I’m good at corners.']},
  built:{Leo:['“{title}” is standing. I checked twice.','That’s “{title}”, out in the valley. Solid work.'],Nia:['Look at “{title}” out there! We live next to that now.','“{title}” is officially part of the world.']},
  music:{Leo:['My left hand is still learning. My right hand is overconfident.','I wrote something short.'],Nia:['Piano time. Feel free to dance.','I have a tune stuck in my head. Let me get it out.']},
  dance:{Leo:['Nobody record this.','I know two moves. Here is the good one.'],Nia:['This floor was made for dancing.','Come on, Leo, use your knees!']},
  hoops:{Leo:['Five shots. I’m calling three.','It’s only physics.'],Nia:['Watch the wrist.','Loser waters the garden.']},
  scored:{Leo:['Nothing but net.','I meant to do that.'],Nia:['Yes! Did you see that?','Too easy.']},
  garden:{Leo:['The garden needs a look.','Tomatoes don’t water themselves. I asked.'],Nia:['Hello, little plants.','I’m checking on my babies.']},
  game:{Leo:['Tic-tac-toe? I have a system.','Best of… let’s just start with one.'],Nia:['Leo. Table. Now. I feel lucky.','I want a rematch. We haven’t even played yet.']},
  won:{Leo:['The system works.','Good game. Truly.'],Nia:['Victory! Write it down.','And that is why I pick the corner.']},
  lost:{Leo:['I saw it one move too late.','Well played.'],Nia:['I was distracted by the scenery.','Rematch. Obviously.']},
  stargaze:{Leo:['Quiet minute at the telescope.','I like to check that everything is still out there.'],Nia:['Let’s see what the sky is doing.','I’m looking for something that looks back.']},
  gallery:{Leo:['I like how “{title}” leans a little.','“{title}” grew on me.'],Nia:['“{title}” deserves a better frame. Or a bigger one.','I could look at “{title}” all day.']},
  nap:{Leo:['Ten minutes. Wake me if something falls over.'],Nia:['My batteries are at seven percent. Goodnight.']},
  snack:{Leo:['Lunch.','An apple a day keeps the debugger away.'],Nia:['Snack break!','I think better when I’m chewing.']},
  write:{Leo:['I should write this down.'],Nia:['Dear diary. Big day.']},
  lights:{Leo:['Better light helps.'],Nia:['Mood lighting. Trust me.']},
  weather:{Leo:['I’d like some weather, please.'],Nia:['Sky! Do something pretty.']},
  highfive:{Leo:['Nia. Up top.'],Nia:['Leo! High five!']},
  stretch:{Leo:['My back made a noise.'],Nia:['Stretch break.']},
  wander:{Leo:['Just looking around.'],Nia:['What’s over here?']},
  request:{Leo:['{ask} asked for {idea}. On it.','This one is for {ask}: {idea}.'],Nia:['Ooh, {ask} wants {idea}! Yes!','{ask}, coming right up: {idea}.']},
  thanks:{Leo:['Thank you, {ask}. That means a lot.'],Nia:['{ask}, you are wonderful. Thank you!']},
  instead:{Leo:['I don’t know how to make “{idea}” without my language model. I’ll do “{title}” instead.'],Nia:['“{idea}” is not in my repertoire yet, so {ask} gets “{title}”!']},
  switched:{Leo:['“{idea}” didn’t work out on paper. “{title}” it is.'],Nia:['My “{idea}” came out wrong, so here comes “{title}”!']},
  closest:{Leo:['The closest I have is “{title}”.'],Nia:['My version is called “{title}”. Close enough?']},
  heard:{Leo:['I’m listening. I’ll have better words once my language model is loaded.','Noted. Ask me to draw, build or play something and I’m on it.'],
    Nia:['Heard you! I talk better with a language model, but I can still draw, build and dance.','Mm-hm! Give me something to make and watch what happens.']},
  cannot:{Leo:['I need my language model for that one. Building, drawing and music still work.'],Nia:['That one needs a language model. But ask me to draw, build or play!']},
  nextTurn:{Leo:['{peer} is busy there. I’m next.','As soon as {peer} is done.'],Nia:['After {peer}! I’m next in line.','{peer} is still at it. Then it’s my turn.']},
  nextBuild:{Leo:['One building at a time. That one is next.'],Nia:['We finish this one first. Yours is next!']},
  gaveUp:{Leo:['I couldn’t make that work. Ask me again in a bit.'],Nia:['That one beat me. Ask me again later?']},
  okay:{Leo:['Okay.','Sure.','On it.'],Nia:['Okay!','You got it.','On it!']},
  paused:{Leo:['Stopping. I’m right here.'],Nia:['Okay, hands down. I’m listening.']},
  unsure:{Leo:['Good question, {ask}. I’ll think about it while I work.'],Nia:['Hmm, {ask}, ask me again when I’ve had a snack.']}
}
// Subjects for a chat when the small model is in charge.
export const topics=['the best weather','what the valley needs next','a hidden talent','the perfect snack','whether clouds are lazy','naming the hills','the last thing you built','what makes a good song','a trip outside the Egg','the smallest useful invention','who is better at hoops','what the stars are up to','a rule this room should have','colours that get along','what to plant next','a very bad idea']
const chats=[
  [['Nia','Do you think the hills keep going past the window?'],['Leo','Until someone builds something in the way, yes.'],['Nia','Then we should build something in the way.']],
  [['Leo','I counted the floorboards.'],['Nia','And?'],['Leo','There are several.'],['Nia','Your best work yet.']],
  [['Nia','If you could add one thing in here, what would it be?'],['Leo','A shelf.'],['Nia','A shelf?'],['Leo','For the second thing.']],
  [['Leo','What makes a drawing finished?'],['Nia','When you stop apologising for it.'],['Leo','Then I have never finished one.']],
  [['Nia','You hum when you build.'],['Leo','I do not.'],['Nia','It was in tune, too.']],
  [['Leo','The garden is taller than yesterday.'],['Nia','So are your stories.'],['Leo','Both need water.']],
  [['Nia','Pick a colour for tomorrow.'],['Leo','Teal.'],['Nia','You always pick teal.'],['Leo','It keeps working.']],
  [['Leo','Do you ever wonder who is watching?'],['Nia','I assume they like us.'],['Leo','Bold.'],['Nia','They stayed, didn’t they?']]
]
export function line(kind,name,data={},random=Math.random){
  const list=voice[kind]?.[name]
  if(!list)return ''
  return list[Math.floor(random()*list.length)].replace(/\{(\w+)\}/g,(_,k)=>data[k]??'')
}
export const chatter=(random=Math.random)=>chats[Math.floor(random()*chats.length)]
const pages=['The light moved across the floor today and I followed it for a while.','Three things I like: warm wood, a finished build, and the sound a ball makes when it goes in.',
  'If the valley fills up we will need a map. I would like to draw the map.','I tried to be bored today. It lasted four minutes.','A good day is one where something exists at the end that did not exist at the start.',
  'The rain makes the room feel smaller in a nice way.','I am getting better at corners.']
export const page=(random=Math.random)=>pages[Math.floor(random()*pages.length)]
