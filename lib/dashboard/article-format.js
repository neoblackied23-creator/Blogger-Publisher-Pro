'use strict';
const {parseDocument,DomUtils:d}=require('htmlparser2');
const s=()=>require('./studio');
const defaults=Object.freeze({textAlign:'justify',imageAlign:'center',spacing:'1',lineHeight:'1.65',responsiveImages:true,responsiveTables:true});
const choices={textAlign:['justify','left','theme'],imageAlign:['left','center','right','theme'],spacing:['theme','0.75','1','1.25'],lineHeight:['theme','1.4','1.65','1.8']};
const bools=['responsiveImages','responsiveTables'];
function normalize(input){
 const result={};
 for(const [k,values] of Object.entries(choices)){const v=input[k];if(!values.includes(v))s().fail('Format tidak valid: '+k);result[k]=v;}
 for(const k of bools){if(typeof input[k]!=='boolean')s().fail('Format tidak valid: '+k);result[k]=input[k];}
 return result;
}
function state(){return s().read('article-format',{global:defaults,blogs:[]});}
function scope(a){if(a.accountId!==undefined||a.blogId!==undefined){s().target(a.accountId,a.blogId);return {accountId:a.accountId,blogId:a.blogId};}return null;}
function effective(a={}){const st=state(),local=st.blogs.find(x=>x.accountId===a.accountId&&x.blogId===a.blogId);return {...defaults,...(local?.format||st.global)};}
function get(a={}){const t=scope(a),st=state(),local=t&&st.blogs.find(x=>x.accountId===t.accountId&&x.blogId===t.blogId);return {format:{...defaults,...(local?.format||st.global)},inherited:!!t&&!local,scope:t?'blog':'global'};}
function save(a){const t=scope(a);if(a.inherit===true&&!t)s().fail('Hanya blog bisa mengikuti pengaturan global.');const f=a.inherit===true?null:normalize(a.format||{});s().mutate('article-format',{global:defaults,blogs:[]},st=>{if(!t)return {...st,global:f};const blogs=st.blogs.filter(x=>x.accountId!==t.accountId||x.blogId!==t.blogId);if(f)blogs.push({...t,format:f});return {...st,blogs};});return get(a);}
function style(n,props){
 const prior=(n.attribs.style||'').split(';').map(x=>x.trim()).filter(Boolean).filter(x=>!Object.keys(props).includes(x.split(':')[0].trim().toLowerCase()));
 for(const [k,v] of Object.entries(props))prior.push(k+': '+v);
 if(prior.length)n.attribs.style=prior.join('; ')+';';
}
function imageOnly(n){return n.type==='text'?!n.data.trim():n.name==='img'||n.name==='a'&&n.children.length>0&&n.children.every(imageOnly);}
function render(html,f){
 const doc=parseDocument(html),nodes=d.findAll(n=>!!n.name,doc.children);
 let paragraphs=0,images=0,tables=0;
 for(const n of nodes){
  if(n.name==='p'){
   const only=n.children.some(x=>x.name==='img'||x.name==='a'&&x.children.some(y=>y.name==='img'))&&n.children.every(imageOnly);
   const props={};
   if(only){if(f.imageAlign!=='theme')props['text-align']=f.imageAlign;}
   else {
    // Avoid applying body alignment to list items, table cells or quotations.
    let p=n.parent,excluded=false;while(p){if(['li','td','th','blockquote','figcaption'].includes(p.name)){excluded=true;break;}p=p.parent;}
    if(!excluded){if(f.textAlign!=='theme')props['text-align']=f.textAlign;if(f.lineHeight!=='theme')props['line-height']=f.lineHeight;paragraphs++;}
   }
   if(f.spacing!=='theme')props['margin-bottom']=f.spacing+'em';
   if(Object.keys(props).length)style(n,props);
  }
  if(/^h[2-6]$/.test(n.name)&&f.textAlign!=='theme')style(n,{'text-align':'left'});
  if(n.name==='figcaption'&&f.imageAlign!=='theme')style(n,{'text-align':f.imageAlign});
  if(n.name==='img'){
   const props={};if(f.responsiveImages){Object.assign(props,{'max-width':'100%','height':'auto'});images++;}
   if(f.imageAlign!=='theme'&&n.parent===doc){Object.assign(props,{display:'block','margin-left':f.imageAlign==='left'?'0':'auto','margin-right':f.imageAlign==='right'?'0':'auto'});}
   if(Object.keys(props).length)style(n,props);
  }
  if(n.name==='table'&&f.responsiveTables){const wrapper=parseDocument('<div style="max-width: 100%; overflow-x: auto;"></div>').children[0];d.replaceElement(n,wrapper);d.appendChild(wrapper,n);tables++;}
 }
 return {html:d.getOuterHTML(doc),changes:{profile:f,paragraphs,responsiveImages:images,responsiveTables:tables}};
}
module.exports={defaults,get,save,effective,render};
