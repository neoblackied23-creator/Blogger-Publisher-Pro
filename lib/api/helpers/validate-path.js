'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {BASE_DIR}=require('../../multiconfig');
const inside=(base,p)=>{const r=path.relative(base,p);return !r||(!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep));};
const privateSegment=p=>p.split(path.sep).some(x=>x.startsWith('.')&&x!=='.'&&x!=='..'||/^(node_modules|credentials|backups?|secrets?)$/i.test(x));
const deny=()=>({valid:false,status:403,error:'Path is outside approved content folders or is not an approved file type.'});
function validatePath(input,type='file'){
 if(typeof input!=='string'||!input||input.includes('\0')||input==='-')return {valid:false,status:400,error:'Invalid content path.'};
 try{
  const resolved=path.resolve(input),real=fs.realpathSync(resolved),stat=fs.statSync(real);
  const roots=['articles','content','drafts','books','novels'].map(x=>path.resolve(x)).concat((process.env.BP_PUBLISH_ROOTS||'').split(path.delimiter).filter(x=>x&&path.isAbsolute(x)));
  const privateRoot=fs.existsSync(BASE_DIR)?fs.realpathSync(BASE_DIR):BASE_DIR;
  if(inside(privateRoot,real)||privateSegment(resolved)||privateSegment(real))return deny();
  const allowed=roots.some(root=>{try{const r=fs.realpathSync(root);return r!==path.parse(r).root&&r!==os.homedir()&&r!==process.cwd()&&!inside(r,privateRoot)&&!inside(privateRoot,r)&&!privateSegment(r)&&inside(root,resolved)&&inside(r,real)&&fs.statSync(r).isDirectory();}catch{return false;}});
  if(!allowed)return deny();
  if(type==='directory'? !stat.isDirectory():!stat.isFile())return {valid:false,status:400,error:'Unexpected content path type.'};
  if(type==='file'&&!/\.md$/i.test(real)||type==='asset'&&!/\.(png|jpe?g|gif|webp)$/i.test(real))return deny();
  return {valid:true,resolved:real};
 }catch{return {valid:false,status:400,error:'Content path does not exist or cannot be accessed.'};}
}
module.exports={validatePath};
