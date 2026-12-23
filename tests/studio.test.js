'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-studio-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),p=require('../lib/dashboard/providers'),{createApiServer}=require('../lib/api/server');
let server,base,key,cookie,article;
before(async()=>{key=cfg.getOrCreateApiKey();require('../lib/dashboard/admin').setAdmin('test-admin','test-password-12345');for(const [id,blogId] of [['alpha','1'],['beta','2']]){cfg.saveAccountCredentials(id,{tokens:{refresh_token:'fake'}});cfg.saveAccountBlogs(id,[{blogId,name:id,url:'https://example.org'}]);}server=createApiServer().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;const r=await req('/dashboard/api/login',{username:'test-admin',password:'test-password-12345'});cookie=r.headers.get('set-cookie').split(';')[0];});
after(async()=>{s.stopJobs();await new Promise(r=>server.close(r));fs.rmSync(home,{recursive:true,force:true});});
function req(route,body,headers={}){return fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
test('create and isolate drafts; invalid target and cross-account modification rejected',async()=>{const body={accountId:'alpha',blogId:'1',title:'Title',body:'## Original content',labels:['Tech']};let r=await req('/dashboard/api/studio/articles',body);assert.equal(r.status,200);article=await r.json();assert.equal(article.status,'draft');r=await req('/dashboard/api/studio/articles',{...body,blogId:'2'});assert.equal(r.status,404);r=await req('/dashboard/api/studio/articles/'+article.id+'/save',{...body,accountId:'beta',blogId:'2'});assert.equal(r.status,400);r=await req('/dashboard/api/studio/articles/'+article.id+'/publish',{mode:'published'});assert.equal(r.status,400);});
test('publication creates draft first, persists remote ID, and updates same ID without duplicate',async()=>{let inserts=0,patches=0,publishes=0;const fake=()=>({posts:{insert:async input=>{assert.equal(input.isDraft,true);inserts++;return{data:{id:'post-1'}};},patch:async()=>{patches++;return{data:{id:'post-1'}};},publish:async()=>{publishes++;return{data:{id:'post-1',url:'https://example.org/article'}};}}});let a=await s.publishArticle(article.id,'draft',fake);assert.equal(a.remoteId,'post-1');a=await s.publishArticle(article.id,'published',fake);assert.equal(a.status,'published');assert.equal(inserts,1);assert.equal(patches,1);assert.equal(publishes,1);assert.throws(()=>s.queueArticle(article.id));});
test('unknown insert result blocks automatic retries',async()=>{const a=s.saveArticle({accountId:'beta',blogId:'2',title:'B',body:'Body'});await assert.rejects(()=>s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>{throw Error('network');}}})));assert.equal(s.getArticle(a.id).status,'uncertain');assert.throws(()=>s.queueArticle(a.id));});
test('schedule creation and pause; invalid cron rejected',async()=>{const payload={accountId:'alpha',blogId:'1',cron:'0 8,20 * * *',timezone:'Asia/Jakarta',label:'Twice a day'};let r=await req('/dashboard/api/studio/jobs',payload);assert.equal(r.status,200);const job=await r.json();assert.equal(job.enabled,true);r=await req('/dashboard/api/studio/jobs/'+job.id+'/toggle',{enabled:false});assert.equal((await r.json()).enabled,false);r=await req('/dashboard/api/studio/jobs',{...payload,cron:'not cron'});assert.equal(r.status,400);});
test('AI secret is not returned and provider request mocked',async()=>{const r=await req('/dashboard/api/studio/ai',{provider:'gemini',model:'demo-model',key:'fixture-key'});assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/fixture-key/);const result=await p.generate({provider:'gemini',topic:'Example'},async(url,opts)=>{assert.match(url,/generativelanguage.googleapis.com/);assert.equal(opts.headers['x-goog-api-key'],'fixture-key');return{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'## Draft'}]}}]})};});assert.equal(result.body,'## Draft');});
test('MCP remote endpoint requires key; tools/list responds',async()=>{const body={jsonrpc:'2.0',id:1,method:'tools/list',params:{}};let r=await req('/mcp',body,{Accept:'application/json, text/event-stream'});assert.equal(r.status,401);r=await req('/mcp',body,{Accept:'application/json, text/event-stream',Authorization:'Bearer '+key});assert.equal(r.status,200);const j=await r.json();assert.ok(j.result.tools.some(t=>t.name==='create_draft'));assert.ok(j.result.tools.some(t=>t.name==='publish_article'));});
test('CDN setting is masked and dashboard asset included',async()=>{let r=await req('/dashboard/api/studio/cdn',{provider:'imgbb',imgbbApiKey:'cdn-secret'});assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/cdn-secret/);r=await req('/dashboard/assets/studio.js');assert.equal(r.status,200);});
test('interrupted insert is persisted before network and existing post can be recovered safely',async()=>{
 const a=s.saveArticle({accountId:'beta',blogId:'2',title:'Recover me',body:'Body'});
 await assert.rejects(()=>s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>{assert.equal(s.getArticle(a.id).status,'uncertain');throw Error('interrupted');}}})));
 const fake=(post)=>()=>({posts:{get:async args=>{assert.equal(args.blogId,'2');return {data:post};}}});
 const p={id:'recovered-1',blog:{id:'2'},title:a.title,status:'LIVE',url:'https://example.org/recovered'};
 await assert.rejects(()=>s.recoverArticle(a.id,p.id,fake({...p,blog:{id:'1'}})));
 await assert.rejects(()=>s.recoverArticle(a.id,p.id,fake({...p,title:'Different'})));
 const r=await s.recoverArticle(a.id,p.id,fake(p));assert.equal(r.status,'published');assert.equal(r.remoteId,p.id);
 await assert.rejects(()=>s.recoverArticle(a.id,p.id,fake(p)));
});
test('official MCP SDK negotiates, lists tools and creates an isolated draft over HTTP',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
 const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'integration-test',version:'1.0.0'});
 const transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 try{await client.connect(transport);const list=await client.listTools();assert.ok(list.tools.some(t=>t.name==='create_draft'));
 const result=await client.callTool({name:'create_draft',arguments:{accountId:'alpha',blogId:'1',title:'SDK draft',body:'Test from SDK'}});
 assert.notEqual(result.isError,true);const a=JSON.parse(result.content[0].text);assert.equal(a.status,'draft');assert.equal(s.getArticle(a.id).accountId,'alpha');
 const refused=await client.callTool({name:'publish_article',arguments:{id:a.id,confirm:false}});assert.equal(refused.isError,true);
 }finally{await client.close();}
});
