'use strict';
const {Server}=require('@modelcontextprotocol/sdk/server/index.js');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {ListToolsRequestSchema,CallToolRequestSchema}=require('@modelcontextprotocol/sdk/types.js');
const {apiKeyAuth}=require('../api/middleware/auth');
const {listAccounts,getAccountBlogs,getAccountCredentials}=require('../multiconfig');
const s=require('../dashboard/studio'),pkg=require('../../package.json');
const automation=require('../dashboard/automation');
const str={type:'string'},bool={type:'boolean'}, target={accountId:str,blogId:str};
const tools=[
 ['list_accounts','List registered accounts and cached blogs; no tokens.',{},[],()=>listAccounts().map(accountId=>({accountId,authorized:!!getAccountCredentials(accountId)?.tokens?.refresh_token,blogs:getAccountBlogs(accountId)}))],
 ['list_articles','List Studio articles for one explicitly specified account and blog.',target,['accountId','blogId'],a=>{s.target(a.accountId,a.blogId);return s.listArticles().filter(x=>x.accountId===a.accountId&&x.blogId===a.blogId);}],
 ['create_draft','Create a local draft; never publishes automatically.',{...target,title:str,body:str,description:str,labels:{type:'array',items:str}},['accountId','blogId','title','body'],a=>s.saveArticle(a)],
 ['queue_draft','Add a local draft to the user-configured publishing queue; requires explicit confirmation.',{id:str,confirm:bool},['id','confirm'],a=>{if(a.confirm!==true)s.fail('Explicit confirmation required.');return s.queueArticle(a.id,true);}],
 ['list_remote_posts','List Blogger posts for a specific authorized account and blog.',{...target,pageToken:str},['accountId','blogId'],a=>s.remotePosts(a.accountId,a.blogId,a.pageToken)],
 ['send_draft','Send a local article to Blogger as a draft, not publicly visible.',{id:str},['id'],a=>s.publishArticle(a.id,'draft')],
 ['publish_article','Publish a specific Studio article publicly; requires explicit confirmation.',{id:str,confirm:bool},['id','confirm'],a=>{if(a.confirm!==true)s.fail('Explicit confirmation required.');return s.publishArticle(a.id,'published');}],
 ['list_schedules','List managed schedules for one target blog.',target,['accountId','blogId'],a=>{s.target(a.accountId,a.blogId);return s.listJobs().filter(x=>x.accountId===a.accountId&&x.blogId===a.blogId);}],
 ['analyze_seo','Analyze a Studio draft and suggest same-blog internal links.',{id:str,keyword:str},['id'],a=>{const article=s.getArticle(a.id);return automation.seo({...article,keyword:a.keyword||''});}],
 ['list_generation_jobs','List generation schedules for a selected account and blog.',target,['accountId','blogId'],a=>{s.target(a.accountId,a.blogId);return automation.jobs().filter(x=>x.config.accountId===a.accountId&&x.config.blogId===a.blogId);}],
 ['list_batches','List generation batch progress for a selected account and blog.',target,['accountId','blogId'],a=>{s.target(a.accountId,a.blogId);return automation.batchList().filter(x=>x.config.accountId===a.accountId&&x.config.blogId===a.blogId);}],
 ['activity_summary','Get Studio operational counts (not visitor analytics).',{},[],()=>s.metrics()]
];
function createStudioMcpServer(){const server=new Server({name:'blogger-publisher-pro',version:pkg.version},{capabilities:{tools:{}}});
 server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:tools.map(([name,description,properties,required])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}))}));
 server.setRequestHandler(CallToolRequestSchema,async req=>{const t=tools.find(x=>x[0]===req.params.name);try{if(!t)throw Error('Unknown tool');const args=req.params.arguments||{};for(const key of t[3])if(!(key in args))throw Error('Missing argument: '+key);const result=await t[4](args);return{content:[{type:'text',text:JSON.stringify(result)}]};}catch(e){return{isError:true,content:[{type:'text',text:e.status?e.message:'Operation failed. Check arguments or server logs.'}]};}});
 return server;}
function mountRemoteMcp(app){app.all('/mcp', (req,res,next)=>{if(req.headers.origin){try{const u=new URL(req.headers.origin);if(u.host!==req.headers.host)return res.status(403).json({error:'Origin rejected.'});}catch{return res.status(403).json({error:'Origin rejected.'});}}if(!req.headers['x-api-key']&&/^Bearer /i.test(req.headers.authorization||''))req.headers['x-api-key']=req.headers.authorization.slice(7);next();},apiKeyAuth,async(req,res)=>{
 if(req.method!=='POST')return res.status(405).set('Allow','POST').json({jsonrpc:'2.0',error:{code:-32000,message:'Stateless mode: POST only.'},id:null});
 const server=createStudioMcpServer();const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 res.on('close',()=>{transport.close().catch(()=>{});server.close().catch(()=>{});});
 try{await server.connect(transport);await transport.handleRequest(req,res,req.body);}catch{if(!res.headersSent)res.status(500).json({jsonrpc:'2.0',error:{code:-32603,message:'Internal MCP error'},id:null});}
 });}
module.exports={createStudioMcpServer,mountRemoteMcp};
