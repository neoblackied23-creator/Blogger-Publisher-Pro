'use strict';
const {parseDocument,DomUtils:d}=require('htmlparser2');
const key=t=>String(t??'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
function urlKey(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function normalize(html,article,{hero=false}={}){
 const doc=parseDocument(html),changes={removedTitle:0,demotedH1:0,adjustedLevels:0,featuredImage:'unchanged',filledFeaturedAlt:false};
 const headings=d.findAll(n=>/^h[1-6]$/.test(n.name||''),doc.children);
 let previous=1,firstHeading=true;
 for(const n of headings){
  let level=Number(n.name[1]);
  if((level===1||firstHeading&&level===2)&&key(d.textContent(n))===key(article.title)&&key(article.title)){d.removeElement(n);changes.removedTitle++;continue;}
  if(level===1){level=2;changes.demotedH1++;}
  if(level>previous+1){level=previous+1;changes.adjustedLevels++;}
  n.name='h'+level;previous=level;firstHeading=false;
 }
 const wanted=hero&&urlKey(article.featuredImageUrl);
 if(wanted){
  const imgs=d.findAll(n=>n.name==='img',doc.children),image=imgs.find(n=>urlKey(n.attribs.src)===wanted);
  if(image){
   if(!image.attribs.alt?.trim()&&article.featuredImageAlt?.trim()){image.attribs.alt=article.featuredImageAlt;changes.filledFeaturedAlt=true;}
   // Move only stand-alone images (including an image-only paragraph), never split prose/captions.
   const parent=image.parent,standalone=parent?.name==='p'&&parent.children.every(n=>n===image||n.type==='text'&&!n.data.trim())?parent:image;
   if(standalone.parent===doc&&doc.children.find(n=>n.type!=='text'||n.data.trim())!==standalone){
    d.removeElement(standalone);if(doc.children.length)d.prepend(doc.children[0],standalone);else d.appendChild(doc,standalone);changes.featuredImage='moved';
   }else if(standalone.parent!==doc)changes.featuredImage='existing-inline';
  }else{
   const escape=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
   const node=parseDocument('<p><img src="'+escape(wanted)+'" alt="'+escape(article.featuredImageAlt??'')+'"></p>').children[0];
   if(doc.children.length)d.prepend(doc.children[0],node);else d.appendChild(doc,node);
   changes.featuredImage='inserted';
  }
 }
 const changed=changes.removedTitle||changes.demotedH1||changes.adjustedLevels||changes.filledFeaturedAlt||['moved','inserted'].includes(changes.featuredImage);
 return {html:changed?d.getOuterHTML(doc):html,changes};
}
module.exports={normalize};
