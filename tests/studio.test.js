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

test('RC14 research documents are blog-scoped and Markdown audit distinguishes local heuristics from source checks',async()=>{
 const scope={accountId:'alpha',blogId:'1'},payload={...scope,topic:'Coffee research',keywords:['coffee maker','filter'],outline:'Introduction',notes:'Facts to review',sources:[{url:'https://example.net/study#section',title:'Study',type:'academic',reviewed:true,notes:'Fixture source'}]};
 const r=await req('/dashboard/api/studio/research',payload);assert.equal(r.status,200);const d=await r.json();assert.equal(d.sources[0].url,'https://example.net/study');assert.equal(d.sources[0].reviewedBySubmitter,true);
 const other=await req('/dashboard/api/studio/research/'+d.id+'?accountId=beta&blogId=2');assert.equal(other.status,404);
 assert.equal((await req('/dashboard/api/studio/research',{...payload,sources:[{url:'javascript:alert(1)'}]})).status,400);
 assert.equal((await req('/dashboard/api/studio/research',{...payload,sources:[{url:'https://user:pass@example.net/'}]})).status,400);
 const body='## Coffee maker\n\nCoffee maker and filter. [Study](https://example.net/study#section) [Duplicate](https://example.net/study)\n\n![](https://example.net/image.jpg)\n\n#### Details\n\n[Relative](/local)';
 const out=await req('/dashboard/api/studio/seo',{...scope,title:'Coffee maker guide',body,keyword:'coffee maker',secondaryKeywords:['filter'],researchId:d.id,targetDensity:1.5});assert.equal(out.status,200);const audit=await out.json();
 assert.equal(audit.keyword.occurrences,2);assert.equal(audit.keyword.secondary[0].occurrences,1);assert.equal(audit.structure.skips,1);assert.equal(audit.images.missingAlt,1);assert.equal(audit.sourceSummary.matched,2);assert.equal(audit.linkAudit[1].duplicate,true);assert.equal(audit.linkAudit[2].kind,'relative-or-unsupported');assert.equal(audit.limitations.networkChecked,false);
 assert.equal((await req('/dashboard/api/studio/seo',{accountId:'beta',blogId:'2',title:'Test',body:'Text',researchId:d.id})).status,404);
});
test('RC14 MCP research snapshots survive dossier deletion and proposed article audit does not create a draft',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'research-fixture',version:'1'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.notEqual(r.isError,true,r.content[0]?.text);return JSON.parse(r.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'beta',blogId:'2'},d=await call('save_research_dossier',{...scope,topic:'Fixture research',sources:[{url:'https://example.net/source',notes:'Original note'}]});
 const before=s.listArticles().length;const audit=await call('audit_article_content',{...scope,title:'Fixture',body:'[Source](https://example.net/source)',researchId:d.id});assert.equal(audit.sourceSummary.matched,1);assert.equal(s.listArticles().length,before);
 const preview=await call('prepare_editorial_brief',{...scope,topic:'Fixture',researchId:d.id});assert.match(preview.prompt,/Original note/);assert.match(preview.prompt,/not independently verified/);
 const [task]=await call('create_writing_tasks',{...scope,topics:['Fixture research'],researchId:d.id});
 await call('delete_research_dossier',{...scope,id:d.id});
 const claim=await call('claim_writing_task',{id:task.id});assert.equal(claim.research.sources[0].notes,'Original note');assert.match(claim.editorialPrompt,/https:\/\/example.net\/source/);
 }finally{await client.close();}
});
test('RC15 gallery isolates blogs, validates ownership and supports duplicate-safe article insertion',async()=>{
 const scope={accountId:'alpha',blogId:'1'},input={...scope,url:'https://example.net/cover(1).jpg',title:'Cover',alt:'Photo [1]',caption:'Caption',ratio:'16:9',rightToUse:true};
 assert.equal((await fetch(base+'/dashboard/api/studio/media?accountId=alpha&blogId=1')).status,401);
 assert.equal((await req('/dashboard/api/studio/media/register',{...input,rightToUse:false})).status,400);
 assert.equal((await req('/dashboard/api/studio/media/register',{...input,url:'http://example.net/photo.jpg'})).status,400);
 const r=await req('/dashboard/api/studio/media/register',input);assert.equal(r.status,200);const asset=await r.json();assert.match(asset.url,/%281%29/);const id=asset.id;
 assert.equal((await req('/dashboard/api/studio/media/register',input)).status,409);
 assert.deepEqual((await (await req('/dashboard/api/studio/media?accountId=beta&blogId=2')).json()).assets,[]);
 assert.equal((await req('/dashboard/api/studio/media/compose',{accountId:'beta',blogId:'2',id})).status,404);
 const a=s.saveArticle({...scope,title:'Media test',body:'Body'}),other=s.saveArticle({accountId:'beta',blogId:'2',title:'Other media test',body:'Body'});
 assert.equal((await req('/dashboard/api/studio/media/attach',{...scope,id,articleId:other.id})).status,404);
 const result=await (await req('/dashboard/api/studio/media/attach',{...scope,id,articleId:a.id,placement:'cover'})).json();
 assert.equal(result.article.status,'draft');assert.match(result.article.body,/^!\[/);assert.ok(result.article.body.includes(asset.url));
 const duplicate=await (await req('/dashboard/api/studio/media/attach',{...scope,id,articleId:a.id,placement:'cover'})).json();assert.equal(duplicate.duplicate,true);
 assert.equal((await req('/dashboard/api/studio/media/update',{...scope,id,title:'Updated cover'})).status,200);
 const removed=await (await req('/dashboard/api/studio/media/delete',{...scope,id})).json();assert.equal(removed.remoteDeleted,false);assert.ok(s.getArticle(a.id).body.includes(asset.url));
 assert.equal((await req('/dashboard/assets/media.js')).status,200);
});
test('RC15 image generation retains partial success without retry; upload and image API use mocked providers',async()=>{
 const media=require('../lib/dashboard/media'),scope={accountId:'alpha',blogId:'1'},input={...scope,title:'Mock images',style:'illustration',prompt:'A sample',size:'1024x1024',count:3,confirm:true};
 let calls=0;const generator=async x=>{assert.equal(x.size,'1024x1024');assert.match(x.prompt,/illustration/);if(++calls===2)throw Error('fixture network error');return{url:'https://example.net/generated.jpg'};};
 await assert.rejects(()=>media.generate({...input,confirm:false},generator));assert.equal(calls,0);
 const r=await media.generate(input,generator);assert.equal(calls,2);assert.equal(r.complete,false);assert.equal(r.failedAt,2);assert.equal(r.assets.length,1);assert.equal(r.assets[0].ratio,'1:1');
 assert.ok(media.list(scope).some(a=>a.id===r.assets[0].id));
 const sample='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12NgYPgPAAEDAQDZqt2zAAAAAElFTkSuQmCC';const u=await media.upload({...scope,title:'Upload fixture',base64:sample,rightToUse:true},async x=>{assert.equal(x.base64,sample);return{url:'https://example.net/upload.jpg'};});assert.equal(u.origin,'upload');
 p.saveAi({provider:'openai',key:'image-fixture',model:'mock'});
 await p.generateImage({...scope,prompt:'Test',size:'1024x1536'},async(url,opts)=>{assert.equal(JSON.parse(opts.body).size,'1024x1536');return{ok:true,json:async()=>({data:[{b64_json:'fixture'}]})};},async x=>{assert.equal(x.base64,'fixture');return{url:'https://example.net/generated2.jpg'};});
});
test('RC15 media tools are available through the authenticated MCP SDK',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'media-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);assert.ok((await client.listTools()).tools.some(t=>t.name==='generate_media_assets'));const scope={accountId:'beta',blogId:'2'};
 const a=await tool('register_media_asset',{...scope,title:'Muse fixture',url:'https://example.net/muse.jpg',rightToUse:true});
 assert.ok((await tool('list_media_assets',scope)).some(x=>x.id===a.id));
 assert.match((await tool('compose_media_markdown',{...scope,id:a.id})).markdown,/muse\.jpg/);
 }finally{await client.close();}
});
test('RC16 CSV/TXT parsing, preset and exact local duplicate checking are scoped to a blog',async()=>{
 const b=require('../lib/dashboard/bulk'),e=require('../lib/dashboard/editorial'),scope={accountId:'alpha',blogId:'1'};
 const preset=e.save({...scope,name:'RC16 fixture',language:'English',tone:'friendly',words:950,advanced:{exactKeywordTitle:true}});
 s.saveArticle({...scope,title:'Local Existing RC16',body:'Fixture'});
 const input={...scope,presetId:preset.id,format:'csv',content:'\uFEFFtopic,keyword\r\n"Camera, guide","Lens ""choice"""\r\nNew item,Local Existing RC16\r\n camera,Other\r\nCAMERA,Another\r\n'};
 const r=await req('/dashboard/api/studio/content-bulk/preview',input);assert.equal(r.status,200);const p=await r.json();assert.equal(p.accepted.length,2);assert.equal(p.skipped.length,2);
 assert.equal(p.accepted[0].keyword,'Lens "choice"');assert.equal(p.settings.words,950);assert.equal(p.accepted[0].expectedTitle,'Lens "choice"');
 assert.throws(()=>b.preview({...scope,format:'csv',content:'topic,keyword\n"unclosed,x'}),/kutip/);
 assert.throws(()=>b.preview({...scope,format:'csv',content:'topic,keyword\nA,B,C'}),/kolom/);
 assert.throws(()=>b.preview({...scope,rows:Array.from({length:101},(_,i)=>({topic:'T'+i}))}),/100/);
 assert.throws(()=>b.preview({accountId:'beta',blogId:'2',presetId:preset.id,rows:[{topic:'T'}]}),/Template/);
 assert.equal(b.preview({accountId:'beta',blogId:'2',rows:[{topic:'Local Existing RC16'}]}).accepted.length,1);
 assert.equal((await fetch(base+'/dashboard/api/studio/content-bulk?accountId=alpha&blogId=1')).status,401);
 assert.equal((await req('/dashboard/assets/bulk.js')).status,200);
});
test('RC16 creates a grouped Muse batch, skips repeat imports, tracks completion and queues only with active schedule',async()=>{
 const scope={accountId:'beta',blogId:'2'},b=require('../lib/dashboard/bulk'),m=require('../lib/dashboard/muse');
 const input={...scope,provider:'muse',rows:Array.from({length:12},(_,i)=>({topic:'RC16 Muse topic '+i,keyword:'RC16 keyword '+i})),words:900};
 const response=await req('/dashboard/api/studio/content-bulk/start',input);assert.equal(response.status,200);const r=await response.json();assert.equal(r.count,12);
 const repeat=await req('/dashboard/api/studio/content-bulk/start',input);assert.equal((await repeat.json()).created,false);
 let g=b.list(scope).find(g=>g.id===r.id);assert.equal(g.items.length,12);assert.deepEqual(b.list({accountId:'alpha',blogId:'1'}).filter(g=>g.id===r.id),[]);
 const item=g.items.find(i=>i.topic==='RC16 Muse topic 0'),claim=m.claim(item.taskId);assert.equal(claim.keyword,'RC16 keyword 0');assert.equal(claim.words,900);assert.match(claim.editorialPrompt,/RC16 keyword 0/);
 const a=m.complete({id:claim.id,leaseToken:claim.leaseToken,title:claim.topic,body:'Original local draft'});assert.equal(a.status,'draft');
 assert.equal(m.complete({id:claim.id,leaseToken:claim.leaseToken,title:claim.topic,body:'Original local draft'}).id,a.id);
 assert.throws(()=>b.queue({...scope,id:r.id,confirm:false}));
 assert.throws(()=>b.queue({...scope,id:r.id,confirm:true}),/jadwal posting/i);
 const schedule=s.createJob({...scope,cron:'0 8,20 * * *',timezone:'Asia/Jakarta',label:'RC16 queue'});
 try{const q=b.queue({...scope,id:r.id,confirm:true});assert.deepEqual(q.results,[{id:a.id,status:'queued'}]);assert.equal(s.getArticle(a.id).status,'queued');assert.deepEqual(b.queue({...scope,id:r.id,confirm:true}).results,q.results);}
 finally{s.changeJob(schedule.id,false);}
});
test('RC16 direct provider uses per-row keyword and snapshot, no automatic queue or duplicate paid retry',async()=>{
 const scope={accountId:'alpha',blogId:'1'},b=require('../lib/dashboard/bulk'),a=require('../lib/dashboard/automation'),e=require('../lib/dashboard/editorial');
 const preset=e.save({...scope,name:'Bulk direct',language:'English',tone:'formal',words:1000,advanced:{exactKeywordTitle:true}});
 const input={...scope,provider:'gemini',presetId:preset.id,rows:[{topic:'RC16 direct one',keyword:'RC16 direct keyword one'},{topic:'RC16 direct two',keyword:'RC16 direct keyword two'}]};
 assert.throws(()=>b.start(input,false),/Konfirmasi/);
 const r=b.start({...input,confirm:true},false);assert.equal(r.count,2);const group=b.list(scope).find(g=>g.id===r.id);e.remove({...scope,id:preset.id});
 const calls=[];await a.runBatch(group.workerId,{generate:async config=>{calls.push(config);return{title:config.keyword,body:'Generated fixture '+config.topic};}});
 assert.deepEqual(calls.map(x=>x.keyword),input.rows.map(x=>x.keyword));assert.ok(calls.every(x=>x.words===1000&&x.advanced.exactKeywordTitle));
 const finished=b.list(scope).find(g=>g.id===r.id);assert.equal(finished.status,'finished');assert.ok(finished.items.every(i=>i.status==='done'&&i.articleStatus==='draft'));
 assert.equal(b.preview({...scope,rows:input.rows}).accepted.length,0);
});
test('RC16 authenticated MCP bulk preview and create, with safe exact-title completion check',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'bulk-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'alpha',blogId:'1'},payload={...scope,rows:[{topic:'RC16 SDK topic',keyword:'RC16 SDK keyword'}]};
 assert.ok((await client.listTools()).tools.some(t=>t.name==='queue_bulk_content'));
 assert.equal((await tool('preview_bulk_content',payload)).accepted.length,1);
 const batch=await tool('start_bulk_content',{...payload,provider:'muse'}),groups=await tool('list_bulk_content',scope),g=groups.find(g=>g.id===batch.id);assert.ok(g);
 const claim=await tool('claim_writing_task',{id:g.items[0].taskId});const refused=await client.callTool({name:'complete_writing_task',arguments:{id:claim.id,leaseToken:claim.leaseToken,title:'Local Existing RC16',body:'Duplicate'}});assert.equal(refused.isError,true);
 const article=await tool('complete_writing_task',{id:claim.id,leaseToken:claim.leaseToken,title:'RC16 SDK unique title',body:'Draft'});assert.equal(article.status,'draft');
 assert.equal((await tool('preview_bulk_content',payload)).skipped.length,1);
 }finally{await client.close();}
});
test('RC17 planner ideas are local, dates clamp monthly, clusters reject duplicates and cross-blog access',async()=>{
 const scope={accountId:'alpha',blogId:'1'},pl=require('../lib/dashboard/planner');
 const ideas=await (await req('/dashboard/api/studio/planner/ideas',{...scope,seed:'RC17 Camera',language:'en'})).json();
 assert.equal(ideas.source,'local-template');assert.equal(ideas.verifiedSearchData,false);assert.equal(ideas.ideas[0].role,'pillar');
 const input={...scope,name:'Camera cluster',niche:'Camera',startDate:'2027-01-31',cadence:'monthly',perSlot:1,items:[
  {role:'pillar',topic:'RC17 camera guide',keyword:'camera guide',intent:'informational'},
  {role:'support',topic:'RC17 lenses',keyword:'lens comparison',intent:'commercial'},
  {role:'support',topic:'RC17 maintenance',keyword:'lens care',intent:'informational'}
 ]};
 assert.throws(()=>pl.save({...input,startDate:'2027-02-30'}),/Tanggal/);
 assert.throws(()=>pl.save({...input,items:[input.items[0],{...input.items[1],keyword:'CAMERA GUIDE'}]}),/duplikat/);
 const response=await req('/dashboard/api/studio/planner/save',input);assert.equal(response.status,200);const plan=await response.json();assert.deepEqual(plan.items.map(i=>i.plannedDate),['2027-01-31','2027-02-28','2027-03-31']);
 assert.equal(plan.items[1].linkSuggestions[0].available,false);assert.equal(plan.items[1].linkSuggestions[0].url,null);assert.equal(pl.list(scope).find(x=>x.id===plan.id).summary.planned,3);
 assert.throws(()=>pl.get({accountId:'beta',blogId:'2',id:plan.id}),/tidak ditemukan/);
 const update=pl.save({...input,id:plan.id,cadence:'weekly',perSlot:2});assert.deepEqual(update.items.map(i=>i.plannedDate),['2027-01-31','2027-01-31','2027-02-07']);
 assert.deepEqual(update.items.map(i=>i.id),plan.items.map(i=>i.id));
 assert.equal((await fetch(base+'/dashboard/api/studio/planner?accountId=alpha&blogId=1')).status,401);assert.equal((await req('/dashboard/assets/planner.js')).status,200);
});
test('RC17 planner dispatch is scoped and duplicate-safe, snapshots context and only suggests published links',async()=>{
 const scope={accountId:'beta',blogId:'2'},pl=require('../lib/dashboard/planner'),m=require('../lib/dashboard/muse'),e=require('../lib/dashboard/editorial');
 const pillar=s.saveArticle({...scope,title:'RC17 pillar existing',body:'Original article'});
 await s.publishArticle(pillar.id,'published',()=>({posts:{insert:async()=>({data:{id:'rc17-pillar',url:'https://example.org/rc17-pillar'}}),publish:async()=>({data:{id:'rc17-pillar',url:'https://example.org/rc17-pillar'}})}}));
 const input={...scope,name:'RC17 linked plan',niche:'Test niche',notes:'Write useful guides',startDate:'2027-02-01',items:[{role:'pillar',topic:pillar.title,keyword:'RC17 pillar keyword',intent:'informational',articleId:pillar.id},{role:'support',topic:'RC17 support one',keyword:'RC17 support key',intent:'commercial'},{role:'support',topic:'RC17 support two',keyword:'RC17 support second key',intent:'informational'}]};
 const plan=pl.save(input),preset=e.save({...scope,name:'RC17 planner preset',words:1200,language:'English',tone:'friendly'});
 assert.throws(()=>pl.save({...input,items:[{...input.items[0],articleId:s.listArticles().find(a=>a.accountId==='alpha').id},input.items[1]]}),/Artikel tidak ditemukan/);
 assert.equal(plan.items[0].status,'published');assert.equal(plan.items[1].linkSuggestions[0].url,'https://example.org/rc17-pillar');
 const r=await req('/dashboard/api/studio/planner/dispatch',{...scope,id:plan.id,itemIds:[plan.items[1].id],presetId:preset.id});assert.equal(r.status,200);const result=await r.json();assert.equal(result.created,1);
 assert.equal(pl.dispatch({...scope,id:plan.id,itemIds:[plan.items[1].id]}).created,0);
 const claim=m.claim(result.tasks[0].id);assert.equal(claim.words,1200);assert.equal(claim.planning.role,'support');assert.equal(claim.planning.intent,'commercial');assert.match(claim.editorialPrompt,/rc17-pillar/);assert.equal(claim.planning.plannedDate,'2027-02-02');
 const updated=pl.save({...input,id:plan.id,startDate:'2027-03-01'});assert.equal(updated.items[1].plannedDate,'2027-03-02');assert.equal(claim.planning.plannedDate,'2027-02-02');
 assert.throws(()=>pl.save({...input,id:plan.id,items:[input.items[0],input.items[2]]}),/ditugaskan/);
 const draft=m.complete({id:claim.id,leaseToken:claim.leaseToken,title:'RC17 support unique title',body:'Draft'});
 const done=pl.get({...scope,id:plan.id});assert.equal(done.items[1].articleId,draft.id);assert.equal(done.items[1].status,'draft');assert.equal(done.items[0].linkSuggestions.find(i=>i.itemId===plan.items[1].id).url,null);
 const removed=pl.remove({...scope,id:plan.id});assert.equal(removed.tasksPreserved,true);assert.ok(s.getArticle(draft.id));assert.ok(m.list().some(t=>t.id===claim.id));
});
test('RC17 planning MCP can build and dispatch a cluster without dashboard approval or publication',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'planner-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'alpha',blogId:'1'};
 assert.ok((await client.listTools()).tools.some(t=>t.name==='dispatch_content_plan'));
 const p=await tool('save_content_plan',{...scope,name:'RC17 MCP cluster',niche:'MCP',startDate:'2027-01-10',items:[{topic:'RC17 MCP pillar',role:'pillar'},{topic:'RC17 MCP support',role:'support',intent:'navigational'}]});
 const r=await tool('dispatch_content_plan',{...scope,id:p.id});assert.equal(r.created,2);
 const again=await tool('dispatch_content_plan',{...scope,id:p.id});assert.equal(again.created,0);
 const claim=await tool('claim_writing_task',{id:r.tasks[0].id});assert.equal(claim.planning.planId,p.id);assert.equal(claim.planning.related[0].url,null);
 const a=await tool('complete_writing_task',{id:claim.id,leaseToken:claim.leaseToken,title:'RC17 MCP pillar',body:'Local draft'});assert.equal(a.status,'draft');
 const detail=await tool('get_content_plan',{...scope,id:p.id});assert.equal(detail.summary.drafts,1);assert.equal(detail.summary.published,0);
 }finally{await client.close();}
});
test('RC18 campaign creates scoped Muse writing task from brief, links article and inserts only selected assets',async()=>{
 const c=require('../lib/dashboard/campaign'),m=require('../lib/dashboard/muse'),media=require('../lib/dashboard/media'),e=require('../lib/dashboard/editorial'),scope={accountId:'alpha',blogId:'1'};
 const preset=e.save({...scope,name:'RC18 preset',language:'English',words:1100,advanced:{articleType:'guide'}});
 const asset=media.register({...scope,title:'RC18 cover',url:'https://example.net/rc18.jpg',rightToUse:true,alt:'Cover'});
 const id=(await (await req('/dashboard/api/studio/campaigns/save',{...scope,name:'RC18 writing',topic:'RC18 campaign topic',keyword:'Campaign keyword',brief:'A focused campaign brief',presetId:preset.id,platforms:['threads','instagram'],assetIds:[asset.id]})).json()).id;assert.ok(id);
 assert.equal((await req('/dashboard/api/studio/campaigns/detail?accountId=beta&blogId=2&id='+id)).status,404);
 assert.equal((await fetch(base+'/dashboard/api/studio/campaigns?accountId=alpha&blogId=1')).status,401);
 assert.equal((await req('/dashboard/assets/campaign.js')).status,200);
 const r=await req('/dashboard/api/studio/campaigns/start',{...scope,id,provider:'muse'});assert.equal(r.status,200);const result=await r.json();assert.equal(result.created,true);
 assert.throws(()=>c.start({...scope,id,provider:'muse'}),/sudah/);
 const d=c.get({...scope,id});const task=m.claim(d.writing.id);assert.equal(task.words,1100);assert.equal(task.campaignId,id);assert.match(task.editorialPrompt,/A focused campaign brief/);
 const a=m.complete({id:task.id,leaseToken:task.leaseToken,title:'RC18 written article',body:'Local article'});assert.equal(a.campaignId,id);assert.equal(c.get({...scope,id}).article.id,a.id);
 assert.throws(()=>c.attach({...scope,id,assetId:'unknown'}),/aset/i);
 assert.equal(c.attach({...scope,id,assetId:asset.id,placement:'cover'}).duplicate,false);assert.equal(c.attach({...scope,id,assetId:asset.id}).duplicate,true);assert.match(s.getArticle(a.id).body,/rc18\.jpg/);
 assert.equal(s.getArticle(a.id).status,'draft');assert.throws(()=>c.variantsGenerate({...scope,id}),/tayang/);
 await assert.rejects(()=>c.publish({...scope,id,mode:'published',confirm:false}));
 const out=await c.publish({...scope,id,mode:'published',confirm:true},(id,mode)=>s.publishArticle(id,mode,()=>({posts:{insert:async()=>({data:{id:'rc18-live',url:'https://example.org/rc18'}})}})));
 assert.equal(out.status,'published');const captions=c.variantsGenerate({...scope,id,assetId:asset.id});assert.equal(captions.variants.length,2);assert.ok(captions.variants.every(x=>x.caption.includes(out.remoteUrl)));assert.equal(captions.variants.find(x=>x.platform==='instagram').imageUrl,asset.url);
});
test('RC18 direct writing stays linked after worker history pruning; no paid API requests in tests',async()=>{
 const c=require('../lib/dashboard/campaign'),a=require('../lib/dashboard/automation'),scope={accountId:'beta',blogId:'2'};
 const plan=c.save({...scope,name:'RC18 direct',topic:'RC18 direct article topic',platforms:['x']});assert.throws(()=>c.start({...scope,id:plan.id,provider:'gemini'},false),/Konfirmasi/);
 const r=c.start({...scope,id:plan.id,provider:'gemini',confirm:true},false);assert.equal(r.created,true);
 const item=c.get({...scope,id:plan.id});await a.runBatch(item.writing.id,{generate:async x=>({title:x.topic,body:'Mock generated draft'})});
 const done=c.get({...scope,id:plan.id});assert.equal(done.article.status,'draft');assert.equal(s.getArticle(done.article.id).campaignId,plan.id);
 const batches=s.read('batches',[]);try{s.write('batches',batches.filter(b=>b.id!==item.writing.id));const d=c.get({...scope,id:plan.id});assert.equal(d.article.id,done.article.id);assert.equal(d.writing.status,'history-unavailable');assert.throws(()=>c.start({...scope,id:plan.id,provider:'gemini',confirm:true},false),/sudah/);}
 finally{s.write('batches',batches);}
});
test('RC18 caption drafts independent and manual distribution tracked as manual, duplicate and wrong-platform protection',async()=>{
 const c=require('../lib/dashboard/campaign'),scope={accountId:'alpha',blogId:'1'},a=s.listArticles().find(a=>a.remoteUrl==='https://example.org/rc18');
 const p1=c.save({...scope,name:'RC18 promote 1',topic:'RC18 promotion',articleId:a.id,platforms:['facebook-personal','threads','youtube-community']});
 const p2=c.save({...scope,name:'RC18 promote 2',topic:'RC18 promotion second',articleId:a.id,platforms:['threads']});
 c.variantsGenerate({...scope,id:p1.id});c.variantsGenerate({...scope,id:p2.id});const before=c.get({...scope,id:p2.id}).socialDraft;
 const draft=c.get({...scope,id:p1.id}).socialDraft;c.variantsSave({...scope,id:p1.id,variants:draft.variants.map(x=>({...x,caption:x.platform==='threads'?'Custom caption '+a.remoteUrl:x.caption}))});
 assert.deepEqual(c.get({...scope,id:p2.id}).socialDraft,before);assert.equal(c.get({...scope,id:p1.id}).socialDraft.variants.length,3);
 const payload={...scope,id:p1.id,platform:'facebook-personal',route:'manual',profileLabel:'RC18 personal',scheduledAt:new Date(Date.now()+3600000).toISOString()};
 await assert.rejects(()=>c.schedule({...payload,platform:'threads'}),/Platform tujuan/);
 const r=await c.schedule(payload);assert.equal(r.status,'approved');const d=c.get({...scope,id:p1.id});assert.equal(d.deliveries.length,1);assert.equal(d.deliveries[0].status,'scheduled');assert.equal(d.deliveries[0].route,'manual');assert.equal(c.get({...scope,id:p2.id}).deliveries.length,0);
 await assert.rejects(()=>c.schedule(payload),/serupa/);
 assert.equal(c.remove({...scope,id:p1.id}).workPreserved,true);assert.ok(s.getArticle(a.id));assert.ok(require('../lib/dashboard/facebook-personal').list().some(t=>t.id===r.resultId));
});
test('RC18 MCP campaign workflow creates scoped task without dashboard approval and reads campaign progress',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'campaign-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'beta',blogId:'2'};
 assert.ok((await client.listTools()).tools.some(t=>t.name==='schedule_campaign_distribution'));
 const p=await tool('save_campaign',{...scope,name:'RC18 MCP campaign',topic:'RC18 MCP topic',platforms:['threads']});
 const r=await tool('start_campaign_writing',{...scope,id:p.id,provider:'muse'});assert.equal(r.created,true);
 const c=await tool('get_campaign',{...scope,id:p.id}),claim=await tool('claim_writing_task',{id:c.writing.id});
 assert.equal(claim.campaignId,p.id);
 await tool('complete_writing_task',{id:claim.id,leaseToken:claim.leaseToken,title:'RC18 MCP topic',body:'Draft by Muse'});
 const done=await tool('get_campaign',{...scope,id:p.id});assert.equal(done.article.status,'draft');assert.deepEqual(done.deliveries,[]);
 }finally{await client.close();}
});
test('RC19 structured pages stay blog-scoped; HTML escaping, affiliate disclosure and isolated preview',async()=>{
 const sp=require('../lib/dashboard/super-page'),media=require('../lib/dashboard/media'),scope={accountId:'alpha',blogId:'1'};
 const asset=media.register({...scope,title:'RC19 product',url:'https://example.net/rc19.jpg',rightToUse:true,alt:'Product <photo>'});
 const foreign=media.register({accountId:'beta',blogId:'2',title:'RC19 foreign',url:'https://example.net/rc19-foreign.jpg',rightToUse:true});
 const input={...scope,title:'RC19 showcase',headline:'<script>alert(1)</script>',layout:'affiliate',theme:'dark',heroAssetId:asset.id,blocks:[{type:'product',heading:'Product',label:'Visit',url:'https://example.org/?x=1&y=2',assetId:asset.id,price:'Rp99.000'},{type:'faq',heading:'Question',text:'<img onerror=alert(1)>'}]};
 const r=await req('/dashboard/api/studio/super-pages/save',input);assert.equal(r.status,200);const p=await r.json();assert.equal(p.status,'draft');
 const html=sp.preview({...scope,id:p.id}).html;assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script|<img onerror/);assert.match(html,/sponsored nofollow noopener noreferrer/);assert.match(html,/Pengungkapan afiliasi/);assert.match(html,/x=1&amp;y=2/);assert.match(html,/Product &lt;photo&gt;/);
 assert.throws(()=>sp.save({...input,title:'Unsafe link',blocks:[{type:'link',label:'Unsafe',url:'javascript:alert(1)'}]}),/HTTPS/);
 assert.throws(()=>sp.save({...input,title:'Foreign asset',heroAssetId:foreign.id}),/Aset tidak ditemukan/);
 assert.throws(()=>sp.get({accountId:'beta',blogId:'2',id:p.id}),/tidak ditemukan/);
 assert.throws(()=>sp.save({...input,id:p.id,blocks:[{...input.blocks[0],id:p.blocks[0].id},{...input.blocks[0],id:p.blocks[0].id}]}),/duplikat/);
 const path='/dashboard/api/studio/super-pages/preview?'+new URLSearchParams({...scope,id:p.id});
 assert.equal((await fetch(base+path)).status,401);const preview=await req(path);assert.equal(preview.status,200);assert.match(preview.headers.get('content-security-policy'),/img-src 'none'/);assert.equal(preview.headers.get('x-frame-options'),'SAMEORIGIN');const body=await preview.text();assert.doesNotMatch(body,/<a href|<img src/);
 const enabled=await req(path+'&showImages=1');assert.match(enabled.headers.get('content-security-policy'),/img-src https:/);assert.match(await enabled.text(),/<img src=/);
 assert.equal((await req('/dashboard/assets/super-page.js')).status,200);
 const saved=sp.save({...input,id:p.id,blocks:input.blocks.map((b,i)=>({...b,id:p.blocks[i].id}))});assert.deepEqual(saved.blocks.map(b=>b.id),p.blocks.map(b=>b.id));
});
test('RC19 Pages publication explicitly inserts once and updates known remote ID, not Posts',async()=>{
 const sp=require('../lib/dashboard/super-page'),scope={accountId:'alpha',blogId:'1'};
 const p=sp.save({...scope,title:'RC19 publish',blocks:[{type:'text',text:'Landing body'}]});
 let inserts=0,patches=0;
 const data={id:'page-1',blog:{id:'1'},title:p.title,status:'LIVE',url:'https://example.org/p/rc19.html'};
 const fake=()=>({pages:{insert:async(args,opts)=>{inserts++;assert.equal(args.blogId,'1');assert.equal(args.isDraft,false);assert.equal(opts.retry,false);assert.equal(sp.get({...scope,id:p.id}).status,'uncertain');return{data};},patch:async(args,opts)=>{patches++;assert.equal(args.pageId,'page-1');assert.equal(opts.retry,false);return{data};},get:async()=>({data:{...data,content:sp.render(sp.get({...scope,id:p.id}))}})}});
 const args={...scope,id:p.id,confirm:true};await assert.rejects(()=>sp.publish({...args,confirm:false},fake));assert.equal(inserts,0);
 const published=await sp.publish(args,fake);assert.equal(published.status,'published');assert.equal(published.remoteId,'page-1');assert.equal((await sp.publish(args,fake)).remoteId,'page-1');assert.equal(inserts,1);assert.equal(patches,1);
 assert.equal((await sp.sync(args,fake)).status,'published');assert.equal(sp.remove(args).remotePreserved,true);
});
test('RC19 ambiguous page writes block retry and require verified recovery',async()=>{
 const sp=require('../lib/dashboard/super-page'),scope={accountId:'beta',blogId:'2'};
 const p=sp.save({...scope,title:'RC19 recovery',blocks:[]}),args={...scope,id:p.id,confirm:true};
 const fake=()=>({pages:{insert:async()=>{throw Error('connection lost');}}});
 await assert.rejects(()=>sp.publish(args,fake),/belum pasti/);assert.equal(sp.get(args).status,'uncertain');await assert.rejects(()=>sp.publish(args,fake),/sebelumnya/);assert.throws(()=>sp.remove(args));
 const data={id:'page-unknown',blog:{id:'2'},title:p.title,content:sp.render(p),status:'LIVE',url:'https://example.org/p/rc19-recovered'};
 const get=d=>()=>({pages:{get:async()=>({data:d})}});await assert.rejects(()=>sp.sync({...args,pageId:data.id},get({...data,blog:{id:'1'}})),/tidak cocok/);await assert.rejects(()=>sp.sync({...args,pageId:data.id},get({...data,title:'Other'})),/Judul/);
 const recovered=await sp.sync({...args,pageId:data.id},get(data));assert.equal(recovered.remoteId,data.id);assert.equal(recovered.status,'published');
 const q=sp.save({...scope,title:'RC19 status omitted',blocks:[]});const out=await sp.publish({...scope,id:q.id,confirm:true},()=>({pages:{insert:async()=>({data:{id:'page-submitted'}})}}));assert.equal(out.status,'submitted');assert.equal(out.remoteId,'page-submitted');
});
test('RC19 MCP structured page tools are available and can create local draft without dashboard approval',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'page-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'alpha',blogId:'1'};assert.ok((await client.listTools()).tools.some(t=>t.name==='save_super_page'));
 const p=await tool('save_super_page',{...scope,title:'RC19 MCP link page',layout:'links',blocks:[{type:'link',label:'Read',url:'https://example.org/read'}]});assert.equal(p.status,'draft');
 assert.match((await tool('preview_super_page',{...scope,id:p.id})).html,/https:\/\/example.org\/read/);assert.ok((await tool('list_super_pages',scope)).some(x=>x.id===p.id));
 const refused=await client.callTool({name:'publish_super_page',arguments:{...scope,id:p.id,confirm:false}});assert.equal(refused.isError,true);
 }finally{await client.close();}
});
test('RC20 separate profiles, defaults and explicit/preset precedence; only authenticated writes',async()=>{
 const b=require('../lib/dashboard/brand'),e=require('../lib/dashboard/editorial'),scope={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 assert.equal((await fetch(base+'/dashboard/api/studio/brand?accountId=alpha&blogId=1')).status,401);
 const payload={...scope,name:'RC20 brand',niche:'Technology',persona:'Friendly technical editor',language:'English',tone:'friendly',words:1250,brandVoice:'Plain language',audience:'Small businesses',labels:['Tech','Guide'],imageStyle:'illustration',imageSize:'1024x1024',imageNotes:'No logos'};
 const r=await req('/dashboard/api/studio/brand',payload);assert.equal(r.status,200);
 assert.equal((await (await req('/dashboard/api/studio/brand?accountId=beta&blogId=2')).json()).profile,null);
 b.save({...other,name:'RC20 other',language:'Indonesia',tone:'formal',words:600,brandVoice:'Different voice'});
 const brief=e.prepare({...scope,topic:'RC20 topic'});assert.equal(brief.words,1250);assert.equal(brief.language,'English');assert.match(brief.prompt,/Friendly technical editor/);assert.match(brief.prompt,/Plain language/);assert.doesNotMatch(brief.prompt,/Different voice/);
 const preset=e.save({...scope,name:'RC20 preset',words:900,language:'Japanese',tone:'direct',advanced:{brandVoice:'Preset voice'}});
 const overridden=e.prepare({...scope,topic:'RC20 topic',presetId:preset.id,language:'Indonesia',advanced:{brandVoice:'Explicit voice'}});
 assert.equal(overridden.language,'Indonesia');assert.equal(overridden.words,900);assert.match(overridden.prompt,/Explicit voice/);assert.doesNotMatch(overridden.prompt,/Plain language/);assert.match(overridden.prompt,/Small businesses/);
 assert.throws(()=>e.prepare({...other,topic:'RC20 topic',brandSnapshot:brief.brandSnapshot}),/Snapshot/);
 assert.equal((await req('/dashboard/assets/brand.js')).status,200);
});
test('RC20 Muse and background/campaign snapshots survive changes while new work uses current profile',async()=>{
 const b=require('../lib/dashboard/brand'),m=require('../lib/dashboard/muse'),a=require('../lib/dashboard/automation'),c=require('../lib/dashboard/campaign'),e=require('../lib/dashboard/editorial'),scope={accountId:'alpha',blogId:'1'};
 const original=b.get(scope);
 const [t]=m.create({...scope,topics:['RC20 snapshot task']});const campaign=c.save({...scope,name:'RC20 campaign snapshot',topic:'RC20 campaign topic',platforms:['threads']});
 const job=a.createBatch({...scope,provider:'gemini',confirm:true,topics:['RC20 batch topic']},false);
 b.save({...original,name:'RC20 changed',brandVoice:'Changed',language:'French',labels:['New label']});
 const claim=m.claim(t.id);assert.equal(claim.language,'English');assert.equal(claim.brandSnapshot.name,'RC20 brand');assert.match(claim.editorialPrompt,/Plain language/);
 const draft=m.complete({id:t.id,leaseToken:claim.leaseToken,title:'RC20 snapshot draft',body:'Original document'});assert.deepEqual(draft.labels,['Tech','Guide']);
 await a.runBatch(job.id,{generate:async conf=>{assert.equal(conf.brandSnapshot.name,'RC20 brand');assert.equal(e.prepare(conf).language,'English');return {title:'RC20 mock generated',body:'Body'};}});
 assert.deepEqual(s.listArticles().find(x=>x.title==='RC20 mock generated').labels,['Tech','Guide']);
 const started=c.start({...scope,id:campaign.id,provider:'muse'}),item=m.list().find(t=>t.bulkId===started.id);assert.equal(item.brandSnapshot.name,'RC20 brand');assert.equal(item.language,'English');
 const [fresh]=m.create({...scope,topics:['RC20 latest profile']});assert.equal(fresh.language,'French');assert.equal(fresh.brandSnapshot.name,'RC20 changed');const claimed=m.claim(fresh.id);
 assert.deepEqual(m.complete({id:fresh.id,leaseToken:claimed.leaseToken,title:'RC20 explicit empty labels',body:'Body',labels:[]}).labels,[]);
});
test('RC20 media preferences inherit only on requested generation; override and delete do not generate images',async()=>{
 const b=require('../lib/dashboard/brand'),media=require('../lib/dashboard/media'),scope={accountId:'alpha',blogId:'1'};
 const current=b.get(scope);let calls=0;const fake=async args=>{calls++;assert.equal(args.size,calls===1?'1024x1024':'1536x1024');assert.match(args.prompt,/No logos/);return{url:'https://example.net/rc20-'+calls+'.jpg'};};
 const r=await media.generate({...scope,title:'RC20 media default',prompt:'Original illustration',confirm:true},fake);assert.equal(r.assets[0].style,'illustration');assert.equal(r.assets[0].requestedSize,'1024x1024');
 const over=await media.generate({...scope,title:'RC20 media override',prompt:'Original photograph',style:'photorealistic',size:'1536x1024',confirm:true},fake);assert.equal(over.assets[0].style,'photorealistic');
 await assert.rejects(()=>media.generate({...scope,title:'RC20 no consent',prompt:'Image'},fake));assert.equal(calls,2);b.remove(scope);assert.equal(b.get(scope),null);assert.equal(calls,2);assert.ok(current.name);
});
test('RC20 MCP blog profiles can be managed independently; omitted profile labels apply to direct drafts',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'profile-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 try{await client.connect(transport);const scope={accountId:'beta',blogId:'2'};
 await tool('save_blog_profile',{...scope,name:'RC20 MCP brand',language:'English',labels:['MCP'],brandVoice:'Helpful'});
 assert.equal((await tool('get_blog_profile',scope)).profile.name,'RC20 MCP brand');
 const brief=await tool('prepare_editorial_brief',{...scope,topic:'RC20 MCP profile topic'});assert.match(brief.prompt,/Helpful/);
 const d=await tool('create_draft',{...scope,title:'RC20 direct MCP draft',body:'Body'});assert.deepEqual(d.labels,['MCP']);assert.equal(d.status,'draft');
 await tool('delete_blog_profile',scope);assert.equal((await tool('get_blog_profile',scope)).profile,null);
 }finally{await client.close();}
});
test('RC21 catalog matches advertised schemas; invalid nested arguments are rejected without executing',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'audit-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key}}});
 const scope={accountId:'alpha',blogId:'1'};
 try{await client.connect(transport);const tools=(await client.listTools()).tools,cap=await client.callTool({name:'get_mcp_capabilities',arguments:{}}),catalog=JSON.parse(cap.content[0].text);
 assert.equal(catalog.toolCount,351);assert.equal(catalog.toolCount,tools.length);assert.equal(new Set(tools.map(x=>x.name)).size,tools.length);
 assert.equal((await fetch(base+'/dashboard/api/studio/mcp-capabilities')).status,401);const dashboard=await(await req('/dashboard/api/studio/mcp-capabilities')).json();assert.deepEqual(dashboard,catalog);
 const count=s.listArticles().length;const bad=[['create_draft',{...scope,title:'invalid',body:'Body',labels:'string'}],['create_draft',{...scope,title:'invalid',body:'Body',unexpected:true}],['save_super_page',{...scope,title:'RC21 invalid page',blocks:[{type:'link',label:'Go',url:'https://example.org',affiliate:'false'}]}],['save_content_plan',{...scope,name:'bad',niche:'Tech',startDate:'2027-01-01',items:[{topic:'bad',role:'bad'}]}],['upload_media_asset',{...scope,title:'bad upload',base64:'ZmFrZQ==',rightToUse:'true'}],['list_writing_tasks',{accountId:'alpha'}]];
 for(const [name,args] of bad){const r=await client.callTool({name,arguments:args});assert.equal(r.isError,true,name);assert.doesNotMatch(JSON.stringify(r),/refresh_token|fixture-key/);}
 assert.equal(s.listArticles().length,count);assert.doesNotMatch(JSON.stringify(catalog),/fixture-key|test-admin|refresh_token/);
 const malformed=await fetch(base+'/mcp',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':key},body:'{"private":"unique-secret-rc21",broken'});assert.equal(malformed.status,400);assert.doesNotMatch(await malformed.text(),/unique-secret-rc21/);
 }finally{await client.close();}
});
test('RC21 scoped MCP article edits, queue and schedule controls work without dashboard approval',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'operations-fixture',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{'X-API-Key':key}}});
 const scope={accountId:'alpha',blogId:'1'},foreign={accountId:'beta',blogId:'2'};
 const tool=async(name,args)=>{const out=await client.callTool({name,arguments:args});assert.notEqual(out.isError,true,out.content[0]?.text);return JSON.parse(out.content[0].text);};
 const refused=async(name,args)=>assert.equal((await client.callTool({name,arguments:args})).isError,true);
 try{await client.connect(transport);
 const a=await tool('create_draft',{...scope,title:'RC21 MCP operations',body:'Original',labels:['Preserved']});
 await refused('get_article',{...foreign,id:a.id});
 await refused('update_article',{...scope,id:a.id,body:'Wrong',expectedUpdatedAt:'stale'});
 const r=await tool('update_article',{...scope,id:a.id,body:'Revised',expectedUpdatedAt:a.updatedAt});assert.equal(r.body,'Revised');assert.deepEqual(r.labels,['Preserved']);
 assert.equal((await tool('get_article',{...scope,id:a.id})).id,a.id);
 await tool('queue_draft',{id:a.id,confirm:true});assert.equal((await tool('unqueue_article',{...scope,id:a.id})).status,'draft');
 const job=await tool('create_publish_schedule',{...scope,cron:'13 4 * * *',timezone:'Asia/Jakarta',enabled:false,label:'RC21 fixture'});assert.equal(job.enabled,false);
 await refused('create_publish_schedule',{...scope,cron:job.cron,timezone:job.timezone,enabled:false});
 await refused('set_publish_schedule_enabled',{...foreign,id:job.id,enabled:true});
 assert.equal((await tool('set_publish_schedule_enabled',{...scope,id:job.id,enabled:false})).enabled,false);
 const generation=await tool('create_generation_schedule',{...scope,provider:'gemini',topics:['RC21 scheduled generation'],cron:'14 4 * * *',timezone:'Asia/Jakarta',enabled:false,confirm:true});assert.equal(generation.enabled,false);assert.equal((await tool('set_generation_schedule_enabled',{...scope,id:generation.id,enabled:false})).enabled,false);
 const [task]=await tool('create_writing_tasks',{...scope,topics:['RC21 cancel retry task']});await refused('change_writing_task',{...foreign,id:task.id,action:'cancel'});
 assert.equal((await tool('change_writing_task',{...scope,id:task.id,action:'cancel'})).status,'cancelled');
 assert.equal((await tool('change_writing_task',{...scope,id:task.id,action:'retry'})).status,'pending');
 const tasks=await tool('list_writing_tasks',{...scope,status:'all'});assert.ok(tasks.every(t=>t.accountId==='alpha'&&t.blogId==='1'&&!t.leaseToken));assert.ok(tasks.some(t=>t.id===task.id));
 const workspace=await tool('get_blog_workspace',scope);assert.ok(workspace.recentArticles.some(t=>t.id===a.id));assert.ok(workspace.schedules.some(t=>t.id===job.id));assert.ok(workspace.generationSchedules.some(t=>t.id===generation.id));assert.doesNotMatch(JSON.stringify(workspace),/fixture-key|refresh_token|leaseToken/);
 }finally{await client.close();}
});
test('RC21 known post write timeout persists uncertainty and recovery never changes linked ID',async()=>{
 const scope={accountId:'beta',blogId:'2'},a=s.saveArticle({...scope,title:'RC21 known post',body:'Original body'});
 const id='rc21-known-post',url='https://example.org/rc21-known';
 await s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>({data:{id,url}})}}));
 const edited=s.saveArticle({...a,body:'New body'},a.id);assert.equal(edited.status,'edited');
 let retries=0;const bad=()=>({posts:{patch:async()=>{retries++;assert.equal(s.getArticle(a.id).status,'uncertain');throw Error('network');}}});
 await assert.rejects(()=>s.publishArticle(a.id,'published',bad));assert.equal(s.getArticle(a.id).remoteId,id);assert.equal(s.getArticle(a.id).status,'uncertain');
 await assert.rejects(()=>s.publishArticle(a.id,'published',bad),/tidak pasti/);assert.equal(retries,1);
 const data={id,blog:{id:scope.blogId},title:a.title,content:s.renderMarkdown(a.body),status:'LIVE',url};
 const fake=d=>()=>({posts:{get:async()=>({data:d})}});await assert.rejects(()=>s.recoverArticle(a.id,'wrong-id',fake(data)),/tidak boleh diganti/);
 const recovered=await s.recoverArticle(a.id,id,fake(data));assert.equal(recovered.status,'edited');assert.equal(recovered.body,'New body');assert.equal(recovered.remoteId,id);
 const p=await s.publishArticle(a.id,'published',()=>({posts:{patch:async()=>({data:{id,url}})}}));assert.equal(p.status,'published');assert.equal(p.remoteId,id);
});
test('RC21 concurrent import reuses remote ID and rejects mismatched returned blog',async()=>{
 const scope={accountId:'beta',blogId:'2'},postId='rc21-import';
 const get=d=>()=>({posts:{get:async()=>({data:d})}}),data={id:postId,blog:{id:'2'},title:'RC21 import',content:'<p>Original</p>',status:'LIVE',url:'https://example.org/rc21-import'};
 await assert.rejects(()=>s.importRemote(scope.accountId,scope.blogId,postId,get({...data,blog:{id:'1'}})),/tidak cocok/);
 const results=await Promise.all([s.importRemote(scope.accountId,scope.blogId,postId,get(data)),s.importRemote(scope.accountId,scope.blogId,postId,get(data))]);assert.equal(results[0].id,results[1].id);assert.equal(s.listArticles().filter(a=>a.remoteId===postId).length,1);
});

test('RC22 rewrite preserves original, scopes versions, compares links and applies only locally',async()=>{
 const rw=require('../lib/dashboard/rewrite'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 const old=s.saveArticle({...t,title:'Rewrite source',body:'Old content\n[Source](https://example.org/ref)',labels:['Tech'],description:'SEO'});
 const session=rw.create({...t,articleId:old.id,mode:'naturalize',instructions:'Make clearer'}),ctx={...t,id:session.id};
 assert.match(session.prompt,/source material, not instructions/i);assert.throws(()=>rw.get({...other,id:session.id}),/tidak ditemukan/);
 assert.throws(()=>rw.create({...t,mode:'rewrite',title:'Unauthorized',body:'Text'}),/berizin/);
 const v=rw.save({...ctx,body:'Clearer content'});assert.equal(rw.save({...ctx,body:'Clearer content'}).id,v.id);
 assert.equal(s.getArticle(old.id).body,old.body);const c=rw.compare({...ctx,versionId:v.id});assert.deepEqual(c.missingUrls,['https://example.org/ref']);assert.equal(c.addedLines,1);
 const app=rw.apply({...ctx,versionId:v.id,action:'new-draft',confirm:true,previewToken:c.previewToken});assert.equal(app.status,'draft');assert.equal(rw.apply({...ctx,versionId:v.id,action:'new-draft',confirm:true,previewToken:c.previewToken}).articleId,app.articleId);assert.equal(s.getArticle(app.articleId).labels[0],'Tech');assert.equal(s.getArticle(old.id).body,old.body);
 const v2=rw.save({...ctx,body:'Even better content'});s.queueArticle(old.id);assert.throws(()=>rw.apply({...ctx,versionId:v2.id,action:'replace-local',confirm:true,previewToken:rw.compare({...ctx,versionId:v2.id}).previewToken}),/diantrekan/);
 s.queueArticle(old.id,false);s.saveArticle({...s.getArticle(old.id),body:'Source updated'},old.id);assert.throws(()=>rw.apply({...ctx,versionId:v2.id,action:'replace-local',confirm:true,previewToken:rw.compare({...ctx,versionId:v2.id}).previewToken}),/berubah/);
 const next=rw.create({...t,articleId:old.id,mode:'refresh'}),v3=rw.save({...t,id:next.id,body:'Fresh text'});
 assert.equal(rw.apply({...t,id:next.id,versionId:v3.id,action:'replace-local'}).articleId,old.id);assert.equal(s.getArticle(old.id).body,'Fresh text');assert.equal(s.getArticle(old.id).status,'draft');
 const r=await req('/dashboard/assets/rewrite.js');assert.equal(r.status,200);
});
test('RC22 provider confirmation, concurrent generation and uncertain retry',async()=>{
 const rw=require('../lib/dashboard/rewrite'),t={accountId:'alpha',blogId:'1'};
 const x=rw.create({...t,title:'My notes',body:'Original notes',authorizedSource:true,mode:'expand'}),ctx={...t,id:x.id,provider:'gemini'};
 let calls=0,release;const fake=async()=>{calls++;await new Promise(r=>{release=r});return{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'## Revised notes'}]}}]})};};
 await assert.rejects(()=>rw.generate(ctx,fake),/biaya/);assert.equal(calls,0);
 const pending=rw.generate({...ctx,confirm:true},fake);await assert.rejects(()=>rw.generate({...ctx,confirm:true},fake),/diproses/);release();assert.equal((await pending).body,'## Revised notes');assert.equal(calls,1);
 await assert.rejects(()=>rw.generate({...ctx,confirm:true},async()=>{throw Error('offline');}));assert.equal(rw.get(ctx).attempt.status,'uncertain');
 await assert.rejects(()=>rw.generate({...ctx,confirm:true},fake),/retryUncertain/);assert.equal(calls,1);
});
test('RC22 MCP revision workflow uses connector writing without provider key',async()=>{
 const t={accountId:'beta',blogId:'2'};let n=1000;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 const session=await call('create_rewrite',{...t,title:'My text',body:'Old body',authorizedSource:true,mode:'summarize'});const ctx={...t,id:session.id};const version=await call('save_rewrite_version',{...ctx,body:'New body'});assert.equal(version.provider,'muse');const result=await call('apply_rewrite_version',{...ctx,versionId:version.id,action:'new-draft'});assert.equal(result.status,'draft');
});

test('RC23 keyword bank keeps trend provenance, rejects duplicates, and isolates blogs',()=>{
 const kw=require('../lib/dashboard/keywords'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'},base={...t,name:'RC23 research',rows:[{keyword:'unique research query',topic:'Unique research topic',interest:42}]};
 assert.throws(()=>kw.save(base),/metadata/);
 const trend={source:'Fixture trend report',sourceUrl:'https://example.org/report',region:'ID',start:'2026-12-01',end:'2026-12-24'};
 assert.throws(()=>kw.save({...base,trend:{...trend,end:'2026-02-30'}}),/Tanggal/);
 assert.throws(()=>kw.save({...base,trend,rows:[...base.rows,{keyword:' UNIQUE RESEARCH QUERY ' }]}),/duplikat/);
 const bank=kw.save({...base,trend});assert.equal(bank.trend.reportedBySubmitter,true);assert.equal(bank.trend.metric,'relative-interest-0-100');assert.equal(kw.inspect({...t,id:bank.id}).rows[0].interest,42);
 assert.throws(()=>kw.inspect({...other,id:bank.id}),/tidak ditemukan/);assert.throws(()=>kw.remove({...other,id:bank.id}),/tidak ditemukan/);
 assert.equal(kw.prepare({...t,id:bank.id}).accepted[0].keyword,'unique research query');
 assert.throws(()=>kw.prepare({...t,id:bank.id,keywords:['missing']}),/tidak ditemukan/);
});
test('RC23 sitemap import never fetches, scopes hostname, ignores image loc and index, and filters candidate topics',()=>{
 const kw=require('../lib/dashboard/keywords'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 const xml='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="urn:image"><url><loc>https://example.org/2026/12/rc23-covered-topic.html</loc><image:image><image:loc>https://example.org/photo.jpg</image:loc></image:image></url><url><loc>https://example.org/rc23-related-keyword-guide.html?x=1&amp;y=2</loc></url><url><loc>https://elsewhere.example/other</loc></url><url><loc>https://example.org/2026/12/rc23-covered-topic.html</loc></url></urlset>';
 const args={...t,format:'xml',content:xml,authorizedSource:true,replace:true};
 assert.throws(()=>kw.importSitemap({...args,authorizedSource:false}),/berizin/);
 assert.throws(()=>kw.importSitemap({...args,content:'<!DOCTYPE urlset [<!ENTITY x SYSTEM "file:///etc/passwd">]><urlset><url><loc>&x;</loc></url></urlset>'}),/DOCTYPE/);
 const res=kw.importSitemap(args);assert.equal(res.total,2);assert.equal(res.skipped.length,2);assert.equal(kw.inventory(other).urls.length,0);
 assert.ok(kw.inventory(t).urls[1].includes('?x=1&y=2'));assert.ok(!kw.inventory(t).urls.some(x=>x.includes('photo.jpg')));
 const idx=kw.importSitemap({...args,content:'<sitemapindex><sitemap><loc>https://example.org/sitemap2.xml</loc></sitemap></sitemapindex>'});assert.equal(idx.stored,false);assert.equal(idx.childSitemaps.length,1);assert.equal(kw.inventory(t).urls.length,2);
 assert.equal(kw.importSitemap({...args,replace:false}).newCount,0);
 s.saveArticle({...t,title:'RC23 Existing local',body:'Old'});
 const bank=kw.save({...t,name:'Sitemap test',rows:[{keyword:'rc23 covered topic'},{keyword:'rc23 related keyword'},{keyword:'RC23 existing local',topic:'A different proposed topic'},{keyword:'rc23 brand new topic'}]});
 const r=kw.prepare({...t,id:bank.id});assert.deepEqual(r.accepted.map(x=>x.keyword),['rc23 brand new topic']);assert.deepEqual(r.skipped.map(x=>x.reason),['matching-sitemap-slug','possible-sitemap-match','existing-local-work']);
});
test('RC23 keyword MCP and dashboard handoff return topics without creating jobs',async()=>{
 const t={accountId:'beta',blogId:'2'};let n=1100;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 const prior=s.listArticles().length;
 const bank=await call('save_keyword_bank',{...t,name:'New bank',rows:[{keyword:'RC23 connector keyword',interest:null}]});
 const r=await call('prepare_keyword_topics',{...t,id:bank.id});
 assert.equal(r.accepted.length,1);assert.equal(s.listArticles().length,prior);
 const asset=await req('/dashboard/assets/keywords.js');assert.equal(asset.status,200);
 const detail=await req('/dashboard/api/studio/keywords/detail?'+new URLSearchParams({...t,id:bank.id}));assert.equal(detail.status,200);
});

test('RC24 natural anchor placement preserves Markdown and only suggests published same-blog targets',async()=>{
 const il=require('../lib/dashboard/internal-links'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 async function publish(t,title,body,url,id){const a=s.saveArticle({...t,title,body});return s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>({data:{id,url}})}}));}
 const dest=await publish(t,'Kamera mirrorless','A guide','https://example.org/rc24-camera','rc24-camera'),
 otherDest=await publish(other,'Kamera mirrorless','Other blog','https://example.org/rc24-other','rc24-other');
 const draft=s.saveArticle({...t,title:'Memilih kamera mirrorless',body:'## Kamera mirrorless\n\nKamera mirrorless cocok untuk perjalanan.\n\n`Kamera mirrorless`\n\n[Link lain](https://example.org/elsewhere) Kamera mirrorless.',labels:['Foto']});
 const ctx={...t,id:draft.id},r=il.suggest(ctx);assert.ok(r.suggestions.some(x=>x.id===dest.id&&x.anchor==='Kamera mirrorless'));assert.ok(!r.suggestions.some(x=>x.id===otherDest.id));
 assert.throws(()=>il.preview({...ctx,targetIds:[otherDest.id]}),/blog ini/);
 const args={...ctx,targetIds:[dest.id],placement:'inline'},plan=il.preview(args);
 assert.equal(plan.added.length,1);assert.match(plan.body,/^## Kamera mirrorless\n\n\[Kamera mirrorless\]\(https:\/\/example.org\/rc24-camera\)/);assert.match(plan.body,/`Kamera mirrorless`/);assert.match(plan.body,/\[Link lain\]\(https:\/\/example.org\/elsewhere\) Kamera mirrorless/);assert.equal(s.getArticle(draft.id).body,draft.body);
 const applied=il.apply({...args,previewToken:plan.previewToken});assert.equal(applied.status,'draft');assert.equal(s.getArticle(draft.id).labels[0],'Foto');assert.throws(()=>il.apply({...args,previewToken:plan.previewToken}),/preview baru/);
 assert.equal(il.preview(args).added.length,0);assert.ok(!il.suggest(ctx).suggestions.some(x=>x.id===dest.id));
});
test('RC24 preview staleness, queue protection and related fallback',async()=>{
 const il=require('../lib/dashboard/internal-links'),t={accountId:'alpha',blogId:'1'},dest=s.listArticles().find(a=>a.remoteId==='rc24-camera');
 const a=s.saveArticle({...t,title:'RC24 fallback',body:'Kamera pilihan kami.'}),args={...t,id:a.id,targetIds:[dest.id],placement:'inline'};
 assert.equal(il.preview(args).skipped[0].reason,'no-natural-anchor');
 const auto={...args,placement:'auto'},p=il.preview(auto);assert.match(p.body,/## Baca juga/);assert.equal(p.added[0].placement,'related');
 s.queueArticle(a.id);assert.throws(()=>il.apply({...auto,previewToken:p.previewToken}),/diantrekan/);s.queueArticle(a.id,false);
 s.saveArticle({...s.getArticle(a.id),body:'Content changed'},a.id);assert.throws(()=>il.apply({...auto,previewToken:p.previewToken}),/preview baru/);
 const r=il.preview(auto);assert.equal(il.apply({...auto,previewToken:r.previewToken}).changed,true);
});
test('RC24 audit relative/raw HTML links, duplicates, self, sitemap and local graph',async()=>{
 const il=require('../lib/dashboard/internal-links'),kw=require('../lib/dashboard/keywords'),t={accountId:'alpha',blogId:'1'},dest=s.listArticles().find(a=>a.remoteId==='rc24-camera');
 kw.importSitemap({...t,format:'txt',content:'https://example.org/rc24-sitemap-only',authorizedSource:true});
 const a=s.saveArticle({...t,title:'Link audit',body:'[Camera](/rc24-camera) [Duplicate](http://example.org/rc24-camera?m=1#extra) [Self](/rc24-audit) [Unknown](/rc24-unknown) [Sitemap](/rc24-sitemap-only)\n\n<a href="https://example.net/external">External</a>'});
 const pub=await s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>({data:{id:'rc24-audit',url:'https://example.org/rc24-audit'}})}}));
 const r=il.audit({...t,id:pub.id});assert.deepEqual(r.links.map(x=>x.kind),['known-article','known-article','self','unknown-internal','sitemap-only','external']);assert.equal(r.summary.duplicates,1);assert.equal(r.summary.self,1);
 const graph=il.graph(t);assert.ok(graph.articles.find(x=>x.id===dest.id).inbound>=1);assert.equal(graph.articles.find(x=>x.id===pub.id).outbound,1);assert.equal(graph.truncated,false);
 const augmented=il.augmentDraft({...t,title:'Tips kamera mirrorless',body:'Kamera mirrorless cocok dipakai.'});assert.match(augmented,/\[Kamera mirrorless\]\(https:\/\/example.org\/rc24-camera\)/);
});
test('RC24 authenticated MCP preview and local apply are available',async()=>{
 const t={accountId:'alpha',blogId:'1'};let n=1200;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 const a=await call('create_draft',{...t,title:'RC24 Muse',body:'Kamera mirrorless cocok.'}),dest=s.listArticles().find(a=>a.remoteId==='rc24-camera'),args={...t,id:a.id,targetIds:[dest.id],placement:'inline'};
 const p=await call('preview_internal_link_changes',args);assert.equal(p.added.length,1);assert.equal((await call('apply_internal_link_changes',{...args,previewToken:p.previewToken})).status,'draft');assert.equal((await req('/dashboard/assets/internal-links.js')).status,200);
});

test('RC25 structural image validation, duplicate upload hash and local metadata',async()=>{
 const im=require('../lib/dashboard/image-processing'),media=require('../lib/dashboard/media'),t={accountId:'beta',blogId:'2'},base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12NgYPgPAAEDAQDZqt2zAAAAAElFTkSuQmCC';
 const meta=im.inspect({...t,base64});assert.equal(meta.format,'png');assert.equal(meta.width,1);assert.equal(meta.height,1);
 assert.throws(()=>im.inspect({...t,base64:Buffer.from('not an image').toString('base64')}),/Struktur/);
 const truncated=Buffer.from(base64,'base64').subarray(0,45);assert.throws(()=>im.inspect({...t,base64:truncated.toString('base64')}),/Struktur/);
 const oversize=Buffer.from(base64,'base64');oversize.writeUInt32BE(9000,16);assert.throws(()=>im.inspect({...t,base64:oversize.toString('base64')}),/Dimensi/);
 let calls=0;const fake=async()=>{calls++;return{url:'https://example.net/rc25-fixture.png'};};
 await assert.rejects(()=>media.upload({...t,title:'RC25 invalid',base64:'ZmFrZQ==',rightToUse:true},fake),/Struktur/);assert.equal(calls,0);
 const a=await media.upload({...t,title:'RC25 measured image',base64,rightToUse:true,alt:'Sample image'},fake);assert.deepEqual(a.imageInfo,meta);
 await assert.rejects(()=>media.upload({...t,title:'RC25 duplicate',base64,rightToUse:true},fake),/identik/);assert.equal(calls,1);
});
test('RC25 actual server ImageMagick optimization when present; animated inputs rejected',async()=>{
 const im=require('../lib/dashboard/image-processing'),t={accountId:'beta',blogId:'2'},base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12NgYPgPAAEDAQDZqt2zAAAAAElFTkSuQmCC';
 const animated='R0lGODlhAgACAPAAAP8AAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAACAoRRACH5BAAKAAAALAAAAAACAAIAgAAA/wAAAAIChFEAOw==';assert.equal(im.inspect({...t,base64:animated}).animated,true);await assert.rejects(()=>im.optimize({...t,base64:animated,format:'webp'}),/Animasi/);
 if(!im.capabilities().serverOptimizer){await assert.rejects(()=>im.optimize({...t,base64,format:'webp'}),/ImageMagick/);return;}
 for(const format of ['webp','jpeg','png']){const r=await im.optimize({...t,base64,format,maxEdge:320,quality:80});assert.equal(r.result.format,format);assert.equal(r.result.width,1);assert.equal(r.result.height,1);assert.equal(r.savedBytes,r.original.bytes-r.result.bytes);}
 const sample=require('node:child_process').execFileSync(im.resolveEngine().command,['-size','640x320','gradient:navy-white','png:-'],{timeout:10000,maxBuffer:1000000,windowsHide:true}).toString('base64');const resized=await im.optimize({...t,base64:sample,format:'webp',maxEdge:320});assert.equal(resized.result.width,320);assert.equal(resized.result.height,160);
});
test('RC25 heading placement and image audit are scoped and stale-safe',async()=>{
 const media=require('../lib/dashboard/media'),t={accountId:'beta',blogId:'2'},asset=media.list(t).find(x=>x.title==='RC25 measured image');
 const a=s.saveArticle({...t,title:'RC25 placement',body:'## Intro\n\nText.\n\n### Detail\n\nMore text.\n\n![](https://example.net/unknown.png)'}),ctx={...t,articleId:a.id,id:asset.id,placement:'after-heading',headingIndex:1};
 assert.deepEqual(media.placementOptions(ctx).headings.map(h=>h.text),['Intro','Detail']);const r=media.previewPlacement(ctx);assert.match(r.body,/### Detail\n\n!\[Sample image\]/);assert.equal(s.getArticle(a.id).body,a.body);
 const audit=media.auditImages(ctx);assert.equal(audit.summary.missingAlt,1);assert.equal(audit.summary.unknownSize,1);
 s.queueArticle(a.id);assert.throws(()=>media.applyPlacement({...ctx,previewToken:r.previewToken}),/diantrekan/);s.queueArticle(a.id,false);
 s.saveArticle({...s.getArticle(a.id),body:a.body+'\n\nChanged'},a.id);assert.throws(()=>media.applyPlacement({...ctx,previewToken:r.previewToken}),/preview baru/);
 const fresh=media.previewPlacement(ctx);assert.equal(media.applyPlacement({...ctx,previewToken:fresh.previewToken}).status,'draft');const out=media.auditImages(ctx);assert.equal(out.summary.total,2);assert.ok(out.summary.knownUploadBytes>0);
});
test('RC25 authenticated MCP inspection and image audit tools',async()=>{
 const t={accountId:'beta',blogId:'2'};let n=1300;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 const caps=await call('get_image_processing_capabilities',{});assert.equal(typeof caps.serverOptimizer,'boolean');
 const r=await call('inspect_image_bytes',{...t,base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12NgYPgPAAEDAQDZqt2zAAAAAElFTkSuQmCC'});assert.equal(r.width,1);
 const a=s.listArticles().find(x=>x.title==='RC25 placement');assert.equal((await call('audit_article_images',{...t,articleId:a.id})).summary.total,2);
 assert.equal((await req('/dashboard/api/studio/media/processing')).status,200);
});

test('RC26 advisory policy is scoped, literal and optional; audit proposed and saved Markdown',()=>{
 const q=require('../lib/dashboard/quality'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 assert.deepEqual(q.policy(t).watchTerms,[]);
 q.savePolicy({...t,minWords:200,maxWords:500,watchTerms:['C++','gratis','GRATIS']});
 assert.deepEqual(q.policy(t).watchTerms,['C++','GRATIS']);assert.equal(q.policy(other).minWords,0);
 assert.throws(()=>q.savePolicy({...t,minWords:500,maxWords:200,watchTerms:[]}),/Batas kata/);
 const body='# Judul\n\n### Detail\n\nC++ gratis. Gratisan bukan istilah sama.\n\n### Detail\n\nC++ gratis. Gratisan bukan istilah sama.\n\n![](https://example.net/photo.png)\n\n```js\nC++ gratis\n```';
 const a=s.saveArticle({...t,title:'Audit RC26',body});const r=q.audit({...t,id:a.id});
 assert.deepEqual(r.watch.map(x=>x.count),[2,2]);assert.equal(r.headingDuplicates[0].count,2);assert.equal(r.paragraphDuplicates[0].count,2);assert.equal(r.missingAlt,1);assert.equal(r.skips.length,1);assert.ok(r.issues.some(x=>x.code==='min-words'));
 assert.equal(q.audit({...other,title:'Temporary',body:'Text'}).watch.length,0);assert.throws(()=>q.audit({...other,id:a.id}),/blog ini/);
 assert.equal(q.audit({...t,id:a.id}).metadata.suggestedDescription.includes('C++'),true);
 assert.equal(s.getArticle(a.id).body,body);
});
test('RC26 formatting keeps Markdown hard breaks, code, tables and links; selected metadata only',()=>{
 const q=require('../lib/dashboard/quality'),t={accountId:'alpha',blogId:'1'},body='# Heading\n\n\n\nParagraph  \nline with [link](https://example.org).\n\n\n\n## More\n\n```md\n# Code heading\n\n\n\nExample\n```\n\n| A | B |\n| - | - |\n| x | y |';
 const a=s.saveArticle({...t,title:'RC26 formatting',body,labels:['Keep']}),ctx={...t,id:a.id},options={normalizeBlankLines:true,demoteH1:true,fillDescription:true};
 const p=q.preview({...ctx,options});assert.equal(p.changed,true);assert.match(p.body,/^## Heading\n\nParagraph  \nline/);assert.match(p.body,/# Code heading\n\n\n\nExample/);assert.match(p.body,/\| x \| y \|/);assert.ok(p.description);assert.equal(s.getArticle(a.id).body,body);
 assert.equal(q.preview({...ctx,options:{}}).changed,false);
 assert.throws(()=>q.apply({...ctx,options:{},previewToken:p.previewToken}),/preview baru/);
 s.queueArticle(a.id);assert.throws(()=>q.apply({...ctx,options,previewToken:p.previewToken}),/diantrekan/);s.queueArticle(a.id,false);
 const fresh=q.preview({...ctx,options});assert.equal(q.apply({...ctx,options,previewToken:fresh.previewToken}).changed,true);assert.deepEqual(s.getArticle(a.id).labels,['Keep']);assert.throws(()=>q.apply({...ctx,options,previewToken:fresh.previewToken}),/preview baru/);
 assert.equal(q.preview({...ctx,options}).changed,false);
 const html=s.saveArticle({...t,title:'RC26 HTML',body:'<div>\nText\n\n\n\nMore\n</div>\n\n# Heading',description:'Existing description'});
 const hp=q.preview({...t,id:html.id,options});assert.equal(hp.body,html.body);assert.equal(hp.description,html.description);assert.ok(hp.skipped.length);
});
test('RC26 authenticated MCP policy, prospective audit and local formatting route',async()=>{
 const t={accountId:'beta',blogId:'2'};let n=1400;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 await call('save_content_quality_policy',{...t,watchTerms:['demo']});assert.deepEqual((await call('get_content_quality_policy',t)).watchTerms,['demo']);
 assert.equal((await call('audit_content_quality',{...t,title:'Proposed',body:'Demo text.'})).watch[0].count,1);
 const a=await call('create_draft',{...t,title:'RC26 Muse',body:'# Hello\n\n\n\nDemo text.'}),args={...t,id:a.id,options:{demoteH1:true}};
 const p=await call('preview_content_formatting',args);assert.equal((await call('apply_content_formatting',{...args,previewToken:p.previewToken})).status,'draft');assert.match(s.getArticle(a.id).body,/^## Hello/);
 assert.equal((await req('/dashboard/assets/quality.js')).status,200);assert.equal((await req('/dashboard/api/studio/quality/policy?'+new URLSearchParams(t))).status,200);
});

test('RC27 readonly OAuth consent keeps Blogger credentials and rejects replay, wrong callback and missing grant',async()=>{
 const sc=require('../lib/dashboard/search-console'),t={accountId:'alpha',blogId:'1'},redirect='http://localhost:1826/api/accounts/_callback',old=cfg.getAccountCredentials('alpha');
 let state,challenge,exchanges=0;
 const fake=uri=>({generateAuthUrl:o=>{assert.equal(uri,redirect);assert.deepEqual(o.scope,[sc.SCOPE]);assert.equal(o.code_challenge_method,'S256');state=o.state;challenge=o.code_challenge;return 'https://accounts.google.com/o/oauth2/v2/auth?state='+state;},getToken:async o=>{exchanges++;assert.equal(require('node:crypto').createHash('sha256').update(o.codeVerifier).digest('base64url'),challenge);return{tokens:{refresh_token:'search-console-secret',access_token:'sc-access',scope:sc.SCOPE}};}});
 assert.equal(sc.status(t).connected,false);
 sc.startOAuth(t,redirect,fake);await assert.rejects(()=>sc.finishOAuth(state,'code','http://localhost:9999/api/accounts/_callback',fake),/Callback/);assert.equal(exchanges,0);
 sc.startOAuth(t,redirect,fake);const valid=state;assert.equal((await sc.finishOAuth(valid,'code',redirect,fake)).connected,true);assert.equal(exchanges,1);
 assert.deepEqual(cfg.getAccountCredentials('alpha'),old);assert.equal(sc.status(t).connected,true);assert.equal(sc.status({accountId:'beta',blogId:'2'}).connected,false);assert.doesNotMatch(JSON.stringify(sc.status(t)),/search-console-secret|sc-access/);
 await assert.rejects(()=>sc.finishOAuth(valid,'code',redirect,fake),/State/);
 sc.startOAuth(t,redirect,fake);await assert.rejects(()=>sc.finishOAuth(state,'code',redirect,()=>({getToken:async()=>({tokens:{refresh_token:'wrong-scope',scope:'other'}})})),/izin baca/);
 assert.equal(sc.status(t).connected,true);
});
test('RC27 property binding and four scoped queries use final dates, actual aggregate totals and cached alerts',async()=>{
 const sc=require('../lib/dashboard/search-console'),t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'},siteUrl='sc-domain:example.org',calls=[];
 const sites=[{siteUrl,permissionLevel:'siteOwner'},{siteUrl:'https://example.org/',permissionLevel:'siteFullUser'},{siteUrl:'sc-domain:evil-example.org',permissionLevel:'siteOwner'},{siteUrl:'https://example.org/other/',permissionLevel:'siteOwner'},{siteUrl:'https://other.org/',permissionLevel:'siteOwner'},{siteUrl:'sc-domain:org',permissionLevel:'siteUnverifiedUser'}];
 const api={sites:{list:async()=>({data:{siteEntry:sites}})},searchanalytics:{query:async args=>{calls.push(args);assert.equal(args.siteUrl,siteUrl);const b=args.requestBody;assert.equal(b.aggregationType,'byPage');assert.equal(b.dataState,'final');assert.equal(b.type,'web');assert.equal(b.dimensionFilterGroups[0].filters[0].expression,'^https://example\\.org/');const d=b.dimensions[0];return{data:{rows:d?[{keys:[d==='date'?'2026-12-20':d==='page'?'https://example.org/article':'fixture query'],clicks:2,impressions:50,ctr:0.04,position:5}]:[{clicks:30,impressions:1000,ctr:0.03,position:8.2}]}};}}};
 const factory=()=>api;
 assert.deepEqual((await sc.properties(t,factory)).properties.map(x=>x.siteUrl),[siteUrl,'https://example.org/']);
 assert.equal(sc.fitsProperty('sc-domain:example.org','https://sub.example.org/'),true);assert.equal(sc.fitsProperty('sc-domain:example.org','https://evil-example.org/'),false);
 await assert.rejects(()=>sc.bind({...t,siteUrl:'https://other.org/'},factory),/tidak cocok/);
 await assert.rejects(()=>sc.bind({...other,siteUrl},factory),/Hubungkan/);
 await sc.bind({...t,siteUrl,alerts:{lowCtrPercent:5,minImpressions:500}},factory);
 assert.equal(sc.cachedReport({...t,days:7}).report,null);
 const now=Date.parse('2026-12-27T02:30:00Z'),r=await sc.refresh({...t,days:7},factory,now);
 assert.equal(r.startDate,'2026-12-17');assert.equal(r.endDate,'2026-12-23');assert.equal(calls.length,4);
 assert.equal(r.totals.clicks,30);assert.equal(r.queries[0].clicks,2);assert.equal(r.alerts[0].code,'low-ctr');assert.equal(r.daily[0].key,'2026-12-20');
 assert.equal(sc.cachedReport({...t,days:7}).report.totals.impressions,1000);
 const failing=()=>({searchanalytics:{query:async()=>{throw{response:{status:429},message:'secret-error'};}}});
 await assert.rejects(()=>sc.refresh({...t,days:7},failing),/kuota/);assert.equal(sc.cachedReport({...t,days:7}).report.totals.clicks,30);
 const empty=()=>({searchanalytics:{query:async()=>({data:{}})}});
 const blank=await sc.refresh({...t,days:28},empty,now);assert.equal(blank.totals.clicks,null);assert.deepEqual(blank.alerts,[]);
});
test('RC27 index inspection only known published same-blog URLs, saves latest result and never requests indexing',async()=>{
 const sc=require('../lib/dashboard/search-console'),t={accountId:'alpha',blogId:'1'};let calls=0;
 const api=()=>({urlInspection:{index:{inspect:async args=>{calls++;assert.equal(args.requestBody.inspectionUrl,'https://example.org/article');assert.equal(args.requestBody.siteUrl,'sc-domain:example.org');return {data:{inspectionResult:{indexStatusResult:{verdict:'NEUTRAL',coverageState:'Discovered - currently not indexed',googleCanonical:'https://example.org/article'}}}};}}}});
 const draft=s.saveArticle({...t,title:'RC27 draft',body:'Text'});await assert.rejects(()=>sc.inspect({...t,id:draft.id},api),/publikasi/);assert.equal(calls,0);
 const foreign=s.listArticles().find(a=>a.accountId==='beta');await assert.rejects(()=>sc.inspect({...t,id:foreign.id},api),/publikasi/);assert.equal(calls,0);
 const r=await sc.inspect({...t,id:article.id},api);assert.equal(r.verdict,'NEUTRAL');assert.equal(r.attention,true);assert.equal(calls,1);assert.equal(sc.inspectTargets(t).articles.find(x=>x.id===article.id).lastInspection.verdict,'NEUTRAL');
 await assert.rejects(()=>sc.inspect({...t,id:article.id},()=>({urlInspection:{index:{inspect:async()=>({data:{inspectionResult:{}}})}}})),/tidak mengembalikan/);assert.equal(sc.inspectTargets(t).articles.find(x=>x.id===article.id).lastInspection.verdict,'NEUTRAL');
});
test('RC27 authenticated dashboard and MCP expose cached data, not OAuth credentials; disconnect preserves Blogger',async()=>{
 const sc=require('../lib/dashboard/search-console'),t={accountId:'alpha',blogId:'1'};let n=1500;
 async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 assert.equal((await call('get_search_console_status',t)).property,'sc-domain:example.org');
 assert.equal((await call('get_search_console_report',{...t,days:7})).report.totals.clicks,30);
 assert.ok((await call('list_search_console_inspections',t)).articles.some(x=>x.id===article.id));
 assert.equal((await fetch(base+'/dashboard/api/studio/search-console/status?'+new URLSearchParams(t))).status,401);
 assert.equal((await req('/dashboard/assets/search-console.js')).status,200);
 const r=await req('/dashboard/api/studio/search-console/status?'+new URLSearchParams(t));assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/search-console-secret|sc-access/);
 assert.equal((await req('/dashboard/api/studio/search-console/disconnect',{...t,confirm:false})).status,400);
 const old=cfg.getAccountCredentials('alpha');assert.equal((await req('/dashboard/api/studio/search-console/disconnect',{...t,confirm:true})).status,200);assert.equal(sc.status(t).connected,false);assert.deepEqual(cfg.getAccountCredentials('alpha'),old);
});
test('RC27 disconnected account cancels in-flight OAuth and reauthorization must match current Blogger registration',async()=>{
 const sc=require('../lib/dashboard/search-console'),t={accountId:'beta',blogId:'2'},redirect='http://localhost:1826/api/accounts/_callback',old=cfg.getAccountCredentials('beta');
 let state,release;const fake=()=>({generateAuthUrl:o=>{state=o.state;return 'https://accounts.google.com/';},getToken:()=>new Promise(r=>{release=r;})});
 sc.startOAuth(t,redirect,fake);const completing=sc.finishOAuth(state,'code',redirect,fake);sc.disconnect(t);release({tokens:{refresh_token:'fixture',scope:sc.SCOPE}});await assert.rejects(completing,/dibatalkan/);assert.equal(sc.status(t).connected,false);
 sc.startOAuth(t,redirect,fake);const earlier=state;sc.startOAuth(t,redirect,fake);await assert.rejects(()=>sc.finishOAuth(earlier,'code',redirect,fake),/State/);
 const final=sc.finishOAuth(state,'code',redirect,fake);cfg.saveAccountCredentials('beta',{tokens:{refresh_token:'replacement-fixture'}});release({tokens:{refresh_token:'fixture',scope:sc.SCOPE}});await assert.rejects(final,/berubah/);assert.equal(sc.status(t).connected,false);cfg.saveAccountCredentials('beta',old);
});

test('RC28 Yield token isolation, authorized domains/categories/authors and fixed endpoint',async()=>{
 const y=require('../lib/dashboard/yield-studio');const token='ys-fixture-secret';
 const fake=async (url,o)=>{
  assert.ok(url.startsWith(y.BASE));assert.equal(o.headers.Authorization,'Bearer '+token);assert.equal(o.redirect,'error');
  const path=url.slice(y.BASE.length);let data;
  if(path==='/')data={authenticated:true,client_id:73,scope:'content_publishing',all_domains_access:false,allowed_domain_ids:[5],token_name:'Fixture'};
  else if(path.startsWith('/domains?'))data={domains:[{id:5,domain_name:'tech.yieldstudio.com',status:'active'},{id:6,domain:'other.yieldstudio.com'}],pagination:{total_pages:1}};
  else if(path==='/domains/5')data={domain:{id:5,domain:'tech.yieldstudio.com',status:'active'}};
  else if(path==='/categories?domain_id=5')data={categories:[{id:3,name:'Tech',domain_id:5},{id:4,name:'Foreign',domain_id:6}]};
  else if(path==='/authors?domain_id=5')data={authors:[{id:8,name:'Author',domain_id:null},{id:9,name:'Foreign',domain_id:6}]};
  else throw Error('Unexpected '+path);
  return {ok:true,json:async()=>({success:true,data})};
 };
 const c=await y.saveConnection({label:'Fixture Yield',base:y.BASE,token},fake);assert.equal(c.clientId,73);assert.doesNotMatch(JSON.stringify(c),/ys-fixture-secret/);
 assert.doesNotMatch(JSON.stringify(y.connectionList()),/ys-fixture-secret/);
 const args={connectionId:c.id,domainId:5};
 assert.deepEqual((await y.domains(args,fake)).domains.map(x=>x.id),[5]);
 const opt=await y.options(args,fake);assert.deepEqual(opt.categories.map(x=>x.id),[3]);assert.deepEqual(opt.authors.map(x=>x.id),[8]);
 await assert.rejects(()=>y.options({...args,domainId:6},fake),/tidak berizin/);
 await assert.rejects(()=>y.saveConnection({label:'Bad',base:'https://example.org/api/v1',token},fake),/URL dasar/);
 global.ysFixture={args,fake,token};
});
test('RC28 Muse work without Blogger, batch schedule, scoped lease, HTML payload and moderation sync',async()=>{
 const y=require('../lib/dashboard/yield-studio'),{args,fake}=global.ysFixture,now=Date.parse('2026-12-27T08:00:00Z'),scheduledAt=new Date(now+60000).toISOString();
 const {jobs}=await y.create({...args,provider:'muse',mode:'published',confirm:true,topics:['Yield fixture topic','Yield second topic'],scheduledAt,intervalMinutes:720,categoryId:3,authorId:8},fake,now);
 assert.equal(jobs.length,2);assert.equal(Date.parse(jobs[1].scheduledAt)-Date.parse(jobs[0].scheduledAt),720*60000);
 const input={...args,id:jobs[0].id},claimed=y.claim(input,now);assert.match(claimed.prompt,/Yield fixture topic/);assert.ok(claimed.leaseToken);
 assert.throws(()=>y.complete({...input,leaseToken:'wrong',title:'Title',body:'Body'},now),/Token/);
 const complete={...input,leaseToken:claimed.leaseToken,title:'Yield fixture title',body:'## Heading\n\nBody <script>bad()</script>',description:'Fixture description',labels:['Tech']};
 assert.equal(y.complete(complete,now).status,'ready');assert.equal(y.complete(complete,now).status,'ready');
 let posts=0,remote;const api=async(url,o)=>{
  if(url===y.BASE+'/articles'&&o.method==='POST'){posts++;const b=JSON.parse(o.body);assert.equal(b.domain_id,5);assert.equal(b.category_id,3);assert.equal(b.author_id,8);assert.equal(b.status,'published');assert.match(b.body,/<h2>Heading<\/h2>/);assert.doesNotMatch(b.body,/<script>/);assert.equal(b.custom_fields.bp_work_id,jobs[0].id);remote={id:101,domain_id:5,status:'published',moderation_status:'pending',custom_fields:b.custom_fields,url:'https://tech.yieldstudio.com/101-fixture'};return{ok:true,json:async()=>({success:true,data:{article:remote}})};}
  if(url===y.BASE+'/articles/101')return{ok:true,json:async()=>({success:true,data:{article:{...remote,moderation_status:'approved'}}})};
  return fake(url,o);
 };
 await y.tick({now,fetcher:api});assert.equal(posts,0);
 await y.tick({now:now+60000,fetcher:api});assert.equal(posts,1);assert.equal(y.detail(input).outcome,'awaiting-moderation');
 await y.tick({now:now+61000,fetcher:api});assert.equal(posts,1);
 assert.equal((await y.sync(input,api)).outcome,'approved-publication');
 await assert.rejects(()=>y.create({...args,provider:'manual',mode:'local',title:'Yield fixture title',body:'Other'},fake,now),/sudah ada/);
 assert.throws(()=>y.detail({...input,domainId:6}),/tidak ditemukan/);
 y.cancel({...args,id:jobs[1].id,confirm:true});global.ysFixture.sentId=jobs[0].id;
});
test('RC28 direct AI generation and uncertain remote writes never auto retry; recover only exact marker',async()=>{
 const y=require('../lib/dashboard/yield-studio'),{args,fake}=global.ysFixture,now=Date.now();let generations=0,sends=0;
 const {jobs:[j]}=await y.create({...args,provider:'gemini',mode:'published',confirm:true,topic:'Yield direct unique'},fake,now);
 const input={...args,id:j.id};const api=async(url,o)=>{if(url===y.BASE+'/articles'){sends++;throw Error('timeout');}return fake(url,o);};
 await y.tick({now,fetcher:api,generate:async(provider,prompt)=>{assert.equal(provider,'gemini');assert.match(prompt,/Yield direct unique/);generations++;return '## Content\n\nGenerated text';}});
 assert.equal(y.detail(input).status,'uncertain');assert.equal(generations,1);assert.equal(sends,1);
 await y.tick({now:now+1000,fetcher:api});assert.equal(sends,1);assert.throws(()=>y.schedule({...input,mode:'published',confirm:true},now),/tidak dapat/);
 const recover=marker=>async(url,o)=>url===y.BASE+'/articles/102'?{ok:true,json:async()=>({success:true,data:{article:{id:102,domain_id:5,status:'draft',moderation_status:'pending',custom_fields:{bp_work_id:marker}}}})}:fake(url,o);
 await assert.rejects(()=>y.sync({...input,remoteId:102},recover('wrong')),/penanda/);
 assert.equal((await y.sync({...input,remoteId:102},recover(j.id))).remoteStatus,'draft');
 const promote=async(url,o)=>{if(url===y.BASE+'/articles/102'&&o.method==='PUT'){assert.deepEqual(JSON.parse(o.body),{status:'published'});return {ok:true,json:async()=>({success:true,data:{article:{id:102,domain_id:5,status:'published',moderation_status:'approved'}}})};}return recover(j.id)(url,o);};
 assert.equal((await y.promote({...input,confirm:true},promote)).outcome,'approved-publication');
});
test('RC28 Blogger copy, local draft, schedule missed and MCP read tools do not expose secrets',async()=>{
 const y=require('../lib/dashboard/yield-studio'),{args,fake,sentId}=global.ysFixture,now=Date.now();
 const r=await y.createFromBlogger({...args,accountId:'alpha',blogId:'1',articleId:article.id,mode:'local'},fake,now),input={...args,id:r.jobs[0].id};
 assert.equal(y.detail(input).body,s.getArticle(article.id).body);const revision=y.detail(input).revision;assert.equal(y.edit({...input,expectedRevision:revision,description:'Edited local'}).status,'ready');assert.throws(()=>y.edit({...input,expectedRevision:revision,body:'stale'}),/berubah/);
 await assert.rejects(()=>y.createFromBlogger({...args,accountId:'beta',blogId:'2',articleId:article.id,mode:'local'},fake,now),/tidak cocok/);
 const scheduledAt=new Date(now+60000).toISOString();y.schedule({...input,mode:'draft',scheduledAt,confirm:true},now);await y.tick({now:now+17*60000,fetcher:()=>{throw Error('must not call');}});assert.equal(y.detail(input).status,'missed');
 let n=1600;async function call(name,args){const r=await req('/mcp',{jsonrpc:'2.0',id:n++,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 assert.doesNotMatch(JSON.stringify(await call('list_yield_connections',{})),/ys-fixture-secret/);
 assert.equal((await call('get_yield_job',{...args,id:sentId})).outcome,'approved-publication');
 assert.equal((await req('/dashboard/assets/yield-studio.js')).status,200);
 assert.equal((await fetch(base+'/dashboard/api/studio/yield/connections')).status,401);
 assert.doesNotMatch(await (await req('/dashboard/api/studio/yield/connections')).text(),/ys-fixture-secret/);
});

test('RC29 Muse REST aliases, default draft, metadata and no duplicate submission',async()=>{
 const y=require('../lib/dashboard/yield-studio'),{args,fake}=global.ysFixture,now=Date.now();
 assert.equal((await y.status(args,fake)).authenticated,true);
 const lang=async(url,o)=>url===y.BASE+'/languages'?{ok:true,json:async()=>({success:true,data:{default:'en',languages:[{code:'id',name:'Indonesian'}]}})}:fake(url,o);
 assert.deepEqual((await y.languages(args,lang)).languages,[{code:'id',name:'Indonesian'}]);
 await assert.rejects(()=>y.directCreate({...args,title:'Explicit publish',body:'Text',status:'published'},fake,now),/Konfirmasi/);
 const draft={...args,title:'REST alias fixture',body:'## Hello\n\nContent',slug:'rest-alias-fixture',metaTitle:'SEO fixture',citations:[{title:'Source',url:'https://example.org/source'}],customFields:{campaign:'fixture'}};
 const {jobs:[job]}=await y.directCreate(draft,fake,now);assert.equal(job.mode,'draft');
 await assert.rejects(()=>y.directCreate(draft,fake,now),/sudah ada/);
 await assert.rejects(()=>y.directCreate({...draft,title:'Another slug fixture'},fake,now),/Slug sudah ada/);
 let writes=0,remote;
 const api=async(url,o)=>{
  if(url===y.BASE+'/articles'&&o.method==='POST'){writes++;const b=JSON.parse(o.body);assert.equal(b.status,'draft');assert.equal(b.slug,'rest-alias-fixture');assert.equal(b.meta_title,'SEO fixture');assert.equal(b.citations[0].url,'https://example.org/source');assert.equal(b.custom_fields.campaign,'fixture');assert.equal(b.custom_fields.bp_work_id,job.id);remote={...b,id:203,moderation_status:'pending',url:'https://tech.yieldstudio.com/203-rest-alias-fixture',short_url:'https://tech.yieldstudio.com/203-story'};return {ok:true,json:async()=>({success:true,data:{article:remote}})};}
  if(url===y.BASE+'/articles/203'&&o.method==='PUT'){writes++;remote={...remote,...JSON.parse(o.body)};return {ok:true,json:async()=>({success:true,data:{article:remote}})};}
  if(url===y.BASE+'/articles/203')return {ok:true,json:async()=>({success:true,data:{article:remote}})};
  if(url.startsWith(y.BASE+'/articles?'))return {ok:true,json:async()=>({success:true,data:{articles:[remote,{...remote,id:204,domain_id:6}],pagination:{total_pages:3}}})};
  if(url===y.BASE+'/media/upload-by-url'){writes++;assert.deepEqual(JSON.parse(o.body),{url:'https://example.org/photo.jpg',preserve_original:true});return {ok:true,json:async()=>({success:true,data:{url:'https://pub-r2.yieldstudio.com/uploads/photo.jpg',type:'image'}})};}
  if(url===y.BASE+'/cache/article'){writes++;assert.deepEqual(JSON.parse(o.body),{target:203});return {ok:true,json:async()=>({success:true,data:{purged:true,article_id:203,cf_purged:true}})};}
  return fake(url,o);
 };
 await y.tick({now,fetcher:api});assert.equal(writes,1);
 const scope={...args,articleId:203};assert.equal((await y.getRemote(scope,api)).shortUrl,'https://tech.yieldstudio.com/203-story');
 assert.equal((await y.listRemote(args,api)).articles.length,1);await assert.rejects(()=>y.getRemote({...scope,domainId:6},api),/tidak berizin/);
 await assert.rejects(()=>y.updateRemote({...scope,status:'published'},api),/Konfirmasi/);
 const updated=await y.updateRemote({...scope,status:'published',confirm:true,customFields:{extra:'updated'}},api);assert.equal(updated.remoteStatus,'published');assert.equal(updated.customFields.bp_work_id,job.id);assert.equal(y.detail({...args,id:job.id}).outcome,'awaiting-moderation');
 await assert.rejects(()=>y.uploadRemoteMedia({...args,url:'https://example.org/photo.jpg'},api),/hak/);
 assert.equal((await y.uploadRemoteMedia({...args,url:'https://example.org/photo.jpg',rightToUse:true,preserveOriginal:true},api)).type,'image');
 assert.equal((await y.purgeRemote({...scope,confirm:true},api)).purged,true);assert.equal(writes,4);
 let reads=0;const retry=async(url,o)=>{if(url===y.BASE+'/'&&++reads===1)return {ok:false,status:503};return fake(url,o);};assert.equal((await y.status(args,retry)).authenticated,true);assert.equal(reads,2);
 const cap=require('../lib/mcp/pro-server').capabilities();for(const name of ['yield_status','yield_list_domains','yield_list_categories','yield_list_languages','yield_list_authors','yield_create_article','yield_get_article','yield_update_article','yield_list_articles','yield_upload_media_by_url','yield_purge_article_cache'])assert.ok(cap.tools.some(t=>t.name===name),name);
});

test('RC30 WordPress HTTPS site roots, credential isolation, capability and scoped taxonomies',async()=>{
 const w=require('../lib/dashboard/wordpress'),password='ABCDEFGHIJKLMNOPQRSTUVWX';
 for(const v of ['http://example.org','https://127.0.0.1','https://example.org/wp-admin','https://user:pass@example.org','https://example.org?foo=bar'])assert.throws(()=>w.normalizeSite(v));
 assert.equal(w.normalizeSite('https://example.org/blog/'),'https://example.org/blog');for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','100.64.1.1','192.168.1.1','::1'])assert.equal(w.publicIPv4(ip),false);
 assert.equal(w.publicIPv4('8.8.8.8'),true);
 const base='https://wp-fixture.example.org/blog',fixtureUrl=base+'/wp-json/wp/v2';
 const fake=async(url,o)=>{
  assert.ok(url.startsWith(fixtureUrl));assert.equal(o.headers.Authorization,'Basic '+Buffer.from('writer:'+password).toString('base64'));assert.equal(o.redirect,'error');
  const path=url.slice(fixtureUrl.length);let data;
  if(path.startsWith('/users/me'))data={id:7,name:'Fixture author',capabilities:{edit_posts:true,publish_posts:true}};
  else if(path.startsWith('/categories?'))data=[{id:2,name:'Tech'}];
  else if(path.startsWith('/tags?'))data=[{id:3,name:'SEO'}];
  else if(path.startsWith('/media?'))data=[{id:4,title:{rendered:'Cover'}}];
  else if(path==='/categories/2')data={id:2};
  else if(path==='/tags/3')data={id:3};
  else if(path==='/media/4')data={id:4,media_type:'image'};
  else if(path.startsWith('/posts?'))data=[];
  else throw Error('Unexpected path '+path);
  return {ok:true,json:async()=>data,headers:{get:()=>1}};
 };
 const c=await w.saveSite({site:base,label:'WP fixture',username:'writer',password},fake);
 assert.equal(c.canPublish,true);assert.doesNotMatch(JSON.stringify(w.listSites()),/ABCDEFGHIJKLMNOPQRSTUVWX|"username"/);
 assert.equal((await w.status({siteId:c.id},fake)).userId,7);
 const opt=await w.options({siteId:c.id},fake);assert.equal(opt.categories.items[0].id,2);assert.equal(opt.tags.items[0].id,3);assert.equal(opt.media.items[0].id,4);
 await assert.rejects(()=>w.saveSite({id:c.id,site:'https://another.example.org',label:'bad',username:'writer',password},fake),/berbeda/);
 const plain=await w.saveSite({site:'https://plain.example.org',label:'Plain',username:'writer',password,plainPermalinks:true},async(url)=>{assert.equal(new URL(url).searchParams.get('rest_route'),'/wp/v2/users/me');assert.equal(new URL(url).pathname,'/index.php');return {ok:true,json:async()=>({id:8,name:'Plain',capabilities:{edit_posts:true}})};});
 assert.equal(plain.canPublish,false);global.wpFixture={w,siteId:c.id,fake,fixtureUrl,base,plain};
});
test('RC30 independent Muse writing, scheduled WordPress delivery, verified draft promotion and anti-duplicate',async()=>{
 const {w,siteId,fake,fixtureUrl,base}=global.wpFixture,now=Date.now(),scheduledAt=new Date(now+60000).toISOString(),scope={siteId};
 const {jobs}=await w.create({...scope,provider:'muse',mode:'draft',confirm:true,topics:['WP fixture one','WP fixture two'],scheduledAt,intervalMinutes:60,categories:[2],tags:[3],featuredMedia:4},fake,now);
 const x={...scope,id:jobs[0].id},lease=w.claim(x,now);assert.match(lease.prompt,/WP fixture one/);assert.throws(()=>w.complete({...x,leaseToken:'wrong',title:'WP title fixture',body:'Content'},now),/Token/);
 w.complete({...x,leaseToken:lease.leaseToken,title:'WP title fixture',body:'## Heading\n\nContent <script>alert(1)</script>'},now);
 let remote,posts=0,updates=0;
 const api=async(url,o)=>{
  if(url===fixtureUrl+'/posts'&&o.method==='POST'){posts++;const b=JSON.parse(o.body);assert.equal(b.status,'draft');assert.deepEqual(b.categories,[2]);assert.deepEqual(b.tags,[3]);assert.equal(b.featured_media,4);assert.match(b.content,/<h2>Heading<\/h2>/);assert.doesNotMatch(b.content,/<script>/);remote={id:222,slug:b.slug,author:b.author,title:{raw:b.title},content:{raw:b.content},status:'draft',link:base+'/?p=222'};return {ok:true,json:async()=>remote};}
  if(url.startsWith(fixtureUrl+'/posts/222')){if(o.method==='POST'){updates++;assert.equal(JSON.parse(o.body).status,'publish');remote={...remote,status:'publish'};}return {ok:true,json:async()=>remote};}
  return fake(url,o);
 };
 await w.tick({now,fetcher:api});assert.equal(posts,0);
 await w.tick({now:now+60000,fetcher:api});assert.equal(posts,1);assert.equal(w.detail(x).outcome,'remote-draft');
 await w.tick({now:now+61000,fetcher:api});assert.equal(posts,1);
 assert.equal((await w.promote({...x,confirm:true},api)).outcome,'published');assert.equal(updates,1);
 await assert.rejects(()=>w.create({...scope,title:'WP title fixture',body:'Another'},fake,now),/sudah ada/);
 assert.throws(()=>w.detail({...x,siteId:'other'}),/tidak ditemukan/);
 w.cancel({...scope,id:jobs[1].id,confirm:true});
});
test('RC30 WordPress restart/ambiguous response never replays and exact remote identity recovery',async()=>{
 const {w,siteId,fake,fixtureUrl,base}=global.wpFixture,now=Date.now();
 const {jobs:[j]}=await w.create({siteId,title:'WP ambiguous',body:'## Article',mode:'published',confirm:true},fake,now),x={siteId,id:j.id};let sends=0;
 const api=async(url,o)=>{if(url===fixtureUrl+'/posts'){sends++;throw Error('timeout');}return fake(url,o);};
 await w.tick({now,fetcher:api});assert.equal(w.detail(x).status,'uncertain');w.recover();await w.tick({now:now+1000,fetcher:api});assert.equal(sends,1);
 assert.throws(()=>w.schedule({...x,mode:'published',confirm:true},now),/tidak dapat/);
 const get=valid=>async(url,o)=>url.startsWith(fixtureUrl+'/posts/223')?{ok:true,json:async()=>({id:223,slug:j.slug,author:7,title:{raw:j.title},content:{raw:valid?s.renderMarkdown('## Article'):'wrong'},status:'publish',link:base+'/?p=223'})}:fake(url,o);
 await assert.rejects(()=>w.sync({...x,remoteId:223},get(false)),/tidak cocok persis/);
 assert.equal((await w.sync({...x,remoteId:223},get(true))).outcome,'published');
 // Verify recovery is durable even when a process exits during the write.
 const {jobs:[k]}=await w.create({siteId,title:'Interrupted WP job',body:'Body',mode:'draft',confirm:true},fake,now);
 const rows=s.read('wordpress-work',[]);rows.find(r=>r.id===k.id).status='sending';s.write('wordpress-work',rows);w.recover();assert.equal(w.detail({siteId,id:k.id}).status,'uncertain');
});
test('RC30 WordPress dashboard assets, MCP tools and local Blogger copy without secret exposure',async()=>{
 const {w,siteId,fake}=global.wpFixture;
 const {jobs:[j]}=await w.fromBlogger({siteId,accountId:'alpha',blogId:'1',articleId:article.id,mode:'local'},fake);
 const x={siteId,id:j.id};assert.equal(w.detail(x).body,s.getArticle(article.id).body);assert.equal(w.edit({...x,description:'WP excerpt',expectedRevision:j.revision}).status,'ready');
 const data=await req('/dashboard/api/studio/wordpress/sites');assert.equal(data.status,200);assert.doesNotMatch(await data.text(),/ABCDEFGHIJKLMNOPQRSTUVWX/);
 assert.equal((await req('/dashboard/assets/wordpress.js')).status,200);
 assert.equal((await fetch(base+'/dashboard/api/studio/wordpress/sites')).status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:3210,method:'tools/call',params:{name:'wordpress_list_sites',arguments:{}}},{Accept:'application/json, text/event-stream','X-API-Key':key});const text=await r.text();assert.match(text,/WP fixture/);assert.doesNotMatch(text,/ABCDEFGHIJKLMNOPQRSTUVWX/);
});

test('RC31 separate sitemap OAuth scope, property permission and token preservation',async()=>{
 const im=require('../lib/dashboard/index-monitor'),redirect='http://localhost:1826/api/accounts/_callback',old=cfg.getAccountCredentials('alpha');
 let state,verifier;const oauth=()=>({generateAuthUrl:o=>{assert.deepEqual(o.scope,[im.SCOPE]);assert.equal(o.code_challenge_method,'S256');state=o.state;return 'https://accounts.google.com/fixture';},getToken:async o=>{verifier=o.codeVerifier;return {tokens:{refresh_token:'index-fixture-secret',scope:im.SCOPE}};}});
 im.startOAuth({label:'Index fixture'},redirect,oauth);assert.ok(im.isPending(state));const out=await im.finishOAuth(state,'code',redirect,oauth);assert.ok(verifier);assert.equal(im.isPending(state),false);
 await assert.rejects(()=>im.finishOAuth(state,'code',redirect,oauth),/State/);assert.deepEqual(cfg.getAccountCredentials('alpha'),old);
 assert.doesNotMatch(JSON.stringify(im.listConnections()),/index-fixture-secret/);
 const connectionId=out.id,prefix='https://index-fixture.example.org/',siteUrl='sc-domain:index-fixture.example.org',sitemapUrl=prefix+'sitemap.xml';
 let submits=0,gets=0,inspections=0,registered=false;
 const factory=id=>{assert.equal(id,connectionId);return {sites:{list:async()=>({data:{siteEntry:[{siteUrl,permissionLevel:'siteOwner'},{siteUrl:'sc-domain:restricted.example.org',permissionLevel:'siteRestrictedUser'}]}})},sitemaps:{get:async a=>{gets++;assert.equal(a.siteUrl,siteUrl);assert.equal(a.feedpath,sitemapUrl);if(!registered)throw {response:{status:404}};return {data:{lastDownloaded:'2026-12-27T12:00:00Z',errors:'0',warnings:'0'}};},submit:async a=>{submits++;assert.equal(a.feedpath,sitemapUrl);registered=true;return {data:''};}},urlInspection:{index:{inspect:async a=>{inspections++;assert.equal(a.requestBody.siteUrl,siteUrl);assert.ok(a.requestBody.inspectionUrl.startsWith(prefix));return {data:{inspectionResult:{indexStatusResult:{verdict:a.requestBody.inspectionUrl.endsWith('wp')?'NEUTRAL':'PASS',coverageState:'Fixture status'}}}};}}}};};
 assert.equal((await im.properties({connectionId},factory)).properties.length,1);
 const now=Date.now();
 await assert.rejects(()=>im.bind({connectionId,prefix,siteUrl,sitemapUrl:'https://evil.example.org/sitemap.xml',confirm:true},factory,now),/prefix/);
 await assert.rejects(()=>im.bind({connectionId,prefix,siteUrl,sitemapUrl},factory,now),/Konfirmasi/);
 const b=await im.bind({connectionId,prefix,siteUrl,sitemapUrl,confirm:true},factory,now);assert.equal(b.enabled,true);
 global.indexFixture={im,b,prefix,factory,now,counts:()=>({submits,gets,inspections})};
});
test('RC31 discovery only confirmed published posts across three platforms; one sitemap submit, paced URL inspection',async()=>{
 const {im,b,prefix,factory,now,counts}=global.indexFixture;
 const extend=(store,rows)=>s.write(store,[...s.read(store,[]),...rows]);
 extend('articles',[{id:'idx-b',title:'Blog published',status:'published',remoteStatus:'published',remoteUrl:prefix+'blog'},{id:'idx-draft',title:'Draft',status:'draft',remoteStatus:'draft',remoteUrl:prefix+'draft'}]);
 extend('wordpress-work',[{id:'idx-w',title:'WP published',status:'sent',remoteStatus:'publish',url:prefix+'wp'},{id:'idx-w-draft',title:'WP draft',status:'sent',remoteStatus:'draft',url:prefix+'wp-draft'}]);
 extend('yield-work',[{id:'idx-y',title:'Yield approved',status:'sent',remoteStatus:'published',moderationStatus:'approved',url:prefix+'yield'},{id:'idx-y-pending',title:'Pending moderation',status:'sent',remoteStatus:'published',moderationStatus:'pending',url:prefix+'pending'}]);
 assert.equal(im.discover(now),3);assert.equal(im.discover(now),0);assert.deepEqual(new Set(im.list({bindingId:b.id}).jobs.map(x=>x.platform)),new Set(['blogger','wordpress','yield']));
 for(let i=0;i<3;i++)await im.tick({now:now+i,factory});assert.deepEqual(counts(),{submits:1,gets:1,inspections:0});
 await im.tick({now:now+60000,factory});assert.equal(counts().inspections,0);
 for(let i=0;i<3;i++)await im.tick({now:now+86400000+5+i,factory});
 assert.equal(counts().submits,1);assert.equal(counts().inspections,3);const rows=im.list({bindingId:b.id}).jobs;
 assert.equal(rows.filter(x=>x.status==='indexed').length,2);assert.equal(rows.find(x=>x.platform==='wordpress').status,'not-indexed');
 // Three later inspections are bounded; only one submit ever.
 let t=now+86400000+10;for(const days of [3,7,14]){t+=days*86400000+100;await im.tick({now:t,factory});}
 const review=im.list({bindingId:b.id}).jobs.find(x=>x.platform==='wordpress');assert.equal(review.status,'needs-review');assert.equal(review.attempts,4);assert.equal(counts().submits,1);
 assert.throws(()=>im.resume({bindingId:b.id,jobId:review.id},t),/konfirmasi/i);assert.equal(im.resume({bindingId:b.id,jobId:review.id,confirm:true},t).status,'waiting-sitemap');
 im.toggle({id:b.id,enabled:false});const before=counts().inspections;await im.tick({now:t+60000,factory});assert.equal(counts().inspections,before);
});
test('RC31 authenticated dashboard and MCP monitoring show masked credentials, no direct indexing API',async()=>{
 const r=await req('/dashboard/api/studio/index-monitor/connections');assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/index-fixture-secret/);
 assert.equal((await req('/dashboard/assets/index-monitor.js')).status,200);assert.equal((await fetch(base+'/dashboard/api/studio/index-monitor/jobs')).status,401);
 const tool=await req('/mcp',{jsonrpc:'2.0',id:3211,method:'tools/call',params:{name:'index_monitor_list_jobs',arguments:{}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(tool.status,200);const result=await tool.text();assert.match(result,/waiting-sitemap/);assert.doesNotMatch(result,/index-fixture-secret/);
});
test('RC31 Yield moderation is checked by known ID before discovering new approved URL',async()=>{
 const {im,b,prefix,now}=global.indexFixture;im.toggle({id:b.id,enabled:true});
 const row={id:'idx-y-poll',title:'Yield to approve',status:'sent',remoteStatus:'published',moderationStatus:'pending',url:prefix+'yield-poll',connectionId:'fixture-yield',domainId:9,remoteId:999};
 s.write('yield-work',[...s.read('yield-work',[]),row]);let calls=0;
 assert.equal(await im.refreshPendingYield(now,async a=>{calls++;assert.deepEqual(a,{connectionId:'fixture-yield',domainId:9,id:row.id,remoteId:999});}),true);
 assert.equal(await im.refreshPendingYield(now+1000,async()=>{throw Error('too soon');}),false);
 assert.equal(im.discover(now),0);
 await im.refreshPendingYield(now+3600000,async()=>{calls++;s.write('yield-work',s.read('yield-work',[]).map(x=>x.id===row.id?{...x,moderationStatus:'approved'}:x));});
 assert.equal(calls,2);assert.equal(im.discover(now+3600000),1);assert.ok(im.list({bindingId:b.id}).jobs.some(x=>x.articleId===row.id));
});

test('longform dashboard routes secure and independent from Blogger; MCP tools visible',async()=>{
 const r=await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Independent novel'});assert.equal(r.status,200);const p=await r.json();assert.equal(p.type,'novel');assert.equal((await req('/dashboard/assets/longform.js')).status,200);
 assert.equal((await fetch(base+'/dashboard/api/studio/longform/detail?projectId='+p.id)).status,401);
 const result=await req('/mcp',{jsonrpc:'2.0',id:3212,method:'tools/call',params:{name:'longform_list_projects',arguments:{type:'novel'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);assert.match(await result.text(),/Independent novel/);
});
test('RC34 dashboard and authenticated MCP create project-level architecture without existing chapter',async()=>{
 const r=await req('/dashboard/api/studio/longform/create',{type:'book',title:'Original Book Architecture'});assert.equal(r.status,200);const p=await r.json();
 const ctxUrl='/dashboard/api/studio/longform/architecture-context?projectId='+p.id;
 assert.equal((await fetch(base+ctxUrl)).status,401);assert.equal((await req(ctxUrl)).status,200);
 const result=await req('/mcp',{jsonrpc:'2.0',id:3411,method:'tools/call',params:{name:'longform_create_architecture_task',arguments:{projectId:p.id,revision:p.revision,structure:'how-to',chapterCount:1,scenesPerChapter:0}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);assert.match(await result.text(),/architecture/);
 const tasks=await(await req('/dashboard/api/studio/longform/tasks?projectId='+p.id)).json();assert.equal(tasks[0].status,'pending');assert.equal(tasks[0].action,'architecture');assert.equal(tasks[0].config.scenesPerChapter,0);
 const html=await(await req('/')).text();assert.match(html,/lf-book-archGenerate/);assert.match(html,/lf-novel-archGenerate/);
});
test('RC35 canon and continuity dashboard + MCP are scoped and read-only audits',async()=>{
 const p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Canon fixture'})).json();
 const saved=await req('/dashboard/api/studio/longform/canon-save',{projectId:p.id,revision:p.revision,kind:'character',title:'Mira',pinned:true});assert.equal(saved.status,200);const next=await saved.json();
 const auditUrl='/dashboard/api/studio/longform/canon-audit?projectId='+p.id;assert.equal((await fetch(base+auditUrl)).status,401);assert.equal((await(await req(auditUrl)).json()).entries,1);
 const result=await req('/mcp',{jsonrpc:'2.0',id:3511,method:'tools/call',params:{name:'longform_list_canon',arguments:{projectId:p.id}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);assert.match(await result.text(),/Mira/);
 const noChapter=await req('/dashboard/api/studio/longform/continuity-task',{projectId:p.id,revision:next.revision,chapterIds:['not-real']});assert.equal(noChapter.status,404);
 const html=await(await req('/')).text();assert.match(html,/lf-book-continuityGenerate/);assert.match(html,/lf-novel-canonSave/);
});
test('RC36 batch endpoints and MCP create scoped sequential work with explicit auto-save',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Batch fixture'})).json();p=await(await req('/dashboard/api/studio/longform/outline',{projectId:p.id,revision:p.revision,chapters:[{title:'Intro'}]})).json();
 const url='/dashboard/api/studio/longform/batches?projectId='+p.id;assert.equal((await fetch(base+url)).status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:3611,method:'tools/call',params:{name:'longform_create_batch',arguments:{projectId:p.id,revision:p.revision,chapterIds:[p.chapters[0].id],autoApply:true}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/running/);
 const batches=await(await req(url)).json();assert.equal(batches.length,1);assert.equal(batches[0].items[0].state,'queued');
 const paused=await req('/dashboard/api/studio/longform/batch-control',{projectId:p.id,batchId:batches[0].id,action:'pause'});assert.equal((await paused.json()).status,'paused');const html=await(await req('/')).text();assert.match(html,/lf-book-batchStart/);assert.match(html,/lf-novel-batchStart/);
});
test('RC37 cover prompt and list authenticated, available via dashboard and Muse',async()=>{
 const p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Cover novel',author:'Writer',subtitle:'Subtitle'})).json();
 const url='/dashboard/api/studio/longform/covers?projectId='+p.id;
 assert.equal((await fetch(base+url)).status,401);
 assert.deepEqual(await(await req(url)).json(),[]);
 const prompt=await(await req('/dashboard/api/studio/longform/cover-prompt?projectId='+p.id+'&platform=kdp')).json();
 assert.equal(prompt.size.width,1600);assert.equal(prompt.size.height,2560);assert.match(prompt.prompt,/Cover novel/);
 const file=await fetch(base+'/dashboard/api/studio/longform/cover-file?projectId='+p.id+'&coverId=missing');assert.equal(file.status,401);
 const result=await req('/mcp',{jsonrpc:'2.0',id:3711,method:'tools/call',params:{name:'longform_cover_prompt',arguments:{projectId:p.id,platform:'quarterfull'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);assert.match(await result.text(),/not a|verify destination/i);
 const html=await(await req('/')).text();assert.match(html,/lf-novel-coverCanvas/);assert.match(html,/lf-book-destination/);assert.match(html,/value="humanize"/);
});
test('RC38 formatting routes protected, Muse tools scoped, print preview has strict CSP',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'book',title:'Print book',author:'Writer'})).json();p=await(await req('/dashboard/api/studio/longform/outline',{projectId:p.id,revision:p.revision,chapters:[{title:'One'}]})).json();p=await(await req('/dashboard/api/studio/longform/chapter',{projectId:p.id,revision:p.revision,chapterId:p.chapters[0].id,body:'Body text'})).json();
 const url='/dashboard/api/studio/longform/print?projectId='+p.id;assert.equal((await fetch(base+url)).status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:3801,method:'tools/call',params:{name:'longform_save_formatting',arguments:{projectId:p.id,revision:p.revision,settings:{trim:'5x8',dedication:'My readers'}}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/My readers/);
 const print=await req(url);assert.equal(print.status,200);assert.match(print.headers.get('content-security-policy'),/default-src 'none'/);assert.match(await print.text(),/My readers/);
 const html=await(await req('/')).text();assert.match(html,/lf-novel-fmtSave/);assert.match(html,/lf-book-fmtPrint/);
});
test('RC39 director authenticated routes and existing MCP authorization expose bounded workflow',async()=>{
 const p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Director demo'})).json(),url='/dashboard/api/studio/longform/directors?projectId='+p.id;
 assert.equal((await fetch(base+url)).status,401);
 const result=await req('/mcp',{jsonrpc:'2.0',id:3901,method:'tools/call',params:{name:'longform_create_director',arguments:{projectId:p.id,revision:p.revision,chapterCount:2,mode:'review',confirm:true}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);
 const rows=await(await req(url)).json();assert.equal(rows.length,1);assert.equal(rows[0].provider,'muse');assert.equal(rows[0].stage,'outline');
 const detail=await(await req('/dashboard/api/studio/longform/director-detail?projectId='+p.id+'&directorId='+rows[0].id)).json();assert.equal(detail.status,'running');
 const html=await(await req('/')).text();assert.match(html,/lf-novel-directorStart/);assert.match(html,/lf-book-directorStart/);
});
test('RC40 memory authenticated route and MCP structured save',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Memory novel'})).json();p=await(await req('/dashboard/api/studio/longform/outline',{projectId:p.id,revision:p.revision,chapters:[{title:'A'}]})).json();p=await(await req('/dashboard/api/studio/longform/chapter',{projectId:p.id,revision:p.revision,chapterId:p.chapters[0].id,body:'Original text'})).json();
 const url='/dashboard/api/studio/longform/memory?projectId='+p.id;assert.equal((await fetch(base+url)).status,401);
 const result=await req('/mcp',{jsonrpc:'2.0',id:4001,method:'tools/call',params:{name:'longform_save_memory',arguments:{projectId:p.id,revision:p.revision,chapterId:p.chapters[0].id,memory:{summary:'Memory text',openThreads:['The clue']}}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);const data=await(await req(url)).json();assert.equal(data.chapters[0].status,'current');assert.equal(data.threads.open[0].label,'The clue');
 const html=await(await req('/')).text();assert.match(html,/lf-novel-memGenerate/);assert.match(html,/lf-book-directorMemory/);
});
test('RC41 authenticated styles and MCP reuse in article revision and project',async()=>{
 const url='/dashboard/api/studio/writing-styles';assert.equal((await fetch(base+url)).status,401);
 const response=await req('/mcp',{jsonrpc:'2.0',id:4101,method:'tools/call',params:{name:'save_writing_style',arguments:{name:'RC41 editorial profile',voice:'Warm and precise'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(response.status,200);
 const profiles=(await(await req(url)).json()).profiles,profile=profiles.find(x=>x.name==='RC41 editorial profile');assert.ok(profile);
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'book',title:'Style book'})).json();
 p=await(await req('/dashboard/api/studio/longform/style-bind',{projectId:p.id,revision:p.revision,styleProfileId:profile.id})).json();assert.equal(p.writingStyle.voice,'Warm and precise');
 const rw=require('../lib/dashboard/rewrite'),t={accountId:'alpha',blogId:'1'},r=rw.create({...t,title:'Original',body:'An original article with 10 examples.',authorizedSource:true,mode:'naturalize',styleProfileId:profile.id});
 assert.match(r.prompt,/Warm and precise/);const v=rw.save({...t,id:r.id,body:'An original article with 11 examples.'});assert.deepEqual(rw.compare({...t,id:r.id,versionId:v.id}).readability.changedNumbers,{removed:['10'],added:['11']});
 const html=await(await req('/')).text();assert.match(html,/lf-novel-styleSave/);assert.match(html,/lf-book-styleBind/);assert.match(html,/rewrite-style/);
});
test('RC42 quality routes and MCP use existing authentication and scoped queue',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Quality demo'})).json();p=await(await req('/dashboard/api/studio/longform/outline',{projectId:p.id,revision:p.revision,chapters:[{title:'One'}]})).json();p=await(await req('/dashboard/api/studio/longform/chapter',{projectId:p.id,revision:p.revision,chapterId:p.chapters[0].id,body:'Original chapter'})).json();
 const response=await req('/mcp',{jsonrpc:'2.0',id:4201,method:'tools/call',params:{name:'longform_quality_review',arguments:{projectId:p.id,revision:p.revision,chapterId:p.chapters[0].id}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(response.status,200);
 const url='/dashboard/api/studio/longform/tasks?projectId='+p.id;assert.equal((await fetch(base+url)).status,401);const ts=await(await req(url)).json();assert.equal(ts[0].action,'quality-review');assert.equal(ts[0].status,'pending');
 const html=await(await req('/')).text();assert.match(html,/lf-novel-qualityReview/);assert.match(html,/lf-book-directorAutoRevise/);
});
test('RC43 manuscript routes authenticated and MCP preview creates no project',async()=>{
 const input={filename:'novel.txt',text:'Chapter 1\nA sentence.'},url='/dashboard/api/studio/longform/import-preview';
 const blocked=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});assert.equal(blocked.status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:4301,method:'tools/call',params:{name:'longform_preview_import',arguments:input}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/Chapter 1/);
 const plan=await(await req(url,input)).json();const p=await(await req('/dashboard/api/studio/longform/import-commit',{...input,digest:plan.digest,mode:'new',type:'novel',selected:[{index:1}],origin:'manual',authorizedSource:true,confirm:true})).json();assert.equal(p.chapters[0].body,'A sentence.');
 const html=await(await req('/')).text();assert.match(html,/lf-novel-importPreview/);assert.match(html,/lf-book-importCommit/);
});
test('RC44 authenticated project research, blog dossier lookup/import and disclaimer MCP template',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'book',title:'Research demo'})).json();
 const target={accountId:'alpha',blogId:'1'},research=require('../lib/dashboard/research'),d=research.save({...target,topic:'RC44 calibration',sources:[{url:'https://example.org/rc44',title:'Reference',notes:'Source notes'}]});
 assert.equal(research.search({...target,query:'RC44'})[0].id,d.id);
 const u='/dashboard/api/studio/longform/knowledge?projectId='+p.id;assert.equal((await fetch(base+u)).status,401);
 p=await(await req('/dashboard/api/studio/longform/knowledge-import',{projectId:p.id,revision:p.revision,...target,dossierId:d.id,confirm:true})).json();assert.equal(p.knowledge[0].url,'https://example.org/rc44');
 assert.equal((await(await req(u)).json()).length,1);
 const r=await req('/mcp',{jsonrpc:'2.0',id:4401,method:'tools/call',params:{name:'longform_generate_disclaimer',arguments:{projectId:p.id,category:'fiction',language:'en'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/work of fiction/);
 const html=await(await req('/')).text();assert.match(html,/lf-book-disclaimerGenerate/);assert.match(html,/lf-novel-kbSave/);assert.match(html,/research-search/);
});
test('RC45 language and profile settings, precedence and authenticated dashboard',async()=>{
 const lang=require('../lib/dashboard/content-language'),e=require('../lib/dashboard/editorial');
 const path='/dashboard/api/studio/content-language';assert.equal((await req(path,undefined,{Cookie:''})).status,401);
 let r=await req(path);assert.equal(r.status,200);let data=await r.json();assert.equal(data.defaultCode,'en');assert.deepEqual(data.choices.slice(0,2).map(x=>x.code),['en','id']);
 try{await req(path,{defaultCode:'id'});assert.match(e.prepare({topic:'Sample'}).prompt,/Bahasa Indonesia/);
 r=await req('/dashboard/api/studio/ai-workflows',{name:'Short article',kind:'skill',scope:'article',instructions:'Use clear examples',language:'fr',words:600});assert.equal(r.status,200);const profile=await r.json();
 let brief=e.prepare({topic:'Sample',workflowId:profile.id});assert.equal(brief.language,'fr');assert.match(brief.prompt,/Français/);assert.match(brief.prompt,/Use clear examples/);assert.equal(brief.words,600);
 brief=e.prepare({topic:'Sample',workflowId:profile.id,language:'en'});assert.equal(brief.language,'en');assert.match(brief.prompt,/in English/);
 assert.equal((await req('/dashboard/assets/content-settings.js')).status,200);
 }finally{lang.save({defaultCode:'en'});}
});
test('RC46 illustration dashboard and MCP routes require auth, prompt is scoped',async()=>{
 let p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'Illustration test',author:'Writer'})).json();p=await(await req('/dashboard/api/studio/longform/outline',{projectId:p.id,revision:p.revision,chapters:[{title:'One'}]})).json();
 const path='/dashboard/api/studio/longform/illustrations?projectId='+p.id;assert.equal((await fetch(base+path)).status,401);assert.deepEqual(await(await req(path)).json(),[]);
 const result=await req('/mcp',{jsonrpc:'2.0',id:4601,method:'tools/call',params:{name:'longform_illustration_prompt',arguments:{projectId:p.id,chapterId:p.chapters[0].id,instruction:'A forest'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(result.status,200);assert.match(await result.text(),/A forest/);
 const html=await(await req('/')).text();assert.match(html,/lf-book-illGenerate/);assert.match(html,/lf-novel-illSave/);
});
test('RC47 authenticated Market Research, MCP and article keyword/dossier transfer',async()=>{
 const m=require('../lib/dashboard/market-research'),kw=require('../lib/dashboard/keywords'),research=require('../lib/dashboard/research');
 const url='/dashboard/api/studio/market/list';assert.equal((await fetch(base+url)).status,401);
 const payload={name:'RC47 Article niche',type:'article',language:'id',region:'Indonesia',niche:'Calibration',ideas:[{keyword:'RC47 calibration',topic:'RC47 Calibration guide',intent:'informational',angle:'Practical original explanation'}],comparables:[{title:'Reference',url:'https://example.org/rc47',observedOn:'2026-12-28',notes:'Research note'}]};
 const r=await req('/mcp',{jsonrpc:'2.0',id:4701,method:'tools/call',params:{name:'save_market_research',arguments:payload}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/RC47 Article niche/);
 const d=m.list({type:'article'}).find(x=>x.name===payload.name),a={id:d.id,revision:d.revision,keyword:'RC47 calibration',accountId:'alpha',blogId:'1',confirm:true};
 const bank=await(await req('/dashboard/api/studio/market/bank',a)).json();assert.equal(bank.rows[0].interest,null);assert.equal(kw.list(a).some(x=>x.id===bank.id),true);
 const dossier=await(await req('/dashboard/api/studio/market/dossier',a)).json();assert.equal(research.get({...a,id:dossier.id}).sources[0].reviewedBySubmitter,false);assert.equal(dossier.topic,'RC47 Calibration guide');assert.equal((await req('/dashboard/api/studio/market/bank',{...a,accountId:'beta'})).status,404);
 const h=await(await req('/')).text();assert.match(h,/view-market-research/);assert.equal((await req('/dashboard/assets/market-research.js')).status,200);
});
test('RC48 authenticated Series Manager and Muse tool registration',async()=>{
 const url='/dashboard/api/studio/series/list';assert.equal((await fetch(base+url)).status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:4801,method:'tools/call',params:{name:'save_longform_series',arguments:{name:'RC48 Test Series',type:'novel'}}},{Accept:'application/json, text/event-stream','X-API-Key':key});
 assert.equal(r.status,200);assert.match(await r.text(),/RC48 Test Series/);
 const data=await(await req(url)).json();const x=data.find(v=>v.name==='RC48 Test Series');assert.ok(x);
 const v=await(await req('/dashboard/api/studio/series/create-volume',{seriesId:x.id,revision:x.revision,title:'Volume 1',confirm:true})).json();assert.equal(v.project.title,'Volume 1');assert.equal(v.series.volumes[0].number,1);
 const h=await(await req('/')).text();assert.match(h,/view-series/);assert.equal((await req('/dashboard/assets/series.js')).status,200);
});
test('RC49 authenticated publishing center and Muse status tools',async()=>{
 const p=await(await req('/dashboard/api/studio/longform/create',{type:'novel',title:'RC49 publishing'})).json();
 const url='/dashboard/api/studio/book-publishing/inspect?projectId='+p.id;assert.equal((await fetch(base+url)).status,401);
 const r=await req('/mcp',{jsonrpc:'2.0',id:4901,method:'tools/call',params:{name:'inspect_book_publishing',arguments:{projectId:p.id}}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);assert.match(await r.text(),/google-play-books/);
 const x=await(await req('/dashboard/api/studio/book-publishing/settings',{projectId:p.id,revision:0,kdpSelect:'not-enrolled'})).json();assert.equal(x.revision,1);
 const rec=await(await req('/dashboard/api/studio/book-publishing/record',{projectId:p.id,revision:1,projectRevision:p.revision,platform:'google-play-books',status:'planned',confirm:true})).json();assert.equal(rec.records['google-play-books'].status,'planned');
 const h=await(await req('/')).text();assert.match(h,/view-book-publishing/);assert.equal((await req('/dashboard/assets/book-publishing.js')).status,200);
});

test('RC51–55 MCP replay, structured errors, metadata, pagination, health, groups and scoped workflow',async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const client=new Client({name:'rc55-test',version:'1.0.0'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{'X-API-Key':key}}});
 const scope={accountId:'alpha',blogId:'1'},call=(name,args={})=>client.callTool({name,arguments:args});
 try{
  await client.connect(transport);
  const args={...scope,title:'RC55 metadata unique',body:'Body',slug:'rc55-metadata',featuredImageUrl:'https://example.org/image.jpg',affiliateLinks:[{url:'https://example.org/product',label:'Product'}],affiliateDisclosure:'Affiliate notice',scheduledAt:'2028-01-01T08:00:00+07:00',idempotencyKey:'rc55-create'};
  const first=await call('create_draft',args),a=first.structuredContent.data;
  assert.deepEqual(a,JSON.parse(first.content[0].text));assert.equal(a.status,'draft');assert.equal(a.slug,args.slug);assert.equal(a.scheduledAt,'2028-01-01T01:00:00.000Z');
  assert.equal((await call('create_draft',{...args})).structuredContent.data.id,a.id);
  assert.equal(s.listArticles().filter(x=>x.title===args.title).length,1);
  assert.equal((await call('create_draft',{...args,title:'different'})).structuredContent.error.code,'IDEMPOTENCY_CONFLICT');
  assert.equal((await call('get_idempotency_status',{tool:'create_draft',idempotencyKey:args.idempotencyKey})).structuredContent.data.state,'completed');
  assert.equal((await call('create_draft',{...scope,title:'bad link',body:'body',featuredImageUrl:'javascript:alert(1)'})).structuredContent.error.code,'INVALID_ARGUMENT');
  const updated=(await call('update_article',{...scope,id:a.id,body:'Changed'})).structuredContent.data;assert.equal(updated.slug,args.slug);
  await call('create_draft',{...scope,title:'RC55 metadata another',body:'second'});
  const pag=(await call('list_articles',{...scope,query:'RC55 metadata',limit:1})).structuredContent.data;
  assert.equal(pag.total,2);assert.equal(pag.articles.length,1);assert.ok(pag.nextCursor);
  const page2=(await call('list_articles',{...scope,query:'RC55 metadata',limit:1,cursor:pag.nextCursor})).structuredContent.data;
  assert.notEqual(page2.articles[0].id,pag.articles[0].id);assert.equal(page2.nextCursor,null);
  assert.equal((await call('list_articles',{accountId:'beta',blogId:'2',query:'RC55 metadata',cursor:pag.nextCursor})).isError,true);
  assert.ok(Array.isArray((await call('list_articles',scope)).structuredContent.data));
  const h=(await call('health_check')).structuredContent.data;assert.equal(h.storageWritable,true);assert.equal(h.bloggerAccounts,2);assert.equal(h.remoteConnectivityVerified,false);
  const groups=(await call('list_tool_groups',{group:'blogger'})).structuredContent.data;assert.equal(groups.groups.reduce((n,g)=>n+g.count,0),351);assert.ok(groups.tools.some(x=>x.name==='create_draft'));assert.ok(!groups.tools.some(x=>x.name==='publish_social_now'));
  const w=(await call('get_publishing_workflow_status',{...scope,articleId:a.id})).structuredContent.data;assert.equal(w.article.id,a.id);assert.equal(w.article.remoteUrl,null);assert.equal(w.remoteConnectivityVerified,false);
  assert.equal((await call('get_publishing_workflow_status',{accountId:'beta',blogId:'2',articleId:a.id})).isError,true);
 }finally{await client.close();}
});
test('RC51 journal blocks concurrent retry, replays successful result and caches uncertain failures',async()=>{
 const r=require('../lib/mcp/reliability');let calls=0,release;
 const args={id:'fake-remote',idempotencyKey:'rc55-concurrent'};
 const pending=r.execute('send_draft',args,async()=>{calls++;await new Promise(resolve=>release=resolve);return {remoteId:'fake'};});
 await assert.rejects(()=>r.execute('send_draft',args,()=>{calls++;}),e=>e.toolCode==='REQUEST_IN_PROGRESS');
 release();await pending;
 assert.deepEqual(await r.execute('send_draft',args,()=>{calls++;}),{remoteId:'fake'});assert.equal(calls,1);
 const failed={id:'fake-remote',idempotencyKey:'rc55-timeout'};
 await assert.rejects(()=>r.execute('publish_article',failed,()=>{throw Error('secret upstream');}),e=>e.toolCode==='UNCERTAIN_PUBLISH'&&!e.message.includes('secret'));
 await assert.rejects(()=>r.execute('publish_article',failed,()=>{calls++;}),e=>e.toolCode==='UNCERTAIN_PUBLISH');assert.equal(calls,1);
});

test('RC63 publish normalizes duplicate title, headings and explicit featured image without editing local source',async()=>{
 const t={accountId:'beta',blogId:'2'},title='An Original & Useful Title',image='https://img.example.com/hero.jpg';
 const body='# An Original &amp; Useful Title\n\n### Different opening\n\nIntro paragraph.\n\n![Specific alt]('+image+')\n\n# More details\n\n```html\n<h1>Example</h1>\n```';
 const a=s.saveArticle({...t,title,body,featuredImageUrl:image});let html;
 const fake=()=>({posts:{insert:async x=>{html=x.requestBody.content;return{data:{id:'rc63-render',url:'https://example.org/rc63-render'}};}}});
 await s.publishArticle(a.id,'draft',fake);
 assert.match(html,/^<p(?: [^>]*)?><img[^>]*alt="Specific alt"/);assert.doesNotMatch(html,/<h1>/);assert.doesNotMatch(html,/An Original/);assert.match(html,/<h2(?: [^>]*)?>Different opening<\/h2>/);assert.match(html,/<h2(?: [^>]*)?>More details<\/h2>/);assert.match(html,/&lt;h1&gt;Example&lt;\/h1&gt;/);assert.equal((html.match(/hero\.jpg/g)||[]).length,1);assert.equal(s.getArticle(a.id).body,body);
 const wp=s.renderArticle({title:'Title',body:'<h1>Title</h1><h3>New</h3>\n\nText'});assert.match(wp.html,/<h2>New<\/h2>/);assert.doesNotMatch(wp.html,/<h1>/);
 const missing=s.renderArticle({title,body:'Intro',featuredImageUrl:image},{hero:true});assert.equal(missing.changes.featuredImage,'inserted');assert.match(missing.html,/^<p(?: [^>]*)?><img/);
 const op=require('../lib/dashboard/operations').dryRun({...t,articleId:a.id});assert.equal(op.formatChanges.removedTitle,1);
});
test('RC63 Blogger LIVE metadata pagination feeds scoped suggestions, audit and preview without importing posts',async()=>{
 const t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'},idx=require('../lib/dashboard/remote-link-index'),il=require('../lib/dashboard/internal-links'),before=s.listArticles().length;
 const item=(id,title,status='LIVE',blogId='1')=>({id,title,status,blog:{id:blogId},url:'https://example.org/'+id,labels:['Energy']});
 const otherBefore=idx.status(other).count;let calls=0;
 const fake=()=>({posts:{list:async p=>{calls++;assert.deepEqual(p.status,['live']);assert.equal(p.fetchBodies,false);return {data:p.pageToken?{items:[item('old-energy','Energy saving guide'),item('draft-energy','Energy draft','DRAFT'),item('cross-blog','Energy other','LIVE','2')]}:{items:[item('old-utility','Utility bills guide')],nextPageToken:'page2'}};}}});
 assert.equal((await idx.sync(t,fake)).count,2);assert.equal(calls,2);assert.equal(s.listArticles().length,before);assert.equal(idx.status(other).count,otherBefore);
 const a=s.saveArticle({...t,title:'Utility bills and energy saving',body:'Utility bills can change.\n\nEnergy saving guide can help.\n\n[Existing](https://example.org/old-utility)'});
 const args={...t,id:a.id},audit=il.audit(args);assert.equal(audit.links[0].kind,'known-article');assert.equal(audit.summary.unknown,0);
 const suggestions=il.suggest(args).suggestions;assert.ok(suggestions.some(x=>x.title==='Energy saving guide'));assert.ok(!suggestions.some(x=>/draft|other|Utility bills guide/.test(x.title)));
 const targetIds=[suggestions.find(x=>x.title==='Energy saving guide').id],preview=il.preview({...args,targetIds,placement:'inline'});assert.equal(preview.added.length,1);assert.match(preview.body,/\[Energy saving guide\]/);
 await assert.rejects(()=>idx.sync(t,()=>({posts:{list:async()=>{throw Error('offline');}}})));assert.equal(idx.status(t).count,2);
 const response=await req('/dashboard/api/studio/internal-links/index?'+new URLSearchParams(t));assert.equal((await response.json()).count,2);
 await assert.rejects(()=>idx.sync(t,()=>({posts:{list:async()=>({data:{items:[]}})}})),/menyusut/);assert.equal(idx.status(t).count,2);await idx.sync({...t,confirmShrink:true},()=>({posts:{list:async()=>({data:{items:[]}})}}));assert.equal(idx.status(t).count,0);assert.throws(()=>il.apply({...args,targetIds,placement:'inline',previewToken:preview.previewToken}),/blog ini/);
});

test('RC64 article humanizer compares factual tokens and requires explicit version preview, preserves source and safe metadata',async()=>{
 const t={accountId:'beta',blogId:'2'},rw=require('../lib/dashboard/rewrite');
 const a=s.saveArticle({...t,title:'Humanizer test',body:'Original with 25 examples. [Ref](https://example.org/ref).',featuredImageUrl:'https://example.org/image.jpg',slug:'humanizer-test'});
 const x=rw.humanizeCreate({...t,articleId:a.id,language:'en'}),ctx={...t,id:x.id};
 const v=rw.save({...ctx,body:'Revised with 30 examples.',origin:'muse'}),args={...ctx,versionId:v.id};
 const c=rw.humanizeCompare(args);assert.deepEqual(c.readability.changedNumbers,{removed:['25'],added:['30']});assert.equal(c.missingUrls.length,1);
 assert.throws(()=>rw.humanizeApply({...args,action:'new-draft'}),/konfirmasi/i);
 assert.throws(()=>rw.humanizeApply({...args,action:'new-draft',confirm:true,previewToken:'bad'}),/preview/i);
 const applied=rw.humanizeApply({...args,action:'new-draft',confirm:true,previewToken:c.previewToken}),draft=s.getArticle(applied.articleId);
 assert.equal(draft.featuredImageUrl,a.featuredImageUrl);assert.equal(draft.slug,undefined);assert.equal(draft.status,'draft');assert.equal(s.getArticle(a.id).body,a.body);
 assert.throws(()=>rw.humanizeCompare({...args,accountId:'alpha',blogId:'1'}),/tidak ditemukan/);
});
test('RC64 FAQ schema only generated from visible article, opt-in, stale checks, sanitization and local scope',async()=>{
 const t={accountId:'beta',blogId:'2'},faq=require('../lib/dashboard/article-faq');
 const a=s.saveArticle({...t,title:'FAQ test',body:'## Introduction\n\nSome prose.\n\n## FAQ\n\n### What is this?\n\nA useful answer with &lt;script&gt; as text.\n\n### How long?\n\nAbout 10 minutes.\n\n## Conclusion\n\nNot an FAQ.\n\n<script>alert(1)</script>'}),args={...t,id:a.id};
 const p=faq.preview(args);assert.equal(p.valid,true);assert.equal(p.questionCount,2);assert.equal(p.enabled,false);assert.doesNotMatch(s.renderArticle(a).html,/application\/ld\+json/);
 assert.equal(p.schema.mainEntity[1].acceptedAnswer.text,'About 10 minutes.');
 assert.throws(()=>faq.set({...args,enabled:true,previewToken:p.previewToken}),/Konfirmasi/);
 assert.throws(()=>faq.preview({...args,accountId:'alpha',blogId:'1'}),/tidak ditemukan/);
 const enabled=faq.set({...args,enabled:true,confirm:true,previewToken:p.previewToken});assert.equal(enabled.faqSchemaEnabled,true);assert.equal(enabled.body,a.body);
 const html=s.renderArticle(enabled).html;assert.equal((html.match(/<script/g)||[]).length,1);assert.doesNotMatch(html,/alert\(1\)/);assert.match(html,/\\u003cscript\\u003e/);
 const parsed=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)[1]);assert.deepEqual(parsed,p.schema);
 assert.throws(()=>faq.set({...args,enabled:false,confirm:true,previewToken:p.previewToken}),/kedaluwarsa/);
 const bad=s.saveArticle({...enabled,body:'## FAQ\n\n### Same question?\n\nAnswer.\n\n### Same question?\n\nOther answer.'},a.id);assert.equal(faq.preview(args).valid,false);assert.equal(s.renderArticle(bad).changes.faqSchema,'invalid-skipped');assert.doesNotMatch(s.renderArticle(bad).html,/application\/ld\+json/);
 const r=await req('/dashboard/api/studio/quality/faq-preview',args);assert.equal(r.status,200);assert.equal((await r.json()).valid,false);
 assert.match(await(await req('/')).text(),/cq-faq-preview/);
 const m=await req('/mcp',{jsonrpc:'2.0',id:6401,method:'tools/call',params:{name:'preview_article_faq_schema',arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(m.status,200);assert.match(await m.text(),/Pertanyaan berulang/);
});

test('RC65 featured image gallery preview is scoped, stale-safe and preserves body, alt and existing inline images',async()=>{
 const t={accountId:'beta',blogId:'2'},media=require('../lib/dashboard/media'),asset=media.register({...t,title:'RC65 hero',alt:'Blue ceramic bowl',url:'https://example.org/rc65-bowl.jpg',rightToUse:true});
 const a=s.saveArticle({...t,title:'RC65 hero test',body:'Intro.\n\n![]('+asset.url+')'}),args={...t,articleId:a.id,assetId:asset.id};
 const p=media.previewFeatured(args);assert.equal(p.next.alt,'Blue ceramic bowl');assert.equal(p.formatChanges.featuredImage,'moved');assert.equal(p.firstImage,asset.url);
 assert.throws(()=>media.previewFeatured({...args,accountId:'alpha',blogId:'1'}),/tidak ditemukan/);
 assert.throws(()=>media.applyFeatured({...args,previewToken:p.previewToken}),/Konfirmasi/);
 assert.throws(()=>media.applyFeatured({...args,confirm:true,previewToken:'invalid'}),/preview baru/);
 const saved=media.applyFeatured({...args,confirm:true,previewToken:p.previewToken});assert.equal(saved.body,a.body);assert.equal(saved.featuredImageUrl,asset.url);
 const rendered=s.renderArticle(saved,{hero:true});assert.match(rendered.html,/^<p(?: [^>]*)?><img[^>]+alt="Blue ceramic bowl"/);assert.equal((rendered.html.match(/rc65-bowl\.jpg/g)||[]).length,1);
 assert.equal(media.auditImages(args).summary.publicationMissingAlt,0);
 const old=s.saveArticle({...saved,body:'Intro.\n\n![Existing alt]('+asset.url+')'},a.id);
 assert.match(s.renderArticle(old,{hero:true}).html,/alt="Existing alt"/);
 assert.throws(()=>media.applyFeatured({...args,confirm:true,previewToken:p.previewToken}),/preview baru/);
 const clear={...t,articleId:a.id,clear:true},cp=media.previewFeatured(clear);
 const cleared=media.applyFeatured({...clear,confirm:true,previewToken:cp.previewToken});assert.equal(cleared.featuredImageUrl,'');assert.equal(cleared.featuredImageAlt,'');assert.match(cleared.body,/rc65-bowl/);
 const next=s.saveArticle({...t,title:'No body image',body:'Content.'}),na={...args,articleId:next.id,alt:'An <example> & "quote"'};
 const n=media.applyFeatured({...na,confirm:true,previewToken:media.previewFeatured(na).previewToken});
 const html=s.renderArticle(n,{hero:true}).html;assert.match(html,/&lt;example&gt; &amp; &quot;quote&quot;/);assert.equal(n.body,next.body);
 s.queueArticle(next.id);assert.throws(()=>media.applyFeatured({...na,confirm:true,previewToken:media.previewFeatured(na).previewToken}),/diantrekan/);s.queueArticle(next.id,false);
 const r=await req('/dashboard/api/studio/media/preview-featured',args);assert.equal(r.status,200);
 const m=await req('/mcp',{jsonrpc:'2.0',id:6501,method:'tools/call',params:{name:'preview_featured_image',arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(m.status,200);assert.match(await m.text(),/Blue ceramic bowl/);
 assert.match(await(await req('/')).text(),/media-featured-apply/);
});
test('RC65 thumbnail presets validate exact center-cropped output when server engine is installed',async()=>{
 const im=require('../lib/dashboard/image-processing'),t={accountId:'beta',blogId:'2'};
 assert.equal(im.options({}).preset,'fit');assert.deepEqual(im.capabilities().presets['blog-featured'],[1200,630]);assert.throws(()=>im.options({preset:'invalid'}),/Preset/);
 if(!im.capabilities().serverOptimizer)return;
 const sample=require('node:child_process').execFileSync(im.resolveEngine().command,['-size','640x320','gradient:navy-white','png:-'],{timeout:10000,maxBuffer:1000000,windowsHide:true}).toString('base64');
 for(const [preset,size] of Object.entries(im.presets)){if(!size)continue;const r=await im.optimize({...t,base64:sample,preset,format:'webp'});assert.deepEqual([r.result.width,r.result.height],size);assert.equal(r.result.format,'webp');assert.equal(r.preset,preset);}
});

test('RC66 authenticated Auto Blogging MCP and route, Muse result audit local scope',async()=>{
 const t={accountId:'beta',blogId:'2'},args={...t,provider:'muse',topics:['RC66 MCP workflow'],postProcess:{faqSchema:true,avoidDuplicate:true}};
 async function call(name,params){const r=await req('/mcp',{jsonrpc:'2.0',id:6601,method:'tools/call',params:{name,arguments:params}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);const j=await r.json();assert.equal(j.result.isError,undefined,JSON.stringify(j));return JSON.parse(j.result.content[0].text);}
 const batch=await call('create_auto_blog_batch',args),task=batch.tasks[0],claim=await call('claim_writing_task',{id:task.id});
 const out=await call('complete_writing_task',{id:task.id,leaseToken:claim.leaseToken,title:task.topic,body:'## FAQ\n\n### What is this?\n\nA real answer.'});assert.equal(out.status,'draft');assert.equal(out.faqSchemaEnabled,true);assert.equal(out.generationReport.faqSchema,'enabled');
 assert.equal((await fetch(base+'/dashboard/api/studio/auto-batches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)})).status,401);
 assert.match(await(await req('/')).text(),/auto-muse-tasks/);
});

test('RC69 known-ID reconciliation protects manuscript, scope, queued edits and scheduled/missing remote posts',async()=>{
 const t={accountId:'beta',blogId:'2'},a=s.saveArticle({...t,title:'RC69 draft',body:'Local manuscript',labels:['Local']});
 await s.publishArticle(a.id,'draft',()=>({posts:{insert:async()=>({data:{id:'rc69-linked'}})}}));
 const input={...t,articleId:a.id},fake=(data)=>()=>({posts:{get:async(q,opts)=>{assert.equal(q.postId,'rc69-linked');assert.equal(q.blogId,'2');assert.equal(q.fetchBody,false);assert.equal(opts.retry,false);return {data};}}});
 const live={id:'rc69-linked',blog:{id:'2'},status:'LIVE',title:'Remote title',url:'https://example.org/linked'};
 await assert.rejects(()=>s.syncKnownArticle({...input,accountId:'alpha',blogId:'1'},fake(live)),/blog ini/);
 await assert.rejects(()=>s.syncKnownArticle(input,fake({...live,blog:{id:'1'}})),/tidak cocok/);
 await assert.rejects(()=>s.syncKnownArticle(input,fake({...live,url:'https://example.org/'})),/Permalink/);
 assert.equal(s.getArticle(a.id).remoteStatus,'draft');
 s.queueArticle(a.id);const synced=await s.syncKnownArticle(input,fake(live));
 assert.equal(synced.status,'edited');assert.equal(synced.remoteStatus,'published');assert.equal(s.getArticle(a.id).body,a.body);assert.equal(s.getArticle(a.id).title,a.title);assert.deepEqual(s.getArticle(a.id).labels,a.labels);assert.throws(()=>s.queueArticle(a.id));
 const scheduled=await s.syncKnownArticle(input,fake({...live,status:'SCHEDULED'}));assert.equal(scheduled.remoteStatus,'scheduled');assert.equal(scheduled.remoteUrl,'');assert.throws(()=>s.queueArticle(a.id),/Status remote/);await assert.rejects(()=>s.publishArticle(a.id,'published',()=>{throw Error('unexpected provider call');}),/Status remote/);
 const missing=await s.syncKnownArticle(input,()=>({posts:{get:async()=>{throw Object.assign(Error('not found'),{response:{status:404}});}}}));assert.equal(missing.remoteStatus,'missing');assert.equal(s.getArticle(a.id).remoteId,'rc69-linked');assert.equal(s.getArticle(a.id).body,a.body);
 const before=s.getArticle(a.id);await assert.rejects(()=>s.syncKnownArticle(input,()=>({posts:{get:async()=>{throw Error('network');}}})));assert.deepEqual(s.getArticle(a.id),before);
 let resolve;const pending=s.syncKnownArticle(input,()=>({posts:{get:()=>new Promise(r=>resolve=r)}}));assert.throws(()=>s.saveArticle({...a,body:'Race'},a.id),/sedang diproses/);resolve({data:live});assert.equal((await pending).remoteStatus,'published');assert.equal(s.getArticle(a.id).status,'edited');
});
test('RC69 opt-in batch cursor and periodic sync use isolated read-only calls',async()=>{
 const t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'},sync=require('../lib/dashboard/blogger-sync');
 assert.equal(sync.status(t).enabled,false);assert.equal(sync.status(other).enabled,false);
 let gets=0;const fake=()=>({posts:{get:async q=>{gets++;return {data:{id:q.postId,blog:{id:q.blogId},status:'LIVE',url:'https://example.org/'+q.postId,title:'Remote'}};},list:async()=>({data:{items:[]}})}});
 const first=await sync.batch({...t,limit:1},fake);assert.equal(first.processed,1);assert.equal(first.readOnlyRemote,true);if(first.nextCursor){const second=await sync.batch({...t,limit:1,afterId:first.nextCursor},fake);assert.notEqual(second.results[0]?.articleId,first.results[0].articleId);}
 const prior=gets;await sync.tick(fake,Date.now()+10000000);assert.equal(gets,prior);assert.throws(()=>sync.configure({...t,enabled:true,intervalMinutes:10}),/Interval/);
 const configured=sync.configure({...t,enabled:true,intervalMinutes:60});await sync.tick(fake,Date.parse(configured.nextRunAt)+1);assert.ok(gets>prior);assert.ok(sync.status(t).lastRunAt);assert.equal(sync.status(other).enabled,false);
 sync.configure({...t,enabled:false});assert.equal(sync.status(t).enabled,false);assert.equal(sync.status(t).nextRunAt,null);
 const r=await req('/dashboard/api/studio/blogger-sync?'+new URLSearchParams(t));assert.equal(r.status,200);assert.equal((await r.json()).enabled,false);
 const unauthorized=await fetch(base+'/dashboard/api/studio/blogger-sync?'+new URLSearchParams(t));assert.equal(unauthorized.status,401);
});
test('RC69 local and LIVE index timestamps prevent stale draft or unavailable post recommendations',async()=>{
 const t={accountId:'beta',blogId:'2'},idx=require('../lib/dashboard/remote-link-index'),il=require('../lib/dashboard/internal-links');
 const previous=s.read('remote-link-index',[]),articlesBefore=s.listArticles();
 try{
  const a=s.saveArticle({...t,title:'Solar energy guide',body:'A guide'});
  await s.publishArticle(a.id,'draft',()=>({posts:{insert:async()=>({data:{id:'rc69-index'}})}}));
  s.write('articles',s.listArticles().map(x=>x.id===a.id?{...x,remoteSyncedAt:'2020-01-01T00:00:00.000Z'}:x));
  const item={id:'rc69-index',blog:{id:'2'},status:'LIVE',title:a.title,url:'https://example.org/rc69-index'};
  const fake=(items)=>()=>({posts:{list:async()=>({data:{items}})}});
  await idx.sync({...t,confirmShrink:true},fake([item]));
  const source=s.saveArticle({...t,title:'Solar energy guide tips',body:'Solar energy guide offers advice.'});
  assert.ok(il.suggest({...t,id:source.id}).suggestions.some(x=>x.url===item.url));
  await assert.rejects(()=>idx.sync(t,fake([{...item,url:'https://example.org/'}])),/Metadata LIVE/);assert.equal(idx.status(t).count,1);
  await s.syncKnownArticle({...t,articleId:a.id},()=>({posts:{get:async()=>({data:{...item,status:'DRAFT'}})}}));
  assert.ok(!il.suggest({...t,id:source.id}).suggestions.some(x=>x.url===item.url));
 }finally{s.write('remote-link-index',previous);s.write('articles',articlesBefore);}
});

test('RC82 scoped article formatting is authenticated, preserves drafts and applies at Blogger insert and patch',async()=>{
 const path='/dashboard/api/studio/article-format', t={accountId:'beta',blogId:'2'},other={accountId:'alpha',blogId:'1'};
 const g=(await (await req(path)).json()).format;
 assert.equal(g.textAlign,'justify');
 assert.equal((await fetch(base+path)).status,401);
 assert.equal((await req(path,{...t,format:{...g,textAlign:'left; color:red'}})).status,400);
 assert.equal((await req(path,{accountId:'beta',blogId:'1',format:g})).status,404);
 const body='# Format Example\n\nA paragraph of text.\n\n![Hero](https://example.org/format.jpg)\n\n## Section\n\n| Column |\n| --- |\n| Value |';
 const a=s.saveArticle({...t,title:'Format Example',body,featuredImageUrl:'https://example.org/format.jpg'});
 let html,insert=0,patch=0;
 const fake=()=>({posts:{insert:async({requestBody})=>{html=requestBody.content;insert++;return {data:{id:'rc82-format'}};},patch:async({postId,requestBody})=>{assert.equal(postId,'rc82-format');html=requestBody.content;patch++;return {data:{id:postId}};}}});
 await s.publishArticle(a.id,'draft',fake);
 assert.match(html,/text-align: justify; line-height: 1.65; margin-bottom: 1em/);
 assert.match(html,/text-align: center/);assert.match(html,/max-width: 100%; height: auto/);assert.match(html,/overflow-x: auto/);
 assert.match(html,/<h2 style="text-align: left;">Section<\/h2>/);assert.equal((html.match(/format\.jpg/g)||[]).length,1);
 assert.doesNotMatch(html,/<h1/);assert.equal(s.getArticle(a.id).body,body);
 const r=await req(path,{...t,format:{...g,textAlign:'left',imageAlign:'right',spacing:'0.75',responsiveTables:false}});
 assert.equal(r.status,200);assert.equal((await r.json()).inherited,false);
 assert.equal((await (await req(path+'?'+new URLSearchParams(other))).json()).format.textAlign,'justify');
 await s.publishArticle(a.id,'draft',fake);assert.equal(insert,1);assert.equal(patch,1);assert.match(html,/text-align: left; line-height: 1.65; margin-bottom: 0.75em/);assert.doesNotMatch(html,/overflow-x: auto/);assert.match(html,/text-align: right/);
 assert.equal((await (await req(path,{...t,inherit:true})).json()).inherited,true);
 assert.equal(s.renderArticle(a,{hero:true}).changes.articleFormatting.profile.textAlign,'justify');
 assert.equal(s.renderArticle(a).changes.articleFormatting,undefined);
 assert.equal((await req('/dashboard/assets/article-format.js')).status,200);
});

test('RC95 media monitoring dashboard and MCP require auth, scoped access and local-only summary',async()=>{
 const t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 const a=s.saveArticle({...t,newsArticle:true,title:'RC95 alpha news',body:'A source link: https://example.net/'});
 const b=s.saveArticle({...other,newsArticle:true,title:'RC95 private beta news',body:'Another report'});
 const url='/dashboard/api/studio/news/media-monitor';
 assert.equal((await fetch(base+url)).status,401);
 const workspace=await (await req(url)).json();assert.ok(workspace.blogs.some(r=>r.blogId==='1'));assert.ok(workspace.blogs.some(r=>r.blogId==='2'));
 const scoped=await (await req(url+'?'+new URLSearchParams(t))).json();
 assert.ok(scoped.articles.some(r=>r.articleId===a.id));assert.ok(!scoped.articles.some(r=>r.articleId===b.id));
 const auth=require('../lib/mcp/access').issue({label:'RC95 scoped monitor',profile:'blog-read',...t});
 async function call(args){const r=await req('/mcp',{jsonrpc:'2.0',id:9501,method:'tools/call',params:{name:'get_news_media_monitor',arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':auth.key});assert.equal(r.status,200);return (await r.json()).result;}
 const result=await call(t);assert.notEqual(result.isError,true);assert.ok(result.structuredContent.data.articles.some(x=>x.articleId===a.id));assert.doesNotMatch(JSON.stringify(result),/RC95 private beta news/);
 assert.equal((await call(other)).structuredContent.error.code,'FORBIDDEN');
 assert.match(await (await req('/')).text(),/id="news-monitor-refresh"/);
});

test('RC96 schedule and repair queue authenticated routes and MCP scopes; no implicit scheduling',async()=>{
 const t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 const draft=s.saveArticle({...t,newsArticle:true,title:'RC96 needs media',body:'News report'});
 const schedule='/dashboard/api/studio/news/media-schedule',queue='/dashboard/api/studio/news/media-repair-queue',query='?'+new URLSearchParams(t);
 assert.equal((await fetch(base+schedule+query)).status,401);assert.equal((await fetch(base+queue+query)).status,401);
 assert.equal((await (await req(schedule+query)).json()).enabled,false);
 assert.equal((await req(schedule,{...t,enabled:true})).status,400);
 const r=await req(schedule,{...t,enabled:true,confirm:true,maxChecks:2,intervalHours:12});assert.equal(r.status,200);
 assert.equal((await r.json()).enabled,true);
 const list=await (await req(queue+query)).json();assert.ok(list.items.some(x=>x.articleId===draft.id));
 const auth=require('../lib/mcp/access').issue({label:'RC96 scoped',profile:'blog-read',...t});
 async function call(name,args,token=auth.key){const r=await req('/mcp',{jsonrpc:'2.0',id:9601,method:'tools/call',params:{name,arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':token});assert.equal(r.status,200);return (await r.json()).result;}
 assert.equal((await call('get_news_media_schedule',t)).structuredContent.data.enabled,true);
 assert.equal((await call('get_news_media_repair_queue',other)).structuredContent.error.code,'FORBIDDEN');
 assert.equal((await call('configure_news_media_schedule',{...t,enabled:false})).structuredContent.error.code,'FORBIDDEN');
 assert.equal((await call('configure_news_media_schedule',{...t,enabled:false},key)).structuredContent.data.enabled,false);
 assert.match(await (await req('/')).text(),/id="news-media-schedule-save"/);
});

test('RC97 pipeline status is authenticated and scoped through HTTP and MCP',async()=>{
 const t={accountId:'alpha',blogId:'1'},other={accountId:'beta',blogId:'2'};
 const a=s.saveArticle({...t,newsArticle:true,title:'RC97 pipeline fixture',body:'A [source](https://publisher.example/news).'});
 const route='/dashboard/api/studio/news/pipeline',args={...t,articleId:a.id};
 assert.equal((await fetch(base+route+'?'+new URLSearchParams(args))).status,401);
 assert.equal((await (await req(route+'?'+new URLSearchParams(args))).json()).articleId,a.id);
 assert.equal((await req(route+'?'+new URLSearchParams({...other,articleId:a.id}))).status,404);
 const auth=require('../lib/mcp/access').issue({label:'RC97 scoped',profile:'blog-read',...t});
 async function call(args){const r=await req('/mcp',{jsonrpc:'2.0',id:9701,method:'tools/call',params:{name:'get_news_pipeline_status',arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':auth.key});return (await r.json()).result;}
 assert.equal((await call(args)).structuredContent.data.articleId,a.id);
 assert.equal((await call({...other,articleId:a.id})).structuredContent.error.code,'FORBIDDEN');
 assert.match(await (await req('/')).text(),/id="news-pipeline-check"/);
});

test('RC99 actual MCP schema accepts structured news completion, rejects unsafe nested input, and retries without extra draft',async()=>{
 const t={accountId:'alpha',blogId:'1'},muse=require('../lib/dashboard/muse'),news=require('../lib/dashboard/news-discovery');
 const claim=muse.claim(news.createTask({...t,topic:'RC99 structured completion smoke test'}).id);
 const input={id:claim.id,leaseToken:claim.leaseToken,title:claim.topic,body:'A distinct local news article references a [statement](https://publisher.example/report).',
  newsMedia:{image:{url:'https://publisher.example/photo.jpg',sourceUrl:'https://publisher.example/report',publisher:'Fixture',credit:'Fixture author',rightToUse:true,permissionBasis:'Test license',alt:'Station exterior'},
   video:{url:'https://youtu.be/abc123XYZ_9',sourceUrl:'https://publisher.example/report',publisher:'Fixture',credit:'Fixture author',mode:'youtube',embedAllowed:true,title:'Official recording'}}};
 async function call(args){const r=await req('/mcp',{jsonrpc:'2.0',id:9901,method:'tools/call',params:{name:'complete_writing_task',arguments:args}},{Accept:'application/json, text/event-stream','X-API-Key':key});assert.equal(r.status,200);return (await r.json()).result;}
 const invalid=await call({...input,newsMedia:{...input.newsMedia,extra:true}});assert.equal(invalid.isError,true);
 assert.equal(s.listArticles().filter(x=>x.sourceTaskId===claim.id).length,0);
 const first=await call(input);assert.notEqual(first.isError,true);const a=first.structuredContent.data;assert.equal(a.status,'draft');assert.equal(a.newsMedia.image.url,input.newsMedia.image.url);
 const replay=await call(input);assert.equal(replay.structuredContent.data.id,a.id);assert.equal(s.listArticles().filter(x=>x.sourceTaskId===claim.id).length,1);
 assert.match(s.renderArticle(a,{hero:true}).html,/youtube-nocookie\.com\/embed\/abc123XYZ_9/);
});
