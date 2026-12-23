'use strict';
// Explicit, side-by-side GitHub update. No secrets are written to the downloaded source.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const repo='neoblackied23-creator/Blogger-Publisher-Pro';
function gh(args,options={}){return cp.execFileSync('gh',['api',...args],{maxBuffer:20*1024*1024,stdio:['ignore','pipe','inherit'],...options});}
function main(){const head=gh(['repos/'+repo+'/commits/main','--jq','.sha'],{encoding:'utf8'}).trim();if(!/^[0-9a-f]{40}$/.test(head))throw Error('Invalid commit.');
 const info=JSON.parse(gh(['repos/'+repo+'/contents/package.json?ref='+head],{encoding:'utf8'}));const pkg=JSON.parse(Buffer.from(info.content,'base64'));if(pkg.name!=='blogger-publisher'||!/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(pkg.version))throw Error('Unexpected package identity.');
 console.log('Local: '+require('../package.json').version+' | GitHub: '+pkg.version+' | '+head.slice(0,8));
 if(!process.argv.includes('--apply')){console.log('Check only. Run Update-From-GitHub.cmd to download a side-by-side update.');return;}
 if(process.platform!=='win32')throw Error('Windows only.');
 const dest=path.join(path.dirname(path.resolve(__dirname,'..')),'BloggerPublisherPro-'+pkg.version+'-'+head.slice(0,8));if(fs.existsSync(dest))throw Error('Update destination already exists: '+dest);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-update-')),archive=path.join(tmp,'source.zip');
 try{fs.writeFileSync(archive,gh(['repos/'+repo+'/zipball/'+head]));cp.execFileSync('powershell',['-NoProfile','-Command',"$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:BP_ARCHIVE -DestinationPath $env:BP_EXTRACT"],{env:{...process.env,BP_ARCHIVE:archive,BP_EXTRACT:path.join(tmp,'source')},stdio:'inherit'});
 const root=path.join(tmp,'source'),dirs=fs.readdirSync(root,{withFileTypes:true}).filter(x=>x.isDirectory());if(dirs.length!==1)throw Error('Unexpected archive.');
 const src=path.join(root,dirs[0].name),actual=JSON.parse(fs.readFileSync(path.join(src,'package.json'),'utf8'));if(actual.name!==pkg.name||actual.version!==pkg.version||!fs.existsSync(path.join(src,'Install-and-Start.cmd')))throw Error('Update validation failed.');
 fs.cpSync(src,dest,{recursive:true,errorOnExist:true,force:false});console.log('New source saved at: '+dest);console.log('Stop old server, then run Install-and-Start.cmd in the new folder. Re-enable autostart there if desired. Old installation was not overwritten.');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}}
try{main();}catch(e){console.error('Update failed. Check GitHub CLI login (gh auth status) and repository permission. '+e.message);process.exitCode=1;}
