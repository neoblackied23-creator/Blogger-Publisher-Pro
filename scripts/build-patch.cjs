'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const out=path.resolve(process.argv[2]||path.join(root,'..','patch-'+require('../package.json').version));
if(fs.existsSync(out))throw Error('Output folder must not exist: '+out);
const allowExt=/\.(js|cjs|json|md|txt|cmd|html|css|ps1|iss)$/i;
const dirs=['lib','bin','scripts','docs','tests'];
const top=['package.json','package-lock.json','README.md','CHANGELOG.md','SECURITY.md','LICENSE','Start-Dashboard.cmd','Install-and-Start.cmd','Enable-AutoStart.cmd','Disable-AutoStart.cmd','Update-From-GitHub.cmd','Check-Update.cmd','Reset-Admin.cmd','Recover-Blogger-Lock.cmd'];
const manifest={};
function copy(rel,src=path.join(root,rel)){
 const dst=path.join(out,'payload',rel);
 fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst);
 manifest[rel]=crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex');
}
function walk(rel){for(const e of fs.readdirSync(path.join(root,rel),{withFileTypes:true})){
 if(e.name.startsWith('.')||/^(node_modules|credentials\.json|token\.json|api\.key|secrets?\.json|accounts|articles|drafts|backups)$/i.test(e.name))continue;
 const r=rel+'/'+e.name;if(e.isDirectory())walk(r);else if(e.isFile()&&allowExt.test(e.name))copy(r);
}}
for(const f of top)copy(f);for(const dir of dirs)walk(dir);
// Optional Windows portable payload, prepared from the verified official release.
if(process.argv[3]){
 const source=path.resolve(process.argv[3]);
 if(!fs.statSync(path.join(source,'magick.exe')).isFile()||!fs.statSync(path.join(source,'bp-bundle.json')).isFile())throw Error('Invalid portable ImageMagick bundle');
 function bundle(dir,rel){for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  if(!/^[a-zA-Z0-9_ .()-]+$/.test(e.name)||e.name.startsWith('.')||/[. ]$/.test(e.name))throw Error('Unexpected runtime path: '+e.name);
  const src=path.join(dir,e.name),key=rel+'/'+e.name;
  if(e.isDirectory())bundle(src,key);else if(e.isFile())copy(key,src);else throw Error('Unsupported runtime entry: '+key);
 }}
 bundle(source,'runtime/imagemagick');
}

for(const f of ['Apply-Patch.cjs','Apply-Patch.cmd','Install-New.cmd','Verify-Dashboard.cjs','Verify-Dashboard.cmd','PETUNJUK.txt'])fs.copyFileSync(path.join(root,'scripts','patch',f),path.join(out,f));
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
console.log('Patch: '+out+' | '+Object.keys(manifest).length+' files');
