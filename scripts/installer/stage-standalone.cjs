'use strict';
// Build a clean allowlisted install tree; runtime + dependencies must be Windows x64.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..');
function stage(out,nodeExe,nodeLicense,modules,imagemagick){
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Standalone staging must run on Windows x64.');
 if(fs.existsSync(out))throw Error('Staging directory already exists.');
 if(path.basename(nodeExe).toLowerCase()!=='node.exe'||!fs.statSync(nodeExe).isFile())throw Error('Windows Node executable required.');
 if(!fs.existsSync(nodeLicense))throw Error('Node license missing.');
 if(!imagemagick||!fs.existsSync(path.join(imagemagick,'magick.exe'))||!fs.existsSync(path.join(imagemagick,'bp-bundle.json')))throw Error('Verified ImageMagick portable bundle required.');
 if(!fs.existsSync(path.join(modules,'express','package.json')))throw Error('Production dependencies are missing.');
 const build=out+'-source';
 cp.execFileSync(process.execPath,[path.join(root,'scripts','build-patch.cjs'),build],{stdio:'inherit'});
 try {
  fs.cpSync(path.join(build,'payload'),out,{recursive:true,errorOnExist:true,force:false});
  fs.mkdirSync(path.join(out,'runtime'));
  fs.copyFileSync(nodeExe,path.join(out,'runtime','node.exe'));
  fs.copyFileSync(nodeLicense,path.join(out,'runtime','LICENSE.txt'));
  fs.cpSync(imagemagick,path.join(out,'runtime','imagemagick'),{recursive:true,errorOnExist:true,force:false});
  fs.cpSync(modules,path.join(out,'node_modules'),{recursive:true,errorOnExist:true,force:false});
  fs.copyFileSync(path.join(root,'scripts','installer','README-Standalone.txt'),path.join(out,'README-Standalone.txt'));
  const info=JSON.parse(fs.readFileSync(path.join(out,'package.json'),'utf8'));
  fs.writeFileSync(path.join(out,'runtime','bundled.json'),JSON.stringify({appVersion:info.version,nodeVersion:process.version,platform:process.platform,arch:process.arch,imagemagick:JSON.parse(fs.readFileSync(path.join(imagemagick,'bp-bundle.json'),'utf8'))},null,2));
  console.log('Standalone stage ready: '+out);
 }finally{fs.rmSync(build,{recursive:true,force:true});}
}
if(require.main===module){
 const [out,nodeExe,nodeLicense,modules,imagemagick]=process.argv.slice(2);
 if(!out||!nodeExe||!nodeLicense||!modules||!imagemagick)throw Error('Usage: stage-standalone <output> <node.exe> <Node LICENSE> <node_modules> <imagemagick-portable>');
 stage(path.resolve(out),path.resolve(nodeExe),path.resolve(nodeLicense),path.resolve(modules),path.resolve(imagemagick));
}
module.exports={stage};
