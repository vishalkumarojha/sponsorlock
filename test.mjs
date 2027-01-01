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
