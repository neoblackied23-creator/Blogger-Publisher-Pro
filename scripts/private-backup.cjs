'use strict';
// Offline private snapshot. Never returns credentials over HTTP/MCP.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const MAX=128*1024*1024, MAGIC=Buffer.from('BPB1');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function key(password,salt){if(typeof password!=='string'||password.length<14)throw Error('Use a backup passphrase of at least 14 characters.');return crypto.scryptSync(password,salt,32);}
function safeRel(p){return typeof p==='string'&&p.length<=1024&&p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[\\:\x00-\x1f]/.test(x)&&!/[. ]$/.test(x)&&!/[<>|?*"]/.test(x)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x));}
const WORKSPACE_DIRS=['articles','content','media','drafts','exports','books','novels','images'];
function snapshot(base,workspace,expanded=false){
 let total=0;const files=[];
 function push(src,rel){if(!safeRel(rel))throw Error('Unsafe file name in backup source.');const st=fs.lstatSync(src);if(!st.isFile()||st.isSymbolicLink())throw Error('Backup only supports regular files.');if(files.length>=20000||(total+=st.size)>MAX)throw Error('Snapshot exceeds 128 MiB/20000 files. Use an external encrypted backup for larger data.');const b=fs.readFileSync(src);if(b.length!==st.size)throw Error('Source changed during backup. Stop the server.');files.push({path:rel,sha256:sha(b),base64:b.toString('base64')});}
 function walk(dir,prefix){for(const name of fs.readdirSync(dir)){if(prefix==='private-data'&&name==='server-worker.lock'||name.endsWith('.store.lock')||/\.[a-f0-9-]{36}\.tmp$/.test(name)||name.endsWith('.bp-publish.json.lock')||prefix==='private-data/legacy-publication'&&/^[a-f0-9]{64}\.json\.lock$/.test(name))continue;const f=path.join(dir,name),st=fs.lstatSync(f);if(st.isSymbolicLink())throw Error('Symlinks are not supported.');if(st.isDirectory())walk(f,prefix+'/'+name);else if(st.isFile())push(f,prefix+'/'+name);else throw Error('Unsupported source entry.');}}
 if(!fs.statSync(base).isDirectory()||fs.lstatSync(base).isSymbolicLink())throw Error('Private data directory not found.');
 walk(base,'private-data');
 if(workspace&&fs.existsSync(path.join(workspace,'.env')))push(path.join(workspace,'.env'),'workspace/.env');
 if(expanded&&workspace){for(const name of WORKSPACE_DIRS){const dir=path.join(workspace,name);if(!fs.existsSync(dir))continue;const st=fs.lstatSync(dir);if(st.isSymbolicLink()||!st.isDirectory())throw Error('Workspace content folder must be a regular directory.');walk(dir,'workspace/'+name);}}
 return {schema:expanded?2:1,createdAt:new Date().toISOString(),version:require('../package.json').version,files};
}
function encrypt(value,password){const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key(password,salt),iv);c.setAAD(MAGIC);const payload=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return Buffer.concat([MAGIC,salt,iv,c.getAuthTag(),payload]);}
function decrypt(buf,password){if(buf.length<48||buf.length>MAX*2+1024*1024||!buf.subarray(0,4).equals(MAGIC))throw Error('Invalid or oversized backup.');const d=crypto.createDecipheriv('aes-256-gcm',key(password,buf.subarray(4,20)),buf.subarray(20,32));d.setAAD(MAGIC);d.setAuthTag(buf.subarray(32,48));return JSON.parse(Buffer.concat([d.update(buf.subarray(48)),d.final()]).toString('utf8'));}
function validate(v){if(![1,2].includes(v?.schema)||!Array.isArray(v.files)||v.files.length>20000)throw Error('Invalid backup schema.');const names=new Set();let bytes=0;for(const f of v.files){if(!safeRel(f.path)||(!f.path.startsWith('private-data/')&&f.path!=='workspace/.env'&&!(v.schema===2&&WORKSPACE_DIRS.some(d=>f.path.startsWith('workspace/'+d+'/'))))||names.has(f.path.toLowerCase())||typeof f.base64!=='string')throw Error('Invalid archive entry.');names.add(f.path.toLowerCase());const b=Buffer.from(f.base64,'base64');if((bytes+=b.length)>MAX||sha(b)!==f.sha256)throw Error('Archive checksum or limit failed.');}return {createdAt:v.createdAt,version:v.version,files:v.files.length,bytes};}
function restore(v,target){const info=validate(v);if(fs.existsSync(target))throw Error('Restore target must be a new, nonexistent directory.');fs.mkdirSync(target,{mode:0o700});try{for(const f of v.files){const out=path.join(target,...f.path.split('/'));fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});fs.writeFileSync(out,Buffer.from(f.base64,'base64'),{flag:'wx',mode:0o600});}return info;}catch(e){fs.rmSync(target,{recursive:true,force:true});throw e;}}
function isListening(){return new Promise(resolve=>{const c=net.connect(1826,'127.0.0.1');c.setTimeout(1000);c.on('connect',()=>{c.destroy();resolve(true)});c.on('error',e=>resolve(e.code!=='ECONNREFUSED'));c.on('timeout',()=>{c.destroy();resolve(true)});});}
async function main(){
 const [action,file,extra]=process.argv.slice(2),password=process.env.BP_BACKUP_PASSWORD;
 if(!['create','verify','restore'].includes(action)||!file)throw Error('Usage: private-backup.cjs create <file> [workspace] | verify <file> | restore <file> <new-staging-folder>');
 const f=path.resolve(file);
 if(action==='create'){
  if(await isListening())throw Error('Stop dashboard and workers on port 1826 before making an offline snapshot.');
  const {BASE_DIR}=require('../lib/multiconfig');const base=path.resolve(BASE_DIR);
  if(f===base||f.startsWith(base+path.sep))throw Error('Backup destination must be outside private data.');
  const v=snapshot(base,extra?path.resolve(extra):null),info=validate(v);
  fs.writeFileSync(f,encrypt(v,password),{flag:'wx',mode:0o600});
  require('../lib/dashboard/studio').write('backup-receipt',{createdAt:info.createdAt,files:info.files});
  console.log(JSON.stringify(info));
 }else{
  if(fs.statSync(f).size>MAX*2+1024*1024)throw Error('Archive too large.');
  const v=decrypt(fs.readFileSync(f),password);
  if(action==='verify')console.log(JSON.stringify(validate(v)));
  else{if(!extra)throw Error('Choose a new staging folder, never live data.');const target=path.resolve(extra),live=path.resolve(require('../lib/multiconfig').BASE_DIR);if(target===live||target.startsWith(live+path.sep))throw Error('Never restore directly into live data.');console.log(JSON.stringify(restore(v,target)));console.log('Staged only. Review and pause all schedules before migrating; never overwrite newer publication records.');}
 }
}
if(require.main===module)main().catch(e=>{console.error('Backup operation failed: '+e.message);process.exitCode=1;});
module.exports={snapshot,encrypt,decrypt,validate,restore,isListening,WORKSPACE_DIRS};
