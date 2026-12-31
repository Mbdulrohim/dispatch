import {handle} from '../lib/app.mjs'
export const POST=req=>handle(req,req.headers.get('x-real-ip')||'unknown')
export const OPTIONS=POST
