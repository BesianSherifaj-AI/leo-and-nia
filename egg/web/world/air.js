// Air is derived from the existing world clock and place. It has no saved state of its own.
import {airTemperature,moment} from '../clock.js'

const tau=2*Math.PI,radians=Math.PI/180,dayMs=864e5
const profiles={
  clear:{windMps:3,humidity:.46,pressurePa:101325},
  rain:{windMps:4.5,humidity:.86,pressurePa:100400},
  snow:{windMps:3.8,humidity:.78,pressurePa:100850},
  fireflies:{windMps:3,humidity:.62,pressurePa:101325},
  aurora:{windMps:3,humidity:.42,pressurePa:101325},
  storm:{windMps:9,humidity:.92,pressurePa:98500}
}

// Wind direction is a bearing in radians clockwise from north.
export function airAt(s){
  const {hour,weather}=s.sky,lat=s.place?.lat??45,lon=s.place?.lon??0
  if(!Number.isFinite(hour)||!Number.isFinite(lat)||!Number.isFinite(lon))throw new RangeError('Invalid weather clock or place')
  const date=moment(s),year=date.getFullYear(),tempC=airTemperature(s)
  if(!Number.isFinite(year)||!Number.isFinite(tempC))throw new RangeError('Invalid weather date or temperature')
  const start=Date.UTC(year,0,1),end=Date.UTC(year+1,0,1),today=Date.UTC(year,date.getMonth(),date.getDate())
  const annual=tau*(today-start+dayMs*hour/24)/(end-start)
  const daily=tau*(hour/24)+lon*radians,latitude=lat*radians
  const day=Math.sin(daily),season=Math.cos(annual+latitude)
  const p=Object.hasOwn(profiles,weather)?profiles[weather]:profiles.clear
  const bearing=lon*radians+Math.PI+.5*Math.sin(latitude)+.3*day+.2*season
  return {
    windMps:p.windMps+.12*day+.06*season,
    windDir:(bearing%tau+tau)%tau,
    humidity:p.humidity+.025*day+.025*season,
    pressurePa:Math.round(p.pressurePa+400*season+180*day),
    rainMmH:weather==='rain'?3+1.2*day+.8*season:0,
    snowMmH:weather==='snow'?1+.4*day+.3*season:0,
    tempC
  }
}

// The hour a new world starts with (freshLife in activities.js).
const FIRST_HOUR=10
// Keep legacy coordinates and a broken hour out of the strict sampler without changing the save.
// The sky keeps the last hour it was worked out for.
export function liveAir(s){
  if(!Number.isFinite(s.sky.hour))s={...s,sky:{...s.sky,hour:Number.isFinite(s.sky.seenHour)?s.sky.seenHour:FIRST_HOUR}}
  const {lat,lon}=s.place??{}
  const validLat=Number.isFinite(lat)&&Math.abs(lat)<=90
  const validLon=Number.isFinite(lon)&&Math.abs(lon)<=180
  if(!s.place||validLat&&validLon)return airAt(s)
  return airAt({sky:s.sky,place:{lat:validLat?lat:45,lon:validLon?lon:0}})
}

export function liveWindMps(s){return liveAir(s).windMps}
