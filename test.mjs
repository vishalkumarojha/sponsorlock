import app from './worker/index.js'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
let sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync('drizzle/0000_events.sql','utf8'))
const DB={prepare(sql){let q=sqlite.prepare(sql);return {bind(...v){return {first:async()=>q.get(...v),run:async()=>({meta:q.run(...v)})}}}}}
let origin='https://example.org'
let html=await (await app.fetch(new Request(origin),{DB})).text()
new Function(html.split('<script>')[1].split('</script>')[0])
async function send(path,b,status=200){let r=await app.fetch(new Request(origin+path,{method:'POST',body:JSON.stringify(b)}),{DB});assert.equal(r.status,status);return status===202?null:r.json()}
let rpc=(method,params,status)=>send('/connector',{jsonrpc:'2.0',id:1,method,params},status),api=(a,s)=>send('/api',a,s)
assert.equal((await rpc('initialize',{protocolVersion:'2025-06-18'})).result.protocolVersion,'2025-06-18')
await rpc('notifications/initialized',{},202)
assert.equal((await rpc('tools/list')).result.tools.length,3)
let create=async(sponsor,workspace)=>JSON.parse((await rpc('tools/call',{name:'create_sponsor_draft',arguments:{sponsor,workspace,event:'BuildCon',deliverables:[{name:'Opening stage branding'}]}})).result.content[0].text)
let a=await create('Nexus'),[id,key]=a.workspace.split('.'),base={id,key},get=async()=>(await api({...base,op:'read'})).d
assert.equal((await create('Nexus',a.workspace)).review_url,a.review_url)
assert.equal((await get()).people.length,1)
let b=await create('Orbit',a.workspace)
let {people,rev}=await get()
let save=(p,rev,name='Opening stage',proof='')=>({...base,rev,op:'save',name:p.name,pid:p.id,live:true,rows:[{name,proof,owner:'Internal'}]})
let race=await Promise.all(people.map(p=>app.fetch(new Request(origin+'/api',{method:'POST',body:JSON.stringify(save(p,rev))}),{DB})))
assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
let d=await get(),p=d.people.find(x=>!x.live)
await api(save(p,d.rev),409)
await api(save(p,d.rev,'Closing stage','javascript:bad'),400)
let edited=await api(save(p,d.rev,'Closing stage','https://example.org'))
assert.equal((await get()).people.find(x=>x.id===p.id).rows[0].name,'Closing stage')
let link=await api({...base,rev:edited.d.rev,pid:p.id,op:'share'}),guest={id,op:'guest',token:link.p.share}
let g=await api(guest)
assert(!JSON.stringify(g).includes('Internal'));assert.equal(g.name,p.name)
await api({...base,rev:link.d.rev,pid:p.id,op:'revoke'})
await api(guest,404)
await api({op:'read',id,key:'wrong'},404)
assert.equal((await api({op:'start',event:'sample',sample:true})).d.people.length,6)
console.log('PASS: browser script parsing, MCP handshake, discovery, creation, retry, race, conflict, proof validation, editing, persistence, access isolation, sharing, revocation, sample event.')

// Independent audit regressions, through the HTTP and MCP surfaces.
async function tool(name,args,error){
 const res=(await rpc('tools/call',{name,arguments:args})).result
 if(error){assert.equal(res.isError,true);assert.match(res.content[0].text,error);return}
 assert(!res.isError,res.content[0].text)
 return JSON.parse(res.content[0].text)
}
const request={request_id:crypto.randomUUID(),event:'Summit 2027',sponsor:'Nexus Cloud',deliverables:[{name:'Exclusive Opening Stage branding rights'},{name:'Keynote recap post'},{name:'LinkedIn post'},{name:'LinkedIn post'}]}
const draft=(args,err)=>tool('create_sponsor_draft',args,err)
const [original,retry]=await Promise.all([draft(request),draft(request)])
assert.equal(original.review_url,retry.review_url)
assert.notEqual(original.workspace,(await draft({...request,request_id:crypto.randomUUID()})).workspace)
await draft({...request,event:'Other'},/already used/)
await draft({...request,request_id:'public'},/UUID/)
let [eventId,eventKey]=original.workspace.split('.'),auth={id:eventId,key:eventKey}
const inspect=async()=> (await api({...auth,op:'read'})).d
const evt=await inspect(),nexus=evt.people[0]
assert.equal(evt.people.length,1)
assert.deepEqual(nexus.rows.map(r=>r.name),request.deliverables.map(i=>i.name))
assert.deepEqual(nexus.rows.map(r=>r.placement_id),['opening_stage',null,null,null])
assert.equal(original.summary.confirmed_items,0)
assert.equal(original.summary.proposed_items,4)
const confirm={...auth,op:'save',pid:nexus.id,name:nexus.name,rows:nexus.rows,rev:evt.rev,live:true}
const locked=await api(confirm)
assert.equal((await draft(request)).confirmed,true)
const target={workspace:original.workspace,event:'Summit 2027',sponsor:'Orbit'}
await draft({...target,event:'Other Event',deliverables:[{name:'Workshop'}]},/Workspace belongs to Summit 2027/)
for(let name of ['Opening stage and Premium booth','opening-stage + keynote','opening and closing stage'])await draft({...target,deliverables:[{name}]},/separate row/)
assert.equal((await inspect()).rev,locked.d.rev)
for(let name of ['Opening  stage','OPENING-STAGE','opening_STAGE','Opening\tstage','Opening—stage','Opening\u00a0stage','Opening.stage','Opening stage branding rights','OpeningStage']){
 const before=await inspect()
 const raceSave={...auth,op:'save',name:'Orbit',rows:[{name}],rev:before.rev,live:true}
 assert.match((await api(raceSave,409)).error,/Nexus Cloud/)
}
const other=await draft({...target,deliverables:[{name:'Opening  stage'},{name:'Workshop'}]})
assert.match(other.conflicts[0],/Nexus Cloud/)
assert.deepEqual(other.available,['Closing stage','Keynote','Premium booth'])
assert.equal(other.summary.confirmed_items,4)
assert.equal(other.summary.proposed_items,2)
assert.equal((await api(confirm,409)).error.includes('updated'),true)
const current=await inspect(),orb=current.people[0]
const resolved={...auth,op:'save',name:orb.name,pid:orb.id,rev:current.rev,live:true,rows:[{name:'Closing-stage signage',owner:'Ops',due:'2028-02-29',proof:'https://example.org/unverified'}]}
for(let due of ['2027-02-29','2027-04-31'])await api({...resolved,rows:[{name:'Workshop',due}]},400)
for(let proof of ['http://example.org','not a link','https://user:pass@example.com/'])await api({...resolved,rows:[{name:'Workshop',proof}]},400)
for(let size of [0,41])await api({...resolved,rows:Array(size).fill({name:'Workshop'})},400)
const saved=await api(resolved)
const progress=await tool('get_sponsor_status',{workspace:original.workspace})
assert.equal(progress.summary.evidence_submitted,1)
assert.equal(progress.progress[0].evidence_submitted,1)
assert(!('delivered' in progress.progress[0]))
assert.deepEqual((await tool('check_availability',{workspace:original.workspace})).reserved,{'Opening stage':'Nexus Cloud','Closing stage':'Orbit'})
const shared=await api({...auth,op:'share',pid:orb.id,rev:saved.d.rev})
const access={op:'guest',id:auth.id,token:shared.p.share}
assert.deepEqual((await api(access)).rows,[{name:'Closing-stage signage',due:'2028-02-29',proof:'https://example.org/unverified'}])
const moved=await api({...resolved,live:false,rev:shared.d.rev,rows:Array(40).fill({name:'Workshop'})})
assert.match((await api(access,404)).error,/revoked/)
assert.equal(moved.p.rows.length,40)
assert.equal((await tool('get_sponsor_status',{workspace:original.workspace})).summary.confirmed_items,4)
await api({...auth,op:'delete',pid:orb.id,rev:moved.d.rev})
assert.equal((await inspect()).people.length,1)
for(const [term,alias] of [['Opening stage','OPENING__STAGE'],['Closing stage','closing   stage'],['Premium booth','premium-booth'],['Keynote','KEYNOTE']]){
 const ws=await api({op:'start',event:term})
 const opts={id:ws.d.id,key:ws.key,op:'save',live:true}
 await api({...opts,rev:1,name:'A',rows:[{name:term}]})
 await api({...opts,rev:2,name:'B',rows:[{name:alias}]},409)
}
assert(html.includes('Compare latest changes')&&html.includes('Changes available')&&html.includes('Demo workspace'))
assert(!html.includes('HTTPS marks delivery'))
console.log('PASS: audit regression cases for aliases, descriptions, ambiguity, mismatch, keyed retries, concurrent edits, reporting, dates, limits, privacy and release.')
