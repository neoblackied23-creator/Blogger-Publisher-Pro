'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const json = require('./sdk/json-store');
const {acquire,atomicWrite}=require('./sdk/process-lock');

const BASE_DIR = path.join(os.homedir(), '.blogger-publisher');
const ACCOUNTS_DIR = path.join(BASE_DIR, 'accounts');
const API_KEY_FILE = path.join(BASE_DIR, 'api.key');
const SCHEDULES_FILE = path.join(BASE_DIR, 'schedules.json');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode:0o700 });
}

// ─── API Key ──────────────────────────────────────────────────────────────────

function getOrCreateApiKey() {
  ensureDir(BASE_DIR);
  const read=()=>{const key=fs.readFileSync(API_KEY_FILE,'utf8').trim();if(!key)throw Error('API key file kosong; periksa backup sebelum membuat ulang.');return key;};
  if(fs.existsSync(API_KEY_FILE))return read();
  const release=acquire(API_KEY_FILE+'.store.lock');
  try{if(fs.existsSync(API_KEY_FILE))return read();const key='bp_'+crypto.randomBytes(24).toString('hex');atomicWrite(API_KEY_FILE,key);return key;}finally{release();}

}

// ─── Accounts ─────────────────────────────────────────────────────────────────

function listAccounts() {
  ensureDir(ACCOUNTS_DIR);
  return fs.readdirSync(ACCOUNTS_DIR).filter(f => {
    return fs.statSync(path.join(ACCOUNTS_DIR, f)).isDirectory();
  });
}

function getAccountDir(accountId) {
  // Validate accountId to prevent path traversal outside ACCOUNTS_DIR
  if (!accountId || typeof accountId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(accountId)) {
    throw new Error(`Invalid accountId: ${accountId}`);
  }
  return path.join(ACCOUNTS_DIR, accountId);
}

function getAccountCredentials(accountId) {
  const credFile = path.join(getAccountDir(accountId), 'credentials.json');
  return json.read(credFile,null,{kind:'object'});
}

function saveAccountCredentials(accountId, credentials) {
  const dir = getAccountDir(accountId);
  ensureDir(dir);
  json.write(path.join(dir,'credentials.json'),credentials,{kind:'object'});

}

function updateAccountCredentials(accountId,fn){
  const dir=getAccountDir(accountId);if(!fs.existsSync(dir))return null;
  return json.update(path.join(dir,'credentials.json'),null,fn,{kind:'object'});
}
function deleteAccount(accountId) {
  const dir = getAccountDir(accountId);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true });
  return true;
}

function getAccountBlogs(accountId) {
  const blogsFile = path.join(getAccountDir(accountId), 'blogs.json');
  return json.read(blogsFile,[],{kind:'array'});
}

function saveAccountBlogs(accountId, blogs) {
  const dir = getAccountDir(accountId);
  ensureDir(dir);
  json.write(path.join(dir,'blogs.json'),blogs,{kind:'array'});
}

function updateAccountBlogs(accountId,fn){
  if(!accountExists(accountId))return null;
  return json.update(path.join(getAccountDir(accountId),'blogs.json'),[],fn,{kind:'array'});
}

function accountExists(accountId) {
  return fs.existsSync(getAccountDir(accountId));
}

// ─── Schedules ────────────────────────────────────────────────────────────────

function loadSchedules() {
  return json.read(SCHEDULES_FILE,[],{kind:'array'});
}
function saveSchedules(schedules) {
  json.write(SCHEDULES_FILE,schedules,{kind:'array'});
}
function addSchedule(schedule) {
  const id=crypto.randomBytes(8).toString('hex'),newSchedule={id,createdAt:new Date().toISOString(),...schedule};
  json.update(SCHEDULES_FILE,[],rows=>[...rows,newSchedule],{kind:'array'});return newSchedule;
}
function removeSchedule(id) {
  let removed=false;
  json.update(SCHEDULES_FILE,[],rows=>{const filtered=rows.filter(s=>s.id!==id);removed=filtered.length!==rows.length;return removed?filtered:undefined;},{kind:'array'});return removed;
}

module.exports = {
  BASE_DIR,
  getOrCreateApiKey,
  listAccounts,
  getAccountDir,
  getAccountCredentials,
  saveAccountCredentials,
  updateAccountCredentials,
  deleteAccount,
  getAccountBlogs,
  saveAccountBlogs,
  updateAccountBlogs,
  accountExists,
  loadSchedules,
  saveSchedules,
  addSchedule,
  removeSchedule,
};
