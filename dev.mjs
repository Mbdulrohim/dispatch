import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {handle} from './lib/app.mjs'
const port=process.env.PORT||3080,types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css'}
createServer(async(req,res)=>{
  const path=new URL(req.url,'http://x').pathname
  if(path.startsWith('/api/')){
    const chunks=[];let n=0
    for await(const c of req){n+=c.length;if(n>8192)return req.destroy();chunks.push(c)}
    const r=await handle(new Request('http://x'+path,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}),req.socket.remoteAddress)
    res.writeHead(r.status,Object.fromEntries(r.headers));return res.end(await r.text())
  }
  const file=path==='/'?'/index.html':path
  try{if(!/^(\/[\w-]+)+\.\w+(\.\w+)?$/.test(file))throw 0
    const data=await readFile(new URL('public'+file,import.meta.url));res.writeHead(200,{'Content-Type':types[file.split('.').pop()]||'application/octet-stream'});res.end(data)
  }catch{res.writeHead(404).end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
