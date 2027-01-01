// Preserve the existing D1 event store. Do not forward browser cookies or arbitrary headers.
const upstream='https://sponsorlock-events.abhishek-2587.chatgpt.site'
export default async function(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST')return res.status(405).end()
 const origin='https://'+req.headers.host
 if(req.headers.origin&&req.headers.origin!==origin)return res.status(403).end()
 const path=req.query.route==='connector'?'/connector':'/api'
 try{
 const body=typeof req.body==='string'?req.body:JSON.stringify(req.body)
 if(!body||body.length>100000)return res.status(400).json({error:'Invalid request size'})
 const r=await fetch(upstream+path,{method:'POST',headers:{'content-type':'application/json','accept':'application/json, text/event-stream'},body,redirect:'error',signal:AbortSignal.timeout(15000)})
 if(r.status===202)return res.status(202).end()
 const result=await r.json()
 if(path==='/connector'&&result.result?.content){
 for(const part of result.result.content){
 try{const o=JSON.parse(part.text)
 if(o.review_url?.startsWith(upstream+'/#edit/')){o.review_url=origin+o.review_url.slice(upstream.length);part.text=JSON.stringify(o)}
 }catch{}
 }
 }
 return res.status(r.status).json(result)
 }catch{return res.status(502).json({error:'Unable to reach the event store. Please retry.'})}
}
