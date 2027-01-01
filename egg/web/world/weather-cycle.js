// Forecasts use the save's calendar and PRNG state so an offline world does not jump ahead.
const dayMs = 86400000
const worldDay = 1440 // At the default sky rate, one real second advances one sky minute.
const clearPause = 300
const seasons = ['winter','winter','spring','spring','spring','summer',
  'summer','summer','autumn','autumn','autumn','winter']
const wetChance = {winter:.34,spring:.45,summer:.28,autumn:.4}
const automaticWeather = ['clear','rain','snow']

function latitude(s){
  return Number.isFinite(s.place?.lat)?Math.max(-90,Math.min(90,s.place.lat)):45
}

function begin(s){
  const date=new Date()
  const day=Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/dayMs
  const lon=Number.isFinite(s.place?.lon)?s.place.lon:0
  const seed=(Math.imul(day,65537)+Math.round(latitude(s)*100)*18001+Math.round(lon*100))>>>0
  return {day,started:s.time,seed,next:s.time+clearPause,weather:'clear'}
}

function random(cycle){
  cycle.seed=(Math.imul(cycle.seed,1664525)+1013904223)>>>0
  return cycle.seed/4294967296
}

function forecast(s,cycle){
  const day=cycle.day+Math.floor(Math.max(0,s.time-cycle.started)/worldDay)
  const date=new Date(day*dayMs),lat=latitude(s),pole=Math.abs(lat)
  const season=seasons[(date.getUTCMonth()+(lat<0?6:0))%12]
  const wet=wetChance[season]??wetChance.autumn
  // Closer to the poles, cool seasons favor snow. A tropical rainy day stays rain.
  const snowline=season==='winter'?40:season==='summer'?80:62
  const snow=Math.max(0,Math.min(.95,(pole-snowline)/22))
  return random(cycle)>=wet?'clear':random(cycle)<snow?'snow':'rain'
}

function valid(cycle){
  return cycle && Number.isSafeInteger(cycle.day) && Number.isFinite(cycle.started) &&
    Number.isFinite(cycle.next) && Number.isInteger(cycle.seed) && cycle.seed>=0 && cycle.seed<=0xffffffff &&
    automaticWeather.includes(cycle.weather)
}

export function stepWeather(s){
  const {sky,time}=s
  if(!Number.isFinite(time))return
  // Pin the calendar even if the world is currently under a manual hold.
  if(!valid(s.weatherCycle))s.weatherCycle=begin(s)
  const cycle=s.weatherCycle
  if(sky.until){
    if(time>sky.until){
      sky.weather='clear';sky.until=0
      cycle.weather='clear'
      cycle.next=time+clearPause
    }
    return
  }
  sky.weather??='clear'
  if(sky.weather!==cycle.weather){
    // Older saves and other weather setters can have a choice with no expiry.
    if(sky.weather==='clear'){
      cycle.weather='clear'
      cycle.next=time+clearPause
    }
    return
  }
  if(time<cycle.next)return
  cycle.weather=sky.weather=forecast(s,cycle)
  const duration=cycle.weather==='clear'?420:180
  cycle.next=time+duration+Math.round(random(cycle)*duration)
}
