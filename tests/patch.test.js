'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
test('universal patch upgrades a spaced path, backs up source, protects user data and rejects a corrupt payload',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc36-'));
 try{
  const build=path.join(tmp,'bundle'),target=path.join(tmp,'App Folder With Spaces');
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-patch.cjs'),build]);
  const patch=require(path.join(build,'Apply-Patch.cjs'));
  fs.mkdirSync(path.join(target,'bin'),{recursive:true});
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'blogger-publisher',version:'1.6.0-rc.2'}));
  fs.writeFileSync(path.join(target,'bin','serve.js'),'// original');
  fs.writeFileSync(path.join(target,'.env'),'TEST=private');
  fs.mkdirSync(path.join(target,'articles'));fs.writeFileSync(path.join(target,'articles','keep.md'),'keep');
  const result=patch.apply(target);
  assert.equal(require(path.join(target,'package.json')).version,'1.6.0-rc.100');
  assert.equal(fs.readFileSync(path.join(result.backup,'bin','serve.js'),'utf8'),'// original');
  assert.equal(fs.readFileSync(path.join(target,'.env'),'utf8'),'TEST=private');
  assert.equal(fs.readFileSync(path.join(target,'articles','keep.md'),'utf8'),'keep');
  assert.equal(result.needDeps,true);
  assert.equal(patch.detectCommand('"C:\\Program Files\\nodejs\\node.exe" "D:\\App Folder\\bin\\serve.js"'),'D:\\App Folder');
  const pkg=path.join(build,'payload','package.json');fs.appendFileSync(pkg,'bad');
  assert.throws(()=>patch.apply(target),/rusak/);
  assert.equal(fs.readFileSync(path.join(target,'.env'),'utf8'),'TEST=private');
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'blogger-publisher',version:'1.6.0-rc.101'}));
  assert.throws(()=>patch.validTarget(target),/yang didukung/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test('RC73 fresh installer rejects nonempty locations and verifies every declared asset',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-final-'));
 try{const build=path.join(tmp,'bundle'),target=path.join(tmp,'Portable Folder Ω'),workspace=path.join(tmp,'separate workspace');
 execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-patch.cjs'),build]);
 const patch=require(path.join(build,'Apply-Patch.cjs'));fs.mkdirSync(workspace);fs.writeFileSync(path.join(workspace,'.env'),'SECRET=fixture');
 const r=patch.installFresh(target);assert.ok(r.count>100);assert.equal(patch.validTarget(target).version,'1.6.0-rc.100');assert.ok(patch.verifySource(target).includes('book-publishing.js'));
 assert.throws(()=>patch.installFresh(target),/folder kosong/);assert.equal(fs.readFileSync(path.join(workspace,'.env'),'utf8'),'SECRET=fixture');
 assert.equal(fs.existsSync(path.join(target,'.env')),false);assert.equal(fs.existsSync(path.join(target,'node_modules')),false);
 assert.equal(fs.existsSync(path.join(build,'Install-New.cmd')),true);
 const list=patch.manifest();assert.equal(list['.env'],undefined);assert.ok(list['scripts/patch/Install-New.cmd']);assert.ok(list['scripts/installer/Standalone.iss']);
 const x=patch.apply(target);assert.equal(x.count,r.count);assert.equal(fs.existsSync(path.join(x.backup,'package.json')),true);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('RC73 upgrades RC62 without overwriting credentials or local draft data',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc73-'));
 try{
  const build=path.join(tmp,'bundle'),target=path.join(tmp,'Blogger Café Workspace');
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-patch.cjs'),build]);
  const patch=require(path.join(build,'Apply-Patch.cjs'));patch.installFresh(target);
  const pkg=JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8'));pkg.version='1.6.0-rc.62';
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify(pkg));
  const privateFiles={'.env':'TEST=private','api.key':'fake-test-key','credentials.json':'{"test":true}','articles/keep.md':'# Draft','data/queue.json':'[]','backups/keep.txt':'old backup'};
  for(const [file,body] of Object.entries(privateFiles)){const p=path.join(target,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);}
  const r=patch.apply(target);
  assert.equal(patch.validTarget(target).version,'1.6.0-rc.100');
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.backup,'package.json'),'utf8')).version,'1.6.0-rc.62');
  for(const [file,body] of Object.entries(privateFiles))assert.equal(fs.readFileSync(path.join(target,file),'utf8'),body);
  assert.ok(patch.manifest()['lib/dashboard/generation-finish.js']);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('portable ImageMagick payload is optional, verified, relocatable and survives Lite updates',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-magick-fixture-'));
 try{
  const runtime=path.join(tmp,'verified fixture'),universal=path.join(tmp,'universal'),lite=path.join(tmp,'lite'),target=path.join(tmp,'Custom Install Folder');
  fs.mkdirSync(runtime);
  fs.writeFileSync(path.join(runtime,'magick.exe'),'test fixture only');
  fs.writeFileSync(path.join(runtime,'bp-bundle.json'),'{}');
  fs.writeFileSync(path.join(runtime,'LICENSE.txt'),'test license fixture');
  fs.writeFileSync(path.join(runtime,'color profile (test).icc'),'test profile');
  const builder=path.join(__dirname,'../scripts/build-patch.cjs');
  execFileSync(process.execPath,[builder,universal,runtime]);
  execFileSync(process.execPath,[builder,lite]);
  const full=require(path.join(universal,'Apply-Patch.cjs')),small=require(path.join(lite,'Apply-Patch.cjs'));
  assert.ok(full.manifest()['runtime/imagemagick/magick.exe']);
  assert.equal(small.manifest()['runtime/imagemagick/magick.exe'],undefined);
  small.installFresh(target);fs.writeFileSync(path.join(target,'.env'),'TEST=keep');
  full.apply(target);
  const installed=path.join(target,'runtime','imagemagick','magick.exe');
  assert.equal(fs.readFileSync(installed,'utf8'),'test fixture only');
  assert.equal(fs.readFileSync(path.join(target,'runtime','imagemagick','color profile (test).icc'),'utf8'),'test profile');
  small.apply(target);assert.equal(fs.readFileSync(installed,'utf8'),'test fixture only');
  fs.appendFileSync(path.join(universal,'payload','runtime','imagemagick','magick.exe'),'corruption');
  assert.throws(()=>full.apply(target),/rusak/);
  assert.equal(fs.readFileSync(installed,'utf8'),'test fixture only');
  assert.equal(fs.readFileSync(path.join(target,'.env'),'utf8'),'TEST=keep');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('RC99 rejects missing core manifest entry, unlisted payload, case collision and Windows device paths before patch',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc99-'));
 try{
  const build=path.join(tmp,'bundle'),target=path.join(tmp,'Target');
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-patch.cjs'),build]);
  const patch=require(path.join(build,'Apply-Patch.cjs'));patch.installFresh(target);
  const manifest=path.join(build,'manifest.json'),orig=JSON.parse(fs.readFileSync(manifest,'utf8'));
  const put=x=>fs.writeFileSync(manifest,JSON.stringify(x));
  const missing={...orig};delete missing['lib/dashboard/news-pipeline.js'];put(missing);
  assert.throws(()=>patch.apply(target),/Payload inti tidak lengkap/);
  put({...orig,'LIB/dashboard/news-pipeline.js':orig['lib/dashboard/news-pipeline.js']});
  assert.throws(()=>patch.apply(target),/bentrok/);
  put(orig);const rogue=path.join(build,'payload','lib','rogue.js');fs.writeFileSync(rogue,'// unlisted');
  assert.throws(()=>patch.apply(target),/tidak tercakup manifest/);fs.rmSync(rogue);
  if(process.platform!=='win32'){
   const device=path.join(build,'payload','lib','NUL.js');fs.writeFileSync(device,'device');
   assert.throws(()=>patch.manifest(),/Nama path Windows tidak valid/);fs.rmSync(device);
  }
  assert.equal(patch.manifest()['lib/dashboard/news-pipeline.js'],orig['lib/dashboard/news-pipeline.js']);
  assert.equal(fs.readdirSync(tmp).filter(x=>x.includes('-backup-')).length,0);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('RC99 checks dangling target symlinks and leaves external destination untouched',{skip:process.platform==='win32'},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc99-link-'));
 try{
  const build=path.join(tmp,'bundle'),target=path.join(tmp,'Target'),outside=path.join(tmp,'external.js');
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/build-patch.cjs'),build]);
  const patch=require(path.join(build,'Apply-Patch.cjs'));patch.installFresh(target);
  const link=path.join(target,'lib','dashboard','news-pipeline.js');
  fs.unlinkSync(link);fs.symlinkSync(outside,link);assert.equal(fs.existsSync(outside),false);
  assert.throws(()=>patch.apply(target),/Symlink|junction/);
  assert.equal(fs.existsSync(outside),false);assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.equal(patch.validTarget(target).version,'1.6.0-rc.100');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
