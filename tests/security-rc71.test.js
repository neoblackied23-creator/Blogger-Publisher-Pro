'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc71-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),access=require('../lib/mcp/access'),security=require('../lib/api/helpers/request-security'),{validatePath}=require('../lib/api/helpers/validate-path');
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const A={accountId:'first',blogId:'123'},B={accountId:'second',blogId:'456'};
for(const scope of [A,B]){cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'fixture'},selectedBlogIds:[scope.blogId]});cfg.saveAccountBlogs(scope.accountId,[{blogId:scope.blogId,name:scope.accountId}]);}
test('RC71 named MCP keys: dashboard reauth, catalog filtering, scoped writes, isolation, revocation, legacy interoperability',async()=>{
 const pw='fixture-security-password';require('../lib/dashboard/admin').setAdmin('test-admin',pw);
 const server=require('../lib/api/server').createApiServer().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const post=(url,body,headers={})=>fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  const route='/dashboard/api/mcp-access';assert.equal((await fetch(base+route)).status,401);
  const login=await post('/dashboard/api/login',{username:'test-admin',password:pw});assert.equal(login.status,200);const Cookie=login.headers.get('set-cookie').split(';')[0];
  const change=(action,args)=>post(route+'/'+action,{password:pw,...args},{Cookie});
  assert.equal((await change('issue',{label:'bad',profile:'full',password:'bad'})).status,401);
  const issue=async data=>{const res=await change('issue',data);assert.equal(res.status,200);return res.json();};
  const full=await issue({label:'Muse',profile:'full'}),read=await issue({label:'Codex',profile:'read-only'}),scoped=await issue({label:'Writer',profile:'blog-write',...A,days:7});
  assert.match(full.key,/^bpm_[a-f0-9]{64}$/);
  const status=await(await fetch(base+route,{headers:{Cookie}})).text();assert.doesNotMatch(status,/bpm_|digest|fixture-security-password/);
  assert.doesNotMatch(fs.readFileSync(path.join(cfg.BASE_DIR,'studio','mcp-access.json'),'utf8'),/bpm_/);
  const call=(key,method,params={},extra={})=>post('/mcp',{jsonrpc:'2.0',id:1,method,params},{Accept:'application/json, text/event-stream','X-API-Key':key,...extra});
  const list=async key=>(await(await call(key,'tools/list')).json()).result.tools;
  const tool=async(key,name,args={})=>(await(await call(key,'tools/call',{name,arguments:args})).json()).result;
  const old=cfg.getOrCreateApiKey();assert.equal((await list(old)).length,(await list(full.key)).length);assert.ok((await list(old)).length>=314);assert.ok(!(await list(read.key)).some(t=>t.name==='create_draft'));assert.ok((await list(scoped.key)).some(t=>t.name==='create_draft'));
  assert.equal((await tool(read.key,'create_draft',{...A,title:'No',body:'No'})).isError,true);
  const a=await tool(scoped.key,'create_draft',{...A,title:'Yes',body:'Test body'});assert.equal(a.structuredContent.ok,true);
  assert.equal((await tool(scoped.key,'create_draft',{...B,title:'No',body:'No'})).isError,true);
  // RC79 news-specific rights: no MCP principal may grant human approval.
  const protectedDraft=s.saveArticle({...A,title:'Fixture news',body:'[Primary source](https://example.org/news)'},undefined,{newsEditorial:{angle:'test'}});
  const catalog=await list(full.key);assert.ok(catalog.some(t=>t.name==='audit_news_editorial'));assert.ok(!catalog.some(t=>/approve.*news|news.*approve/.test(t.name)));
  assert.ok(!(await list(scoped.key)).some(t=>t.name==='audit_news_editorial'));
  assert.equal((await tool(full.key,'queue_draft',{id:protectedDraft.id,confirm:true})).isError,true);
  assert.equal((await tool(scoped.key,'publish_article',{id:protectedDraft.id,confirm:true})).isError,true);
  assert.equal((await post('/dashboard/api/studio/news/review',{...A,id:protectedDraft.id,confirm:true},{'X-API-Key':full.key})).status,401);
  const other=s.saveArticle({...B,title:'Other',body:'Private'});assert.equal((await tool(scoped.key,'queue_draft',{id:other.id,confirm:true})).isError,true);
  assert.equal((await tool(scoped.key,'get_article',{...A,id:other.id})).isError,true);
  assert.equal((await tool(scoped.key,'list_accounts')).structuredContent.data.length,1);
  assert.equal((await tool(scoped.key,'list_tool_groups')).structuredContent.ok,true);
  assert.equal((await fetch(base+'/api/accounts',{headers:{'X-API-Key':full.key}})).status,401);
  assert.equal((await call(full.key,'tools/list',{}, {Authorization:'Bearer '+read.key})).status,401);
  assert.equal((await change('revoke',{id:read.connector.id})).status,200);assert.equal((await call(read.key,'tools/list')).status,401);
  assert.equal((await change('legacy',{enabled:false})).status,200);assert.equal((await call(old,'tools/list')).status,401);assert.equal((await call(full.key,'tools/list')).status,200);
  assert.equal((await change('legacy',{enabled:true})).status,200);assert.equal((await call(old,'tools/list')).status,200);
  s.mutate('mcp-access',{},r=>{r.keys.find(k=>k.id===scoped.connector.id).expiresAt='2000-01-01T00:00:00Z';return r;});assert.equal(access.authenticate(scoped.key),null);
 }finally{await new Promise(r=>server.close(r));}
});
test('RC71 local source and exact origin required, custom content roots exclude secret and symlink paths',()=>{
 const req={socket:{remoteAddress:'127.0.0.1'},headers:{host:'localhost:1826',origin:'http://localhost:1826'}};
 assert.equal(security.local(req),true);assert.equal(security.sameOrigin(req),true);
 assert.equal(security.local({...req,socket:{remoteAddress:'10.0.0.1'}}),false);
 assert.equal(security.local({...req,headers:{...req.headers,'cf-ray':'fake'}}),false);
 assert.equal(security.sameOrigin({...req,headers:{...req.headers,origin:'https://localhost:1826'}}),false);
 const root=path.join(home,'custom content'),outside=path.join(home,'outside.md');fs.mkdirSync(root);fs.writeFileSync(outside,'secret');fs.writeFileSync(path.join(root,'ok.md'),'content');fs.writeFileSync(path.join(root,'secrets.json'),'private');
 process.env.BP_PUBLISH_ROOTS=root;assert.equal(validatePath(path.join(root,'ok.md')).valid,true);assert.equal(validatePath(path.join(root,'secrets.json')).valid,false);assert.equal(validatePath(outside).valid,false);assert.equal(validatePath(cfg.BASE_DIR,'directory').valid,false);
 try{fs.symlinkSync(outside,path.join(root,'link.md'));assert.equal(validatePath(path.join(root,'link.md')).valid,false);}catch(e){if(e.code!=='EPERM'&&e.code!=='EACCES')throw e;}
 delete process.env.BP_PUBLISH_ROOTS;
});
