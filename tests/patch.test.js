'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
test('universal patch upgrades a spaced path, backs up source, protects user data and rejects a corrupt payload',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc23-'));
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
  assert.equal(require(path.join(target,'package.json')).version,'1.6.0-rc.23');
  assert.equal(fs.readFileSync(path.join(result.backup,'bin','serve.js'),'utf8'),'// original');
  assert.equal(fs.readFileSync(path.join(target,'.env'),'utf8'),'TEST=private');
  assert.equal(fs.readFileSync(path.join(target,'articles','keep.md'),'utf8'),'keep');
  assert.equal(result.needDeps,true);
  assert.equal(patch.detectCommand('"C:\\Program Files\\nodejs\\node.exe" "D:\\App Folder\\bin\\serve.js"'),'D:\\App Folder');
  const pkg=path.join(build,'payload','package.json');fs.appendFileSync(pkg,'bad');
  assert.throws(()=>patch.apply(target),/rusak/);
  assert.equal(fs.readFileSync(path.join(target,'.env'),'utf8'),'TEST=private');
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'blogger-publisher',version:'1.6.0-rc.24'}));
  assert.throws(()=>patch.validTarget(target),/yang didukung/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
