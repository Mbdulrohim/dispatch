import {randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import store from './store.mjs'
import {haversine,lagosHour,typicalDelay,price} from './pricing.mjs'
const env=process.env,demo=!env.SECRET
if(!demo&&env.SECRET.length<32)throw Error('SECRET must be at least 32 characters')
const shop=JSON.parse(env.STORE||'{"name":"Techie Base Ikeja","lat":6.5937911,"lng":3.3378036}')
const rates=JSON.parse(env.RATES||'{"base":800,"km":140,"delay":30,"night":400,"maxKm":35}')
for(const k of ['base','km','delay','night','maxKm'])if(!(Number.isFinite(rates[k])&&rates[k]>=0))throw Error('Bad rate: '+k)
const DAY=86400,token=()=>randomBytes(32).toString('hex')
const valid=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180
const text=(x,n)=>typeof x==='string'?x.trim().slice(0,n):''
function check(ok,msg,status=400){if(!ok)throw Object.assign(Error(msg),{status})}
async function route(dest,hour){
  if(env.ROUTES_KEY){
    const w=({lat,lng})=>({location:{latLng:{latitude:lat,longitude:lng}}})
    const res=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',signal:AbortSignal.timeout(8000),
      headers:{'Content-Type':'application/json','X-Goog-Api-Key':env.ROUTES_KEY,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration,routes.staticDuration'},
      body:JSON.stringify({origin:w(shop),destination:w(dest),travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE'})})
    check(res.ok,'Routing is unavailable. Contact the shop for a price.',503)
    const r=(await res.json()).routes?.[0]
    check(r,'No road route to that pin. Move it closer to a road.')
    const s=parseFloat(r.duration),n=parseFloat(r.staticDuration)
    return {km:r.distanceMeters/1000,minutes:Math.ceil(s/60),delay:Math.ceil(Math.max(0,s-n)/60),line:null,source:'live'}
  }
  let km,free,line,source='typical'
  try{
    if(env.NODE_ENV==='test')throw 0
    const res=await fetch(`https://router.project-osrm.org/route/v1/driving/${shop.lng},${shop.lat};${dest.lng},${dest.lat}?overview=simplified&geometries=geojson`,{signal:AbortSignal.timeout(6000)})
    const r=(await res.json()).routes[0]
    km=r.distance/1000;free=r.duration/60;line=r.geometry.coordinates.map(([a,b])=>[b,a])
  }catch{km=haversine(shop,dest)*1.35;free=km*2;line=[[shop.lat,shop.lng],[dest.lat,dest.lng]];source='approximate'}
  const delay=typicalDelay(free,hour)
  return {km,minutes:Math.ceil(free)+delay,delay,line,source}
}
const hits=new Map();setInterval(()=>hits.clear(),60000).unref?.()
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const job=async id=>{const j=typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)&&await store.get('job:'+id);check(j,'This quote or order has expired',410);return j}
const save=(j,ttl=DAY)=>store.set('job:'+j.id,j,ttl)
async function run(action,b,auth,ip){
  const key=ip+action;hits.set(key,(hits.get(key)||0)+1)
  check(hits.get(key)<=(action==='quote'?20:action==='search'?40:300),'Too many requests. Wait a minute.',429)
  if(action==='config')return {demo,shop,rates,shopOrigin:env.SHOP_ORIGIN||null}
  if(action==='search'){
    const q=text(b.q,80);check(q.length>2,'Type at least 3 letters')
    const r=await fetch(`https://photon.komoot.io/api/?limit=5&lat=${shop.lat}&lon=${shop.lng}&bbox=${shop.lng-.5},${shop.lat-.4},${shop.lng+.5},${shop.lat+.4}&q=`+encodeURIComponent(q),{signal:AbortSignal.timeout(6000)}).catch(()=>null)
    check(r?.ok,'Address search is offline. Tap the map instead.',503)
    return (await r.json()).features.map(({properties:p,geometry:g})=>({label:[...new Set([p.name,p.street,p.district,p.city||p.county].filter(Boolean))].slice(0,3).join(', '),city:p.city||p.county||p.name||'',state:p.state||'',lat:g.coordinates[1],lng:g.coordinates[0]}))
  }
  if(action==='quote'){
    check(valid(b.dest),'Choose a drop-off point first')
    const dest={lat:b.dest.lat,lng:b.dest.lng}
    check(haversine(shop,dest)<=rates.maxKm,`That is outside our ${rates.maxKm} km delivery area`)
    const hour=demo&&{quiet:11,rush:18,night:22}[b.when]||lagosHour(),t=await route(dest,hour)
    check(t.km>0&&t.km<=rates.maxKm,`That is outside our ${rates.maxKm} km delivery area`)
    const q={id:token(),dest,...t,...price(rates,t,hour),currency:'NGN',expires:Date.now()+600000,state:'quoted'}
    await save(q,600);return q
  }
  if(['accept','lookup','close','assign'].includes(action)){
    check(demo||same(auth,env.SECRET),'Forbidden',403)
    const j=await job(b.id)
    if(action==='lookup')return j
    if(action==='close'){await Promise.all(['job:'+j.id,'pos:'+j.id,'done:'+j.id,'rider:'+j.rider,'viewer:'+j.viewer].map(k=>store.del(k)));return {closed:true}}
    if(action==='assign'){check(j.rider,'Order is not paid yet',409);j.riderName=text(b.name,40);j.riderPhone=text(b.phone,20);await save(j);return {ok:true}}
    const order=text(b.order,80)
    check(order&&b.amount===j.amount,'The delivery fee does not match the quote',409)
    if(!j.rider){
      check(j.expires>Date.now(),'This price expired. Refresh it.',409)
      Object.assign(j,{order,rider:token(),viewer:token(),code:String(randomInt(1000,10000)),state:'assigned',
        name:text(b.name,60),phone:text(b.phone,20),note:text(b.note,160)})
      await Promise.all([save(j),store.set('rider:'+j.rider,j.id,DAY),store.set('viewer:'+j.viewer,j.id,DAY)])
    }
    check(j.order===order,'Quote already used for another order',409)
    return {rider:j.rider,viewer:j.viewer}
  }
  const view=action==='track'
  check(view||['trip','point','stop','finish'].includes(action),'Unknown endpoint',404)
  check(/^[a-f0-9]{64}$/.test(auth),'Missing access',403)
  const id=await store.get((view?'viewer:':'rider:')+auth)
  check(id,'This link is invalid or has expired',410)
  // Position and completion live in their own keys so a late GPS write cannot undo "delivered".
  const [j,pos,done]=await Promise.all([job(id),store.get('pos:'+id),store.get('done:'+id)])
  const state=done?.at?'delivered':pos?.paused?'paused':pos?'sharing':'assigned'
  const {dest,line,km,minutes,order}=j,common={shop,dest,line,km,minutes,order,state,now:Date.now()}
  if(view)return {...common,last:state==='sharing'?pos:null,code:done?.at?null:j.code,riderName:j.riderName,riderPhone:j.riderPhone}
  if(action==='trip')return {...common,name:j.name,phone:j.phone,note:j.note}
  check(state!=='delivered','This trip has ended',409)
  if(action==='point'){
    check(valid(b)&&b.accuracy>0&&b.accuracy<=150,'Waiting for a better GPS signal')
    check(Number.isFinite(b.at)&&Math.abs(Date.now()-b.at)<60000&&(!pos?.at||b.at>pos.at),'Old GPS reading')
    await store.set('pos:'+id,{lat:b.lat,lng:b.lng,accuracy:b.accuracy,at:b.at},DAY);return {state:'sharing'}
  }
  if(action==='stop'){await store.set('pos:'+id,{paused:true},DAY);return {state:'paused'}}
  const tries=done?.tries||0
  check(tries<8,'Too many wrong codes. Call the shop.',429)
  if(String(b.code)!==j.code){await store.set('done:'+id,{tries:tries+1},DAY);check(false,'Wrong code. Ask the customer for the 4 digits on their tracking page.')}
  await store.set('done:'+id,{at:Date.now()},DAY);await store.del('pos:'+id)
  return {state:'delivered'}
}
export async function handle(req,ip='local'){
  // No cookies are used, so an open demo is safe to call from any page. Live mode allows only the shop.
  const cors={'Cache-Control':'no-store','Access-Control-Allow-Origin':demo?'*':env.SHOP_ORIGIN||'null','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Max-Age':'86400','Vary':'Origin'}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
  const json=(x,status=200)=>Response.json(x,{status,headers:cors})
  try{
    check(req.method==='POST'&&req.headers.get('content-type')?.startsWith('application/json'),'JSON POST required',405)
    const raw=await req.text();check(raw.length<4096,'Too large',413)
    const b=JSON.parse(raw);check(b&&typeof b==='object','Invalid body')
    return json(await run(new URL(req.url).pathname.split('/').pop(),b,(req.headers.get('authorization')||'').replace(/^Bearer /,''),ip))
  }catch(e){
    if(!e.status&&!(e instanceof SyntaxError))console.error(e?.message)
    return json({error:e.status?e.message:'Something went wrong. Try again.'},e.status||(e instanceof SyntaxError?400:500))
  }
}
