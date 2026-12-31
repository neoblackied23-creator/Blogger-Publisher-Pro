'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc72-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),access=require('../lib/mcp/access'),{gate,createGate}=require('../lib/mcp/runtime');
const scope={accountId:'first',blogId:'123'};
cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'fixture'},selectedBlogIds:[scope.blogId]});cfg.saveAccountBlogs(scope.accountId,[{blogId:scope.blogId,name:'Test'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC72 catalog focus preserves legacy catalog, exact schemas, permissions and unadvertised authorized calls',async()=>{
 const server=require('../lib/api/server').createApiServer().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const legacy=cfg.getOrCreateApiKey(),read=access.issue({label:'Read',profile:'read-only'}).key;
 const invoke=(query,method,params={},key=legacy)=>fetch(base+'/mcp'+query,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+key},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 const list=async(query,key)=>{const r=await invoke(query,'tools/list',{},key);assert.equal(r.status,200);return (await r.json()).result.tools;};
 const tool=async(query,name,args={},key)=>{const r=await invoke(query,'tools/call',{name,arguments:args},key);assert.equal(r.status,200);return (await r.json()).result;};
 try{
  const all=await list(''),focused=await list('?group=blogger');assert.equal(all.length,351);assert.ok(focused.length<all.length/2);
  assert.ok(focused.some(t=>t.name==='list_tool_groups'));assert.ok(focused.some(t=>t.name==='create_draft'));
  for(const t of focused)assert.deepEqual(t,all.find(x=>x.name===t.name));
  const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client=new Client({name:'rc72-focus-test',version:'1'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp?group=blogger&result=text'),{requestInit:{headers:{Authorization:'Bearer '+legacy}}});
  try{await client.connect(transport);assert.equal((await client.listTools()).tools.length,focused.length);const res=await client.callTool({name:'list_accounts',arguments:{}});assert.equal(res.structuredContent,undefined);assert.ok(Array.isArray(JSON.parse(res.content[0].text)));}finally{await client.close();}
  const cap=require('../lib/mcp/pro-server').capabilities().catalogOptions;
  assert.equal(cap.full.bytes,Buffer.byteLength(JSON.stringify({tools:all})));assert.equal(cap.groups.find(x=>x.group==='blogger').bytes,Buffer.byteLength(JSON.stringify({tools:focused})));
  console.log('Full schema bytes:',cap.full.bytes,'Blogger focus:',cap.groups.find(x=>x.group==='blogger').bytes,'tools:',focused.length);
  const names=(await tool('?group=blogger','list_tool_groups',{group:'blogger',namesOnly:true})).structuredContent.data;assert.ok(names.tools.every(t=>Object.keys(t).length===1));
  assert.equal(names.groups.reduce((n,x)=>n+x.count,0),351);
  assert.ok(!(await list('?group=blogger',read)).some(t=>t.name==='create_draft'));
  const scoped=await list('?group=blogger',read),allRead=await list('',read);
  const diag=(await tool('?group=blogger','list_tool_groups',{},read)).structuredContent.data.catalog;
  assert.equal(diag.authorizedToolCount,allRead.length);assert.equal(diag.advertisedToolCount,scoped.length);assert.equal(diag.serverToolCount,351);assert.equal(diag.focus,'blogger');
  assert.equal(diag.advertisedSchemaSha256,require('node:crypto').createHash('sha256').update(JSON.stringify({tools:scoped})).digest('hex'));
  assert.equal((await tool('?group=blogger','get_mcp_capabilities',{},read)).structuredContent.error.code,'FORBIDDEN');
  const fullFocused=(await tool('?group=blogger','get_mcp_capabilities')).structuredContent.data;
  assert.equal(fullFocused.toolCount,all.length);assert.equal(fullFocused.catalog.advertisedToolCount,focused.length);assert.equal(fullFocused.catalog.clientCacheVerified,false);

  assert.equal((await tool('?group=system','create_draft',{...scope,title:'Allowed outside discovery',body:'Created'},read)).structuredContent.error.code,'FORBIDDEN');
  const created=(await tool('?group=system','create_draft',{...scope,title:'Allowed outside discovery',body:'Created'})).structuredContent.data;assert.equal(created.status,'draft');
  assert.equal((await invoke('?group=invalid','tools/list')).status,400);
  assert.equal((await invoke('?group=blogger&group=system','tools/list')).status,400);
  assert.equal((await invoke('?result=invalid','tools/list')).status,400);
  const text=await tool('?result=text','list_accounts');assert.equal(text.structuredContent,undefined);assert.ok(Array.isArray(JSON.parse(text.content[0].text)));
  const bad=await tool('?result=text','create_draft',{});assert.equal(bad.isError,true);assert.equal(JSON.parse(bad.content[0].text).code,'INVALID_ARGUMENT');
  for(let i=0;i<3;i++)s.saveArticle({...scope,title:'RC72 summary '+i,body:'large-private-body '+('x'.repeat(5000))});
  const filtered={...scope,query:'RC72 summary',limit:2},summary=(await tool('','list_articles',{...filtered,view:'summary'})).structuredContent.data;
  assert.equal(summary.total,3);assert.equal(summary.articles.length,2);assert.ok(summary.nextCursor);assert.doesNotMatch(JSON.stringify(summary),/large-private-body/);
  const next=(await tool('','list_articles',{...filtered,view:'summary',cursor:summary.nextCursor})).structuredContent.data;assert.equal(next.articles.length,1);
  assert.equal((await tool('','list_articles',{...filtered,cursor:summary.nextCursor})).isError,true);
  const full=(await tool('','list_articles',filtered)).structuredContent.data;assert.match(full.articles[0].body,/large-private-body/);assert.ok(JSON.stringify(summary).length<JSON.stringify(full).length/5);
  assert.ok(Array.isArray((await tool('','list_articles',scope)).structuredContent.data));
  // Saturation is explicit and precedes writes; no automatic replay.
  const releases=[];for(let i=0;i<gate.status().connectorLimit;i++)releases.push(gate.acquire('legacy'));
  try{const count=s.listArticles().length;const blocked=await tool('','create_draft',{...scope,title:'Must not execute',body:'test',idempotencyKey:'rc72-saturated-test'});assert.equal(blocked.structuredContent.error.code,'SERVER_BUSY');assert.equal(s.listArticles().length,count);assert.equal(require('../lib/mcp/reliability').status({tool:'create_draft',idempotencyKey:'rc72-saturated-test'}).state,'not-found');}
  finally{releases.forEach(r=>r?.());}
  const health=(await tool('','health_check')).structuredContent.data;assert.ok(health.mcpRuntime.rejected>=1);
  const resumed=await tool('','create_draft',{...scope,title:'After saturation',body:'test'});assert.equal(resumed.structuredContent.ok,true);
 }finally{await new Promise(r=>server.close(r));}
});
test('RC72 admission gate isolates connector counters, rejects at global limit and releases once',()=>{
 let t=0;const g=createGate({globalLimit:3,connectorLimit:2,now:()=>t});
 const a=g.acquire('a'),b=g.acquire('a');assert.equal(g.acquire('a'),null);
 const c=g.acquire('b');assert.equal(g.acquire('c'),null);t=20;a();a();assert.equal(g.status().active,2);
 const d=g.acquire('c');assert.ok(d);t=40;b(false);c();d();const status=g.status();assert.equal(status.active,0);assert.equal(status.peak,3);assert.equal(status.accepted,4);assert.equal(status.rejected,2);assert.equal(status.failed,1);assert.equal(status.averageExecutionMs,30);assert.ok(!JSON.stringify(status).includes('connectorId'));
});
