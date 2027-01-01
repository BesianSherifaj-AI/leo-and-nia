const literal=name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
// Typed orders lose only these words in front. "Two steps forward" keeps its "two".
const addressWords=['hey','hi','hello','ok','okay','now','please','just','can you','could you','would you','will you','you','everyone','everybody','all of you','both of you','all','both','and','&','dhe']
const beforeStop=[...addressWords,'you two','guys','no','oh','well','yes','of','two','i said','all right','alright']

// Signs and the given words are taken from the front, again and again.
function leading(text,words){
  const choices=words.filter(Boolean).sort((a,b)=>b.length-a.length).map(w=>literal(w).replace(/['’]/g,"['’]")).join('|')
  const re=new RegExp("^(?:"+choices+")(?!['’]?[\\p{L}\\p{N}])",'iu'),signs=/^[^\p{L}\p{N}]+/u
  let t=text.trim().replace(/\s+/g,' ').replace(signs,''),match
  while((match=re.exec(t)))t=t.slice(match[0].length).replace(signs,'')
  return t
}

export function withoutAddress(text,names){return leading(text,[...names,...addressWords])}

function matchingNames(text,names){
  const at=n=>{const pat=n.replace(/[^\p{L}\p{N} ]/gu,'.');const m=new RegExp('(?:^|[^\\p{L}\\p{N}])'+pat+'(?![\\p{L}\\p{N}])','iu').exec(text);return m?m.index+(m[0].length-n.length):-1}
  return names.map(n=>[n,at(n)]).filter(r=>r[1]>=0).sort((a,b)=>a[1]-b[1])
}
// "Both" and "all" mean people alone or in front of a verb, not in front of a part of the body.
function groupWord(text){
  if(/\b(?:you two|everyone|everybody|all of you|you all(?!\s+right)|guys|both of you|you both)\b/i.test(text))return true
  const m=/^\W*(?:both|all)\b\W*(.*)$/i.exec(text)
  if(!m)return false
  if(/^(?:of|your|my|his|her|their|our|the|these|those|this|that|them|feet|way|right|done|good|set|in)\b/i.test(m[1]))return false
  const word=/^\p{L}*/u.exec(m[1])[0].toLowerCase()
  return !word.endsWith('s')||word.endsWith('ss')
}

// Whether the words right after a second name talk ABOUT that person ("Leo, Nia wants a hug") rather than TO them
// ("Leo, Nia dance"). Without grammar this cannot be perfect, so it is a closed list that errs towards both hearing:
// a missed order is worse than an extra listener. What stays ambiguous is listed in tests/spoken.test.mjs.
const auxWords=/^(?:is|was|has|had|does|did|will|would|can|could|may|might|isn't|wasn't|hasn't|doesn't|didn't|won't|can't|couldn't|wouldn't)$/
const aboutWords=/^(?:wants|wanted|needs|needed|holds|held|raises|raised|lifts|lifted|stands|stood|sits|sat|waits|waited|looks|looked|seems|says|said|asks|asked|likes|loves|goes|went|comes|came|takes|took|gives|gave|gets|got|makes|made|keeps|kept|feels|felt|thinks|thought|knows|knew|sees|saw|hears|heard|tells|told|tries|tried|moves|moved|drops|dropped|falls|fell|puts|lets)$/
function describes(after,others=[],opening=false){
  if(/^['’]s(?![\p{L}\p{N}])/u.test(after))return true
  // Speech to text drops the apostrophe: "Nia s hands".
  if(/^\s+s\s+\p{L}/u.test(after))return true
  const m=/^\s+([\p{L}'’]+)\s*([^]*)$/u.exec(after)
  if(!m)return false
  const word=m[1].replace('’',"'"),rest=m[2]
  // An obligation tells that person what to do: "Leo, Nia has to jump and you too."
  if(/^(?:must|should|shall|ought)$/.test(word)||/^(?:has|have|had|needs|need|got)$/.test(word)&&/^to\b/.test(rest))return false
  if(auxWords.test(word)){
    // A helper verb with its subject behind it is a question to that person, with or without the question mark:
    // "Leo, Nia can you jump?", "Nia can I tell you a secret". A description goes on with a verb: "Nia can go first".
    if(/^(?:you|we|i|he|she|they|either of you|anyone|anybody|one of you|both of you|each of you)\b/.test(rest))return false
    const asks=/^[^.!?]*\?/.test(rest)
    // A form of be or a modal. Behind has, had, does and did the next word is as often an object as a subject:
    // "Nia has Leo on the phone?", "Nia did Leo a favor?", "Nia has it.", so those never prove a question.
    const be=/^(?:is|was|will|would|can|could|may|might|isn't|wasn't|won't|can't|couldn't|wouldn't)$/.test(word)
    // The other resident as the subject of a question: "Nia is Leo here?". Not "Nia is Leo's partner?", and not
    // the same with the apostrophe lost in speech, "Nia is Leo s partner?".
    if(be&&asks&&others.some(n=>rest.startsWith(n)&&/^(?:\s+(?!s\s)|\?)/.test(rest.slice(n.length))))return false
    if(opening){
      // Inverted questions to the name that opens the sentence. "Nia is everyone ready?" asks Nia; a group is
      // addressed by a group word set apart: "Everyone, ...".
      if(/^(?:everyone|everybody)\s+\p{L}/u.test(rest))return false
      // "is it ...", "will it ...", "is there anything ...": a form of be or a modal with an empty subject.
      // "Nia has it." and "Nia did it." describe, and so does "Nia is there." without a quantity behind it.
      if(be&&/^it\s+\p{L}/u.test(rest))return false
      if(be&&/^there\s+(?:a|an|any|anything|anyone|anybody|some|something|someone|somebody|no|nothing|nobody|enough|more|much|many)\b/.test(rest))return false
    }
    // Behind a first name, a question with its own subject is said to both with the comma lost: "Leo Nia is the
    // lamp on?". For a name that opens the sentence a question mark proves nothing: "Nia has the ball?" may as
    // well ask somebody else about Nia, so there it stays a description and the chosen recipient hears it.
    if(!opening&&asks&&/^(?:the|a|an|this|that|these|those|it|there|everything|anything|everyone)\b/.test(rest))return false
    return true
  }
  if(/^to\b/.test(rest)&&/^(?:needs|need)$/.test(word))return false
  return aboutWords.test(word)||word.length>=5&&/ed$/.test(word)&&!/eed$/.test(word)
}

export function addressed(text,names){
  const found=matchingNames(text,names),lower=text.toLowerCase()
  if(!found.length)return groupWord(text)?{names:[...names],all:true}:{names:[],all:false}
  const out=[];let end=0,lead=false
  const others=n=>names.filter(x=>x!==n).map(x=>x.toLowerCase())
  for(const [n,i] of found){
    const gap=lower.slice(end,i)
    // "Nia raised her hand. Look at her." opens by describing Nia. Nobody is named as the listener there.
    if(!out.length&&!/[\p{L}\p{N}]/u.test(gap)&&describes(lower.slice(i+n.length),others(n),true)){lead=n;break}
    if(!/^[\W]*(?:(?:hey|hi|hello|ok|okay|so|yo|dear|please|now|just|can you|could you|will you|would you|you|all right|alright|and|&|dhe|with)[\W]*)*$/u.test(gap))break
    // In "Leo, Nia is waiting" the second name starts a description. Keep "Leo, Nia, ..." and joined names.
    if(out.length&&!/[a-z&]/.test(gap)&&describes(lower.slice(i+n.length),others(n)))break
    out.push(n);end=i+n.length
  }
  if(out.length){
    const after=lower.slice(end)
    if(/^\W*(?:(?:and|&)\W*(?:everyone|everybody)\b|(?:everyone|everybody)\s*(?:[,.!:;]|$))/u.test(after))return {names:[...names],all:true}
    for(const n of names)if(!out.includes(n)&&new RegExp('[.!?;\\n]\\s*(?:(?:and|then|dhe)\\s+)?'+n.replace(/[^\p{L}\p{N} ]/gu,'.')+'\\s*[,:]','iu').test(text))out.push(n)
    return {names:out,all:false}
  }
  if(groupWord(text))return {names:[...names],all:true}
  if(lead){
    // Listeners named later in a sentence of their own still count, and are read like any address:
    // "Nia is waiting. Leo, go to her.", "Nia is waiting. Leo, Nia, come here."
    // Only names set apart by a comma count there. What follows them is not parsed again, so a remark about
    // somebody behind the listener adds nobody: "Nia is waiting. Leo, Nia has the ball?" is for Leo.
    const any=names.map(n=>n.replace(/[^\p{L}\p{N} ]/gu,'.')).join('|'),later=[]
    for(const m of text.matchAll(new RegExp('[.!?;\\n]\\s*(?:(?:and|then|dhe)\\s+)?((?:(?:'+any+')\\s*[,:]\\s*)+)','giu')))
      for(const [said] of m[1].matchAll(new RegExp(any,'giu'))){
        const n=names.find(x=>x.toLowerCase()===said.toLowerCase())
        if(n&&!later.includes(n))later.push(n)
      }
    // opened: the name the sentence began with and did not address. A private box of somebody else needs it.
    return {names:later,all:false,opened:lead}
  }
  const last=found.at(-1)
  if(/^\W*(?:please\W*)?$/.test(lower.slice(last[1]+last[0].length))&&/(?:^|[,.!?\s])$/.test(lower.slice(0,last[1]))&&!/\b(?:about|with|to|at|for|from|of|like|is|are|and|or|than|by|around|behind|near|towards?|circle|me|follow|meet|find|hug|high ?five|fist ?bump|tell|ask|help)\s+$/.test(lower.slice(0,last[1])))return {names:[last[0]],all:false}
  return {names:[],all:false}
}

const strongStops=['stop','freeze','halt','ndal','ndalo','ndaluni','mos lëviz','mos lëvizni']
const stopWords=[...strongStops,'wait','pause','hold on','enough','prit','mjaft']
const stopFillers=['please','now','right now','right there','right here','right away','at once','immediately','it','that','this','there','here','moving',"don't move",'do not move',"that's enough",'all right','you','everyone','everybody','both of you','all of you','both','all','you two','guys','and','&','dhe','no','oh','ok','okay','hey','ju lutem','tani']
const stopStart=new RegExp('^('+[...stopWords].sort((a,b)=>b.length-a.length).map(literal).join('|')+')(?![\\p{L}\\p{N}])(.*)$','iu')

// A recognizer may punctuate the pause before a condition.
const condition=/^[,:–—\s-]*(?:when|if|unless|once|after|before|as soon as)\b/i
// A fresh imperative can supersede the condition. Questions, quotations,
// added actions and changes of addressee need full hearing.
const stopCorrection=/^[^.!?;]+[.!;]+\s*(?:actually[,\s]+)?(?:please\s+)?(?:([^,;.!?]+?),\s*)?stop(?:[,\s]+(?:right\s+)?now)?[.!]*$/i
function correctedPrefix(text,names,rest){
  const match=stopCorrection.exec(rest)
  if(!match)return
  // A name inside the condition is never an extra recipient.
  const prefix=text.trim().replace(/\s+/g,' ').slice(0,-rest.length).trim()
  if(match[1]){
    const said=stopTargets(prefix,names,{bare:true}).names
    if(said.length!==1||said[0].toLowerCase()!==match[1].trim().toLowerCase())return
  }
  return prefix
}
export function conditionalStop(text,names){
  const m=stopStart.exec(leading(text,[...names,...beforeStop]))
  return !!m&&condition.test(m[2])&&!correctedPrefix(text,names,m[2].trim())
}

// null: no Stop. only: nothing but a Stop. bare: made of stop words, names and fillers alone.
// Otherwise they halt and the whole sentence goes to the mind.
export function stopping(text,names,{misheard=false}={}){
  const clean=leading(text,[...names,...beforeStop]),m=stopStart.exec(clean)
  if(!m){
    const later=misheard&&/^[\p{L}\p{N}]+[,.!]\s+(.+)$/u.exec(clean),end=later&&stopping(later[1],names)
    return end?.bare?end:null
  }
  const rest=m[2].trim(),strong=strongStops.includes(m[1].toLowerCase())
  if(condition.test(rest)){
    const prefix=correctedPrefix(text,names,rest)
    return prefix?{only:true,bare:true,rest,prefix}:null
  }
  const left=leading(rest,[...names,...stopFillers])
  if(!left)return {only:true,bare:true,rest}
  const again=stopping(left,names)
  if(again?.bare)return {only:true,bare:true,rest}
  // "Stop, sit down" and "Stop it, sit down": the stop stands clearly alone.
  const between=strong?rest.slice(0,rest.length-left.length):rest.slice(0,1)
  if(/[^\p{L}\p{N}\s'’&]/u.test(between))return {only:!!(strong&&again?.only),rest}
  if(!strong)return null
  return {only:rest.split(/\s+/).length<4&&!/\b(?:and|then|come|go|instead)\b/i.test(rest),rest}
}

// Only an actual bare prefix can be sent on its own. Preserve a trailing address
// in "Stop, Leo, sit down" without taking names from a later sentence.
export function stopPrefix(text,names){
  const stop=stopping(text,names,{misheard:true})
  if(!stop)return ''
  if(stop.only)return stop.prefix||text
  const words=text.trim().replace(/\s+/g,' '),end=words.length-stop.rest.length
  const head=words.slice(0,end).trim(),bare=stopping(head,names)
  if(!bare?.bare)return ''
  if(stopTargets(head,names,bare).names.length)return head
  const rest=stop.rest.split(/[.!?;]/,1)[0],left=leading(rest,[...names,...stopFillers])
  const prefix=words.slice(0,end+rest.length-left.length).replace(/[,\s]+$/u,'')
  return stopping(prefix,names)?.bare?prefix:head
}

// A bare Stop means everybody it names, wherever the name stands: "Stop, Leo, stop!"
export function stopTargets(text,names,stop){
  if(!stop?.bare)return addressed(text,names)
  if(stop.prefix)text=stop.prefix
  const found=matchingNames(text,names).map(r=>r[0])
  const all=/\b(?:everyone|everybody|guys|you (?:all|both|two)|(?:all|both) of you)\b/i.test(text)||!found.length&&/\b(?:both|all(?!\s+right))\b/i.test(text)
  return all?{names:[...names],all}:{names:found,all}
}

// The recognition often writes a short name as another word: "Leda, sit down." for "Leo, sit down."
// Only for a sentence that was not heard clearly, and never against the resident chosen in the list:
// one unknown word called out in front, spelled nearly like the name of only one resident.
// The words stay as they were heard.
const notNames=new Set([...addressWords,...`no oh yes of two guys look listen let lets like last next never nice nothing not none nope nah na nay maybe alright right good
great wow yeah yep sorry careful quick quickly fine there here again then so well first actually left lift low lower lean lie lay leave lead led leap less leg legs lip lips
line light lap law lab lock log long lot loud louder later late lately lunch near nearly nearer neck knee need new news nine noon north note number nod nap stop hold wait`.split(/\s+/)])
const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const next=[i]
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1))
    row=next
  }
  return row[b.length]
}
export function called(text,names,unsure=false,chosen){
  // A later instruction cannot redirect the initial Stop, including in a private recording.
  const head=/^([^.!?;]+)[.!;]+\s*[^.!?;\s]/.exec(text)?.[1]
  const first=head&&stopping(head,names)
  if(first?.bare){
    const stop=stopTargets(head,names,first)
    if(stop.names.length)return stop
  }
  const result=addressed(text,names)
  if(result.names.length||!unsure||names.includes(chosen))return result
  const word=plain(/^[^\p{L}\p{N}]*([\p{L}\p{M}'’-]+)\s*[,.!]\s*\S/u.exec(text)?.[1]||'')
  if(!word||notNames.has(word))return result
  const near=names.filter(n=>plain(n)[0]===word[0]&&distance(plain(n),word)<=2)
  return near.length===1?{names:near,all:false}:result
}

// A doubtful address may neither redirect a selected resident nor add an audience.
export function doubtfulAddress(names,to,unsure,said){
  return !!unsure&&names.includes(to)&&said.some(n=>n!==to)
}

export function spokenTarget(text,{names,to,secret,unsure=false}){
  if((!secret&&!unsure)||stopping(text,names,{misheard:true})?.only)return {}
  const {names:said,opened}=called(text,names,unsure,secret?undefined:to)
  if(!secret)return doubtfulAddress(names,to,unsure,said)?{refused:'unclear',said}:{}
  if(said.length&&(said.length!==1||said[0]!==to))return {refused:'private',said}
  // A private line that begins with somebody else's name and calls nobody may be meant for that one: "Nia is the
  // lamp on". Better not sent than sent to the wrong one. Calling the chosen one by name settles it.
  return !said.length&&opened&&opened!==to?{refused:'unclear',said:[opened]}:{}
}
