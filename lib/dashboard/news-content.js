'use strict';
const guidance='Do not add generic end sections such as "What Readers Should Watch Next", "Related News", or "Recommended Reading": the Blogger template already displays related posts. End naturally with relevant reporting or a substantive conclusion. Preserve source attribution and genuinely relevant context.';
const redundant=/^(?:what readers should watch next|related (?:news|articles|posts)|recommended reading|berita terkait|artikel terkait)\s*[:?]?$/i;
// Only remove explicitly redundant trailing navigation sections from generated Markdown.
// Preserve a subsequent source section and substantive reporting under other headings.
function clean(body){
 if(typeof body!=='string')return body;
 const lines=body.split(/\r?\n/);let fence=null,skip=0,removed=false;const out=[];
 for(const line of lines){
  const f=line.match(/^\s{0,3}(`{3,}|~{3,})/);
  if(f){if(!fence)fence=f[1][0];else if(fence===f[1][0])fence=null;if(!skip)out.push(line);continue;}
  const h=!fence&&line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
  if(h){if(skip&&(h[1].length<=skip||/^(?:sources|references|sumber|referensi)\s*[:]?$/i.test(h[2].trim())))skip=0;if(!skip&&redundant.test(h[2].replace(/\*\*/g,'').trim())){skip=h[1].length;removed=true;continue;}}
  if(!skip)out.push(line);
 }
 return removed&&out.join('\n').trim()?out.join('\n').trim():body;
}
module.exports={guidance,clean};
