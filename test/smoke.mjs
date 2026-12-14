// Smoke test: starts dev server on port 3457, tests auth/username/invites/match sync.
import { spawn } from 'child_process';
const base = 'http://localhost:3457';
const server = spawn('node', ['dev-server.js'], { env: { ...process.env, PORT: '3457' }, stdio: 'pipe' });
let cookieA = '', cookieB = '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(path, { method = 'GET', body, cookie } = {}) {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data, setCookie: r.headers.get('set-cookie') };
}
function assert(cond, label) { console.log((cond ? 'PASS' : 'FAIL') + ' ' + label); if (!cond) process.exitCode = 1; }
try {
  await sleep(700);
  let r = await call('/api/me'); assert(r.status === 200 && !r.data.account, 'me logged out');
  r = await call('/api/auth/register', { method: 'POST', body: { email: 'a@test.ro', password: 'parola1' } });
  assert(r.status === 200, 'register A'); cookieA = r.setCookie.split(';')[0];
  r = await call('/api/username', { method: 'POST', cookie: cookieA, body: { username: 'jucator1' } });
  assert(r.status === 200 && r.data.account.username === 'jucator1', 'claim username A');
  r = await call('/api/username', { method: 'POST', cookie: cookieA, body: { username: 'altul' } });
  assert(r.status === 409, 'username permanent (change rejected)');
  r = await call('/api/auth/register', { method: 'POST', body: { email: 'b@test.ro', password: 'parola2' } });
  assert(r.status === 200, 'register B'); cookieB = r.setCookie.split(';')[0];
  r = await call('/api/username', { method: 'POST', cookie: cookieB, body: { username: 'JUCATOR1' } });
  assert(r.status === 409, 'username unique (taken, case-insensitive)');
  r = await call('/api/username', { method: 'POST', cookie: cookieB, body: { username: 'prieten2' } });
  assert(r.status === 200, 'claim username B');
  r = await call('/api/auth/login', { method: 'POST', body: { email: 'a@test.ro', password: 'gresita' } });
  assert(r.status === 401, 'login wrong password rejected');
  r = await call('/api/auth/login', { method: 'POST', body: { email: 'a@test.ro', password: 'parola1' } });
  assert(r.status === 200 && r.data.account.username === 'jucator1', 'login A same username (any device)');
  // invite + decline
  r = await call('/api/invites', { method: 'POST', cookie: cookieA, body: { toUsername: 'prieten2', mode: '1v1', map: 'dust2', difficulty: 'medium', side: 'T' } });
  assert(r.status === 200, 'invite created'); const inv1 = r.data.invite.id;
  r = await call('/api/invites', { cookie: cookieB });
  assert(r.data.incoming.length === 1, 'B sees incoming invite');
  r = await call('/api/invites/respond', { method: 'POST', cookie: cookieB, body: { id: inv1, accept: false } });
  assert(r.status === 200 && r.data.invite.status === 'declined', 'decline works');
  // invite 5v5 + accept + match sync
  r = await call('/api/invites', { method: 'POST', cookie: cookieA, body: { toUsername: 'prieten2', mode: '5v5', map: 'mirage', difficulty: 'hard', side: 'CT' } });
  const inv2 = r.data.invite.id;
  r = await call('/api/invites/respond', { method: 'POST', cookie: cookieB, body: { id: inv2, accept: true } });
  assert(r.status === 200 && r.data.match && r.data.match.players['prieten2'].side === 'T', 'accept creates match, opposite sides');
  const matchId = r.data.match.id;
  r = await call('/api/match/state', { method: 'POST', cookie: cookieA, body: { matchId, player: { x: 1, y: 1.7, z: 2, yaw: 0, hp: 100, alive: true, side: 'CT' }, hostSnapshot: { score: { T: 0, CT: 0 }, round: 1, phase: 'live', planted: null, bots: [] }, events: [{ type: 'hit', target: 'prieten2', dmg: 34 }] } });
  assert(r.status === 200, 'host state sync');
  r = await call('/api/match/state', { method: 'POST', cookie: cookieB, body: { matchId, since: 0, player: { x: 5, y: 1.7, z: 6, yaw: 3, hp: 66, alive: true, side: 'T' } } });
  assert(r.status === 200 && r.data.match.players['jucator1'].state.x === 1, 'guest sees host position');
  assert(r.data.match.events.some(e => e.type === 'hit' && e.dmg === 34), 'guest receives hit event');
  assert(r.data.match.hostSnapshot && r.data.match.hostSnapshot.round === 1, 'guest receives host snapshot');
  r = await call('/api/invites', { method: 'POST', cookie: cookieA, body: { toUsername: 'nu_exista', mode: '1v1' } });
  assert(r.status === 404, 'invite unknown username 404');
  const page = await fetch(base + '/'); assert(page.status === 200 && (await page.text()).includes('COUNTER STRIKE 3'), 'index served');
  console.log('SMOKE DONE');
} finally { server.kill(); }
