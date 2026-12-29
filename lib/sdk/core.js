'use strict';

const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const { marked } = require('marked');
const matter = require('gray-matter');
const { globSync } = require('glob');
const crypto = require('crypto');
const { FrontmatterSchema } = require('../schema');
const { uploadImage } = require('../uploader');

const {atomicWrite}=require('./process-lock');
const journal=require('./publication-journal');
const writeOptions={retry:false,timeout:30000};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * BloggerPublisherCore - The pure SDK class.
 * No console.log, no process.exit, no hardcoded config.
 * All behavior is communicated via Events + structured return data.
 *
 * @example
 * const publisher = new BloggerPublisherCore({ authClient, blogId });
 * publisher.on('progress', (e) => console.log(e.message));
 * const result = await publisher.publishFile('/path/to/article.md');
 */
class BloggerPublisherCore extends EventEmitter {
  /**
   * @param {object} options
   * @param {object} options.authClient - Authenticated Google OAuth2 client.
   * @param {string} options.blogId    - Default Blog ID to publish to.
   * @param {object} [options.hooks]   - Optional lifecycle hooks for Pro features.
   * @param {Function} [options.hooks.beforePublish] - Called with parsed meta before publish.
   * @param {Function} [options.hooks.afterPublish]  - Called with result after publish.
   */
  constructor({ authClient, blogId, hooks = {}, pathPolicy=null, allowDelete=true }) {
    super();
    if (!authClient) throw new Error('[SDK] authClient is required.');
    if (!blogId) throw new Error('[SDK] blogId is required.');

    this.authClient = authClient;
    this.blogId = blogId;
    this.hooks = hooks;
    this.pathPolicy=pathPolicy; this.allowDelete=allowDelete;
    this.blogger = google.blogger({ version: 'v3', auth: authClient });
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  _emit(type, data) {
    this.emit('progress', { type, ...data });
  }

  async _processLocalImages(markdownContent, baseDir) {
    const imageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    const matches = [...markdownContent.matchAll(imageRegex)];
    if (matches.length === 0) return markdownContent;

    let result = '';
    let lastIndex = 0;

    for (const match of matches) {
      const fullMatch = match[0];
      const altText = match[1];
      const imagePath = match[2];

      result += markdownContent.substring(lastIndex, match.index);
      lastIndex = match.index + fullMatch.length;

      if (
        !imagePath.startsWith('http://') &&
        !imagePath.startsWith('https://') &&
        !imagePath.startsWith('data:')
      ) {
        try {
          const decodedPath = decodeURIComponent(imagePath);
          const absoluteImagePath = path.resolve(baseDir, decodedPath);

          let realImagePath;
          try {
            realImagePath = fs.realpathSync(absoluteImagePath);
          } catch (err) {
            this._emit('warn', { message: `Image not found (${imagePath}): ${err.message}` });
            result += fullMatch;
            continue;
          }

          // Security check: cegah path traversal keluar dari baseDir (atau pwd jika tidak ada baseDir)
          const allowedBase = path.resolve(baseDir || process.cwd());
          if (!realImagePath.startsWith(allowedBase + path.sep) && realImagePath !== allowedBase) {
            this._emit('warn', { message: `[SECURITY] Path traversal blocked: ${imagePath}` });
            result += fullMatch;
            continue;
          }

          if(this.pathPolicy&&!this.pathPolicy(absoluteImagePath,'asset').valid){result+=fullMatch;continue;}
          this._emit('image_upload_start', { imagePath });
          const cdnUrl = await uploadImage(this.authClient, realImagePath);
          this._emit('image_upload_done', { imagePath, cdnUrl });
          result += `![${altText}](${cdnUrl})`;
          continue;
        } catch (err) {
          this._emit('warn', { message: `Image upload skipped (${imagePath}): ${err.message}` });
        }
      }
      result += fullMatch;
    }

    result += markdownContent.substring(lastIndex);
    return result;
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /**
   * Publish or update a single markdown file to Blogger.
   * @param {string} filePath - Absolute path to the .md file.
   * @param {object} [options]
   * @param {string} [options.blogId] - Override instance blogId.
   * @returns {Promise<PublishResult>}
   */
  async publishFile(filePath, options = {}) {
    if(this.pathPolicy){const safe=this.pathPolicy(filePath,'file');if(!safe.valid)throw Error(safe.error);filePath=safe.resolved;}
    const isStdin=filePath==='-',blogId=String(options.blogId||this.blogId);
    if(!isStdin){filePath=fs.realpathSync(filePath);if(!fs.statSync(filePath).isFile())throw Error('Expected a regular Markdown file.');}
    let raw;
    if(isStdin){const chunks=[];for await(const chunk of process.stdin)chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));raw=Buffer.concat(chunks).toString('utf8');}
    const j=journal.open(filePath,blogId,raw);
    try{
      if(!isStdin)raw=fs.readFileSync(filePath,'utf8');
      const previous=j.read();
      if(previous){
        if(j.stdin&&previous.stage==='completed'&&previous.blogId===blogId)return {status:'skipped',file:filePath,postId:previous.remoteId,url:previous.url};
        const e=Error('Publication uncertain. Check Blogger and recover the existing Post ID before retrying.');e.code='BP_UNCERTAIN';throw e;
      }
      return await this._publishLocked(filePath,blogId,raw,j);
    }finally{j.release();}
  }

  async _publishLocked(filePath,blogId,rawContent,j){
    const isStdin=filePath==='-',original=rawContent;
    let expected=original;
    const saveLocal=content=>{
      if(isStdin)return;
      if(fs.readFileSync(filePath,'utf8')!==expected)throw Error('Local Markdown changed during publication; review journal before retrying.');
      atomicWrite(filePath,content,fs.statSync(filePath).mode&0o777);expected=content;
    };
    this._emit('start',{file:isStdin?'STDIN':path.basename(filePath)});

    // Parse & Validate frontmatter
    let parsed = matter(rawContent);
    const validated = FrontmatterSchema.safeParse(parsed.data);
    if (!validated.success) {
      const issues = validated.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ');
      throw new Error(`Frontmatter validation failed: ${issues}`);
    }

    let meta = {...parsed.data,...validated.data};

    // ── Lifecycle Hook: beforePublish (Pro extension point) ──
    if (this.hooks.beforePublish) {
      await this.hooks.beforePublish({ meta, filePath, rawContent });
    }

    // Handle delete status
    if (meta.status?.toLowerCase() === 'deleted') {
      if(!this.allowDelete)throw Error('Deletion from Markdown is not allowed through the remote publish API.');
      if (meta.blogger_id) {
        this._emit('delete_start', { postId: meta.blogger_id });
        try {
          await this.blogger.posts.delete({ blogId, postId: meta.blogger_id },writeOptions);
          this._emit('delete_done', { postId: meta.blogger_id });
        } catch (err) {
          throw Error('Remote delete not confirmed. Local file retained.');
        }
      }
      if (!isStdin) {
        if(fs.readFileSync(filePath,'utf8')!==original)throw Error('Local file changed; retained after remote delete.');
        try { fs.unlinkSync(filePath); } catch (err) {
          this._emit('warn', { message: `Could not delete local file: ${err.message}` });
        }
      }
      return { status: 'deleted', file: filePath };
    }

    // Process local images
    rawContent = await this._processLocalImages(rawContent, isStdin ? process.cwd() : path.dirname(filePath));
    parsed = matter(rawContent);
    meta = {...parsed.data,...validated.data};
    const markdownBody = parsed.content;
    const htmlContent = marked(markdownBody);

    // Build post body
    const title = meta.title || 'Untitled';
    const labels = meta.labels || [];
    const isDraft = meta.status?.toLowerCase() === 'draft';
    const publishedDate = meta.date ? new Date(meta.date).toISOString() : null;

    const postBody = { title, content: htmlContent, labels };
    if (meta.description) postBody.customMetaData = meta.description.substring(0, 150);
    if (publishedDate) postBody.published = publishedDate;

    // Content hash for change detection
    const dataToHash = `${title}|${meta.description || ''}|${meta.slug || ''}|${labels.join(',')}|${markdownBody}|${isDraft}|${publishedDate || ''}`;
    const currentHash = crypto.createHash('md5').update(dataToHash).digest('hex');

    const existingPostId = meta.blogger_id;

    // Update or Insert
    let result;

    if (existingPostId) {
      if (meta.content_hash === currentHash) {
        this._emit('skip', { file: path.basename(filePath), reason: 'No changes detected' });
        return { status: 'skipped', file: filePath, postId: existingPostId };
      }

      this._emit('update_start', { postId: existingPostId, title });
      const response = await this.blogger.posts.patch({
        blogId, postId: existingPostId, requestBody: postBody
      },writeOptions);
      journal.assertIdentity(response.data,blogId,existingPostId);

      const remote=await this.blogger.posts.get({blogId,postId:existingPostId,view:'ADMIN'},writeOptions);
      journal.assertIdentity(remote.data,blogId,existingPostId);
      const wanted=isDraft?'draft':'live',state=String(remote.data.status||'').toLowerCase();
      if(state!==wanted){
        const transition=await this.blogger.posts[isDraft?'revert':'publish']({blogId,postId:existingPostId},writeOptions);
        journal.assertIdentity(transition.data,blogId,existingPostId);
        const verified=await this.blogger.posts.get({blogId,postId:existingPostId,view:'ADMIN'},writeOptions);
        journal.assertIdentity(verified.data,blogId,existingPostId);
        if(String(verified.data.status||'').toLowerCase()!==wanted)throw Error('Remote post state not confirmed.');
      }

      saveLocal(matter.stringify(markdownBody,{...parsed.data,blogger_id:String(existingPostId),updated_at:new Date().toISOString(),content_hash:currentHash}));

      result = { status: 'updated', file: filePath, postId: existingPostId, url: response.data.url };
    } else {
      const initialTitle=meta.slug||title;
      const row={schema:1,stage:'pending',blogId,initialTitle,title,htmlHash:journal.sha(htmlContent),sourceHash:journal.sha(original),startedAt:new Date().toISOString()};
      j.write(row); // durable intent before any Blogger insert
      this._emit('insert_start',{title});
      const response=await this.blogger.posts.insert({blogId,isDraft,requestBody:{...postBody,title:initialTitle}},writeOptions);
      journal.assertIdentity(response.data,blogId);
      const newPostId=String(response.data.id);
      let finalUrl=response.data.url;
      j.write({...row,stage:'known',remoteId:newPostId});
      // Persist returned ID BEFORE optional slug patch, never repeat insert as recovery.
      const linked={...parsed.data,blogger_id:newPostId};delete linked.content_hash;
      saveLocal(matter.stringify(markdownBody,linked));
      if(meta.slug){
        const patchRes=await this.blogger.posts.patch({blogId,postId:newPostId,requestBody:{title}},writeOptions);
        journal.assertIdentity(patchRes.data,blogId,newPostId);
        finalUrl=patchRes.data.url||finalUrl;
      }
      saveLocal(matter.stringify(markdownBody,{...linked,content_hash:currentHash}));
      if(j.stdin)j.write({...row,stage:'completed',remoteId:newPostId,url:finalUrl||''});
      else j.clear();
      result={status:'published',file:filePath,postId:newPostId,url:finalUrl};
    }

    // ── Lifecycle Hook: afterPublish (Pro extension point) ──
    if (this.hooks.afterPublish) {
      await this.hooks.afterPublish(result);
    }

    this._emit('done', result);
    return result;
  }

  /** Read-only remote reconciliation of a pending file publication using an explicitly verified post ID. */
  async recoverFile(filePath,postId,options={}){
    filePath=fs.realpathSync(filePath);
    const blogId=String(options.blogId||this.blogId),j=journal.open(filePath,blogId);
    try{
      const row=j.read();if(!row||row.blogId!==blogId||!['pending','known'].includes(row.stage))throw Error('No matching unresolved publication journal.');
      if(typeof postId!=='string'||!postId.trim()||row.remoteId&&row.remoteId!==postId)throw Error('Post ID does not match journal.');
      const raw=fs.readFileSync(filePath,'utf8'),parsed=matter(raw);
      if(parsed.data.blogger_id&&String(parsed.data.blogger_id)!==postId)throw Error('Local post ID conflicts.');
      if(!parsed.data.blogger_id&&journal.sha(raw)!==row.sourceHash)throw Error('Source changed; restore original before recovery.');
      const r=await this.blogger.posts.get({blogId,postId,view:'ADMIN'},writeOptions),p=r.data;
      journal.assertIdentity(p,blogId,postId);
      if(String(p.blog?.id)!==blogId||![row.initialTitle,row.title].includes(p.title)||journal.sha(p.content||'')!==row.htmlHash)throw Error('Remote identity/content cannot be verified. No local changes.');
      if(fs.readFileSync(filePath,'utf8')!==raw)throw Error('Source changed during recovery.');
      const linked={...parsed.data,blogger_id:postId};delete linked.content_hash;
      atomicWrite(filePath,matter.stringify(parsed.content,linked),fs.statSync(filePath).mode&0o777);
      j.clear();return {status:'recovered',postId,url:p.url||''};
    }finally{j.release();}
  }

  /**
   * Publish all markdown files in a directory.
   * @param {string} targetDir - Path to directory or single .md file.
   * @param {object} [options]
   * @returns {Promise<BulkResult>}
   */
  async publishDirectory(targetDir, options = {}) {
    if(this.pathPolicy){const safe=this.pathPolicy(targetDir,'directory');if(!safe.valid)throw Error(safe.error);targetDir=safe.resolved;}
    if (targetDir === '-') {
      const result = await this.publishFile('-', options);
      return { total: 1, results: [result] };
    }

    if (!fs.existsSync(targetDir)) {
      throw new Error(`Target not found: ${targetDir}`);
    }

    const stat = fs.statSync(targetDir);
    let mdFiles = [];

    if (stat.isDirectory()) {
      mdFiles = globSync('**/*.md', { cwd: targetDir, absolute: true });
    } else if (targetDir.endsWith('.md')) {
      mdFiles = [path.resolve(targetDir)];
    }

    if (mdFiles.length === 0) {
      return { total: 0, results: [] };
    }

    this._emit('bulk_start', { total: mdFiles.length });
    const results = [];

    for (let i = 0; i < mdFiles.length; i++) {
      try {
        const result = await this.publishFile(mdFiles[i], options);
        results.push(result);
      } catch (err) {
        this._emit('error', { file: mdFiles[i], message: err.message });
        results.push({ status: 'error', file: mdFiles[i], error: err.message });
      }

      if (i < mdFiles.length - 1) {
        this._emit('delay', { seconds: 3 });
        await delay(3000);
      }
    }

    this._emit('bulk_done', { total: mdFiles.length, results });
    return { total: mdFiles.length, results };
  }
}

module.exports = { BloggerPublisherCore };

/**
 * @typedef {object} PublishResult
 * @property {'published'|'updated'|'skipped'|'deleted'|'error'} status
 * @property {string} file
 * @property {string} [postId]
 * @property {string} [url]
 * @property {string} [error]
 *
 * @typedef {object} BulkResult
 * @property {number} total
 * @property {PublishResult[]} results
 */
