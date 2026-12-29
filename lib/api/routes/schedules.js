'use strict';

const express = require('express');
const cron = require('node-cron');
const { google } = require('googleapis');
const { BloggerPublisherCore } = require('../../sdk/core');
const { buildAuthClient } = require('../helpers/auth-client');
const { validatePath } = require('../helpers/validate-path');
const {
  addSchedule,
  removeSchedule,
  loadSchedules,
  getAccountCredentials,
  saveAccountCredentials,
  accountExists,
} = require('../../multiconfig');
const { loadConfig } = require('../../config');

const router = express.Router();

const REDIRECT_URI = 'http://localhost:1826/api/accounts/_callback';

// In-memory registry of running cron tasks { scheduleId: cronTask }
const runningTasks = Object.create(null);
const activeBlogs=new Set();
async function runExclusive(schedule,fn){
 const key=String(schedule.blogId);
 if(activeBlogs.has(key)){console.warn("[Scheduler] Overlap skipped: "+schedule.id);return {skipped:true};}
 activeBlogs.add(key);try{return await fn();}finally{activeBlogs.delete(key);}
}

function startScheduleTask(schedule) {
  if (runningTasks[schedule.id]) {
    runningTasks[schedule.id].destroy();
    delete runningTasks[schedule.id];
  }

  if (!cron.validate(schedule.cron)) {
    console.warn(`[Scheduler] Invalid cron expression for schedule ${schedule.id}: ${schedule.cron}`);
    return;
  }

  const task = cron.schedule(schedule.cron, () => runExclusive(schedule,async () => {
    console.log(`[Scheduler] Running schedule ${schedule.id}: ${schedule.filePath || schedule.targetDir}`);
    try {
      const creds = getAccountCredentials(schedule.accountId);
      if (!creds || !creds.tokens) {
        console.error(`[Scheduler] Account "${schedule.accountId}" not authorized. Skipping.`);
        return;
      }
      if(Array.isArray(creds.selectedBlogIds)&&!creds.selectedBlogIds.includes(String(schedule.blogId)))return;
      const authClient = buildAuthClient(schedule.accountId, creds);
      const publisher = new BloggerPublisherCore({ authClient, blogId: schedule.blogId, pathPolicy:validatePath, allowDelete:false });

      publisher.on('progress', (e) => {
        console.log(`[Scheduler][${schedule.id}]`, e.type, e.message || e.file || '');
      });

      if (schedule.targetDir) {
        await publisher.publishDirectory(schedule.targetDir);
      } else {
        await publisher.publishFile(schedule.filePath);
      }
      console.log(`[Scheduler] Schedule ${schedule.id} completed.`);
    } catch (err) {
      console.error(`[Scheduler] Schedule ${schedule.id} failed:`, err.message);
    }
  }),{noOverlap:true});

  runningTasks[schedule.id] = task;
  console.log(`[Scheduler] Started schedule ${schedule.id} — cron: "${schedule.cron}"`);
}

function restoreSchedules() {
  const schedules = loadSchedules();
  schedules.forEach(startScheduleTask);
  console.log(`[Scheduler] Restored ${schedules.length} schedule(s).`);
}

// GET /api/schedules — list all schedules + running status
router.get('/', (req, res) => {
  const schedules = loadSchedules().map(s => ({
    ...s,
    isRunning: !!runningTasks[s.id],
  }));
  res.json({ schedules });
});

// GET /api/schedules/running — must be before /:id to avoid route conflict
router.get('/running', (req, res) => {
  const running = Object.keys(runningTasks);
  res.json({ running, count: running.length });
});

// POST /api/schedules — create a new schedule
router.post('/', (req, res) => {
  const { accountId, blogId, filePath, targetDir, cron: cronExpr, label } = req.body;

  if (!accountId || !blogId || !cronExpr) {
    return res.status(400).json({ error: 'accountId, blogId, and cron are required.' });
  }
  if (!filePath && !targetDir) {
    return res.status(400).json({ error: 'Either filePath or targetDir is required.' });
  }

  let safeFilePath = null;
  let safeTargetDir = null;

  if (filePath) {
    const check = validatePath(filePath, 'file');
    if (!check.valid) return res.status(check.status||400).json({ error: check.error });
    safeFilePath = check.resolved;
  }
  if (targetDir) {
    const check = validatePath(targetDir, 'directory');
    if (!check.valid) return res.status(check.status||400).json({ error: check.error });
    safeTargetDir = check.resolved;
  }

  if (!cron.validate(cronExpr)) {
    return res.status(400).json({ error: `Invalid cron expression: "${cronExpr}"` });
  }
  if (!accountExists(accountId)) {
    return res.status(404).json({ error: `Account "${accountId}" not found.` });
  }

  const creds = getAccountCredentials(accountId);
  if (!creds || !creds.tokens) {
    return res.status(401).json({
      error: `Account "${accountId}" not authorized.`,
      hint: `Call POST /api/accounts/${accountId}/auth first.`
    });
  }

  if(Array.isArray(creds.selectedBlogIds)&&!creds.selectedBlogIds.includes(String(blogId)))return res.status(403).json({error:"Blog belum dipilih di dashboard."});
  const schedule = addSchedule({ accountId, blogId, filePath: safeFilePath, targetDir: safeTargetDir, cron: cronExpr, label: label || '' });
  startScheduleTask(schedule);

  res.json({ schedule, isRunning: true });
});

// DELETE /api/schedules/:id — stop and remove a schedule
router.delete('/:id', (req, res) => {
  const { id } = req.params;

  if (runningTasks[id]) {
    runningTasks[id].destroy();
    delete runningTasks[id];
  }

  const removed = removeSchedule(id);
  if (!removed) return res.status(404).json({ error: `Schedule "${id}" not found.` });

  res.json({ id, status: 'stopped and removed' });
});

function stopSchedules(){for(const id of Object.keys(runningTasks)){runningTasks[id].destroy();delete runningTasks[id];}}
module.exports = { router, restoreSchedules,stopSchedules,runExclusive };
