import assert from 'node:assert/strict'
process.env.NODE_ENV='test';delete process.env.SECRET
const {handle}=await import('./lib/app.mjs'),{price}=await import('./lib/pricing.mjs')
const call=async(path,data={},token='',status=200)=>{
  const r=await handle(new Request('http://x/api/'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(data)}))
  const b=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(b));return b}
const rates={base:800,km:140,delay:30,night:400}
assert.deepEqual([[5,11],[25,18],[10,22]].map(([delay,h])=>price(rates,{km:12,delay},h).amount),[2650,3250,3200])
const dest={lat:6.5095,lng:3.3711}
const a=await call('quote',{dest,when:'quiet'}),r=await call('quote',{dest,when:'rush'})
assert(r.amount>a.amount)
await call('quote',{dest:{lat:0,lng:0}},'',400)
const order={order:'123',amount:a.amount,id:a.id,name:'Ada'}
await call('accept',{...order,amount:1},'',409)
const {rider,viewer}=await call('accept',order)
assert.equal((await call('accept',order)).viewer,viewer)
await call('accept',{...order,order:'other'},'',409)
await call('track',{},rider,410);await call('trip',{},viewer,410)
const point={...dest,accuracy:12,at:Date.now()}
await call('point',point,viewer,410);await call('point',point,rider)
assert.deepEqual((await call('track',{},viewer)).last,point)
await call('point',point,rider,400)
await call('stop',{},rider);assert.equal((await call('track',{},viewer)).last,null)
const {code}=await call('track',{},viewer);assert.equal((await call('trip',{},rider)).code,undefined)
await call('finish',{code:'0'},rider,400);await call('finish',{code},rider)
await call('point',{...point,at:Date.now()+1},rider,409)
assert.equal((await call('track',{},viewer)).state,'delivered')
await call('close',{id:a.id});await call('track',{},viewer,410)
console.log('All tests passed')
