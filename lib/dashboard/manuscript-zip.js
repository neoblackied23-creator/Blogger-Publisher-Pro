'use strict';
const zlib=require('node:zlib'),s=require('./studio');
const fail=()=>s.fail('Arsip ZIP tidak valid, terenkripsi, terlalu besar, atau tidak didukung.');
const maxBytes=4*1024*1024, maxExpanded=20*1024*1024;
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;});
function crc(b){let c=0xffffffff;for(const v of b)c=(c>>>8)^table[(c^v)&255];return(c^0xffffffff)>>>0;}
function decode(b){try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{fail();}}
function safeName(name){return name.length>0&&name.length<=1024&&!/[\\\x00-\x1f:]/.test(name)&&!name.startsWith('/')&&!name.split('/').some((p,i,a)=>p==='.'||p==='..'||!p&&i!==a.length-1);}
function open(b){
 if(!Buffer.isBuffer(b)||b.length>maxBytes||b.length<22)fail();
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--){if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){end=i;break;}}
 if(end<0||b.readUInt16LE(end+4)||b.readUInt16LE(end+6))fail();
 const count=b.readUInt16LE(end+10),size=b.readUInt32LE(end+12),start=b.readUInt32LE(end+16);
 if(!count||count>2000||b.readUInt16LE(end+8)!==count||start+size!==end)fail();
 const entries=new Map();let pos=start,total=0;
 for(let i=0;i<count;i++){
  if(pos+46>end||b.readUInt32LE(pos)!==0x02014b50)fail();
  const flags=b.readUInt16LE(pos+8),method=b.readUInt16LE(pos+10),checksum=b.readUInt32LE(pos+16),compressed=b.readUInt32LE(pos+20),expanded=b.readUInt32LE(pos+24),nl=b.readUInt16LE(pos+28),el=b.readUInt16LE(pos+30),cl=b.readUInt16LE(pos+32),offset=b.readUInt32LE(pos+42);
  if(pos+46+nl+el+cl>end||!nl||flags&0x2041||b.readUInt16LE(pos+34)||offset+30>start||expanded>maxExpanded||(total+=expanded)>maxExpanded||![0,8].includes(method))fail();
  const name=decode(b.subarray(pos+46,pos+46+nl));if(!safeName(name)||entries.has(name))fail();
  if(b.readUInt32LE(offset)!==0x04034b50||b.readUInt16LE(offset+6)!==flags||b.readUInt16LE(offset+8)!==method)fail();
  const ln=b.readUInt16LE(offset+26),lx=b.readUInt16LE(offset+28),data=offset+30+ln+lx;
  if(data+compressed>start||decode(b.subarray(offset+30,offset+30+ln))!==name||method===0&&compressed!==expanded)fail();
  entries.set(name,{offset,data,compressed,expanded,method,checksum});pos+=46+nl+el+cl;
 }
 if(pos!==end)fail();
 const ordered=[...entries.values()].sort((a,b)=>a.offset-b.offset);for(let i=1;i<ordered.length;i++)if(ordered[i-1].data+ordered[i-1].compressed>ordered[i].offset)fail();
 const cache=new Map();
 function read(name){if(cache.has(name))return cache.get(name);const e=entries.get(name);if(!e||name.endsWith('/'))s.fail('Bagian arsip tidak ditemukan: '+name);let data;
 try{const raw=b.subarray(e.data,e.data+e.compressed);data=e.method===0?raw:zlib.inflateRawSync(raw,{maxOutputLength:Math.max(1,e.expanded)});}catch{fail();}
 if(data.length!==e.expanded||crc(data)!==e.checksum)fail();cache.set(name,data);return data;}
 return {has:name=>entries.has(name),read,text:name=>decode(read(name)),names:[...entries.keys()]};
}
module.exports={open,maxBytes,decode,safeName};
