// Key/value store with expiry. Vercel: Runtime Cache (shared, but evictable). Elsewhere: SQLite.
let store
if(process.env.VERCEL){
  const {getCache}=await import('@vercel/functions')
  const cache=()=>getCache({namespace:'dispatch'})
  store={get:async k=>await cache().get(k)??null,set:(k,v,ttl)=>cache().set(k,v,{ttl}),del:k=>cache().delete(k)}
}else{
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(process.env.DB_FILE||(process.env.NODE_ENV==='test'?':memory:':'dispatch.sqlite'))
  db.exec('CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT,exp INTEGER)')
  setInterval(()=>db.prepare('DELETE FROM kv WHERE exp<=?').run(Date.now()),60000).unref()
  store={
    async get(k){const r=db.prepare('SELECT v FROM kv WHERE k=? AND exp>?').get(k,Date.now());return r?JSON.parse(r.v):null},
    async set(k,v,ttl){db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?,?)').run(k,JSON.stringify(v),Date.now()+ttl*1000)},
    async del(k){db.prepare('DELETE FROM kv WHERE k=?').run(k)}
  }
}
export default store
