'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc70-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),json=require('../lib/sdk/json-store'),integrity=require('../lib/dashboard/storage-integrity'),{exportPrevious}=require('../scripts/recover-store.cjs');
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const scope={accountId:'rc70',blogId:'12'};
cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'test-only'}});
cfg.saveAccountBlogs(scope.accountId,[{blogId:scope.blogId,name:'Test'}]);
test('RC70 corrupted JSON and invalid shape reject reads/writes without resetting data; previous export never changes live store',()=>{
 const a=s.saveArticle({...scope,title:'Draft',body:'Previous body'});
 s.saveArticle({...a,body:'Current body'},a.id);
 const file=path.join(cfg.BASE_DIR,'studio','articles.json'),old=fs.readFileSync(file,'utf8');
 const broken='{"interrupted":';fs.writeFileSync(file,broken);
 try{assert.throws(()=>s.listArticles(),e=>e.code==='BP_DATA_CORRUPT'&&e.status===409);assert.throws(()=>s.write('articles',[]),/CORRUPT/);assert.equal(fs.readFileSync(file,'utf8'),broken);
 const report=integrity.inspect();assert.ok(report.issues.some(x=>x.store==='articles'&&x.previousAvailable));assert.doesNotMatch(JSON.stringify(report),/test-only|Current body|Previous body/);
 const dest=path.join(home,'recovered.json');assert.equal(exportPrevious('articles',dest).restored,false);assert.equal(JSON.parse(fs.readFileSync(dest,'utf8'))[0].body,'Previous body');assert.throws(()=>exportPrevious('articles',dest),/EEXIST/);assert.equal(fs.readFileSync(file,'utf8'),broken);
 assert.deepEqual(s.read('other-collection',[]),[]);
 fs.writeFileSync(file,'{}');assert.throws(()=>s.listArticles(),/SHAPE/);
 fs.writeFileSync(file,JSON.stringify([{id:'same'},{id:'same'}]));assert.throws(()=>s.listArticles(),/RECORD/);
 fs.unlinkSync(file);assert.throws(()=>s.listArticles(),/MISSING/);
 }finally{fs.writeFileSync(file,old);}
 assert.equal(s.listArticles()[0].body,'Current body');
});
test('RC70 corrupt legacy schedules and credentials are never silently replaced',()=>{
 const f=path.join(cfg.BASE_DIR,'schedules.json');cfg.saveSchedules([{id:'a',cron:'0 9 * * *'}]);const before=fs.readFileSync(f,'utf8');
 fs.writeFileSync(f,'broken');try{assert.throws(()=>cfg.loadSchedules(),/CORRUPT/);assert.throws(()=>cfg.addSchedule({cron:'0 10 * * *'}),/CORRUPT/);assert.equal(fs.readFileSync(f,'utf8'),'broken');}finally{fs.writeFileSync(f,before);}
 const cred=path.join(cfg.getAccountDir(scope.accountId),'credentials.json'),saved=fs.readFileSync(cred,'utf8');
 fs.writeFileSync(cred,'[]');try{assert.throws(()=>cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'replacement'}}),/SHAPE/);assert.equal(fs.readFileSync(cred,'utf8'),'[]');}finally{fs.writeFileSync(cred,saved);}
});
function child(code,args){return new Promise((resolve,reject)=>{const p=cp.spawn(process.execPath,['-e',code,...args],{env:process.env});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',status=>resolve({status,out,err}));});}
test('RC70 separate processes cannot both insert the same Studio post',async()=>{
 const a=s.saveArticle({...scope,title:'Concurrent',body:'Draft'}),marker=path.join(home,'provider-calls'),mod=path.resolve(__dirname,'../lib/dashboard/studio.js');
 const code=`const s=require(${JSON.stringify(mod)}),fs=require('node:fs');s.publishArticle(process.argv[1],'published',()=>({posts:{insert:async()=>{fs.appendFileSync(process.argv[2],'insert\\n');await new Promise(r=>setTimeout(r,200));return {data:{id:'rc70-post',blog:{id:'12'},url:'https://example.test/post'}};}}})).then(()=>console.log('ok')).catch(e=>{console.log(e.status||e.code);process.exitCode=2;});`;
 const results=await Promise.all([child(code,[a.id,marker]),child(code,[a.id,marker])]);assert.equal(results.filter(r=>r.status===0).length,1,JSON.stringify(results));assert.equal(fs.readFileSync(marker,'utf8'),'insert\n');assert.equal(s.getArticle(a.id).remoteId,'rc70-post');
});
test('RC70 transaction refuses contended store lock without replacing another writer’s file',()=>{
 const f=path.join(home,'fixture.json');json.write(f,[]);const release=require('../lib/sdk/process-lock').acquire(f+'.store.lock');
 try{assert.throws(()=>json.update(f,[],v=>[...v,{id:1}]),e=>e.code==='BP_LOCKED');assert.deepEqual(json.read(f,[]),[]);}finally{release();}
 json.update(f,[],v=>[...v,{id:1}]);assert.deepEqual(json.read(f,[]),[{id:1}]);
});
test('RC70 authenticated integrity API remains available despite damaged article store',async()=>{
 const {createApiServer}=require('../lib/api/server');require('../lib/dashboard/admin').setAdmin('rc70-admin','rc70-test-password');
 const server=createApiServer().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const file=path.join(cfg.BASE_DIR,'studio','articles.json'),saved=fs.readFileSync(file,'utf8');
 try{fs.writeFileSync(file,'broken');
 const api=base+'/dashboard/api/studio/operations/storage-integrity';
 assert.equal((await fetch(api)).status,401);
 const login=await fetch(base+'/dashboard/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'rc70-admin',password:'rc70-test-password'})});assert.equal(login.status,200);
 const headers={Cookie:login.headers.get('set-cookie').split(';')[0]};
 const res=await fetch(api,{headers});assert.equal(res.status,200);assert.ok((await res.json()).issues.some(x=>x.store==='articles'));
 const articles=await fetch(base+'/dashboard/api/studio/articles',{headers});assert.equal(articles.status,409);
 }finally{fs.writeFileSync(file,saved);await new Promise(r=>server.close(r));}
});
