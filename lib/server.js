'use strict';
const crypto = require('crypto');

/* Storage adapter.
   Production: Supabase free tier, one jsonb row (table cs3_state, see supabase/schema.sql).
   Fallback: in-memory (local dev / demo). WARNING: in-memory on Vercel is NOT durable
   across serverless instances - accounts/invites/matches can disappear. Use Supabase. */
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const useSupabase = !!(SUPABASE_URL && SUPABASE_KEY);
if (!useSupabase && process.env.VERCEL) {
  console.warn('[cs3] WARNING: SUPABASE_URL/SUPABASE_SERVICE_KEY not set - using in-memory storage. Data will NOT persist reliably on Vercel.');
}
let memoryState = global.__cs3State || (global.__cs3State = null);
const emptyState = () => ({ accounts: [], sessions: [], invites: [], matches: [] });

async function sbFetch(path, opts = {}) {
  const r = await fetch(SUPABASE_URL + path, {
    ...opts,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!r.ok) throw new Error('Supabase error ' + r.status + ': ' + (await r.text()).slice(0, 300));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function loadState() {
  if (!useSupabase) {
    if (!memoryState) memoryState = global.__cs3State = emptyState();
    return memoryState;
  }
  const rows = await sbFetch('/rest/v1/cs3_state?id=eq.1&select=data');
  if (!rows || !rows.length) return emptyState();
  return Object.assign(emptyState(), rows[0].data || {});
}
async function saveState(state) {
  // prune old sessions / finished matches / old invites to keep the row small
  const now = Date.now();
  state.sessions = state.sessions.filter(s => s.expires > now);
  state.invites = state.invites.filter(i => now - i.created < 7 * 864e5);
  state.matches = state.matches.filter(m => now - m.created < 864e5);
  if (!useSupabase) { memoryState = global.__cs3State = state; return; }
  await sbFetch('/rest/v1/cs3_state', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ id: 1, data: state, updated_at: new Date().toISOString() }),
  });
}

/* ---------- helpers ---------- */
const id = () => crypto.randomBytes(12).toString('hex');
const now = () => Date.now();
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const calc = crypto.scryptSync(String(pw), salt, 64);
  const orig = Buffer.from(hash, 'hex');
  return calc.length === orig.length && crypto.timingSafeEqual(calc, orig);
}
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionCookie(req, token, maxAge) {
  const secure = (req.headers['x-forwarded-proto'] === 'https') || !!process.env.VERCEL;
  return `cs3_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}` + (secure ? '; Secure' : '');
}
function send(res, status, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extraHeaders || {}) });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
    req.on('error', reject);
  });
}
const validUsername = u => /^[A-Za-z0-9_]{3,16}$/.test(String(u || ''));
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
function publicAccount(a) { return a ? { id: a.id, email: a.email || null, username: a.username || null, google: !!a.googleSub } : null; }
function createSession(state, req, res, account) {
  const token = crypto.randomBytes(32).toString('hex');
  state.sessions.push({ tokenHash: tokenHash(token), accountId: account.id, expires: now() + 30 * 864e5 });
  return sessionCookie(req, token, 30 * 86400);
}
function currentAccount(state, req) {
  const t = parseCookies(req).cs3_session;
  if (!t) return null;
  const s = state.sessions.find(x => x.tokenHash === tokenHash(t) && x.expires > now());
  if (!s) return null;
  return state.accounts.find(a => a.id === s.accountId) || null;
}
function claimUsername(state, account, username) {
  username = String(username || '').trim();
  if (!validUsername(username)) return { error: 'Username invalid: 3-16 caractere, litere/cifre/_' };
  if (account.username) return { error: 'Username-ul este permanent si nu poate fi schimbat.' };
  const taken = state.accounts.some(a => a.username && a.username.toLowerCase() === username.toLowerCase());
  if (taken) return { error: 'Username indisponibil, alege altul.' };
  account.username = username;
  return { ok: true };
}

/* ---------- main handler ---------- */
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let path = url.searchParams.get('path') ? '/api/' + url.searchParams.get('path') : url.pathname;
  path = path.replace(/\/+$/, '') || '/api';
  const method = req.method;
  try {
    /* Google OAuth (only when env vars are configured) */
    if (path === '/api/auth/google' && method === 'GET') {
      const cid = process.env.GOOGLE_CLIENT_ID;
      if (!cid) return send(res, 501, { error: 'Google login nu este configurat inca (GOOGLE_CLIENT_ID lipseste). Foloseste email + parola.' });
      const redirect = origin(req) + '/api/auth/google/callback';
      const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: cid, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', prompt: 'select_account',
      });
      res.writeHead(302, { Location: authUrl }); return res.end();
    }
    if (path === '/api/auth/google/callback' && method === 'GET') {
      const code = url.searchParams.get('code');
      if (!code) { res.writeHead(302, { Location: '/?auth=error' }); return res.end(); }
      const redirect = origin(req) + '/api/auth/google/callback';
      const tokRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirect, grant_type: 'authorization_code' }),
      });
      const tok = await tokRes.json();
      if (!tok.access_token) { res.writeHead(302, { Location: '/?auth=error' }); return res.end(); }
      const info = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + tok.access_token } })).json();
      const state = await loadState();
      let account = state.accounts.find(a => a.googleSub === info.sub) || state.accounts.find(a => info.email && a.email === info.email.toLowerCase());
      if (!account) { account = { id: id(), email: (info.email || '').toLowerCase(), googleSub: info.sub, username: null, created: now() }; state.accounts.push(account); }
      if (!account.googleSub) account.googleSub = info.sub;
      const cookie = createSession(state, req, res, account);
      await saveState(state);
      res.writeHead(302, { Location: '/', 'Set-Cookie': cookie }); return res.end();
    }

    const state = await loadState();
    const me = currentAccount(state, req);

    if (path === '/api/me' && method === 'GET') {
      return send(res, 200, { account: publicAccount(me), googleConfigured: !!process.env.GOOGLE_CLIENT_ID, persistent: useSupabase });
    }
    if (path === '/api/auth/register' && method === 'POST') {
      const b = await readBody(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) return send(res, 400, { error: 'Email invalid.' });
      if (String(b.password || '').length < 6) return send(res, 400, { error: 'Parola trebuie sa aiba minim 6 caractere.' });
      if (state.accounts.some(a => a.email === email)) return send(res, 409, { error: 'Exista deja un cont cu acest email. Logheaza-te.' });
      const account = { id: id(), email, passHash: hashPassword(b.password), username: null, created: now() };
      state.accounts.push(account);
      if (b.username) { const r = claimUsername(state, account, b.username); if (r.error) { state.accounts = state.accounts.filter(a => a !== account); return send(res, 409, r); } }
      const cookie = createSession(state, req, res, account);
      await saveState(state);
      return send(res, 200, { account: publicAccount(account) }, { 'Set-Cookie': cookie });
    }
    if (path === '/api/auth/login' && method === 'POST') {
      const b = await readBody(req);
      const email = String(b.email || '').trim().toLowerCase();
      const account = state.accounts.find(a => a.email === email);
      if (!account || !verifyPassword(b.password || '', account.passHash)) return send(res, 401, { error: 'Email sau parola gresita.' });
      const cookie = createSession(state, req, res, account);
      await saveState(state);
      return send(res, 200, { account: publicAccount(account) }, { 'Set-Cookie': cookie });
    }
    if (path === '/api/auth/logout' && method === 'POST') {
      const t = parseCookies(req).cs3_session;
      if (t) state.sessions = state.sessions.filter(s => s.tokenHash !== tokenHash(t));
      await saveState(state);
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }

    /* everything below needs login */
    if (!me) return send(res, 401, { error: 'Nu esti logat.' });

    if (path === '/api/username' && method === 'POST') {
      const b = await readBody(req);
      const r = claimUsername(state, me, b.username);
      if (r.error) return send(res, 409, r);
      await saveState(state);
      return send(res, 200, { account: publicAccount(me) });
    }
    if (!me.username) return send(res, 403, { error: 'Alege-ti username-ul mai intai.' });

    if (path === '/api/invites' && method === 'POST') {
      const b = await readBody(req);
      const to = String(b.toUsername || '').trim();
      const target = state.accounts.find(a => a.username && a.username.toLowerCase() === to.toLowerCase());
      if (!target) return send(res, 404, { error: 'Nu exista niciun jucator cu username-ul acesta.' });
      if (target.id === me.id) return send(res, 400, { error: 'Nu te poti invita pe tine.' });
      expireInvites(state);
      const dup = state.invites.find(i => i.fromId === me.id && i.toId === target.id && i.status === 'pending');
      if (dup) return send(res, 200, { invite: dup });
      const invite = {
        id: id(), fromId: me.id, fromUsername: me.username, toId: target.id, toUsername: target.username,
        mode: b.mode === '5v5' ? '5v5' : '1v1',
        map: b.map === 'mirage' ? 'mirage' : 'dust2',
        difficulty: ['easy', 'medium', 'hard'].includes(b.difficulty) ? b.difficulty : 'medium',
        side: b.side === 'CT' ? 'CT' : 'T',
        status: 'pending', matchId: null, created: now(),
      };
      state.invites.push(invite);
      await saveState(state);
      return send(res, 200, { invite });
    }
    if (path === '/api/invites' && method === 'GET') {
      expireInvites(state);
      const incoming = state.invites.filter(i => i.toId === me.id && i.status === 'pending');
      const outgoing = state.invites.filter(i => i.fromId === me.id).slice(-10);
      return send(res, 200, { incoming, outgoing });
    }
    if (path === '/api/invites/respond' && method === 'POST') {
      const b = await readBody(req);
      expireInvites(state);
      const invite = state.invites.find(i => i.id === b.id && i.toId === me.id && i.status === 'pending');
      if (!invite) return send(res, 404, { error: 'Invitatia nu mai exista.' });
      if (!b.accept) { invite.status = 'declined'; await saveState(state); return send(res, 200, { invite }); }
      invite.status = 'accepted';
      const match = {
        id: id(), created: now(), mode: invite.mode, map: invite.map, difficulty: invite.difficulty,
        hostUsername: invite.fromUsername,
        players: {
          [invite.fromUsername]: { username: invite.fromUsername, side: invite.side, state: null, lastSeen: 0 },
          [invite.toUsername]: { username: invite.toUsername, side: invite.side === 'T' ? 'CT' : 'T', state: null, lastSeen: 0 },
        },
        hostSnapshot: null, events: [], eventSeq: 0,
      };
      invite.matchId = match.id;
      state.matches.push(match);
      await saveState(state);
      return send(res, 200, { invite, match: matchView(match, me) });
    }
    if (path === '/api/match' && method === 'GET') {
      const match = findMatch(state, url.searchParams.get('id'), me);
      if (!match) return send(res, 404, { error: 'Meciul nu exista.' });
      return send(res, 200, { match: matchView(match, me, Number(url.searchParams.get('since') || 0)) });
    }
    if (path === '/api/match/state' && method === 'POST') {
      const b = await readBody(req);
      const match = findMatch(state, b.matchId, me);
      if (!match) return send(res, 404, { error: 'Meciul nu exista.' });
      const slot = match.players[me.username];
      if (b.player) { slot.state = sanitizePlayer(b.player); slot.lastSeen = now(); }
      if (me.username === match.hostUsername && b.hostSnapshot && JSON.stringify(b.hostSnapshot).length < 60000) match.hostSnapshot = b.hostSnapshot;
      if (Array.isArray(b.events)) {
        for (const ev of b.events.slice(0, 20)) {
          if (!EVENT_TYPES.has(String(ev.type || ''))) continue;
          const eid = String(ev.id || '').slice(0, 64);
          /* dedupe: a retried/overlapping poll must never apply one
             shot's damage twice */
          if (eid && match.events.some(e => e.id === eid && e.from === me.username)) continue;
          match.events.push({ seq: ++match.eventSeq, id: eid || null, from: me.username, type: String(ev.type || ''), target: String(ev.target || ''), dmg: Math.max(0, Math.min(500, Number(ev.dmg) || 0)), round: Number(ev.round) || null, data: sanitizeEventData(ev.data), at: now() });
        }
        if (match.events.length > 300) match.events = match.events.slice(-300);
      }
      await saveState(state);
      return send(res, 200, { match: matchView(match, me, Number(b.since || 0)) });
    }
    return send(res, 404, { error: 'Endpoint necunoscut.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Eroare de server: ' + e.message });
  }
}
function origin(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return proto + '://' + (req.headers['x-forwarded-host'] || req.headers.host);
}
function findMatch(state, matchId, me) {
  const m = state.matches.find(x => x.id === matchId);
  if (!m || !m.players[me.username]) return null;
  return m;
}
const EVENT_TYPES = new Set(['hit','bothit','died','feed','plant','defuse','flash','radio','smoke','nade','smokehole']);
function expireInvites(state) {
  const t = now();
  for (const i of state.invites) if (i.status === 'pending' && t - i.created > 5 * 60e3) i.status = 'expired';
}
function sanitizeEventData(d) {
  if (!d || typeof d !== 'object') return null;
  const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const out = {};
  if (d.head != null) out.head = !!d.head;
  if (d.weapon != null) out.weapon = String(d.weapon).slice(0, 30);
  if (d.fromX != null) out.fromX = num(d.fromX);
  if (d.fromZ != null) out.fromZ = num(d.fromZ);
  if (d.site != null) out.site = String(d.site).slice(0, 4);
  if (d.x != null) out.x = num(d.x);
  if (d.z != null) out.z = num(d.z);
  if (d.takeover != null) out.takeover = !!d.takeover;
  if (d.n != null) out.n = Math.max(1, Math.min(6, Math.floor(num(d.n))));
  if (d.html != null) out.html = String(d.html).slice(0, 400);
  return out;
}
function sanitizePlayer(p) {
  const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
  return {
    x: num(p.x), y: num(p.y), z: num(p.z), yaw: num(p.yaw), pitch: num(p.pitch),
    hp: Math.max(0, Math.min(100, num(p.hp, 100))), alive: !!p.alive,
    weapon: String(p.weapon || '').slice(0, 30), side: p.side === 'CT' ? 'CT' : 'T',
    money: num(p.money), kills: num(p.kills), deaths: num(p.deaths), round: num(p.round),
    assists: num(p.assists), ownAlive: !!p.ownAlive, takeover: !!p.takeover,
    takeoverMate: Math.max(-1, Math.min(4, Math.floor(num(p.takeoverMate, -1)))),
    takeoverMoney: num(p.takeoverMoney),
  };
}
function matchView(match, me, since = 0) {
  return {
    id: match.id, mode: match.mode, map: match.map, difficulty: match.difficulty,
    hostUsername: match.hostUsername, youAreHost: me.username === match.hostUsername,
    players: match.players, hostSnapshot: match.hostSnapshot,
    events: match.events.filter(e => e.seq > since && e.from !== me.username), now: now(),
    eventSeq: match.eventSeq,
  };
}
module.exports = { handle, _test: { hashPassword, verifyPassword, validUsername } };
