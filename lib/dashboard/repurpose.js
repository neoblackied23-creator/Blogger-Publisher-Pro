'use strict';
const s=require('./studio'),sanitize=require('sanitize-html');
const file='social-content';
const platforms={
 facebook:{label:'Facebook Page',limit:5000,summary:650,route:'native/postiz'},
 'facebook-personal':{label:'Facebook Personal',limit:4000,summary:500,route:'manual'},
 instagram:{label:'Instagram',limit:2200,summary:700,route:'native-image',image:true},
 threads:{label:'Threads',limit:500,summary:250,route:'native/postiz'},
 x:{label:'X',limit:280,summary:130,route:'postiz'},
 linkedin:{label:'LinkedIn',limit:3000,summary:850,route:'postiz'},
 'linkedin-page':{label:'LinkedIn Page',limit:3000,summary:850,route:'postiz'},
 bluesky:{label:'Bluesky',limit:300,summary:140,route:'postiz'},
 mastodon:{label:'Mastodon',limit:500,summary:250,route:'postiz'},
 telegram:{label:'Telegram',limit:4000,summary:900,route:'postiz'},
 'youtube-community':{label:'YouTube Community',limit:1500,summary:500,route:'manual'},
 tiktok:{label:'TikTok',limit:1500,summary:300,route:'manual',image:true},
 pinterest:{label:'Pinterest',limit:450,summary:180,route:'manual',image:true}
};
const styles=['informative','casual','professional'];
const count=t=>Array.from(t).length;
function truncate(t,n){if(n<=0)return '';return count(t)<=n?t:Array.from(t).slice(0,n-1).join('').trimEnd()+'…';}
function plain(value){return sanitize(String(value||''),{allowedTags:[],allowedAttributes:{},textFilter:t=>t+' '}).replace(/\s+/g,' ').trim();}
function source(id){
 const a=s.getArticle(id);s.target(a.accountId,a.blogId);
 if(a.remoteStatus!=='published'||a.status==='uncertain'||!a.remoteUrl)s.fail('Pilih artikel Blogger yang sudah tayang.',409);
 require('./blog-domain').assertArticle(a);
 try{const u=new URL(a.remoteUrl);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||/\s/.test(a.remoteUrl))throw Error();}catch{s.fail('URL artikel tidak valid.');}
 return a;
}
function imageUrl(value){
 if(!value)return '';
 const image=s.text(value,2048,'URL gambar',true);
 try{const u=new URL(image);if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{s.fail('URL gambar harus HTTPS publik tanpa kredensial.');}
 return image;
}
function suggestedImage(a){
 // Only reuse a link already in the article; never fetch or generate images.
 const raw=String(a.body||'').match(/!\[[^\]]*\]\((https:\/\/[^\s)]+)\)/i)?.[1];
 try{return imageUrl(raw);}catch{return '';}
}
function hashtags(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>8)s.fail('Maksimal 8 hashtag.');
 return [...new Set(value.map(v=>{const x=s.text(v,60,'Hashtag',true).replace(/^#/,'');if(!/^[\p{L}\p{N}_]+$/u.test(x))s.fail('Hashtag hanya huruf, angka, dan underscore.');return '#'+x;}))];
}
function compose(a,platform,opts){
 const p=platforms[platform],title=plain(a.title)||'Artikel',description=plain(a.description)||plain(s.renderMarkdown(String(a.body||'')));
 const brief=description&&description!==title?truncate(description,p.summary):'';
 const style=opts.style,lang=opts.language;
 const defaultCta=lang==='en'?{informative:'Read the full article:',casual:'Take a look:',professional:'Read the full details:'}:{informative:'Baca artikel lengkap:',casual:'Yuk, baca selengkapnya:',professional:'Simak pembahasan lengkap:'};
 const cta=opts.cta||defaultCta[style],tags=opts.tags.slice(0,['x','bluesky'].includes(platform)?2:5).join(' ');
 const compact=['x','bluesky','threads','mastodon','pinterest'].includes(platform);
 const prefix=style==='casual'&&!compact?(lang==='en'?'Worth a read: ':'Menarik untuk dibaca: '):'';
 const body=[prefix+title,brief].filter(Boolean).join(compact?' — ':'\n\n');
 // Always reserve the complete original URL. Trim optional extras before dropping the URL.
 let suffix='\n\n'+cta+'\n'+a.remoteUrl+(tags?'\n\n'+tags:'');
 if(count(suffix)>=p.limit-12)suffix='\n\n'+a.remoteUrl;
 if(count(suffix)>=p.limit)s.fail('URL artikel terlalu panjang untuk '+p.label+'.');
 return truncate(body,p.limit-count(suffix))+suffix;
}
function options(input){
 const style=input.style||'informative',language=input.language||require('./content-language').templateCode();
 if(!styles.includes(style)||!['id','en'].includes(language))s.fail('Gaya atau bahasa CTA tidak valid.');
 return {style,language,cta:s.text(input.cta||'',100,'CTA'),tags:hashtags(input.hashtags)};
}
function generate(input){
 const a=source(input.articleId),opts=options(input),image=input.imageUrl!==undefined?imageUrl(input.imageUrl):suggestedImage(a);
 const variants=Object.entries(platforms).map(([platform,p])=>({platform,label:p.label,limit:p.limit,route:p.route,requiresImage:!!p.image,caption:compose(a,platform,opts),imageUrl:p.image?image:''}));
 return {articleId:a.id,url:a.remoteUrl,options:opts,variants};
}
function savedFor(a){
 const row=s.read(file,[]).find(x=>x.articleId===a.id&&x.url===a.remoteUrl);
 return row||null;
}
function load(id){const a=source(id);return {draft:savedFor(a),suggestedImage:suggestedImage(a)};}
function validateVariants(input){
 const a=source(input.articleId);
 if(!Array.isArray(input.variants)||!input.variants.length||input.variants.length>Object.keys(platforms).length)s.fail('Varian konten tidak valid.');
 const seen=new Set(),variants=input.variants.map(v=>{
  const p=Object.hasOwn(platforms,v.platform)?platforms[v.platform]:null;
  if(!p||seen.has(v.platform))s.fail('Platform salah atau duplikat.');
  seen.add(v.platform);
  const caption=s.text(v.caption,p.limit*2,'Caption',true);
  if(count(caption)>p.limit||!caption.includes(a.remoteUrl))s.fail(p.label+': caption melebihi batas atau tidak memuat URL asli.');
  return {platform:v.platform,label:p.label,limit:p.limit,route:p.route,requiresImage:!!p.image,caption,imageUrl:p.image?imageUrl(v.imageUrl):''};
 });
 return {articleId:a.id,url:a.remoteUrl,options:options(input),variants,updatedAt:new Date().toISOString()};
}
function save(input){
 const row=validateVariants(input),all=s.read(file,[]),old=all.find(x=>x.articleId===row.articleId);
 if(!old&&all.length>=1000)s.fail('Batas 1000 draft konten tercapai.',409);
 s.write(file,[row,...all.filter(x=>x.articleId!==row.articleId)]);return row;
}
function variant(a,platform){return savedFor(a)?.variants.find(x=>x.platform===platform)||null;}
function personalCaption(a){
 const v=variant(a,'facebook-personal');if(!v)return null;
 // The manual-sharing task separately appends the article link. Remove occurrences here.
 return v.caption.split(a.remoteUrl).join('').trim();
}
module.exports={generate,load,save,validateVariants,variant,personalCaption,platforms};
