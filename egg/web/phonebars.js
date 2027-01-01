// Signal bars between two phones, for display only. The numbers come from the teaching model in
// world/phonenet.js: a game estimate, not real coverage. Nothing that delivers a message or a call reads them.
import {holder} from './messages.js'
import {INVENTED,link,wallsBetween} from './world/phonenet.js'

// The one rule for seeing where a contact is, used by the Map and by the bars: the contact shares
// with the reader and carries a phone with power.
export const sharesPlace=(s,contact,reader)=>{
  const d=s.phones[contact]
  return !!(d?.share.includes(reader)&&d.battery&&holder(s,d)===contact)
}
// The Map refuses a borrowed phone and a screen that is not seen. So do the bars.
const mapReadable=(s,n,d)=>d.owner===n&&s.minds[n]?.vision!==false&&!(s.people[n].face?.lids>=.98)
const pocketHeight=.86
function place(s,d){
  const carrier=s.people[holder(s,d)],item=s.items[d.id]
  if(carrier?.away||item?.hidden)return
  return item||carrier&&{x:carrier.x,y:(carrier.y??0)+pocketHeight,z:carrier.z}
}
// null means there is nothing to estimate, which is not the same as zero bars.
export function phoneBars(s,from,to){
  if(!s.grid?.cells||!from?.battery||!to?.battery||from.id===to.id)return null
  const tx=place(s,from),rx=place(s,to)
  if(!tx||!rx)return null
  try{return link({tx,rx,walls:wallsBetween(s.grid,tx,rx)}).bars}
  catch(e){if(e instanceof RangeError)return null;throw e}
}
// Bars hint at a distance, so a contact who does not share a location is a name alone.
// The note stands first so a long list cannot push it off the glass.
export function contactLines(s,n,d,names){
  const readable=mapReadable(s,n,d)
  let any=false
  const lines=names.map(name=>{
    const bars=readable&&sharesPlace(s,name,n)?phoneBars(s,d,s.phones[name]):null
    if(bars===null)return name
    any=true
    return name+' · '+bars+'/'+INVENTED.maxBars+' bars'
  })
  return any?['Signal bars are a game estimate. They change nothing about messages or calls.',...lines]:lines
}
