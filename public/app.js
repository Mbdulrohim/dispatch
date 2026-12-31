const $=s=>document.querySelector(s),view=$('#view'),err=$('#error')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt()};`),naira=n=>'₦'+Number(n).toLocaleString('en-NG')
const fail=e=>{err.textContent=e.message||String(e)}
addEventListener('unhandledrejection',e=>fail(e.reason));addEventListener('hashchange',()=>location.reload())
const [role,key]=location.hash.slice(1).split('=')
async function post(path,data={},access=''){
  const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(access&&{Authorization:'Bearer '+access})},body:JSON.stringify(data)})
  const x=await r.json().catch(()=>({error:'The server did not answer. Try again.'}))
  if(!r.ok)throw Object.assign(Error(x.error),{status:r.status});return x
}
const busy=(b,f)=>async()=>{err.textContent='';b.disabled=true;try{await f()}catch(e){fail(e)}finally{b.disabled=false}}
const cfg=await post('config'),shop=cfg.shop
const orders={all:()=>JSON.parse(localStorage.orders||'[]'),save(x){localStorage.orders=JSON.stringify(x)}}
// ---------- map
const map=L.map('map',{zoomControl:false}).setView([shop.lat,shop.lng],12)
L.control.zoom({position:'topright'}).addTo(map)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map)
const layers={};let line
function pin(id,kind,p,title){
  if(!p){layers[id]?.remove();delete layers[id];return}
  if(layers[id])return layers[id].setLatLng(p)
  return layers[id]=L.marker(p,{title,alt:title,zIndexOffset:kind==='rider'?999:0,icon:L.divIcon({className:'pin '+kind,iconSize:[30,30],html:title[0]})}).addTo(map)
}
function draw(coords){line?.remove();line=coords&&L.polyline(coords,{color:'#0071e3',weight:5,opacity:.9}).addTo(map)}
const fit=(...p)=>map.fitBounds(L.latLngBounds(p.filter(Boolean)),{padding:[60,60],maxZoom:16})
pin('shop','shop',shop,'Shop')
const nav=a=>$('#nav').innerHTML=`<a href="#" ${a?'':'aria-current="page"'}>Checkout</a><a href="#shop" ${a?'aria-current="page"':''}>Merchant</a>`
const link=(r,t)=>`${location.origin}/#${r}=${t}`
const labels={assigned:'Waiting for rider',sharing:'On the way',paused:'Rider paused',delivered:'Delivered',expired:'Expired'}
// ---------- checkout
function checkout(){
  nav();const item={name:'iPhone 15, 128 GB',price:985000};let dest,quote,ver=0,timer,q=''
  view.innerHTML=`<h1>Where should we deliver?</h1><p>${esc(shop.name)} delivers up to ${cfg.rates.maxKm} km. Search, or tap the map.</p>
  <label for="addr">Delivery address</label><input id="addr" autocomplete="off" placeholder="Street or area, e.g. Yaba"><ul class="hits" id="hits"></ul>
  ${cfg.demo?`<fieldset class="when"><legend hidden>Time of day</legend>${[['now','Now'],['quiet','Midday'],['rush','Rush hour'],['night','Night']].map(([v,t],i)=>`<label><input type="radio" name="when" value="${v}" ${i?'':'checked'}><span>${t}</span></label>`).join('')}</fieldset>`:''}<div id="out" aria-live="polite"></div>`
  const out=$('#out')
  $('#addr').oninput=e=>{clearTimeout(timer);q=e.target.value.trim();if(q.length<3)return $('#hits').innerHTML='';timer=setTimeout(async()=>{
    const mine=q;let r;try{r=await post('search',{q})}catch(e){return mine===q&&fail(e)}
    if(mine!==q)return
    $('#hits').innerHTML=''
    if(!r.length)return fail('No match. Try the area name, or tap the map.')
    err.textContent=''
    for(const f of r){const b=document.createElement('button'),li=document.createElement('li')
      b.textContent=f.label
      b.onclick=()=>{$('#addr').value=b.textContent;$('#hits').innerHTML='';choose({lat:f.lat,lng:f.lng})};li.append(b);$('#hits').append(li)}
  },350)}
  map.on('click',e=>{$('#hits').innerHTML='';$('#addr').value='Pinned location';choose({lat:e.latlng.lat,lng:e.latlng.lng})})
  document.querySelectorAll('[name=when]').forEach(r=>r.onchange=()=>dest&&choose(dest))
  async function choose(p){
    dest=p;const v=++ver;err.textContent='';pin('drop','drop',p,'Drop-off');out.innerHTML='<p style="margin-top:20px">Pricing this route…</p>'
    try{quote=await post('quote',{dest,when:$('[name=when]:checked')?.value})}catch(e){if(v===ver){out.innerHTML='';draw();fail(e)}return}
    if(v!==ver)return
    draw(quote.line);fit(shop,dest);const {parts:x}=quote
    out.innerHTML=`<div class="fee">${naira(quote.amount)}</div><p>${quote.km.toFixed(1)} km, about ${quote.minutes} min. Price held until ${new Date(quote.expires).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}.</p>
    <dl><div><dt>Base fee</dt><dd>${naira(x.base)}</dd></div><div><dt>Distance</dt><dd>${naira(x.distance)}</dd></div><div><dt>${quote.source==='live'?'Live':'Typical'} traffic, ${quote.delay} min</dt><dd>${naira(x.traffic)}</dd></div>${x.night?`<div><dt>Night delivery</dt><dd>${naira(x.night)}</dd></div>`:''}
    ${cfg.demo?`<div><dt>${item.name}</dt><dd>${naira(item.price)}</dd></div><div class="sum"><dt>Total, fee rounded up to ₦50</dt><dd>${naira(item.price+quote.amount)}</dd></div>`:''}</dl>
    ${cfg.demo?'<div class="row"><div><label for="name">Name</label><input id="name" maxlength="60" value="Ada (sample)"></div><div><label for="phone">Phone</label><input id="phone" type="tel" maxlength="20" value="0800 000 0000"></div></div><label for="note">Landmark for the rider</label><input id="note" maxlength="160" placeholder="Opposite the filling station">':''}
    <button class="main" id="pay">${cfg.demo?'Place demo order':'Use this delivery fee'}</button>${cfg.demo?'<p class="fine">Demo shop. No payment is taken.</p>':''}`
    $('#pay').onclick=busy($('#pay'),async()=>{
      if(Date.now()>=quote.expires)return choose(dest)
      if(!cfg.demo){if(parent===window)throw Error('Open this inside the shop checkout');return parent.postMessage({type:'delivery-quote',id:quote.id,amount:quote.amount,dest},cfg.shopOrigin||location.origin)}
      const ref='DSP-'+quote.id.slice(0,5).toUpperCase(),name=$('#name').value
      const t=await post('accept',{id:quote.id,amount:quote.amount,order:ref,name,phone:$('#phone').value,note:$('#note').value})
      orders.save([{id:quote.id,ref,name,amount:quote.amount,item:item.name,...t},...orders.all()].slice(0,30));location.hash='track='+t.viewer
    })
  }
}
// ---------- merchant
function merchant(){
  nav(1);let list=orders.all()
  view.innerHTML=`<h1>Orders</h1><p>Assign a rider, then send them their private link.</p><div id="jobs"></div>`
  if(!list.length)return $('#jobs').innerHTML='<p>No orders yet. Place a demo order at checkout and it appears here.</p><a class="btn main" href="#">Go to checkout</a>'
  $('#jobs').innerHTML=list.map((o,i)=>`<article class="job" data-i="${i}"><div class="row"><h2>${esc(o.ref)}</h2><span class="state" id="s${i}">Checking…</span></div><p>${esc(o.name)}, ${esc(o.item)}. Delivery ${naira(o.amount)}</p>
  <div class="live"><div class="row"><input aria-label="Rider name" class="rn" placeholder="Rider name" maxlength="40" value="${esc(o.rn)}"><input aria-label="Rider WhatsApp number" class="rp" type="tel" placeholder="WhatsApp number" maxlength="20" value="${esc(o.rp)}"></div>
  <div class="row"><button class="main send">Send on WhatsApp</button><button class="copy">Copy rider link</button></div></div>
  <div class="row"><a class="btn" target="_blank" rel="noopener" href="#rider=${o.rider}">Rider view</a><a class="btn" target="_blank" rel="noopener" href="#track=${o.viewer}">Customer view</a><button class="rm">Remove</button></div></article>`).join('')
  document.querySelectorAll('.job').forEach(el=>{
    const o=list[el.dataset.i],f=s=>el.querySelector(s),url=link('rider',o.rider)
    const assign=async()=>{o.rn=f('.rn').value.trim();o.rp=f('.rp').value.trim();orders.save(list);await post('assign',{id:o.id,name:o.rn,phone:o.rp})}
    f('.send').onclick=()=>{const p=f('.rp').value.replace(/\D/g,'').replace(/^0/,'234');open(`https://wa.me/${p}?text=`+encodeURIComponent(`Techie Base delivery ${o.ref}. Open this link and tap Start sharing: ${url}`),'_blank','noopener');assign().catch(fail)}
    f('.copy').onclick=busy(f('.copy'),async()=>{await navigator.clipboard.writeText(url);await assign();f('.copy').textContent='Copied'})
    f('.rm').onclick=busy(f('.rm'),async()=>{if(!confirm(`Remove ${o.ref}? Its rider and tracking links stop working.`))return;await post('close',{id:o.id}).catch(e=>{if(e.status!==410)throw e});orders.save(orders.all().filter(x=>x.id!==o.id));location.reload()})
  })
  const ended={}
  async function poll(){
    if(!document.hidden)await Promise.all(list.map(async(o,i)=>{if(ended[i])return
      let r;try{r=await post('track',{},o.viewer)}catch(e){if(e.status!==410)return;r={state:'expired'}}
      const s=$('#s'+i);s.textContent=labels[r.state];s.className='state '+r.state
      pin('r'+i,'rider',r.last,'Rider '+o.ref);pin('d'+i,'drop',r.state==='delivered'?null:r.dest,'Drop-off '+o.ref)
      if(r.state==='delivered'||r.state==='expired'){ended[i]=1;document.querySelector(`[data-i="${i}"] .live`).hidden=true}
    }));setTimeout(poll,6000)}
  poll()
}
// ---------- rider
async function rider(){
  const t=await post('trip',{},key);let watch=null,lock,sim,stamp=0,chain=Promise.resolve()
  pin('drop','drop',t.dest,'Drop-off');draw(t.line);fit(shop,t.dest)
  if(t.state==='delivered')return ended()
  view.innerHTML=`<h1>Deliver to ${esc(t.name||'customer')}</h1><p>${esc(t.order)}, ${t.km.toFixed(1)} km, about ${t.minutes} min</p>${t.note?`<p><b>Landmark:</b> ${esc(t.note)}</p>`:''}
  <div class="row"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${t.dest.lat},${t.dest.lng}">Directions</a>${t.phone?`<a class="btn" href="tel:${esc(t.phone.replace(/[^\d+]/g,''))}">Call customer</a>`:''}</div>
  <button class="main" id="go">Start sharing location</button><p class="fine" id="msg" aria-live="polite">The customer and shop see your position until you stop or deliver. Keep this page open while riding.</p>
  ${cfg.demo?'<button id="sim">Simulate the ride</button>':''}
  <form id="fin"><label for="code">Customer's delivery code</label><div class="row"><input id="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="4 digits"><button style="margin:0">Mark delivered</button></div></form>`
  const send=p=>chain=chain.then(async()=>{await post('point',p,key);err.textContent='';pin('rider','rider',p,'Rider');$('#msg').textContent='Location shared at '+new Date().toLocaleTimeString()}).catch(fail)
  const awake=async()=>{try{lock=await navigator.wakeLock?.request('screen')}catch{}}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&watch!==null)awake()})
  const halt=()=>{if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;clearInterval(sim);sim=null;lock?.release();lock=null;$('#go').textContent='Start sharing location'}
  $('#go').onclick=busy($('#go'),async()=>{
    if(watch!==null||sim){halt();await chain;await post('stop',{},key);$('#msg').textContent='Sharing stopped. Your last position was cleared.';return}
    if(!navigator.geolocation)throw Error('This browser cannot share location')
    awake();$('#go').textContent='Stop sharing';$('#msg').textContent='Finding your position…'
    watch=navigator.geolocation.watchPosition(p=>{if(Date.now()-stamp<5000)return;stamp=Date.now();const c=p.coords;send({lat:c.latitude,lng:c.longitude,accuracy:c.accuracy,at:p.timestamp})},
      e=>{if(e.code===1){halt();fail('Location is blocked. Allow it in your browser settings, then start again.')}else fail('Weak GPS signal. Still trying…')},{enableHighAccuracy:true,maximumAge:0,timeout:20000})
  })
  if(cfg.demo)$('#sim').onclick=()=>{if(sim)return;halt();const pts=t.line||[[shop.lat,shop.lng],[t.dest.lat,t.dest.lng]],cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+map.distance(pts[i-1],pts[i]))
    let n=0;$('#go').textContent='Stop sharing'
    const step=()=>{const d=cum.at(-1)*Math.min(1,n++/30);let i=cum.findIndex(c=>c>=d);if(i<1)i=1;const f=(d-cum[i-1])/((cum[i]-cum[i-1])||1),[a,b]=[pts[i-1],pts[i]]
      send({lat:a[0]+(b[0]-a[0])*f,lng:a[1]+(b[1]-a[1])*f,accuracy:8,at:Date.now()});if(n>30)clearInterval(sim)};sim=setInterval(step,2000);step()}
  $('#fin').onsubmit=e=>{e.preventDefault();const b=$('#fin button');busy(b,async()=>{await chain;await post('finish',{code:$('#code').value},key);halt();ended()})()}
  function ended(){pin('rider');view.innerHTML='<h1>Delivered</h1><p>The trip is closed and your location has been cleared. You can close this page.</p>'}
}
// ---------- customer
function track(){
  let first=true
  if(orders.all().some(o=>o.viewer===key))nav(0),$('#nav').firstChild.removeAttribute('aria-current')
  view.innerHTML='<h1 id="h">Finding your order…</h1><p id="sub" aria-live="polite"></p><div id="more"></div>'
  async function poll(){
    let r;try{r=await post('track',{},key);err.textContent=''}catch(e){fail(e);if(e.status===410){$('#h').textContent='Tracking has ended';return}return setTimeout(poll,5000)}
    pin('drop','drop',r.dest,'Drop-off');pin('rider','rider',r.last,'Rider')
    if(first){draw(r.line);fit(shop,r.dest);first=false}
    const age=r.last?Math.max(0,Math.round((r.now-r.last.at)/1000)):0,left=r.last?map.distance(r.last,r.dest)/Math.max(1,map.distance(shop,r.dest)):1,eta=Math.max(1,Math.round(r.minutes*Math.min(1.5,left)))
    const who=esc(r.riderName||'Your rider')
    const [h,s]={assigned:['Order confirmed',`We are getting your rider ready. The trip takes about ${r.minutes} min.`],paused:['Rider paused sharing','The map updates when they start again.'],delivered:['Delivered','Thanks for your order. Location sharing has ended.'],
      sharing:left<.04?[who+' has arrived','Meet them at your drop-off point.']:[`Arriving in about ${eta} min`,age>45?`No update for ${age} seconds. The rider may be out of signal.`:`${who} is on the way. Updated ${age<3?'just now':age+' seconds ago'}.`]}[r.state]
    $('#h').innerHTML=h;$('#sub').innerHTML=s
    const more=(r.code?`<div class="code"><span>Give this code to the rider only when you have your package</span><b>${r.code}</b></div>`:'')+(r.riderPhone&&r.code?`<a class="btn" href="tel:${esc(r.riderPhone.replace(/[^\d+]/g,''))}">Call rider</a>`:'')+`<dl><div><dt>Order</dt><dd>${esc(r.order)}</dd></div><div><dt>Distance</dt><dd>${r.km.toFixed(1)} km</dd></div></dl>`
    if($('#more').dataset.h!==more){$('#more').innerHTML=more;$('#more').dataset.h=more}
    if(r.state!=='delivered')setTimeout(poll,document.hidden?15000:4000)
  }
  poll()
}
({rider,track,shop:merchant}[role]||checkout)()
