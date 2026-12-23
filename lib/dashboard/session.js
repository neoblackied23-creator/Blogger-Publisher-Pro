'use strict';

const crypto = require('node:crypto');

const hash = value => crypto.createHash('sha256').update(value).digest();
const equivalent = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length > 0 && b.length > 0 && crypto.timingSafeEqual(hash(a), hash(b));

function createSessions({ getKey, now = Date.now, ttl = 8 * 60 * 60 * 1000, limit = 100 } = {}) {
  const active = new Map();
  const prune = () => { for (const [id, s] of active) if (s.expires <= now()) active.delete(id); };
  function login(key) {
    if (!equivalent(key, getKey())) return null;
    prune();
    while (active.size >= limit) active.delete(active.keys().next().value);
    const token = crypto.randomBytes(32).toString('hex');
    active.set(token, { expires: now() + ttl, fingerprint: hash(key).toString('hex') });
    return token;
  }
  function valid(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
    prune();
    const s = active.get(token);
    if (!s) return false;
    if (s.fingerprint !== hash(getKey()).toString('hex')) { active.delete(token); return false; }
    return true;
  }
  return { login, valid, logout: token => active.delete(token), maxAge: ttl };
}
module.exports = { createSessions };
