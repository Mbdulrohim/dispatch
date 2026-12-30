export const haversine=(a,b)=>{const r=Math.PI/180,h=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2;return 12742*Math.asin(Math.sqrt(h))}
export const lagosHour=()=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',hour:'2-digit',hourCycle:'h23'}).format())
export const isNight=h=>h>=20||h<6
// Used only without Google live traffic: extra time as a share of free-flow time.
export const typicalDelay=(minutes,h)=>Math.round(minutes*(h>=7&&h<10||h>=16&&h<20?.9:isNight(h)?.15:.35))
export function price(rates,{km,delay},hour){
  const parts={base:rates.base,distance:Math.round(rates.km*km),traffic:rates.delay*delay,night:isNight(hour)?rates.night:0}
  return {parts,amount:50*Math.ceil(Object.values(parts).reduce((a,b)=>a+b)/50)}
}
