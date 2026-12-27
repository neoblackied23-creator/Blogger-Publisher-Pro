'use strict';
(async()=>{
 const origin='http://127.0.0.1:1826', version='1.6.0-rc.33';
 const get=async p=>{const r=await fetch(origin+p,{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error(p+' HTTP '+r.status);return r;};
 const status=await(await get('/api/status')).json(),html=await(await get('/')).text();
 console.log('Versi server: '+status.version);
 if(status.version!==version||!html.includes('Muse AI (MCP Connector)')||!html.includes('data-view="muse"')||!html.includes('data-view="media"')||!html.includes('data-view="content-bulk"')||!html.includes('data-view="planner"')||!html.includes('data-view="campaign"')||!html.includes('data-view="super-page"')||!html.includes('data-view="brand"')||!html.includes('id="muse-tool-list"')||!html.includes('data-view="rewrite"')||!html.includes('data-view="keywords"')||!html.includes('data-view="links"')||!html.includes('id="media-processing-fields"')||!html.includes('data-view="quality"')||!html.includes('data-view="search-console"')||!html.includes('data-view="index-monitor"')||!html.includes('data-view="wordpress"')||!html.includes('data-view="yield-studio"')||!html.includes('id="ai-destination"')||!html.includes('data-view="novel-studio"')||!html.includes('data-view="book-studio"'))throw Error('Server belum memuat dashboard RC33.');
 for(const file of ['longform.js','index-monitor.js','wordpress.js','yield-studio.js','search-console.js','quality.js','internal-links.js','keywords.js','rewrite.js','app.js','automation.js','research.js','media.js','bulk.js','planner.js','campaign.js','super-page.js','brand.js','muse.js','studio.js','social.js','native-social.js','native-publish.js','facebook-personal.js','repurpose.js','social-calendar.js','muse-social.js','monitoring.js','style.css'])await get('/dashboard/assets/'+file);
 const unauth=await fetch(origin+'/api/accounts',{signal:AbortSignal.timeout(5000)});if(unauth.status!==401)throw Error('API accounts tidak menolak akses tanpa key.');
 const mcp=await fetch(origin+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)});if(mcp.status!==401)throw Error('MCP tidak menolak akses tanpa key.');
 console.log('PASS: versi server, aset dashboard, proteksi API dan MCP. Jika domain masih lama, cek route tunnel/cache.');
})().catch(e=>{console.error('GAGAL: '+e.message);process.exitCode=1;});
