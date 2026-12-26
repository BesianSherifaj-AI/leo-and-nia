// A long line is shown piece by piece, always the piece that is being spoken.
const cache=new Map()
export function pieces(text,size=96){
  const key=size+' '+text
  if(cache.has(key))return cache.get(key)
  const out=[];let from=0
  while(from<text.length){
    let to=text.length
    if(to-from>size){
      const rest=text.slice(from,from+size+1),whole=[...rest.matchAll(/[.!?…]["”’)]*\s/g)].at(-1),small=[...rest.matchAll(/[,;:–—]\s/g)].at(-1),gap=rest.lastIndexOf(' ')
      // Prefer the end of a sentence, then a comma, then any gap between words.
      to=from+(whole&&whole.index>size*.25?whole.index+whole[0].length:small&&small.index>size*.45?small.index+small[0].length:gap>0?gap+1:size)
    }
    out.push([from,to]);from=to
  }
  if(cache.size>60)cache.clear()
  cache.set(key,out);return out
}
export function piece(text,elapsed,seconds,words){
  const all=pieces(text)
  if(all.length<2)return text
  // Word times of the real voice are [seconds, first letter, length]. Without a voice the letters share the time evenly.
  let at=0
  if(words?.length)for(const [t,i] of words){if(t>elapsed+.025)break;at=i}
  else at=text.length*Math.min(.999,Math.max(0,elapsed/Math.max(.1,seconds)))
  const hit=all.find(([,to])=>at<to)||all.at(-1)
  return text.slice(...hit).trim()
}
