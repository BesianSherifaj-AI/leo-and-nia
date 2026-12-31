// The same line twice in a row. Nothing here decides what anybody says: a line that was just
// said is simply not said again, and its speaker is told so.

const words=text=>String(text??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').filter(Boolean)

// Longest run of words both lines share in the same order.
function shared(a,b){
  let row=new Array(b.length+1).fill(0)
  for(const word of a){
    const next=[0]
    for(let j=0;j<b.length;j++)next.push(word===b[j]?row[j]+1:Math.max(row[j+1],next[j]))
    row=next
  }
  return row[b.length]
}

export const SHORT=4,ALIKE=.75

// 'same': word for word. 'near': three quarters of the words in the same order. '' otherwise.
// Lines of fewer than four words only count when they are the same: “Rock.” and “Paper.” are a game.
export function alike(first,second){
  const a=Array.isArray(first)?first:words(first),b=Array.isArray(second)?second:words(second)
  if(!a.length||!b.length)return ''
  if(a.length===b.length&&a.every((word,i)=>word===b[i]))return 'same'
  if(Math.min(a.length,b.length)<SHORT)return ''
  return 2*shared(a.slice(0,80),b.slice(0,80))/(Math.min(a.length,80)+Math.min(b.length,80))>=ALIKE?'near':''
}

// Whether the host's own words already hold this line. What he dictates is said as often as he likes.
export function dictated(order,line){
  const mine=words(line)
  return !!mine.length&&(' '+words(order).join(' ')+' ').includes(' '+mine.join(' ')+' ')
}

// Remembers what each speaker said for a short while. `seconds` is counted from the end of a line,
// `brief` is the window for lines of fewer than four words, which may well come twice on purpose.
export function createEcho({seconds=30,brief=3,keep=8}={}){
  const said=new Map()
  return {
    // The earlier line that this one repeats, or null. A line that is let through is remembered.
    // `to` is the person asked. Within an order only lines of that same order count, and the lines
    // of one plan (`plan`) may repeat each other: “say it three times” is three times.
    again(who,text,now,span=0,{to,order,plan}={}){
      const mine=words(text)
      if(!mine.length)return null
      const rows=(said.get(who)||[]).filter(row=>now<=row.until)
      const free=row=>row.to!==to||order!==undefined&&(row.order!==order||plan&&row.plan===plan)
      const hit=rows.find(row=>!free(row)&&alike(row.words,mine)&&(mine.length>=SHORT||now-row.at<=brief))
      if(!hit)rows.push({words:mine,to,order,plan,text:String(text),at:now,until:now+span+(mine.length>=SHORT?seconds:brief)})
      said.set(who,rows.slice(-keep))
      return hit?hit.text:null
    },
    forget(who){if(who===undefined)said.clear();else said.delete(who)}
  }
}
