'use strict';
const {parseDocument,DomUtils:d}=require('htmlparser2');
const key=t=>String(t??'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
function urlKey(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function normalize(html,article,{hero=false}={}){
 const doc=parseDocument(html),changes={removedTitle:0,demotedH1:0,adjustedLevels:0,featuredImage:'unchanged',filledFeaturedAlt:false,featuredCaption:'not-requested'};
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
  const caption=article.featuredImageCaption?.trim();
  const imgs=d.findAll(n=>n.name==='img',doc.children),image=imgs.find(n=>urlKey(n.attribs.src)===wanted);
  if(image){
   if(!image.attribs.alt?.trim()&&article.featuredImageAlt?.trim()){image.attribs.alt=article.featuredImageAlt;changes.filledFeaturedAlt=true;}
   // Move only stand-alone images (including an image-only paragraph), never split prose/captions.
   const parent=image.parent,standalone=parent?.name==='p'&&parent.children.every(n=>n===image||n.type==='text'&&!n.data.trim())?parent:image;
   if(standalone.parent===doc&&doc.children.find(n=>n.type!=='text'||n.data.trim())!==standalone){
    let following=standalone.next;while(following?.type==='text'&&!following.data.trim())following=following.next;
    const matching=caption&&following?.name==='p'&&key(d.textContent(following))===key(caption)?following:null;
    if(matching)d.removeElement(matching);
    d.removeElement(standalone);if(doc.children.length)d.prepend(doc.children[0],standalone);else d.appendChild(doc,standalone);
    if(matching)d.append(standalone,matching);changes.featuredImage='moved';
   }else if(standalone.parent!==doc)changes.featuredImage='existing-inline';
  }else{
   const escape=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
   const node=parseDocument('<p><img src="'+escape(wanted)+'" alt="'+escape(article.featuredImageAlt??'')+'"></p>').children[0];
   if(doc.children.length)d.prepend(doc.children[0],node);else d.appendChild(doc,node);
   changes.featuredImage='inserted';
  }
  if(caption){
   const img=d.findAll(n=>n.name==='img',doc.children).find(n=>urlKey(n.attribs.src)===wanted);
   const container=img?.parent?.name==='p'&&img.parent.children.every(n=>n===img||n.type==='text'&&!n.data.trim())?img.parent:img;
   if(container?.parent===doc){
    let next=container.next;while(next?.type==='text'&&!next.data.trim())next=next.next;
    if(next&&key(d.textContent(next))===key(caption))changes.featuredCaption='existing';
    else {
     const escape=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
     const node=parseDocument('<p><em>'+escape(caption)+'</em></p>').children[0];
     d.append(container,node);changes.featuredCaption='inserted';
    }
   }else changes.featuredCaption='inline-review';
  }
 }
 const changed=changes.removedTitle||changes.demotedH1||changes.adjustedLevels||changes.filledFeaturedAlt||changes.featuredCaption==='inserted'||['moved','inserted'].includes(changes.featuredImage);
 return {html:changed?d.getOuterHTML(doc):html,changes};
}
module.exports={normalize};
