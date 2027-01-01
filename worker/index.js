const slots=['Opening stage','Closing stage','Keynote','Premium booth'],choices=[...slots,'LinkedIn post','Workshop','Newsletter','Logo placement','Social post']
const uuid=()=>crypto.randomUUID()
function check(ok,message,status=400){if(!ok)throw Object.assign(Error(message),{status})}
function str(x,n=90){check(typeof x==='string'&&x.trim()&&x.trim().length<=n,'Enter a value up to '+n+' characters.');return x.trim()}
const slotIds=['opening_stage','closing_stage','keynote','premium_booth']
function normalized(value){
 return value.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d\ufeff]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
// Suggestions apply on entry only. Inventory never reparses saved descriptions.
function placement(name){
 const text=normalized(name)
 const matches=slotIds.filter(id=>{
  const part=id.replace('_',' ')
  return [part,part.replace(' ','')].some(term=>new RegExp('(?:^| )'+term+'s?(?: |$)').test(text))
 })
 if(matches.length>1||/\b(opening (?:and |or )?closing|closing (?:and |or )?opening) stages?\b/.test(text))
  return {error:'Use a separate row for each exclusive placement. Split the benefits before saving.'}
 if(!matches.length)return {id:null}
 const id=matches[0]
 const commitment=/\b(?:sponsors?|sponsorships?|rights|exclusive|branding|slots?|reservation|booking|naming rights|access|allocation)\b/.test(text)
 const support=/\b(?:recap|summary|highlights|recording|transcript|bio|biography|instructions|checklist|guidelines|brief|notes|documents|schedule|photos|social post)\b/.test(text)
 if(support&&!commitment)return {id:null}
 if(!commitment&&/\b(?:banner|poster|signage design|artwork|graphic|logo)\b/.test(text))return {id:null,uncertain:true}
 return {id}
}
function resolvePlacement(name,choice){
 const suggestion=placement(name)
 if(suggestion.error)return suggestion
 if(choice===undefined){
  if(suggestion.uncertain)return {error:'Select the placement or choose No exclusive placement for supporting work.'}
  return suggestion
 }
 const id=choice==='none'?null:choice
 if(id!==null&&!slotIds.includes(id))return {error:'Select a valid placement.'}
 if(suggestion.id&&suggestion.id!==id)return {error:'The description names '+slots[slotIds.indexOf(suggestion.id)]+'. Match the placement or clarify the description.'}
 return {id}
}
function slotId(r){return slotIds.includes(r.placement_id)?r.placement_id:null}
function upgrade(d){
 for(const p of d.people)for(const r of p.rows){
  if(!Object.hasOwn(r,'placement_id'))r.placement_id=placement(r.name).id??null
 }
 return d
}
function examplePrompt(d,code){
 const names=new Set(d.people.map(p=>p.name.trim().toLowerCase()))
 let name=['Nexus Cloud','Meridian Labs','Cedar Works','Orbit Systems'].find(n=>!names.has(n.toLowerCase()))
 for(let i=1;!name;i++)if(!names.has('demo partner '+i))name='Demo Partner '+i
 const held=availability(d)
 const i=slotIds.findIndex(id=>!held[id])
 const items=i<0?'a newsletter and a workshop':slots[i]+' (placement_id '+slotIds[i]+') and a newsletter'
 return 'Use SponsorLock to add '+name+' as a Silver sponsor for '+JSON.stringify(d.event)+' with '+items+'. Reuse workspace '+code+'. Leave it in draft and return the full clickable review URL.'
}
function summary(d){
 const live=d.people.filter(p=>p.live).flatMap(p=>p.rows),drafts=d.people.filter(p=>!p.live)
 return {confirmed_items:live.length,evidence_submitted:live.filter(r=>r.proof).length,draft_sponsors:drafts.length,proposed_items:drafts.reduce((n,p)=>n+p.rows.length,0)}
}
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')
}
function items(rows,previous=[]){
 check(Array.isArray(rows)&&rows.length&&rows.length<=40,'Add between 1 and 40 deliverables.')
 const seen=new Set()
 return rows.map((r,index)=>{
 check(r&&typeof r==='object','Each benefit needs a description.')
 const name=str(r.name,500)
 const prior=previous[index]
 // A legacy client must explicitly describe a change to an existing slot.
 const choice=r.placement_id===undefined&&prior&&slotId(prior)?slotId(prior):r.placement_id
 const match=resolvePlacement(name,choice)
 check(!match.error,match.error)
 if(match.id){check(!seen.has(match.id),'Only one '+slots[slotIds.indexOf(match.id)]+' is available.');seen.add(match.id)}
 let proof=r.proof?str(r.proof,1000):''
 if(proof)check(URL.canParse(proof)&&new URL(proof).protocol==='https:'&&!new URL(proof).username&&!new URL(proof).password,'Use an HTTPS proof link.')
 let due=r.due||''
 check(!due||(/^\d{4}-\d\d-\d\d$/.test(due)&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().startsWith(due)),'Invalid date.')
 return {name,placement_id:match.id,owner:r.owner?str(r.owner,60):'',due,proof}
 })
}
function availability(d,skip){
 let held=Object.create(null)
 for(const p of d.people)if(p.live&&p.id!==skip)for(const r of p.rows){
  const id=slotId(r)
  if(id)held[id]=held[id]?held[id]+' / '+p.name:p.name
 }
 return held
}
function conflicts(d,p){
 const h=availability(d,p.id)
 return p.rows.map(slotId).filter(id=>id&&h[id]).map(id=>slots[slotIds.indexOf(id)]+' is reserved by '+h[id])
}
async function replay(db,id,key,fingerprint){
 const d=await read(db,id,key)
 check(d.initial?.fingerprint===fingerprint,'Request ID already used for different terms. Use a new private request ID.',409)
 const p=d.people.find(x=>x.id===d.initial.pid)
 check(p,'Original draft was removed. Start a new request.',409)
 return {d,key,p}
}
async function read(db,id,key,guest=false){
 let row=await db.prepare('SELECT * FROM events WHERE id=?').bind(id).first()
 check(row&&(guest||key===row.secret),'Workspace unavailable. Check your link.',404)
 return upgrade({...JSON.parse(row.data),id,rev:row.rev})
}
async function change(db,a,key){
 let fresh=!a.id
 let d=fresh?{id:uuid(),event:str(a.event),people:[],log:[],rev:0}:await read(db,a.id,key)
 if(fresh)key=uuid()
 if(a.mcp&&!fresh)check(str(a.event).normalize('NFKC').toLowerCase().replace(/\s+/g,' ')===d.event.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),'Workspace belongs to '+d.event+'. Check the event name or use another workspace.',409)
 if(fresh&&a.mcp){
  check(a.request_id!==undefined,'No event created. Retry with this private request_id and reuse it for this operation only: '+uuid())
  check(typeof a.request_id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(a.request_id),'Use a new private random UUID v4 as request_id.')
  const token=a.request_id.toLowerCase()
  d.id=await digest('event:'+token);key=await digest('editor:'+token)
  d.initial={fingerprint:await digest(JSON.stringify([a.event,a.name,a.tier,a.rows]))}
 }
 if(!fresh&&a.rev!==undefined)check(d.rev===a.rev,'Workspace updated elsewhere. Refresh before editing.',409)
 let p=d.people.find(x=>x.id===a.pid),note=''
 if(a.op==='start'&&fresh){
 if(a.sample){
 d.sample=true
 d.people=['Linear','Figma','Notion','Stripe','Vercel','Slack'].map((name,i)=>({name,id:uuid(),tier:['Title','Gold','Gold','Silver','Silver','Community'][i],live:i<4,rows:[['Keynote','Workshop','Newsletter','Logo placement'],['Premium booth','Social post','Workshop'],['Logo placement','Newsletter','Workshop'],['LinkedIn post','Social post'],['Opening stage','Workshop'],['Newsletter','Social post']][i].map((name,j)=>({name,due:'2027-03-'+(10+i+j),owner:['Events','Design','Marketing'][j%3],proof:j<[3,2,3,1,0,0][i]?'https://example.org/':''}))}))
 }
 note='Workspace created'
 }else if(a.op==='save'){
 check(!a.pid||p,'Sponsor not found',404)
 let name=str(a.name),rows=items(a.rows,p?.live?p.rows:[]),tier=str(a.tier||'Partner',32)
 let other=d.people.find(x=>x.name.toLowerCase()===name.toLowerCase()&&x!==p)
 if(other&&a.mcp&&JSON.stringify(other.rows)===JSON.stringify(rows)&&other.tier===tier)return {d,key,p:other}
 check(!other,'This sponsor already exists. Edit the existing record.',409)
 if(!p){check(d.people.length<100,'Event limit reached.');p={id:uuid()};d.people.unshift(p)}
 if(fresh&&d.initial)d.initial.pid=p.id
 Object.assign(p,{name,rows,tier,live:!!a.live})
 if(p.live)check(!conflicts(d,p).length,conflicts(d,p).join('. '),409)
 else delete p.share
 note=(a.mcp?'MCP draft created':p.live?'Confirmed':'Draft saved')+' · '+name
 }else if(a.op==='rename'){d.event=str(a.event);note='Event renamed'}
 else{
 check(p,'Sponsor unavailable',404)
 if(a.op==='delete'){d.people=d.people.filter(x=>x!==p);note='Removed '+p.name}
 else if(a.op==='share'&&p.live){p.share=uuid();note='Link created for '+p.name}
 else if(a.op==='revoke'){delete p.share;note='Link revoked for '+p.name}
 else check(false,'Confirm this sponsor first.')
 }
 d.log.unshift({note,time:Date.now()});d.log.length=Math.min(d.log.length,100)
 let {id,rev,...body}=upgrade(d),data=JSON.stringify(body)
 check(data.length<450000,'Workspace is full.')
 let result=await (fresh?db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,1,?)').bind(id,key,data):db.prepare('UPDATE events SET rev=rev+1,data=? WHERE id=? AND rev=?').bind(data,id,rev)).run()
 if(fresh&&d.initial&&!result.meta.changes)return replay(db,id,key,d.initial.fingerprint)
 check(result.meta.changes===1,'Another organizer saved first. Refresh and retry.',409)
 d.rev++
 return {d,key,p}
}
const field={type:'string'}, workspace={...field,description:'Private workspace code from Connect Claude or earlier tool response. Reuse for the same event.'}
const tools=[
 {name:'create_sponsor_draft',description:'Only human confirmation reserves a placement. For a new event you MUST supply a private random UUID v4 request_id and reuse it on retries. Without a workspace a new event is created. Otherwise add to that workspace. Always return the full organizer review URL including its fragment. Never confirm or publish. Repeat rows for multiple posts.',inputSchema:{type:'object',properties:{workspace,request_id:{...field,description:'Required private random UUID v4 for first creation. Keep unchanged on retries. Never use a public or predictable value. Never display this code.'},event:field,sponsor:field,tier:field,deliverables:{type:'array',minItems:1,maxItems:40,items:{type:'object',properties:{name:{...field,description:'Preserve the full original terms. Use one placement per row. Exclusive slots include '+slots.join(', ')+'. Other benefits are free text.'},placement_id:{type:'string',enum:[...slotIds,'none'],description:'Explicit booking ID. Use none for supporting work including bios or setup instructions. Split combined benefits.'},owner:field,due:{...field,description:'YYYY-MM-DD or omit'}},required:['name']}}},required:['event','sponsor','deliverables']}},
 ...['check_availability','get_sponsor_status'].map((name,i)=>({name,description:i?'List sponsor fulfillment progress.':'Show reserved and available exclusive benefits.',inputSchema:{type:'object',properties:{workspace},required:['workspace']}}))]
async function rpc(m,db,origin){
 let {id,method,params}=m
 if(method?.startsWith('notifications/'))return new Response(null,{status:202})
 let result={},error
 if(method==='initialize')result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',serverInfo:{name:'SponsorLock',version:'1.0.0'},capabilities:{tools:{}}}
 else if(method==='server/discover')result={supportedVersions:['2026-07-28'],capabilities:{tools:{}}}
 else if(method==='tools/list')result={tools}
 else if(method==='tools/call'){
 try{
 let {name,arguments:a}=params,[eid,key]=(a.workspace||'').trim().split('.'),d,p
 check(tools.some(t=>t.name===name),'Unknown tool')
 if(name===tools[0].name){
 check(!a.workspace||eid&&key&&a.workspace.trim().split('.').length===2,'Invalid workspace code.')
 check(Array.isArray(a.deliverables),'Provide a list of deliverables.')
 let out=await change(db,{op:'save',id:eid,request_id:a.request_id,event:a.event,name:a.sponsor,tier:a.tier,rows:a.deliverables.map(({name,owner,due,placement_id})=>({name,owner,due,placement_id})),mcp:true},key)
 ;({d,key,p}=out)
 }else d=await read(db,eid,key)
 let held=availability(d),code=d.id+'.'+key
 let info={event:d.event,reserved:Object.fromEntries(Object.entries(held).map(([id,v])=>[slots[slotIds.indexOf(id)],v])),available:slots.filter((s,i)=>!held[slotIds[i]]),summary:summary(d),policy:'Only confirmed sponsors reserve slots. Evidence is submitted, not independently verified. Draft items are excluded from totals.'}
 if(p)Object.assign(info,{sponsor:p.name,confirmed:p.live,deliverables:p.rows,conflicts:conflicts(d,p),workspace:code,review_url:origin+'/#edit/'+code+'/'+p.id})
 if(name===tools[2].name)info.progress=d.people.map(x=>({sponsor:x.name,confirmed:x.live,evidence_submitted:x.live?x.rows.filter(r=>r.proof).length:0,total:x.live?x.rows.length:0,proposed:x.live?0:x.rows.length}))
 result={content:[{type:'text',text:JSON.stringify(info)}]}
 }catch(e){result={isError:true,content:[{type:'text',text:e.status?e.message:'Invalid request. Check the workspace and deliverables.'}]}}
 }else if(method!=='ping')error={code:-32601,message:'Method not found'}
 return Response.json({jsonrpc:'2.0',id,...(error?{error}:{result})})
}
export default {async fetch(req,env){
 try{
 let u=new URL(req.url),db=env.DB
 if(req.method==='GET'&&u.pathname==='/')return new Response(page(),{headers:{'content-type':'text/html;charset=utf-8','referrer-policy':'no-referrer','cache-control':'no-store'}})
 if(req.method!=='POST')return new Response(null,{status:u.pathname==='/connector'?405:404})
 check(!req.headers.get('origin')||req.headers.get('origin')===u.origin,'Origin denied',403)
 let raw=await req.text();check(raw.length<=100000,'Request too large')
 let a=JSON.parse(raw)
 if(u.pathname==='/connector')return await rpc(a,db,u.origin)
 check(u.pathname==='/api','Unknown route',404)
 if(a.op==='guest'){
 let d=await read(db,a.id,null,true),p=d.people.find(x=>x.live&&x.share&&x.share===a.token)
 check(p,'This link has been revoked or expired.',404)
 return Response.json({event:d.event,name:p.name,tier:p.tier,rows:p.rows.map(({name,due,proof})=>({name,due,proof}))})
 }
 if(a.op==='read')return Response.json({d:await read(db,a.id,a.key)})
 check(a.op==='start'?!a.id:(a.id&&Number.isInteger(a.rev)),'Missing workspace revision')
 return Response.json(await change(db,{...a,mcp:false},a.key))
 }catch(e){return Response.json({error:e.status?e.message:'Request failed. Check your input and try again.'},{status:e.status||400})}
}}
function page(){return `<!doctype html><html lang="en"><meta charset="utf-8"><title>SponsorLock — Event workspace</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#222421;--line:#e8e8e5;--gray:#747571}button,input,select{font:inherit;color:inherit}button,a{cursor:pointer}button,input,select,.btn{background:white;border:1px solid #dededb;padding:7px 12px;border-radius:7px;display:inline-flex;align-items:center;gap:7px;justify-content:center;font-weight:500}button:hover,.btn:hover{background:#f3f3f0}a{color:inherit}button:disabled{opacity:.5}input,select{width:100%;min-width:0;font-weight:400}.dark{background:#232421;color:white;border-color:#232421}.dark:hover{background:#454641}.plain,nav button,.tab{border:none;background:transparent}svg{flex-shrink:0;vertical-align:middle}.row,header,nav button,.brand,.name{display:flex;align-items:center;gap:10px}.wrap{flex-wrap:wrap}.space{justify-content:space-between}aside{position:fixed;inset:0 auto 0 0;background:#f8f8f6;border-right:1px solid var(--line);width:226px;padding:20px 13px;display:flex;flex-direction:column;z-index:3}.brand{font-size:18px;font-weight:700;letter-spacing:-.6px;padding:0 9px 26px}.mark{display:inline-grid;place-items:center;background:#222;color:white;width:29px;height:29px;border-radius:8px}.label,small,.muted{color:var(--gray)}.label,small{font-size:12px}.label{margin:25px 10px 7px;font-weight:600}nav button{width:100%;justify-content:flex-start;color:#62635f;padding:9px 11px;margin:2px 0;text-align:left}nav .on,.tab.on{background:#eaeae6;color:#20211f;font-weight:600}aside .bottom{margin-top:auto}main{margin-left:226px}header{height:59px;padding:0 30px;border-bottom:1px solid var(--line);font-size:13px}.count{margin-left:auto;color:#888;font-size:12px}.content{max-width:1180px;margin:auto;padding:30px 5% 60px}.scene{height:clamp(108px,11vw,162px);overflow:hidden;border-radius:12px}.flag{width:63px;height:63px;border-radius:15px;display:grid;place-items:center;background:white;margin:-34px 0 13px 20px;position:relative;box-shadow:0 2px 7px #2222}h1,h2,h3,p{margin:0}h1{font-size:34px;line-height:1.24;letter-spacing:-1.35px}h2{font-size:21px;letter-spacing:-.65px}h3{font-size:16px}p{color:var(--gray);margin:6px 0 14px}.stats{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line);border-radius:11px;padding:17px 0;margin:24px 0 32px}.stat{padding:0 22px;border-right:1px solid var(--line)}.stat:last-child{border:0}.stat span{display:flex;align-items:center;gap:7px;color:#73756f;font-size:13px}.stat b{font-size:26px;display:block;line-height:1.25;margin-top:7px;letter-spacing:-1px}.scroll{overflow:auto;margin-top:15px}table{width:100%;text-align:left;border-collapse:collapse;white-space:nowrap}th,td{padding:13px 12px;border-bottom:1px solid var(--line)}th{color:#777973;background:#fafaf9;font-size:12px;font-weight:500;border-top:1px solid var(--line)}tr[data-p]{cursor:pointer}tr[data-p]:hover{background:#fafaf8}.name{font-weight:600}.logo{width:30px;height:30px;display:inline-grid;place-items:center;border-radius:8px;background:#eeeee9;font-weight:700;font-size:15px}.pill{font-size:12px;background:#f1f1ef;border-radius:6px;padding:4px 8px;white-space:nowrap}.pill:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#999;margin-right:6px}.green{background:#e5f4eb;color:#22664d}.green:before{background:#36966b}.blue{background:#e8effb;color:#325e9b}.blue:before{background:#5688d3}.orange{background:#fff1dc;color:#935916}.orange:before{background:#de8e30}progress{width:84px;height:6px;border:0;border-radius:8px;overflow:hidden;background:#eee}progress::-webkit-progress-bar{background:#edeeeb}progress::-webkit-progress-value{background:#459674;border-radius:8px}.search{max-width:185px;display:flex;align-items:center;gap:7px;border:1px solid #ddd;border-radius:7px;padding-left:9px;color:#777}.search input{border:0;padding:6px 3px;background:transparent;color:#222}dialog{border:0;border-radius:15px;width:min(680px,95vw);padding:25px;color:inherit;box-shadow:0 22px 100px #0002}dialog::backdrop{background:#1d221f55}label{font-size:13px;display:block;flex:1}label input,label select{margin-top:5px;font-size:14px}.box{border:1px solid var(--line);border-radius:9px;padding:15px;margin:12px 0}.box input{font-size:13px}footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:19px}.danger,#error{color:#a33326}#error{position:sticky;bottom:0;background:white}#toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#222;color:white;border-radius:8px;padding:10px 17px;z-index:8}#toast:empty,#error:empty,.mobile{display:none}.cut{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:230px}h1,h2,.box{overflow-wrap:anywhere}.guest{max-width:800px;margin:5vh auto;padding:24px}code{overflow-wrap:anywhere;font-size:13px}summary{cursor:pointer}hr{border:0;border-top:1px solid var(--line);margin:18px 0}
@media(max-width:880px){aside{display:none;box-shadow:0 0 0 100vw #0003}aside.open{display:flex}main{margin:0}.mobile{display:inline-flex}header{padding:0 12px}.content{padding:19px}.stat{padding:0 12px}.crumb{display:none}}
@media(max-width:600px){h1{font-size:26px}.stats{grid-template-columns:1fr 1fr;row-gap:16px;margin:20px 0}.stat:nth-child(2){border:0}.stat b{font-size:22px}.search{max-width:138px}.scene{height:92px}.flag{width:49px;height:49px}.compact{display:none}dialog{padding:17px}.formrow{flex-wrap:wrap}.formrow label{min-width:110px}.content{padding:14px}.tools{margin-top:9px}header{gap:5px}.cut{max-width:145px}th,td{padding:12px 6px}.guest{padding:12px}}
:root{--ink:#201f20;--cream:#fbf8f0;--peach:#ffdaa4;--pink:#ffb5b6;--mint:#cbf7ca;--lilac:#c8baff;--mono:'SFMono-Regular',Consolas,'Liberation Mono',monospace}
body{background:var(--cream);color:var(--ink);font:13px/1.45 Arial,sans-serif;--gray:#57534e;--line:#262523}
aside,.scene,.flag,header,.mobile{display:none!important}
main{margin:0}.content{max-width:1140px;padding:34px 32px 66px}
.top{border-bottom:2px solid;background:var(--cream);position:sticky;top:0;z-index:2}
.bar,.brandbar,.navline,.left{display:flex;align-items:center;gap:12px}.bar{max-width:1140px;padding:13px 32px;margin:auto;justify-content:space-between}
.brandbar{font:bold 16px var(--mono);letter-spacing:-.7px;gap:8px}.mark{border-radius:0;background:#201f20;color:var(--peach);height:30px;width:30px}
button,.btn,input,select,.search,dialog,.box,.pill,.logo{border-radius:0;border:1.6px solid var(--ink);background:white}
button,.btn{font:700 12px/1.3 var(--mono);padding:8px 12px;box-shadow:2.5px 2.5px var(--ink);transition:transform .14s,box-shadow .14s}
button:hover,.btn:hover{transform:translate(-1px,-1px);box-shadow:4px 4px var(--ink);background:#fff3c5}button:active{transform:translate(2px,2px);box-shadow:none}
.plain,.navline button{background:none;border:0;box-shadow:none}.navline button{padding:8px 9px}.navline button.on,.navline button:hover{background:var(--peach);outline:1.6px solid var(--ink);transform:none;box-shadow:none}
.dark{background:var(--peach);color:var(--ink)}.dark:hover{background:#ffc478}.violet{background:var(--lilac)}
.kicker,.statusline,th,.stat span,.label,small,.pill,.tape,.counter{font:700 11px/1.45 var(--mono);letter-spacing:.25px}
.kicker,.statusline,.stat span,th{text-transform:uppercase}.kicker{display:inline-flex;align-items:center;gap:7px;font-size:10px;padding:3px 7px;background:var(--pink);border:1.6px solid}
h1{font:bold clamp(25px,3.1vw,41px)/1.22 Arial,sans-serif;letter-spacing:-1.7px;text-transform:uppercase;max-width:100%;overflow-wrap:anywhere}
h2{font-size:20px;letter-spacing:-.7px}.titleline{margin-top:9px}.titleline .row{min-width:0;max-width:100%}
.statusline{display:inline-flex;gap:7px;align-items:center;font-size:10px}.dot{width:8px;height:8px;border:1px solid black;background:#4ec381;border-radius:50%}
.stats{padding:0;border:0;gap:14px;margin:24px 0 22px}
.stat,.stat:last-child{display:flex;text-align:left;justify-content:space-between;padding:14px 16px;border:2px solid;box-shadow:3px 3px #201f20;align-items:center}
.stat:nth-child(1){background:var(--lilac)}.stat:nth-child(2){background:var(--peach)}.stat:nth-child(3){background:var(--mint)}.stat:nth-child(4){background:var(--pink)}
.stat span{color:var(--ink);font-size:11px}.stat b{font:700 26px var(--mono);margin:0}.stat:hover{transform:translateY(-3px);box-shadow:4px 6px #201f20}
.scroll{border:2px solid;box-shadow:4px 4px;margin-top:12px;background:white}
th{background:#f2eee5;border:0;border-bottom:2px solid;color:var(--ink)}
td,th{padding:9px 15px}td{border-color:#ddd8d2;font-size:13px}tr:last-child td{border:0}tr[data-p]:hover{background:#fff5da}
.name{font:bold 14px Arial}.name:hover{transform:none;box-shadow:none;background:transparent}.logo{height:27px;width:27px;border-width:1px}
.pill{padding:3px 7px;background:#eeeae5;border-width:1px;color:#222;font-size:10.5px}.blue{background:#e2dcff}.orange{background:var(--pink);color:#321913}.green{background:var(--mint)}.pill:before{display:none}
progress{border:1px solid;background:#fff;height:9px;border-radius:0}progress::-webkit-progress-value{background:#29282a;border-radius:0}progress::-webkit-progress-bar{background:white}
select,.search{height:33px;padding:5px 9px;font-size:12px}.search input{height:25px}dialog{background:var(--cream);border:2px solid;box-shadow:6px 6px}dialog::backdrop{background:#1817166b}.box{background:#fff;padding:12px}.task{margin:10px 0}footer{padding-bottom:3px}
.tape{display:flex;align-items:center;gap:12px;padding:11px 12px;background:#222122;color:white;margin:0 0 26px;font-weight:400;overflow-wrap:anywhere}
.tape strong{color:#ffd897}.tape button{color:white;padding:1px 3px;margin-left:auto;white-space:nowrap}.tape button:hover{color:#171717}
.console{background:#222;color:#ccffce;white-space:pre-wrap;padding:14px;min-height:115px;font:13px/1.7 var(--mono)}
.guest .brand{padding-left:0}.guest .box{box-shadow:3px 3px}
#toast:not(:empty){background:var(--mint);border:2px solid;box-shadow:3px 3px;color:#222;border-radius:0}
#toast:empty{display:none}#error:not(:empty){padding:6px 0}
@media(max-width:900px){.bar{flex-wrap:wrap;padding:12px 18px}.navline{order:3;width:100%;justify-content:space-between;gap:4px}.content{padding:21px 18px 55px}.stat{flex-direction:column;align-items:start!important}.bar .left{gap:7px}}
@media(max-width:620px){.stats{grid-template-columns:1fr 1fr;gap:10px}.stat,.stat:last-child{padding:10px;align-items:center!important;flex-direction:row}.stat span{font-size:10px}.stat b{font-size:19px}.statusline{display:none}.brandbar{font-size:14px}.bar .left button,.navline button{padding:6px;font-size:11px}.titleline{align-items:start}.tape{font-size:10px}td,th{padding:9px 6px}.cut{max-width:102px}.name{font-size:12px}.tools{width:100%;justify-content:space-between}.search{max-width:160px}.bar,.content{padding-inline:13px}.bar .left svg{display:none}.scroll{box-shadow:2px 2px}.top{position:static}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
*:focus-visible{outline:3px solid #533fc8;outline-offset:3px}.task{overflow-wrap:anywhere}.stat span{white-space:normal;text-align:left}.task input{min-height:38px}.stat{min-width:0}#recovery pre{overflow-wrap:anywhere}
@media(max-width:680px){.stat,.stat:last-child{padding:9px;gap:3px}.stat span svg{display:none}.stat span{max-width:98px}.pill{white-space:normal;display:inline-block}.task .formrow label{min-width:100%}.task input[type=date]{text-align:left;justify-content:start}.cut{max-width:78px}.box .row{flex-wrap:wrap}.content .statusline{display:inline-flex;font-size:9px}.bar .left{gap:4px}.brandbar{font-size:12px}.bar{gap:6px}.bar .left button{font-size:10px}.box input{font-size:16px}dialog{max-height:90dvh}.scroll{overflow-x:auto}.stat b{font-size:18px}.name{gap:4px}footer button{min-height:40px}}
 .placement-field{margin:10px 0 4px}.placement{display:block;width:100%;height:38px}.comparison table{table-layout:fixed;white-space:normal;background:white;margin:10px 0}.comparison td,.comparison th{padding:8px 5px;overflow-wrap:anywhere;white-space:normal;font-size:12px}.comparison th:first-child{width:24%}#recovery button{margin:5px}#recovery{overflow-wrap:anywhere}.warning:not(:empty){padding:6px;margin-top:4px}.task .match{display:block}
</style><body><div id="app" class="muted">Opening workspace…</div><dialog id="modal" aria-labelledby="dialogTitle"></dialog><div id="toast" role="status"></div><script>const slotIds=${JSON.stringify(slotIds)},normalized=${normalized},placement=${placement},slotId=${slotId},summary=${summary},slots=${JSON.stringify(slots)},choices=${JSON.stringify(choices)},resolvePlacement=${resolvePlacement},examplePrompt=${examplePrompt},availability=${availability},conflicts=${conflicts};(${client})();</script></body></html>`}
function client(){
const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal'),esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const paths={lock:'M6 10V7a6 6 0 0112 0v3M4 10h16v12H4zM12 15v3',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',users:'M15 21v-2a5 5 0 00-5-5H7a5 5 0 00-5 5v2M12 7a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0M16 4q6 3 0 7M17 14q5 1 5 7',box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4.5l9 5',history:'M3 11a9 9 0 119 10 9 9 0 01-8-5M3 4v7h6M12 7v5l4 2',check:'M21 12a9 9 0 11-9-9h3M8 11l4 4 10-11',plus:'M5 12h14M12 5v14',link:'M10 13a5 5 0 017-7l2-2M14 11a5 5 0 01-7 7l-2 2M8 16l8-8',search:'M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6',x:'M5 5l14 14M19 5L5 19',menu:'M3 5h18M3 12h18M3 19h18',flag:'M5 22V3C11-1 16 7 21 3V15C16 19 11 11 5 15',arrow:'M9 5l7 7-7 7',list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4'}
const icon=(k,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${k==='flag'?'#f7bd62':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
const btn=(act,text,k='',c='')=>`<button type="button" class="${c}" data-a="${act}" aria-label="${esc((text||act).split("<")[0]||act)}">${k?icon(k):''}${text}</button>`
const brand='<div class="brand"><span class="mark">'+icon('lock',18)+'</span>SponsorLock</div>',hero=''
let delivery='',syncing=false,lastSync=0;let pending;let d,key,view='Overview',pid,query='',filter='',guest=false,historyList=JSON.parse(localStorage.slEvents||'[]'),timeout
const code=()=>d.id+'.'+key,share=p=>location.origin+'/#view/'+d.id+'/'+p.share
function toast(s){if(modal.open){$('#error').textContent=s;return}$('#toast').textContent=s;clearTimeout(timeout);timeout=setTimeout(()=>$('#toast').textContent='',3200)}
async function api(a){let r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)});let b=await r.json();if(!r.ok)throw Object.assign(Error(b.error||'Request failed'),{status:r.status});return b}
function remember(){historyList=[{event:d.event,code:code()},...historyList.filter(x=>x.code!==code())].slice(0,30);localStorage.slEvents=JSON.stringify(historyList);history.replaceState(null,'','/#edit/'+code())}
async function save(a){
 delivery='';let res=await api(a.op==='start'?a:{id:d.id,key,rev:d.rev,...a})
 d=res.d;key=res.key;remember();modal.close();render();return res.p
}
const done=p=>p.rows.filter(r=>r.proof).length
function state(p){return conflicts(d,p).length?'Conflict':!p.live?'Draft':done(p)===p.rows.length?'Evidence submitted':'Confirmed'}
const badge=s=>`<span class="pill ${({Conflict:'orange','Evidence submitted':'green',Confirmed:'blue'})[s]||''}">${s}</span>`
function logo(p){
 let idx=['Linear','Figma','Notion','Stripe','Vercel','Slack'].indexOf(p.name)
 return `<span class="logo" style="${['background:#5754be;color:white','background:#181818','background:white;border:1px solid #ccc;font: bold 20px Georgia','background:#655cff;color:white;font-size:22px','background:#161616;color:white','color:#852765;font-size:22px'][idx]||''}">${['◒','<svg width="14" height="21" viewBox="0 0 14 21">'+['#fa5030','#ff8579','#a560ff','#19baff','#11ce8a'].map((c,i)=>'<circle cx="'+(3.5+i%2*7)+'" cy="'+(3.5+7*Math.floor(i/2))+'" r="3.5" fill="'+c+'"/>').join('')+'</svg>','N','s','▲','✣'][idx]||esc(p.name[0].toUpperCase())}</span>`
}
function table(){
 let arr=d.people.filter(p=>(!delivery||p.live&&(delivery==='Evidence submitted'?done(p)>0:done(p)<p.rows.length))&&(p.name+' '+p.tier).toLowerCase().includes(query.toLowerCase())&&(!filter||filter===state(p)))
 $('#body').innerHTML=arr.map(p=>`<tr data-p="${p.id}"><td><button class="plain name" style="padding:0"><span>${logo(p)}</span><span class="cut">${esc(p.name)}</span></button></td><td class="compact">${esc(p.tier)}</td><td>${badge(state(p))}</td><td>${!p.live?`<small>${p.rows.length} proposed</small>`:`<div class="row"><progress aria-label="Evidence submitted" class="compact" value="${done(p)}" max="${p.rows.length}"></progress><small>${done(p)} / ${p.rows.length}</small></div>`}</td><td class="compact muted">${esc(p.rows.filter(r=>!r.proof&&r.due).map(r=>r.due).sort()[0]||'—')}</td><td class="muted">${icon('arrow',14)}</td></tr>`).join('')||'<tr><td colspan="6">'+(d.people.length?'No matching sponsors. Clear search and filters.':'No sponsors yet. Add a sponsor or use Connect Claude to create a draft.')+'</td></tr>'
}
function render(){
 let totals=summary(d),rows=d.people.filter(p=>p.live).flatMap(p=>p.rows),held=availability(d),count=d.people.filter(p=>state(p)==='Conflict').length
 let nav=(v)=>btn('nav:'+v,v,'',v===view?'on':'')
 let mcp=d.log.find(l=>l.note.startsWith('MCP draft'))
 app.className=''
 app.innerHTML=`<div class="top"><div class="bar"><div class="brandbar"><span class="mark">${icon('lock',17)}</span>SPONSORLOCK</div><div class="navline">${['Overview','Sponsors','Inventory','Activity'].map(nav).join('')}</div><div class="left">${btn('console','Console')}${btn('connect','Connect Claude','','violet')}</div></div></div>
 <main><div class="content">${d.sample||(!('sample' in d)&&d.people.some(p=>p.rows.some(r=>r.proof==='https://example.org/'))&&d.event==='BuildCon 2027')?'<div class="box row space wrap"><b>Demo workspace · Sponsors and evidence links are illustrative.</b>'+btn('new','Start empty event')+'</div>':''}<div class="row space wrap"><div class="row">${btn('events','Events ↓','','kicker')}<span class="statusline"><i class="dot" id="dot"></i><span id="sync" role="status">Saved</span></span></div><div class="row">${btn('refresh','Sync','history','plain')}${btn('new','New event','plus','plain')}</div></div>
 <div class="titleline row space wrap"><div class="row"><h1>${esc(view==='Overview'?d.event:view)}</h1>${view==='Overview'?btn('rename','','edit','plain muted'):'<small class="cut">'+esc(d.event)+'</small>'}</div>${btn('add','Add sponsor','plus','dark')}</div>
  ${view==='Overview'?`<p>${totals.draft_sponsors} draft${totals.draft_sponsors===1?"":"s"} · ${totals.proposed_items} proposed items excluded from confirmed commitments. Evidence links are unverified.</p><div class="stats">${[['users','Sponsors',d.people.length],['list','Confirmed items',rows.length],['check','Evidence submitted',rows.filter(r=>r.proof).length],['history','Remaining',rows.filter(r=>!r.proof).length]].map(([k,t,n])=>'<button data-a="metric:'+t+'" class="stat"><span>'+icon(k,16)+t+'</span><b>'+n+'</b></button>').join('')}</div><div class="tape"><strong>&gt;_ MCP</strong><span>${mcp?esc(mcp.note)+' · '+new Date(mcp.time).toLocaleTimeString():'Waiting for the first draft from a connected client.'}</span>${btn(mcp?'nav:Activity':'connect',mcp?'View log ↗':'Set up ↗','','plain')}</div>`:'<br>'}
 ${['Overview','Sponsors'].includes(view)?`<div class="row space wrap"><h2>${view==='Overview'?'Sponsors':delivery?delivery+' items by sponsor':'All records'}</h2><div class="row tools"><div class="search">${icon('search')}<input id="q" aria-label="Search sponsors" placeholder="Search sponsors" value="${esc(query)}"></div><select style="width:auto" aria-label="Filter status" id="filter"><option value="">All statuses</option>${['Confirmed','Draft','Evidence submitted','Conflict'].map(s=>'<option '+(filter===s?'selected':'')+'>'+s+'</option>').join('')}</select></div></div>${count?'<p class="orange">'+count+' sponsor(s) need a different slot.</p>':''}<div class="scroll"><table><thead><tr><th>Sponsor</th><th class="compact">Tier</th><th>Status</th><th>Evidence</th><th class="compact">Next due</th><th></th></tr></thead><tbody id="body"></tbody></table></div>`:view==='Inventory'?'<p>Each exclusive slot can be confirmed once. Drafts do not reserve inventory.</p>'+slots.map(s=>'<div class="box row space"><b>'+s+'</b>'+esc(held[slotIds[slots.indexOf(s)]]||'Available')+'</div>').join(''):d.log.map(l=>'<div class="box row space wrap">'+esc(l.note)+'<small>'+new Date(l.time).toLocaleString()+'</small></div>').join('')}
 </div></main>`
 if($('#body')){table();$('#q').oninput=e=>{query=e.target.value;table()};$('#filter').onchange=e=>{filter=e.target.value;table()}}
}
function open(title,html){modal.innerHTML='<div class="row space"><h2 id="dialogTitle">'+esc(title)+'</h2>'+btn('close','','x','plain')+'</div><br>'+html+'<div role="alert" id="error"></div>';if(!modal.open)modal.showModal();modal.scrollTop=0}
function input(label,id,v='',type='text'){return `<label>${label}<input type="${type}" id="${id}" value="${esc(v)}"></label>`}
function row(r={}){
 let el=document.createElement('div');el.className='box task'
 el.innerHTML=`<div class="row formrow"><label style="flex:1.5">Benefit<input list="options" class="benefit" value="${esc(r.name)}" placeholder="Choose or type"></label>${input('Owner','owner',r.owner)}${input('Due date','due',r.due,'date')}${btn('remove','','x','plain')}</div><label class="placement-field">Placement<select class="placement" aria-label="Placement"><option value="">Choose a placement…</option><option value="none">No exclusive placement</option>${slotIds.map((id,i)=>'<option value="'+id+'">'+slots[i]+'</option>').join('')}</select></label><small class="match"></small><div role="alert" class="warning orange"></div><div style="margin-top:8px">${input('Evidence URL · HTTPS, unverified','proof',r.proof,'url')}</div>`
 for(let i of el.querySelectorAll('[id]')){i.className=i.id;i.removeAttribute('id')}
 const field=el.querySelector('.benefit'),select=el.querySelector('.placement')
 let fixed=Object.hasOwn(r,'placement_id')
 const suggest=()=>{const hint=placement(field.value);select.value=hint.uncertain||hint.error?'':hint.id||'none'}
 if(fixed)select.value=slotId(r)||'none'
 else suggest()
 function refresh(){if(!$('#recovery').children.length)$('#error').textContent='';warnings()}
 select.onchange=()=>{fixed=true;refresh()}
 field.oninput=()=>{if(!fixed)suggest();refresh()}
 $('#rows').append(el);warnings()
}
function formRows(){
 return [...document.querySelectorAll('.task')].map(el=>{
 const value=k=>el.querySelector('.'+k).value
 return {name:value('benefit'),owner:value('owner'),due:value('due'),proof:value('proof'),placement_id:value('placement')}
 })
}
function warnings(){
 const held=availability(d,pid),seen=new Set()
 document.querySelectorAll('.task').forEach(el=>{
 const choice=el.querySelector('.placement').value
 const match=resolvePlacement(el.querySelector('.benefit').value,choice||undefined),id=match.id
 const name=slots[slotIds.indexOf(id)]
 el.querySelector('.warning').textContent=match.error||(!choice?'Choose a placement.':seen.has(id)?'Duplicate placement. Use one row for '+name+'.':held[id]?name+' is reserved by '+held[id]+'. Available: '+(slots.filter((s,i)=>!held[slotIds[i]]).join(', ')||'none'):'')
 el.querySelector('.match').textContent=id?'Exclusive slot · '+name:''
 if(id)seen.add(id)
 })
}
function compare(remote){
 const mine=formRows(),rows=[]
 const add=(label,left,right)=>{if(left!==right)rows.push([label,left||'—',right||'—'])}
 add('Sponsor',$('#name').value,remote.name);add('Tier',$('#tier').value,remote.tier)
 const label=r=>!r?'—':slotId(r)?slots[slotIds.indexOf(slotId(r))]:'No exclusive placement'
 for(let i=0;i<Math.max(mine.length,remote.rows.length);i++){
  const a=mine[i],b=remote.rows[i],prefix=(i+1)+' · '
  for(const [k,title] of Object.entries({name:'Benefit',owner:'Owner',due:'Deadline',proof:'Evidence'}))add(prefix+title,a?.[k],b?.[k])
  add(prefix+'Placement',label(a),label(b))
 }
 const details=document.createElement('div')
 details.className='comparison'
 details.innerHTML='<p>Latest status: '+(remote.live?'Confirmed':'Draft')+'</p><table><thead><tr><th>Field</th><th>Your changes</th><th>Latest saved version</th></tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 return details
}
function edit(p){
 pid=p?.id
 open(p?'Edit sponsor':'Add sponsor',`<div class="row">${input('Sponsor name','name',p?.name)}${input('Tier','tier',p?.tier||'Partner')}</div><hr><div class="row space"><h3>Deliverables</h3>${btn('row','Add item','plus')}</div><p>Opening stage, Closing stage, Keynote and Premium booth are exclusive. Use one row per placement. Check the suggested slot before saving. Editing saved text never changes a slot automatically.</p><datalist id="options">${choices.map(s=>'<option>'+s+'</option>').join('')}</datalist><div id="rows"></div><div id="recovery"></div>${btn('row','Add deliverable','plus','plain')}
 ${p?.live?'<hr><h3>Sponsor portal</h3><p>Anyone with this link can see this sponsor’s saved deliverables and evidence.</p>'+(p.share?'<div class="row wrap"><a class="btn" target="_blank" rel="noopener" href="'+share(p)+'">Preview</a>'+btn('copyShare','Copy link')+btn('revoke','Revoke','', 'danger')+'</div>':btn('share','Create read-only link','link')):''}
 <footer>${p?btn('delete','Remove','','plain danger'):''}${btn('draft',p?.live?'Move to draft':'Save draft')}${btn('confirm',p?.live?'Save changes':'Confirm sponsor','check','dark')}</footer>`)
 for(let r of p?.rows||[{}])row(r)
 modal.scrollTop=0;$('#name').focus()
}
async function copy(s){try{await navigator.clipboard.writeText(s);toast('Copied')}catch{prompt('Copy this value',s)}}
const promptText=()=>examplePrompt(d,code())
function connect(){open('Connect Claude',`<div class="box">${d.log.some(l=>l.note.startsWith('MCP draft'))?'MCP activity recorded for this event.':'No MCP drafts received yet.'} Only Claude can show whether your account is currently connected.</div><p>In Claude, open Explore → Plugins → Your plugins → Add → Add custom connector. In older layouts use Settings → Connectors. Paste this URL, choose Continue, verify SponsorLock and choose Add. Choose no sign-in if prompted.</p><div class="box"><code>${location.origin}/connector</code><br><br>${btn('url','Copy MCP URL','link')}</div><p>Enable SponsorLock in a new chat. Use this prompt for the current event, then open the review link Claude returns.</p><div class="box">${esc(promptText())}<br><br>${btn('prompt','Copy prompt')}</div><small>This prompt includes your private edit code. Only share it with your own Claude session. For a separate event use New event, or ask Claude to generate a fresh private UUID v4 request_id and reuse it on retries. Use fictional data for testing.</small><footer>${btn('smoke','Run isolated demo test')}${btn('test','Test MCP endpoint')}${btn('close','Done','','dark')}</footer>`)}
async function load(){
 modal.close();let [,token,a,b]=location.hash.match(/^#(edit|view)\/([^/]+)(?:\/(.+))?$/)||[]
 guest=token==='view';d=null
 if(guest){
 let p=await api({op:'guest',id:a,token:b})
 app.className='guest';app.innerHTML=brand+hero+'<h1>'+esc(p.name)+'</h1><p>'+esc(p.event)+' · '+esc(p.tier)+' · Read only</p><h2>'+done(p)+' of '+p.rows.length+' with evidence submitted</h2><p>Links are provided by the organizer and have not been verified.</p>'+p.rows.map(r=>'<div class="box row space wrap"><div><b>'+esc(r.name)+'</b><br><small>'+esc(r.due)+'</small></div>'+(r.proof?'<a class="btn" target="_blank" rel="noreferrer" href="'+esc(r.proof)+'">View evidence ↗</a>':badge('Pending'))+'</div>').join('');return
 }
 delivery=query=filter='';let saved=a||historyList[0]?.code
 if(!saved)return save({op:'start',event:'BuildCon 2027',sample:true})
 let [id,k]=saved.split('.');d=(await api({op:'read',id,key:k})).d;key=k;remember();render()
 if(b){let p=d.people.find(x=>x.id===b);if(p)edit(p)}
}
function showTasks(){
 open('Confirmed deliverables',d.people.filter(p=>p.live).flatMap(p=>p.rows.map(r=>'<button style="width:100%" class="box row space" data-p="'+p.id+'"><span>'+esc(p.name)+' / '+esc(r.name)+'</span>'+badge(r.proof?'Evidence submitted':'Pending')+'</button>')).join('')||'Confirm a sponsor to start tracking commitments.')
}
function consolePanel(){
 open('Event console','<div id="out" class="console"></div><form id="cmd" class="row"><input aria-label="Command" placeholder="Try inventory or find Linear" autocomplete="off"><button>Run ↵</button></form>')
 let out=$('#out'),field=$('#cmd input')
 out.textContent='Commands: inventory, tasks, find NAME, log, add, claude'
 field.focus()
 $('#cmd').onsubmit=e=>{
 e.preventDefault();let q=field.value.trim().toLowerCase(),h=availability(d)
 if(q==='add')return edit()
 if(q==='claude')return connect()
 if(q==='tasks')return showTasks()
 let lines=q==='inventory'?slots.map(s=>s+' / '+(h[slotIds[slots.indexOf(s)]]||'Available')):q==='log'?d.log.slice(0,8).map(x=>x.note):q.startsWith('find ')?d.people.filter(p=>p.name.toLowerCase().includes(q.slice(5))).map(p=>p.name+' / '+state(p)+' / '+done(p)+' of '+p.rows.length):['Commands: inventory, tasks, find NAME, log, add, claude']
 out.textContent='> '+q+'\n'+(lines.join('\n')||'No matching sponsors');field.select()
 }
}
async function act(a,t){
 let p=d?.people.find(x=>x.id===pid)
 if(a.startsWith('metric:')){view='Sponsors';let m=a.slice(7);delivery=['Remaining','Evidence submitted'].includes(m)?m:'';query=filter='';render();if(m==='Confirmed items')showTasks();return}
 if(a.startsWith('nav:')){view=a.slice(4);delivery=query=filter='';render();return}
 switch(a){
 case 'console':consolePanel();break
 case 'menu':$('aside').classList.toggle('open');break
 case 'events':open('Your events',historyList.map(x=>'<a class="box row" href="#edit/'+esc(x.code)+'">'+esc(x.event)+'</a>').join('')+btn('new','New event','plus'));break
 case 'close':modal.close();break
 case 'add':edit();break
 case 'connect':connect();break
 case 'url':return copy(location.origin+'/connector')
 case 'prompt':return copy(promptText())
 case 'smoke':{
 let n=0
 async function post(method,params){
 let r=await fetch('/connector',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:++n,method,params})})
 if(!r.ok)throw Error('MCP HTTP '+r.status)
 let j=await r.json()
 if(!j.result||j.result.isError)throw Error('MCP request failed')
 return j.result
 }
 await post('initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'SponsorLock test',version:'1'},capabilities:{}})
 let list=await post('tools/list',{})
 if(list.tools.length!==3)throw Error('Missing tools')
 const request_id=crypto.randomUUID()
 async function draft(sponsor,workspace){
 return JSON.parse((await post('tools/call',{name:'create_sponsor_draft',arguments:{event:'Integration check',request_id:workspace?undefined:request_id,workspace,sponsor,deliverables:[{name:'Opening stage'}]}})).content[0].text)
 }
 let a=await draft('Nexus'),[id,key]=a.workspace.split('.'),base={id,key}
 if((await draft('Nexus')).review_url!==a.review_url)throw Error('Retry check failed')
 let first=(await api({...base,op:'read'})).d
 await api({...base,op:'save',rev:first.rev,pid:first.people[0].id,name:'Nexus',live:true,rows:[{name:'Opening stage'}]})
 let second=await draft('Orbit',a.workspace)
 if(!second.conflicts.length)throw Error('Missing conflict')
 let next=(await api({...base,op:'read'})).d
 let saved=await api({...base,op:'save',rev:next.rev,pid:next.people[0].id,name:'Orbit',live:true,rows:[{name:'Closing stage',proof:'https://example.org/'}]})
 let link=await api({...base,op:'share',pid:saved.p.id,rev:saved.d.rev})
 let guest={op:'guest',id,token:link.p.share}
 if((await api(guest)).rows[0].name!=='Closing stage')throw Error('Portal failed')
 await api({...base,op:'revoke',pid:saved.p.id,rev:link.d.rev})
 let blocked=await api(guest).then(()=>false,e=>e.status===404&&e.message==='This link has been revoked or expired.')
 if(!blocked)throw Error('Revocation failed')
 toast('Passed · MCP creation, confirmation, conflict, edit, evidence, portal and revocation. This was a protocol test, not a Claude session.');break}
 case 'test':{
 let r=await fetch('/connector',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})})
 let tools=(await r.json()).result.tools
 toast('Endpoint ready · '+tools.length+' tools found. Connect in Claude to finish.');break}
 case 'refresh':{let next=(await api({op:'read',id:d.id,key})).d;if(d.id===next.id&&d.rev<=next.rev&&!modal.open){d=next;remember();render();toast('Workspace refreshed')}break}
 case 'rename':case 'new':open(a==='new'?'New event':'Rename event',input('Event name','event',a==='new'?'':d.event)+'<footer>'+btn(a==='new'?'start':'change','Save','','dark')+'</footer>');break
 case 'start':case 'change':view='Overview';query=filter='';await save({op:a==='start'?'start':'rename',event:$('#event').value});break
 case 'row':row();$('#rows').lastChild.querySelector('input').focus();break
 case 'remove':t.closest('.task').remove();warnings();break
 case 'reconcile':{
 const next=(await api({op:'read',id:d.id,key})).d
 const old=d.people.find(x=>x.id===pid),remote=next.people.find(x=>x.id===pid)
 if(pid&&!remote){toast('This sponsor was removed. Copy your edits before closing.');return}
 if(pid&&JSON.stringify(old)!==JSON.stringify(remote)){
 const details=compare(remote)
 $('#recovery').replaceChildren('A teammate changed this sponsor. Compare the saved values below with your form. Keeping your form replaces these values only on your next save.',details)
 $('#recovery').insertAdjacentHTML('beforeend',btn('keep','Keep my changes')+btn('latest','Use latest version'))
 pending=next;return
 }
 d=next;remember();render();warnings();$('#recovery').replaceChildren();toast('Latest reservations loaded. Review your entries and save again.');break}
 case 'keep':case 'latest':{
 d=pending;remember();render()
 if(a==='latest')edit(d.people.find(x=>x.id===pid))
 else{warnings();$('#recovery').replaceChildren();toast('Your edits are preserved. Review and save again.')}
 break}
 case 'confirm':case 'draft':{
 if(a==='draft'&&p?.live&&!confirm('Release reservations and revoke the sponsor link?'))return
 let rows=formRows()
 const unresolved=rows.find(r=>!r.placement_id)
 if(unresolved)throw Error(placement(unresolved.name).error||'Choose a placement for each benefit, including No exclusive placement for supporting work.')
 view='Overview';query=filter=''
 await save({op:'save',name:$('#name').value,tier:$('#tier').value,pid,rows,live:a==='confirm'});toast(a==='draft'?'Draft saved':'Sponsor confirmed');break}
 case 'share':case 'revoke':{
 let res=await api({op:a,id:d.id,key,rev:d.rev,pid});d=res.d;render()
 let section=modal.querySelectorAll("h3")[1]
 section.nextElementSibling.nextElementSibling.outerHTML=res.p.share?'<div class="row wrap"><a class="btn" target="_blank" rel="noopener" href="'+share(res.p)+'">Preview</a>'+btn('copyShare','Copy link')+btn('revoke','Revoke','','danger')+'</div>':btn('share','Create read-only link','link')
 toast(a==='share'?'Link created':'Link revoked');break}
 case 'copyShare':return copy(share(p))
 case 'delete':if(confirm('Remove this sponsor and release its inventory?'))await save({op:'delete',pid});break
 }
}
modal.addEventListener('close',()=>{
 if(!modal.open&&pid&&d&&!guest){
 const trigger=document.querySelector('tr[data-p="'+pid+'"] button')
 if(trigger)trigger.focus({preventScroll:true})
 }
})
document.onclick=async e=>{
 let t=e.target.closest('[data-a]'),tr=e.target.closest('[data-p]')
 if(!e.target.closest('aside')&&t?.dataset.a!=='menu')$('aside')?.classList.remove('open')
 if(tr)return edit(d.people.find(p=>p.id===tr.dataset.p))
 if(!t)return
 const focusBefore=document.activeElement
 t.disabled=true
 try{await act(t.dataset.a,t)}catch(err){
 if(err.status===409&&$('#recovery')&&/Workspace updated|saved first/.test(err.message)){
 $('#recovery').innerHTML=btn('reconcile','Compare latest changes');$('#recovery').scrollIntoView({block:'center'});toast('A newer version exists. Your edits are still here.')
 }else toast(err.message)
 }finally{t.disabled=false;if(t.isConnected&&document.activeElement===document.body&&focusBefore===t)t.focus()}
}
function boot(){load().catch(err=>{app.className='guest';app.innerHTML=brand+'<h2>'+esc(err.message)+'</h2><a href="/">Open workspace</a>'})}
async function sync(){
 if(!d||guest||syncing||document.hidden||modal.open||!$('#sync')||Date.now()-lastSync<3000)return
 syncing=true;lastSync=Date.now()
 let prev=d
 try{
 let next=(await api({op:'read',id:d.id,key})).d
 if(d!==prev||guest||modal.open)return
 if(next.rev>d.rev&&document.activeElement===$('#q')){$('#sync').textContent='Changes available · use Sync';$('#dot').style.background='#e88';return}
 if(next.rev>d.rev){d=next;remember();render();toast('New workspace changes synced')}
 $('#sync').textContent='Synced '+new Date().toLocaleTimeString();$('#dot').style.background='#4ec381'
 }catch{if($('#sync')){$('#sync').textContent='Sync paused';$('#dot').style.background='#e88'}}
 finally{syncing=false}
}
setInterval(sync,15000);window.addEventListener('focus',sync)
window.addEventListener('keydown',e=>{if(guest||!d||modal.open||e.target.matches('input,select')||e.ctrlKey||e.metaKey)return;if(e.key==='/'){e.preventDefault();consolePanel()}})
window.onhashchange=boot;boot()
}
