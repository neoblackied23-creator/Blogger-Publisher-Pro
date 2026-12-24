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
test('Muse dashboard tasks are authenticated, blog-bound and completed by official MCP SDK without publication',async()=>{
 const payload={accountId:'alpha',blogId:'1',topics:['Muse integration','Second topic'],words:800};
 const unauthorized=await fetch(base+'/dashboard/api/studio/muse');assert.equal(unauthorized.status,401);
 assert.equal((await req('/dashboard/api/studio/muse/tasks',{...payload,blogId:'2'})).status,404);
 const r=await req('/dashboard/api/studio/muse/tasks',payload);assert.equal(r.status,200);const [first,second]=(await r.json()).tasks;
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'muse-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);assert.ok((await client.listTools()).tools.some(t=>t.name==='complete_writing_task'));
 assert.ok((await tool('list_writing_tasks',{})).some(t=>t.id===first.id));
 const claim=await tool('claim_writing_task',{id:first.id});assert.equal(claim.status,'claimed');assert.ok(claim.leaseToken);
 const duplicate=await client.callTool({name:'claim_writing_task',arguments:{id:first.id}});assert.equal(duplicate.isError,true);
 const dashboard=await req('/dashboard/api/studio/muse');const raw=await dashboard.text();assert.ok(!raw.includes(claim.leaseToken));
 const input={id:first.id,leaseToken:claim.leaseToken,title:'Muse article',body:'## Draft body'};
 assert.equal((await client.callTool({name:'complete_writing_task',arguments:{...input,leaseToken:'invalid'}})).isError,true);
 const a=await tool('complete_writing_task',input),again=await tool('complete_writing_task',input);assert.equal(a.id,again.id);assert.equal(a.accountId,'alpha');assert.equal(a.blogId,'1');assert.equal(a.status,'draft');assert.equal(a.source,'mcp');assert.equal(a.remoteId,undefined);
 assert.equal(s.listArticles().filter(x=>x.sourceTaskId===first.id).length,1);
 const secondClaim=await tool('claim_writing_task',{id:second.id});
 assert.equal((await tool('fail_writing_task',{id:second.id,leaseToken:secondClaim.leaseToken,reason:'fixture failure'})).status,'failed');
 assert.equal((await (await req('/dashboard/api/studio/muse/tasks/'+second.id+'/change',{action:'retry'})).json()).status,'pending');
 const latest=await (await req('/dashboard/api/studio/muse')).json();assert.ok(latest.drafts.some(d=>d.id===a.id));assert.ok(latest.activity.some(x=>x.tool==='complete_writing_task'));assert.ok(!JSON.stringify(latest).includes(secondClaim.leaseToken));
 }finally{await client.close();}
});
test('Muse task lease expiry and interrupted completion recovery',()=>{
 const m=require('../lib/dashboard/muse');const [t]=m.create({accountId:'beta',blogId:'2',topics:['Recovery fixture']});
 const c=m.claim(t.id);const tasks=s.read('muse-tasks',[]);tasks.find(x=>x.id===t.id).leaseUntil=new Date(0).toISOString();s.write('muse-tasks',tasks);
 assert.equal(m.list().find(x=>x.id===t.id).status,'pending');
 const newClaim=m.claim(t.id);assert.notEqual(newClaim.leaseToken,c.leaseToken);
 assert.throws(()=>m.complete({id:t.id,leaseToken:c.leaseToken,title:'Old',body:'Old'}));
 // Simulate interruption after atomic article write but before task status write.
 const a=s.saveArticle({accountId:'beta',blogId:'2',title:'Recovered draft',body:'Recovered'},undefined,{source:'mcp',sourceTaskId:t.id});
 assert.equal(m.list().find(x=>x.id===t.id).status,'completed');
 assert.equal(m.complete({id:t.id,leaseToken:newClaim.leaseToken,title:'Recovered draft',body:'Recovered'}).id,a.id);
 assert.equal(s.listArticles().filter(x=>x.sourceTaskId===t.id).length,1);
});
test('Facebook Personal scheduling via MCP is manual-only, blog-scoped, and duplicate-safe',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'fb-share-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);
 assert.equal((await fetch(base+'/dashboard/api/studio/facebook-personal')).status,401);
 const payload={articleId:article.id,profileLabel:'Profile A',caption:'Review this link',scheduledAt:new Date(Date.now()+3600000).toISOString()};
 const t=await tool('create_facebook_share_task',payload),again=await tool('create_facebook_share_task',payload);
 assert.equal(t.id,again.id);assert.equal(t.state,'scheduled');assert.equal(t.manualOnly,true);
 assert.deepEqual(await tool('list_facebook_share_tasks',{accountId:'beta',blogId:'2'}),[]);
 assert.deepEqual(await tool('list_facebook_share_tasks',{accountId:'alpha',blogId:'1',dueOnly:true}),[]);
 assert.equal((await req('/dashboard/api/studio/facebook-personal/'+t.id+'/share')).status,409);
 assert.equal((await req('/dashboard/api/studio/facebook-personal/'+t.id+'/change',{action:'shared',confirm:true})).status,409);
 const ready=await tool('create_facebook_share_task',{...payload,scheduledAt:new Date(Date.now()-1000).toISOString()});
 assert.equal(ready.state,'ready');
 assert.equal((await tool('list_facebook_share_tasks',{accountId:'alpha',blogId:'1',dueOnly:true}))[0].id,ready.id);
 const link=await (await req('/dashboard/api/studio/facebook-personal/'+ready.id+'/share')).json();assert.equal(new URL(link.url).hostname,'www.facebook.com');assert.equal(link.manualOnly,true);
 assert.equal((await req('/dashboard/api/studio/facebook-personal/'+ready.id+'/change',{action:'shared',confirm:false})).status,400);
 const confirmed=await (await req('/dashboard/api/studio/facebook-personal/'+ready.id+'/change',{action:'shared',confirm:true})).json();assert.equal(confirmed.status,'reported-shared');
 assert.equal((await req('/dashboard/api/studio/facebook-personal/'+ready.id+'/share')).status,409);
 assert.equal((await tool('list_facebook_share_tasks',{accountId:'alpha',blogId:'1',dueOnly:true})).length,0);
 assert(!((await client.listTools()).tools.some(x=>x.name==='mark_facebook_published')));
 const a=s.saveArticle({accountId:'alpha',blogId:'1',title:'Unpublished',body:'Draft'});
 assert.equal((await client.callTool({name:'create_facebook_share_task',arguments:{...payload,articleId:a.id}})).isError,true);
 }finally{await client.close();}
});
test('Muse MCP can directly schedule manual sharing, proposal remains optional; dashboard session protects approval',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'muse-social-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.notEqual(r.isError,true,r.content[0]?.text);return JSON.parse(r.content[0].text);};
 try{await client.connect(transport);
  const target={accountId:'alpha',blogId:'1'},args={...target,articleId:article.id,route:'manual',profileLabel:'Muse Direct',caption:'Read https://example.org/article',scheduledAt:new Date(Date.now()+7200000).toISOString()};
  assert((await client.listTools()).tools.some(t=>t.name==='schedule_social_publication'));
  assert.equal((await tool('preview_social_content',{...target,articleId:article.id})).variants.length,13);
  const initial=await tool('create_social_proposal',{...args,profileLabel:'Review first'});assert.equal(initial.status,'pending');
  const denied=await fetch(base+'/dashboard/api/studio/muse-social/'+initial.id+'/change',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':key},body:JSON.stringify({action:'approve',confirm:true})});assert.equal(denied.status,401);
  const direct=await tool('schedule_social_publication',args);assert.equal(direct.status,'approved');assert.equal(direct.actor,'mcp-direct');
  assert(s.read('facebook-personal-tasks',[]).some(x=>x.id===direct.resultId));
  assert.equal((await tool('list_social_proposals',target)).find(x=>x.id===initial.id).status,'pending');
  const status=await tool('list_social_publication_status',target);assert(status.proposals.some(x=>x.id===direct.id));assert(!JSON.stringify(status).includes(key));
  const report=await tool('social_monitoring_report',{...target,days:7});assert.equal(report.timezone,'Asia/Jakarta');assert(report.mcp.calls>0);assert(report.counts['manual-scheduled']>0);assert(!JSON.stringify(report).includes(key));
  assert.equal((await client.callTool({name:'schedule_social_publication',arguments:{...args,accountId:'beta',blogId:'2'}})).isError,true);
 }finally{await client.close();}
});

test('RC13 editorial presets are blog scoped; preview is local and direct provider uses the same brief',async()=>{
 const scope={accountId:'alpha',blogId:'1'},advanced={articleType:'Review',audience:'Buyers',country:'Indonesia',pointOfView:'First person',brandVoice:'Friendly',outline:'Intro\nComparison',referenceNotes:'Fixture notes',structure:{faq:true,statistics:false},exactKeywordTitle:true};
 const payload={...scope,name:'Affiliate',language:'Indonesia',tone:'professional',words:900,advanced};
 const unauth=await fetch(base+'/dashboard/api/studio/editorial/presets?accountId=alpha&blogId=1');assert.equal(unauth.status,401);
 const resp=await req('/dashboard/api/studio/editorial/presets',payload);assert.equal(resp.status,200);const preset=await resp.json();
 const other=await req('/dashboard/api/studio/editorial/presets?accountId=beta&blogId=2');assert.deepEqual((await other.json()).presets,[]);
 const brief={...scope,topic:'Product review',keyword:'Best product',presetId:preset.id,advanced:{structure:{faq:false}}};
 const preview=await(await req('/dashboard/api/studio/editorial/preview',brief)).json();
 assert.equal(preview.title,'Best product');assert.equal(preview.words,900);assert.match(preview.prompt,/Target audience: Buyers/);assert.match(preview.prompt,/Do not add a dedicated section for: FAQ/);assert.match(preview.prompt,/Fixture notes/);
 assert.equal((await req('/dashboard/api/studio/editorial/preview',{...brief,accountId:'beta',blogId:'2'})).status,404);
 assert.equal((await req('/dashboard/api/studio/editorial/preview',{...brief,advanced:{structure:{faq:'yes'}}})).status,400);
 const result=await p.generate({...brief,provider:'gemini'},async(url,opts)=>{assert.equal(JSON.parse(opts.body).contents[0].parts[0].text,preview.prompt);return{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'## Fixture'}]}}]})};});
 assert.equal(result.title,preview.title);
});
test('RC13 MCP creates an immutable advanced writing task snapshot without publication',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'editorial-fixture',version:'1'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.notEqual(r.isError,true,r.content[0]?.text);return JSON.parse(r.content[0].text);};
 try{await client.connect(transport);
 const scope={accountId:'beta',blogId:'2'},preset=await call('save_editorial_preset',{...scope,name:'Tech',advanced:{brandVoice:'Original voice',outline:'Section one',structure:{faq:true}}});
 const [task]=await call('create_writing_tasks',{...scope,presetId:preset.id,topics:['Tech topic'],keyword:'Tech'});
 await call('save_editorial_preset',{...scope,name:'Tech',advanced:{brandVoice:'Changed voice'}});
 await call('delete_editorial_preset',{...scope,id:preset.id});
 const claim=await call('claim_writing_task',{id:task.id});assert.equal(claim.advanced.brandVoice,'Original voice');assert.match(claim.editorialPrompt,/Section one/);
 const a=await call('complete_writing_task',{id:task.id,leaseToken:claim.leaseToken,title:'Tech topic',body:'## Test draft'});
 assert.equal(a.status,'draft');assert.equal(a.blogId,'2');assert.equal(a.remoteId,undefined);
 }finally{await client.close();}
});
