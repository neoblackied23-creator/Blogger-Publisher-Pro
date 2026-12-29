'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-migration-'));process.env.HOME=tmp;process.env.USERPROFILE=tmp;
const cfg=require('../lib/multiconfig'),admin=require('../lib/dashboard/admin'),m=require('../lib/dashboard/migration'),backup=require('../scripts/private-backup.cjs');
const password='fixture-passphrase-123456',credentials={username:'migration-admin',password:'fixture-admin-password'};
admin.setAdmin(credentials.username,credentials.password);const key=cfg.getOrCreateApiKey();
cfg.saveAccountCredentials('test',{tokens:{refresh_token:'fixture-secret-token'}});
const workspace=path.join(tmp,'original workspace');fs.mkdirSync(path.join(workspace,'articles'),{recursive:true});fs.writeFileSync(path.join(workspace,'articles','draft.md'),'fixture article');fs.writeFileSync(path.join(workspace,'.env'),'SECRET=fixture');fs.mkdirSync(path.join(workspace,'custom'));fs.writeFileSync(path.join(workspace,'custom','outside.txt'),'outside');
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('migration authenticates backup, preserves data and restores to a new independent workspace',()=>{
 const e=m.snapshot(password,workspace);assert.ok(e.info.files>=4);assert.equal(e.archive.includes(Buffer.from('fixture-secret-token')),false);
 assert.deepEqual(m.verify(e.archive,password),e.info);assert.throws(()=>m.verify(e.archive,'incorrect-passphrase'));
 const modified=Buffer.from(e.archive);modified[modified.length-1]^=1;assert.throws(()=>m.verify(modified,password));
 const dest=path.join(tmp,'new workspace'),base=path.join(tmp,'new home');fs.mkdirSync(base);fs.writeFileSync(path.join(base,'old.txt'),'retain');
 assert.throws(()=>m.applyArchive(e.archive,password,dest,{base}),/replace-existing/);
 assert.throws(()=>m.applyArchive(e.archive,password,workspace,{base,replace:true}),/new directory/);
 const r=m.applyArchive(e.archive,password,dest,{base,replace:true});
 assert.ok(m.locked(base));assert.equal(fs.readFileSync(path.join(r.previousData,'old.txt'),'utf8'),'retain');
 assert.equal(fs.readFileSync(path.join(dest,'articles','draft.md'),'utf8'),'fixture article');
 assert.equal(fs.readFileSync(path.join(dest,'.env'),'utf8'),'SECRET=fixture');assert.equal(fs.existsSync(path.join(dest,'custom')),false);
 assert.equal(fs.readFileSync(path.join(base,'api.key'),'utf8').trim(),key);
 assert.throws(()=>backup.validate({schema:2,files:[{path:'workspace/../bad',base64:''}]}),/Invalid/);
});
test('Drive receives encrypted bytes only; does not change sharing',async()=>{
 const e=m.snapshot(password,workspace);let request;const r=await m.driveUpload('test',e,()=>({files:{create:async(p,opts)=>{request=p;const chunks=[];for await(const c of p.media.body)chunks.push(c);assert.deepEqual(Buffer.concat(chunks),e.archive);assert.equal(opts.retry,false);return{data:{id:'drive-fixture'}};}}}));
 assert.equal(request.requestBody.mimeType,'application/octet-stream');assert.equal(request.requestBody.permissions,undefined);assert.equal(r.sharingChanged,false);
});
test('live backup opt-in writes encrypted snapshot only to external folder',()=>{
 const dest=path.join(tmp,'external backups');fs.mkdirSync(dest);process.env.BP_AUTO_BACKUP_DIR=dest;process.env.BP_AUTO_BACKUP_PASSWORD=password;
 try{m.autoTick();const files=fs.readdirSync(dest);assert.equal(files.length,1);assert.ok(m.verify(fs.readFileSync(path.join(dest,files[0])),password).files>0);assert.equal(m.status().lastAuto.cutoverReady,false);m.autoTick();assert.equal(fs.readdirSync(dest).length,1);}finally{delete process.env.BP_AUTO_BACKUP_DIR;delete process.env.BP_AUTO_BACKUP_PASSWORD;}
});
test('locked dashboard only allows authenticated migration, blocks MCP and publishing',async()=>{
 m.lock();const app=require('../lib/api/server').createApiServer();let server;
 try{
 await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});const origin='http://127.0.0.1:'+server.address().port;
 const post=(url,body,cookie='')=>fetch(origin+url,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
 assert.equal((await(await fetch(origin+'/api/status')).json()).migrationMode,true);
 assert.equal((await post('/mcp',{})).status,423);assert.equal((await post('/dashboard/api/studio/articles',{})).status,423);
 assert.equal((await fetch(origin+'/dashboard/api/migration/status')).status,401);
 const login=await post('/dashboard/api/login',credentials);assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const status=await fetch(origin+'/dashboard/api/migration/status',{headers:{Cookie:cookie}});assert.equal((await status.json()).startupMode,true);
 assert.equal((await post('/dashboard/api/migration/export',{adminPassword:'wrong',passphrase:password},cookie)).status,401);
 const res=await post('/dashboard/api/migration/export',{adminPassword:credentials.password,passphrase:password},cookie);assert.equal(res.status,200);
 const bytes=Buffer.from(await res.arrayBuffer());assert.ok(m.verify(bytes,password).files>0);
 const verify=await post('/dashboard/api/migration/verify',{adminPassword:credentials.password,passphrase:password,archive:bytes.toString('base64')},cookie);assert.equal(verify.status,200);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));m.unlock();}
});
test('RC68 backup retention reports limit and rotates only after explicit opt-in and verified replacement',()=>{
 const s=require('../lib/dashboard/studio'),dest=path.join(tmp,'retention backups');fs.mkdirSync(dest);
 const fixture=m.snapshot(password,workspace);
 for(let i=1;i<=7;i++)fs.writeFileSync(path.join(dest,'blogger-migration-2020-01-0'+i+'T00-00-00-000Z.bpb'),fixture.archive);
 process.env.BP_AUTO_BACKUP_DIR=dest;process.env.BP_AUTO_BACKUP_PASSWORD=password;
 try{
  s.write('migration-auto-status',null);m.autoTick();
  assert.equal(m.status().lastAuto.status,'limit-reached');assert.equal(fs.readdirSync(dest).length,7);
  process.env.BP_AUTO_BACKUP_ROTATE='true';s.write('migration-auto-status',null);m.autoTick();
  assert.equal(m.status().lastAuto.status,'saved-live-snapshot');assert.ok(m.status().lastAuto.lastSuccessAt);
  assert.equal(fs.readdirSync(dest).length,7);assert.equal(fs.existsSync(path.join(dest,'blogger-migration-2020-01-01T00-00-00-000Z.bpb')),false);
  const latest=fs.readdirSync(dest).sort().at(-1);assert.ok(m.verify(fs.readFileSync(path.join(dest,latest)),password).files>0);
 }finally{delete process.env.BP_AUTO_BACKUP_DIR;delete process.env.BP_AUTO_BACKUP_PASSWORD;delete process.env.BP_AUTO_BACKUP_ROTATE;}
});
