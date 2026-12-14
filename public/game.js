'use strict';
/* Counter Strike 3 multiplayer (polling sync, bots fill teams).
   Host simulates bots/round/bomb; guest mirrors host snapshot. */
const $ = id => document.getElementById(id);
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data;
};
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

let me = null, lobbySel = { map: 'dust2', difficulty: 'medium', side: 'T' };
let pendingInvite = null, inviteTimer = null;

async function refreshMe() {
  const d = await api('/api/me');
  me = d.account;
  $('googleBtn').style.display = d.googleConfigured ? '' : 'none';
  $('authScreen').classList.toggle('hidden', !!me);
  $('usernameScreen').classList.toggle('hidden', !(me && !me.username));
  $('lobby').classList.toggle('hidden', !(me && me.username));
  $('userbox').classList.toggle('hidden', !me);
  if (me) $('myUsername').textContent = me.username || '(fără username)';
  if (me && me.username && !inviteTimer) { pollInvites(); inviteTimer = setInterval(pollInvites, 3000); }
}
$('loginBtn').onclick = async () => { try { await post('/api/auth/login', { email: $('authEmail').value, password: $('authPassword').value }); refreshMe(); } catch (e) { $('authMsg').textContent = e.message; } };
$('registerBtn').onclick = async () => { try { await post('/api/auth/register', { email: $('authEmail').value, password: $('authPassword').value }); refreshMe(); } catch (e) { $('authMsg').textContent = e.message; } };
$('logoutBtn').onclick = async () => { await post('/api/auth/logout'); location.reload(); };
$('claimBtn').onclick = async () => { try { await post('/api/username', { username: $('usernameInput').value.trim() }); refreshMe(); } catch (e) { $('usernameMsg').textContent = e.message; } };
for (const [segId, key] of [['mapSeg', 'map'], ['diffSeg', 'difficulty'], ['sideSeg', 'side']]) {
  $(segId).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    lobbySel[key] = b.dataset.v;
    [...$(segId).children].forEach(x => x.classList.toggle('on', x === b));
  });
}
async function sendInvite(mode) {
  try {
    const to = $('friendUsername').value.trim();
    if (!to) throw new Error('Scrie username-ul prietenului.');
    await post('/api/invites', { toUsername: to, mode, ...lobbySel });
    $('inviteMsg').textContent = 'Invitație trimisă lui ' + to + '. Așteaptă să dea Accept…';
  } catch (e) { $('inviteMsg').textContent = e.message; }
}
$('invite1v1').onclick = () => sendInvite('1v1');
$('invite5v5').onclick = () => sendInvite('5v5');
$('practice1v1').onclick = () => startMatch({ local: true, mode: '1v1', ...lobbySel });
$('practice5v5').onclick = () => startMatch({ local: true, mode: '5v5', ...lobbySel });

async function pollInvites() {
  if (!me || !me.username || G.active) return;
  try {
    const d = await api('/api/invites');
    if (d.incoming.length && !pendingInvite) {
      pendingInvite = d.incoming[0];
      $('inviteText').innerHTML = '<b>' + esc(pendingInvite.fromUsername) + '</b> te invită la <b>' +
        (pendingInvite.mode === '5v5' ? '5 vs 5 (echipa lui vs echipa ta)' : 'duel 1 vs 1') + '</b><br>Hartă: ' +
        (pendingInvite.map === 'mirage' ? 'Mirage' : 'Dust 2') + ' · Tu ești ' + (pendingInvite.side === 'T' ? 'COUNTER (albastru)' : 'TERORIST (roșu)');
      $('invitePopup').classList.remove('hidden');
    }
    const acc = d.outgoing.find(i => i.status === 'accepted' && i.matchId && !G.active);
    if (acc) { $('inviteMsg').textContent = acc.toUsername + ' a acceptat! Intrăm în meci…'; enterOnlineMatch(acc.matchId); }
    const dec = d.outgoing.find(i => i.status === 'declined');
    if (dec) $('inviteMsg').textContent = dec.toUsername + ' a refuzat invitația (Decline).';
  } catch (e) { /* retry next poll */ }
}
$('acceptBtn').onclick = async () => {
  if (!pendingInvite) return;
  const inv = pendingInvite; pendingInvite = null; $('invitePopup').classList.add('hidden');
  try { const d = await post('/api/invites/respond', { id: inv.id, accept: true }); enterOnlineMatch(d.match.id, d.match); }
  catch (e) { $('inviteMsg').textContent = e.message; }
};
$('declineBtn').onclick = async () => {
  if (!pendingInvite) return;
  const inv = pendingInvite; pendingInvite = null; $('invitePopup').classList.add('hidden');
  try { await post('/api/invites/respond', { id: inv.id, accept: false }); } catch (e) {}
};
async function enterOnlineMatch(matchId, match) {
  if (G.active) return;
  if (!match) match = (await api('/api/match?id=' + encodeURIComponent(matchId))).match;
  const mySide = match.players[me.username].side;
  startMatch({ local: false, matchId, mode: match.mode, map: match.map, difficulty: match.difficulty, side: mySide, host: match.youAreHost, hostUsername: match.hostUsername });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- weapons (CS2 prices) ---------------- */
const W = (name, price, slot, dmg, rpm, mag, type, extra = {}) => ({ name, price, slot, dmg, rpm, mag, type, ...extra });
const WEAPONS = {
  // T pistols
  'Glock-18': W('Glock-18', 200, 2, 25, 400, 20, 'pistol'), 'Dual Berettas': W('Dual Berettas', 300, 2, 26, 500, 30, 'pistol'),
  'P250': W('P250', 300, 2, 32, 400, 13, 'pistol'), 'Tec-9': W('Tec-9', 500, 2, 33, 500, 18, 'pistol'),
  'CZ75-Auto': W('CZ75-Auto', 500, 2, 26, 600, 12, 'pistol'), 'Desert Eagle': W('Desert Eagle', 700, 2, 53, 267, 7, 'pistol'),
  'R8 Revolver': W('R8 Revolver', 600, 2, 86, 100, 8, 'pistol'),
  // CT pistols
  'USP-S': W('USP-S', 200, 2, 35, 352, 12, 'pistol'), 'P2000': W('P2000', 200, 2, 35, 352, 13, 'pistol'),
  'Five-SeveN': W('Five-SeveN', 500, 2, 32, 400, 20, 'pistol'),
  // shotguns / SMG
  'Nova': W('Nova', 1050, 1, 26, 68, 8, 'shotgun', { pellets: 8 }), 'XM1014': W('XM1014', 2000, 1, 20, 171, 7, 'shotgun', { pellets: 6 }),
  'Sawed-Off': W('Sawed-Off', 1100, 1, 32, 68, 7, 'shotgun', { pellets: 8 }), 'MAG-7': W('MAG-7', 1300, 1, 30, 70, 5, 'shotgun', { pellets: 8 }),
  'MAC-10': W('MAC-10', 1050, 1, 29, 800, 30, 'smg'), 'MP9': W('MP9', 1250, 1, 26, 857, 30, 'smg'),
  'MP5-SD': W('MP5-SD', 1500, 1, 27, 750, 30, 'smg'), 'UMP-45': W('UMP-45', 1200, 1, 35, 666, 25, 'smg'),
  'P90': W('P90', 2350, 1, 26, 857, 50, 'smg'), 'PP-Bizon': W('PP-Bizon', 1400, 1, 27, 750, 64, 'smg'),
  // rifles / snipers / heavy
  'Galil AR': W('Galil AR', 1800, 1, 30, 666, 35, 'rifle'), 'AK-47': W('AK-47', 2700, 1, 36, 600, 30, 'rifle'),
  'SG 553': W('SG 553', 3000, 1, 30, 545, 30, 'rifle', { scope: true }), 'FAMAS': W('FAMAS', 1950, 1, 30, 666, 25, 'rifle'),
  'M4A4': W('M4A4', 3100, 1, 33, 666, 30, 'rifle'), 'M4A1-S': W('M4A1-S', 2900, 1, 38, 600, 20, 'rifle'),
  'AUG': W('AUG', 3300, 1, 28, 600, 30, 'rifle', { scope: true }),
  'SSG 08': W('SSG 08', 1700, 1, 88, 48, 10, 'sniper', { scope: true }), 'AWP': W('AWP', 4750, 1, 115, 41, 5, 'sniper', { scope: true }),
  'G3SG1': W('G3SG1', 5000, 1, 80, 240, 20, 'sniper', { scope: true }), 'SCAR-20': W('SCAR-20', 5000, 1, 80, 240, 20, 'sniper', { scope: true }),
  'Negev': W('Negev', 1700, 1, 35, 800, 150, 'mg'), 'M249': W('M249', 5200, 1, 32, 750, 100, 'mg'),
};
const T_MENU = ['Glock-18','Dual Berettas','P250','Tec-9','CZ75-Auto','Desert Eagle','R8 Revolver','Nova','XM1014','Sawed-Off','MAC-10','MP5-SD','UMP-45','P90','PP-Bizon','Galil AR','AK-47','SG 553','SSG 08','AWP','G3SG1','Negev','M249'];
const CT_MENU = ['USP-S','P2000','Dual Berettas','P250','Five-SeveN','CZ75-Auto','Desert Eagle','R8 Revolver','Nova','XM1014','MAG-7','MP9','MP5-SD','UMP-45','P90','PP-Bizon','FAMAS','M4A4','M4A1-S','AUG','SSG 08','AWP','SCAR-20','Negev','M249'];
const GEAR = [
  { name: 'Kevlar', price: 650, kind: 'kevlar' }, { name: 'Kevlar + Helmet', price: 1000, kind: 'helmet' },
  { name: 'Zeus x27', price: 200, kind: 'zeus' }, { name: 'Defuse Kit', price: 400, kind: 'kit', ctOnly: true },
  { name: 'Flashbang', price: 200, kind: 'nade', nade: 'Flash', max: 2 }, { name: 'HE Grenade', price: 300, kind: 'nade', nade: 'HE', max: 1 },
  { name: 'Smoke', price: 300, kind: 'nade', nade: 'Smoke', max: 1 },
  { name: 'Molotov', price: 400, kind: 'nade', nade: 'Molotov', max: 1, tOnly: true },
  { name: 'Incendiary', price: 500, kind: 'nade', nade: 'Incendiary', max: 1, ctOnly: true },
  { name: 'Decoy', price: 50, kind: 'nade', nade: 'Decoy', max: 1 },
];
const KILL_REWARD = t => t === 'knife' ? 1500 : t === 'shotgun' ? 900 : t === 'smg' ? 600 : t === 'sniper' ? 100 : 300;
const DIFF = { easy: { react: 0.9, dmg: 7, acc: 0.25, speed: 3.4 }, medium: { react: 0.55, dmg: 11, acc: 0.42, speed: 4.1 }, hard: { react: 0.3, dmg: 16, acc: 0.6, speed: 4.7 } };
const BOT_NAMES = ['Phoenix','Nova','Rookie','Sage','Viper','Frost','Apex','Echo'];

/* ---------------- maps (inspired layouts, box-built) ---------------- */
// x,z center; w,d size; h height. Arena 120x120.
function mapData(name) {
  const walls = [], signs = [];
  const B = (x, z, w, d, h = 6, c = 0xc9a86a) => walls.push({ x, z, w, d, h, c });
  const S = (t, x, z, ry = 0) => signs.push({ t, x, z, ry });
  // border
  B(0, -62, 128, 4, 10); B(0, 62, 128, 4, 10); B(-62, 0, 4, 128, 10); B(62, 0, 4, 128, 10);
  if (name === 'dust2') {
    // T spawn south, CT north; A east, B west
    B(-18, 30, 4, 44); B(18, 30, 4, 44);            // mid corridor walls
    B(-6, 8, 12, 3, 7, 0x8a6b42); B(9, 8, 6, 3, 7, 0x8a6b42); // mid doors gap
    S('MID DOORS', 0, 11); S('TUNNELS B', -34, 44); S('LONG A', 36, 44);
    B(-34, 18, 34, 4); B(-48, -6, 4, 44);           // B tunnels
    B(-30, -28, 18, 4); S('B SITE', -38, -40);
    B(34, 14, 4, 52); B(48, -18, 20, 4);            // long A
    B(24, -16, 4, 30); S('SHORT / CAT', 16, -26); S('A SITE', 40, -42);
    B(0, -34, 28, 4); S('CT SPAWN', 0, -50);
    // crates
    [[40,-40],[44,-36],[-40,-42],[-34,-38],[0,0],[30,34],[-30,34],[12,-40],[-14,-42]].forEach(([x,z]) => B(x, z, 4, 4, 2.2, 0x9c7a4a));
    return { walls, signs, tSpawn: [0, 52], ctSpawn: [0, -50], siteA: [40, -42], siteB: [-38, -42],
      lanes: { T: [[36,20],[40,-20],[40,-42]], CT: [[16,-26],[30,-34],[40,-42]] },
      laneSets: { T: [[[36,20],[40,-42]], [[10,10],[16,-26],[40,-42]], [[0,10],[0,-20],[-20,-34],[-38,-42]], [[-34,30],[-44,0],[-38,-42]]],
                  CT: [[[16,-26],[40,-42]], [[30,-40],[40,-42]], [[-14,-40],[-38,-42]], [[-30,-34],[-38,-42]]] } };
  }
  // mirage
  B(-16, 26, 4, 48); B(20, 30, 4, 40); S('TOP MID', 2, 38); S('MID', 2, 6);
  B(-2, -8, 24, 4); S('CONNECTOR', -16, -16); S('JUNGLE', 8, -24);
  B(34, 6, 4, 44); S('PALACE', 46, 18); S('RAMP / A', 38, -34); S('A SITE', 40, -44);
  B(-36, 10, 4, 52); S('B APARTMENTS', -46, 26); S('B SITE', -40, -40); S('MARKET', -24, -30);
  B(-8, -34, 30, 4); S('CT / TICKET', 0, -50); S('UNDERPASS', -20, 2);
  [[40,-42],[34,-38],[-42,-40],[-34,-44],[2,-2],[44,8],[-46,4],[14,-42]].forEach(([x,z]) => B(x, z, 4, 4, 2.2, 0xa88a5c));
  return { walls, signs, tSpawn: [34, 52], ctSpawn: [0, -50], siteA: [40, -44], siteB: [-40, -42],
    lanes: { T: [[46,18],[42,-20],[40,-44]], CT: [[14,-42],[40,-44]] },
    laneSets: { T: [[[46,18],[40,-44]], [[2,20],[2,-2],[-16,-16],[10,-30],[40,-44]], [[-20,20],[-46,10],[-40,-42]], [[2,0],[-20,-16],[-40,-42]]],
                CT: [[[14,-42],[40,-44]], [[8,-24],[24,-34],[40,-44]], [[-24,-30],[-40,-42]], [[-34,-44],[-40,-42]]] } };
}

/* ---------------- game state ---------------- */
const G = { active: false };
let renderer, scene, camera, clock, raycaster;
function startMatch(cfg) {
  Object.assign(G, {
    active: true, cfg, host: cfg.local || cfg.host, local: !!cfg.local, matchId: cfg.matchId || null,
    mode: cfg.mode, mapName: cfg.map, difficulty: cfg.difficulty, side: cfg.side,
    score: { T: 0, CT: 0 }, round: 1, phase: 'buy', phaseT: 0, lossStreak: 0,
    bots: [], projectiles: [], smokes: [], fires: [], keys: {}, lastSeq: 0, pendingEvents: [],
    syncT: 0, remote: null, remoteMesh: null, bomb: null, planted: null, roundWinner: null,
  });
  G.map = mapData(cfg.map);
  G.player = freshPlayer(cfg.side);
  $('lobby').classList.add('hidden'); $('gameWrap').classList.remove('hidden');
  $('touchUI').classList.toggle('hidden', !isTouch());
  initScene(); setupBots(); startRound(true);
  feed('Meci ' + cfg.mode + ' · ' + (cfg.map === 'mirage' ? 'Mirage' : 'Dust 2') + ' · Tu ești ' + (cfg.side === 'T' ? 'TERORIST (fular roșu)' : 'COUNTER (fular albastru)'));
  if (!G.loopOn) { G.loopOn = true; clock = new THREE.Clock(); requestAnimationFrame(loop); }
  tryFullscreenLandscape();
}
function freshPlayer(side) {
  return { hp: 100, armor: 0, helmet: false, money: 800, alive: true, side,
    primary: null, pistol: side === 'T' ? 'Glock-18' : 'USP-S', slot: 2, slot3: 'knife',
    zeus: false, zeusCharge: 0, kit: false, nades: {}, nadeSel: null, ammo: {}, reloading: 0, lastShot: 0,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, bhopSpeed: 0,
    kills: 0, deaths: 0, scoped: false, inspectT: 0, useT: 0, flashT: 0 };
}
const isTouch = () => matchMedia('(pointer:coarse)').matches;
function tryFullscreenLandscape() {
  if (!isTouch()) return;
  const el = $('gameWrap');
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
}
$('fsBtn').onclick = tryFullscreenLandscape;
$('leaveBtn').onclick = () => { G.active = false; $('gameWrap').classList.add('hidden'); $('lobby').classList.remove('hidden'); document.exitPointerLock && document.exitPointerLock(); refreshMe(); };

function initScene() {
  const canvas = $('gameCanvas');
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    raycaster = new THREE.Raycaster();
  }
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfd9e8); scene.fog = new THREE.Fog(0xbfd9e8, 60, 170);
  camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.1, 300);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a5a, 0.95));
  const sun = new THREE.DirectionalLight(0xffe8bb, 0.7); sun.position.set(40, 70, 20); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshLambertMaterial({ color: G.mapName === 'mirage' ? 0xcbb27f : 0xd6bd8a }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  G.wallMeshes = [];
  for (const w of G.map.walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.w, w.h, w.d), new THREE.MeshLambertMaterial({ color: w.c }));
    m.position.set(w.x, w.h / 2, w.z); m.userData.wall = w; scene.add(m); G.wallMeshes.push(m);
  }
  for (const s of G.map.signs) scene.add(makeSign(s.t, s.x, s.z));
  for (const [site, label] of [[G.map.siteA, 'A'], [G.map.siteB, 'B']]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 7, 40), new THREE.MeshBasicMaterial({ color: 0xd8a723, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(site[0], 0.05, site[1]); scene.add(ring);
    scene.add(makeSign(label, site[0], site[1], 4));
  }
  // palms + domes decoration
  for (const [x, z] of [[-52, 48], [52, 48], [-52, -52], [52, -8], [8, 56]]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 7), new THREE.MeshLambertMaterial({ color: 0x8a6b42 }));
    trunk.position.set(x, 3.5, z); scene.add(trunk);
    const top = new THREE.Mesh(new THREE.ConeGeometry(3, 1.6, 7), new THREE.MeshLambertMaterial({ color: 0x3f8f4f }));
    top.position.set(x, 7.4, z); scene.add(top);
  }
  G.viewmodel = new THREE.Group(); camera.add(G.viewmodel); scene.add(camera);
  updateViewmodel();
  resize();
}
function makeSign(text, x, z, y = 3.4) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d'); g.fillStyle = 'rgba(20,16,8,.85)'; g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#fde68a'; g.font = 'bold 52px Arial'; g.textAlign = 'center'; g.fillText(text, 256, 66);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  sp.scale.set(10, 1.9, 1); sp.position.set(x, y, z); return sp;
}
function makeFigure(side, name) {
  const grp = new THREE.Group();
  const uniform = side === 'T' ? 0x9a7d55 : 0x4a5a75;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.5), new THREE.MeshLambertMaterial({ color: uniform }));
  body.position.y = 1.05; grp.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.42), new THREE.MeshLambertMaterial({ color: 0xd9a878 }));
  head.position.y = 1.92; head.userData.head = true; grp.add(head);
  const scarfColor = side === 'T' ? 0xe0231c : 0x1e6fd9;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.14, 8, 16), new THREE.MeshBasicMaterial({ color: scarfColor }));
  scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.66; grp.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.75, 0.08), new THREE.MeshBasicMaterial({ color: scarfColor }));
  tail.position.set(0.18, 1.25, -0.3); grp.add(tail);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 0.36), new THREE.MeshLambertMaterial({ color: 0x3c3f47 }));
  legL.position.set(-0.22, 0.43, 0); grp.add(legL);
  const legR = legL.clone(); legR.position.x = 0.22; grp.add(legR);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.95), new THREE.MeshLambertMaterial({ color: 0x22242a }));
  gun.position.set(0.3, 1.35, 0.55); grp.add(gun);
  const label = makeSign(name, 0, 0, 2.55); label.scale.set(3.4, 0.64, 1); grp.add(label);
  grp.traverse(o => { o.userData.figureRoot = grp; });
  return grp;
}
function setupBots() {
  G.bots = [];
  const perTeam = G.mode === '5v5' ? 4 : (G.local ? 1 : 0);
  const enemySide = G.side === 'T' ? 'CT' : 'T';
  let ni = 0;
  for (let i = 0; i < perTeam; i++) G.bots.push(makeBot(G.side, true, BOT_NAMES[ni++ % BOT_NAMES.length] + ' (BOT)'));
  const enemyCount = G.local ? perTeam : (G.mode === '5v5' ? 4 : 0);
  for (let i = 0; i < enemyCount; i++) G.bots.push(makeBot(enemySide, false, BOT_NAMES[ni++ % BOT_NAMES.length] + ' (BOT)'));
  // In online 5v5 the guest mirrors host bots instead of simulating its own.
  if (!G.local && !G.host) G.bots = [];
}
function makeBot(side, mate, name) {
  return { id: 'bot-' + name, name, side, mate, hp: 100, alive: true, pos: new THREE.Vector3(), yaw: 0,
    lane: null, wp: 0, order: null, blindT: 0, shootT: 0, reactT: 0, carrier: false, plantT: 0, defuseT: 0, mesh: null, kills: 0, deaths: 0 };
}

function spawnPoint(side, idx = 0) {
  const s = side === 'T' ? G.map.tSpawn : G.map.ctSpawn;
  return new THREE.Vector3(s[0] + (idx % 5 - 2) * 2.2, 1.7, s[1] + Math.floor(idx / 5) * 2);
}
function startRound(first = false) {
  const p = G.player;
  p.hp = 100; p.alive = true; p.pos.copy(spawnPoint(G.side)); p.vel.set(0, 0, 0);
  p.yaw = G.side === 'T' ? Math.PI : 0; p.pitch = 0; p.scoped = false; p.useT = 0;
  if (!first && !p.primary && !p.pistol) p.pistol = G.side === 'T' ? 'Glock-18' : 'USP-S';
  for (const wname of [p.primary, p.pistol]) if (wname) p.ammo[wname] = WEAPONS[wname].mag;
  p.slot = p.primary ? 1 : 2;
  G.phase = 'buy'; G.phaseT = 0; G.planted = null; G.roundWinner = null; G.projectiles = []; G.smokes = []; G.fires = [];
  if (G.bombMesh) { scene.remove(G.bombMesh); G.bombMesh = null; }
  // bots
  const laneSets = G.map.laneSets;
  let tCarrierAssigned = false;
  G.bots.forEach((b, i) => {
    b.hp = 100; b.alive = true; b.blindT = 0; b.order = null; b.plantT = 0; b.defuseT = 0;
    b.pos.copy(spawnPoint(b.side, i + 1)); b.pos.y = 0;
    const sets = laneSets[b.side];
    b.lane = sets[i % sets.length].map(([x, z]) => new THREE.Vector3(x, 0, z));
    b.wp = 0;
    b.carrier = false;
    if (b.side === 'T' && G.side === 'CT' && !tCarrierAssigned) { b.carrier = true; tCarrierAssigned = true; }
    if (!b.mesh) { b.mesh = makeFigure(b.side, b.name); scene.add(b.mesh); }
    b.mesh.visible = true; b.mesh.position.copy(b.pos);
  });
  centerMsg('Runda ' + G.round + ' · ' + (G.side === 'T' ? 'Plantează bomba la A sau B' : 'Apără A și B') + ' · B = cumpără în spawn');
  updateHUD(); updateSlots(); updateViewmodel();
}
function endRound(winner, reason) {
  if (G.phase === 'over') return;
  G.phase = 'over'; G.phaseT = 0; G.roundWinner = winner;
  G.score[winner]++;
  const p = G.player, won = winner === G.side;
  if (won) { p.money = Math.min(16000, p.money + (reason === 'explosion' ? 3500 : 3250)); G.lossStreak = 0; }
  else { G.lossStreak++; p.money = Math.min(16000, p.money + Math.min(3400, 1400 + (G.lossStreak - 1) * 500)); }
  centerMsg((won ? '🏆 Runda câștigată!' : 'Runda pierdută') + ' ' + G.score.T + ' — ' + G.score.CT);
  feed('Runda: ' + (winner === 'T' ? 'TERORIȘTI' : 'COUNTERI') + ' (' + reason + ')');
  updateHUD();
}
function feed(text) {
  const d = document.createElement('div'); d.textContent = text;
  $('feed').prepend(d); while ($('feed').children.length > 6) $('feed').lastChild.remove();
  setTimeout(() => d.remove(), 7000);
}
function centerMsg(t) { $('centerMsg').textContent = t; clearTimeout(G._cm); G._cm = setTimeout(() => $('centerMsg').textContent = '', 4200); }
function curWeapon() {
  const p = G.player;
  if (p.slot === 1) return p.primary; if (p.slot === 2) return p.pistol;
  if (p.slot === 3) return p.slot3 === 'zeus' ? 'Zeus x27' : 'Butterfly Emerald';
  if (p.slot === 4) return p.nadeSel; if (p.slot === 5) return G.side === 'T' ? 'C4' : (p.kit ? 'Defuse Kit' : null);
  return null;
}
function updateHUD() {
  const p = G.player; if (!p) return;
  $('hp').textContent = Math.max(0, Math.ceil(p.hp)) + ' HP';
  $('armor').textContent = p.armor ? '🛡' + p.armor : '';
  $('money').textContent = '$' + p.money;
  $('score').textContent = G.score.T + ' — ' + G.score.CT;
  const w = curWeapon();
  $('weaponName').textContent = w || '';
  $('ammo').textContent = WEAPONS[w] ? (p.ammo[w] ?? WEAPONS[w].mag) + ' / ∞' : (w === 'Zeus x27' ? (p.zeusCharge > 0 ? 'charge ' + Math.ceil(p.zeusCharge) + 's' : 'ZEUS GATA') : '');
  const inSpawn = p.pos.distanceTo(spawnPoint(G.side)) < 14;
  $('roundInfo').textContent = 'Runda ' + G.round + '/24 · primul la 13' +
    (G.phase === 'buy' ? ' · BUY ZONE ' + Math.max(0, Math.ceil(20 - G.phaseT)) + 's' + (inSpawn ? '' : ' (întoarce-te în spawn)') : '') +
    (G.planted ? ' · 💣 ' + Math.ceil(G.planted.timer) + 's la ' + G.planted.site : '');
  $('crosshair').style.display = (WEAPONS[w] && WEAPONS[w].scope && !p.scoped) || p.slot === 3 ? 'none' : '';
  $('scopeOverlay').classList.toggle('hidden', !p.scoped);
}
function updateSlots() {
  const p = G.player; if (!p) return;
  const nadeList = Object.entries(p.nades).filter(([, n]) => n > 0).map(([k, n]) => k + '×' + n).join(' ');
  const items = [
    [1, p.primary || '— armă'], [2, p.pistol || '— pistol'],
    [3, p.slot3 === 'zeus' ? 'Zeus x27' : 'Butterfly Emerald' + (p.zeus ? ' / Zeus' : '')],
    [4, p.nadeSel ? p.nadeSel + '×' + (p.nades[p.nadeSel] || 0) : (nadeList || '— grenadă')],
    [5, G.side === 'T' ? 'C4 · A/B' : (p.kit ? 'Defuse Kit 5s' : '— fără kit')],
  ];
  $('slots').innerHTML = items.map(([n, label]) =>
    `<div class="slot ${p.slot === n ? 'on' : ''} ${label.startsWith('—') ? 'empty' : ''}" data-slot="${n}"><b>${n}</b><br>${esc(label)}</div>`).join('');
  [...$('slots').children].forEach(el => el.onclick = () => switchSlot(Number(el.dataset.slot)));
}
function switchSlot(n) {
  const p = G.player;
  if (n === 3 && p.slot === 3 && p.zeus) { p.slot3 = p.slot3 === 'zeus' ? 'knife' : 'zeus'; }
  else if (n === 4 && p.slot === 4) { cycleNade(); }
  else p.slot = n;
  if (n === 4 && !p.nadeSel) cycleNade(true);
  p.scoped = false; updateSlots(); updateHUD(); updateViewmodel();
}
function cycleNade(first = false) {
  const p = G.player;
  const owned = Object.keys(p.nades).filter(k => p.nades[k] > 0);
  if (!owned.length) { p.nadeSel = null; return; }
  const i = owned.indexOf(p.nadeSel);
  p.nadeSel = owned[first || i < 0 ? 0 : (i + 1) % owned.length];
  feed('Grenadă: ' + p.nadeSel + ' ×' + p.nades[p.nadeSel]);
}
function updateViewmodel() {
  if (!G.viewmodel) return;
  while (G.viewmodel.children.length) G.viewmodel.remove(G.viewmodel.children[0]);
  const w = curWeapon(); if (!w) return;
  const g = new THREE.Group();
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  if (w === 'Butterfly Emerald') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.34), new THREE.MeshBasicMaterial({ color: 0x10d97a }));
    blade.position.z = -0.2; g.add(blade);
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.22), mat(0x14532d)); h1.rotation.x = 0.5; g.add(h1);
    const h2 = h1.clone(); h2.rotation.x = -0.5; h2.position.y = -0.05; g.add(h2);
  } else if (w === 'Zeus x27') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.3), mat(0xf59e0b)); g.add(b);
  } else if (WEAPONS[w]) {
    const colors = { 'AK-47': 0x8a5a33, 'AWP': 0x3f5a3a, 'Desert Eagle': 0xc0c6d4, 'M4A1-S': 0x2c2f36, 'M4A4': 0x33363f };
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, WEAPONS[w].slot === 1 ? 0.85 : 0.42), mat(colors[w] || 0x2a2d34));
    g.add(body);
    if (WEAPONS[w].scope) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3), mat(0x111318)); sc.rotation.x = Math.PI / 2; sc.position.y = 0.14; g.add(sc); }
  } else {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat(w === 'C4' ? 0xb45309 : 0x475569)); g.add(b);
  }
  g.position.set(0.32, -0.3, -0.65); g.rotation.y = 0.06;
  G.viewmodel.add(g); G.vmGroup = g;
}
/* buy */
function toggleBuy(force) {
  const el = $('buyMenu');
  const show = force !== undefined ? force : el.classList.contains('hidden');
  if (!show) { el.classList.add('hidden'); return; }
  const p = G.player;
  const inSpawn = p.pos.distanceTo(spawnPoint(G.side)) < 14;
  if (G.phase !== 'buy' || G.phaseT > 20) { centerMsg('Cumpără doar la începutul rundei (20s)'); return; }
  if (!inSpawn) { centerMsg('Cumpără doar din spawn'); return; }
  renderBuy(); el.classList.remove('hidden');
}
function renderBuy() {
  const p = G.player;
  const menu = G.side === 'T' ? T_MENU : CT_MENU;
  const owned = n => p.primary === n || p.pistol === n;
  let html = `<h3>MAGAZIN ${G.side === 'T' ? 'TERORIST 🧣' : 'COUNTER 🧣'} · $${p.money} · B închide</h3><div class="buyGrid">`;
  for (const name of menu) {
    const w = WEAPONS[name];
    html += `<button class="buyItem" data-buy="${name}" ${p.money < w.price || owned(name) ? 'disabled' : ''}><b>${name}</b><span>$${w.price}</span>${owned(name) ? ' · OWNED' : ''}</button>`;
  }
  for (const g of GEAR) {
    if (g.ctOnly && G.side !== 'CT') continue; if (g.tOnly && G.side !== 'T') continue;
    let maxed = false, note = '';
    if (g.kind === 'kevlar') maxed = p.armor >= 100;
    if (g.kind === 'helmet') maxed = p.helmet;
    if (g.kind === 'zeus') maxed = p.zeus;
    if (g.kind === 'kit') maxed = p.kit;
    if (g.kind === 'nade') { const n = p.nades[g.nade] || 0; const total = Object.values(p.nades).reduce((a, b) => a + b, 0); maxed = n >= g.max || total >= 4; note = n ? ' ×' + n : ''; }
    html += `<button class="buyItem" data-gear="${g.name}" ${p.money < g.price || maxed ? 'disabled' : ''}><b>${g.name}${note}</b><span>$${g.price}</span>${maxed ? ' · MAX' : ''}</button>`;
  }
  $('buyMenu').innerHTML = html + '</div>';
  [...$('buyMenu').querySelectorAll('[data-buy]')].forEach(b => b.onclick = () => buyWeapon(b.dataset.buy));
  [...$('buyMenu').querySelectorAll('[data-gear]')].forEach(b => b.onclick = () => buyGear(b.dataset.gear));
}
function buyWeapon(name) {
  const p = G.player, w = WEAPONS[name];
  if (p.money < w.price) return;
  p.money -= w.price;
  if (w.slot === 1) p.primary = name; else p.pistol = name;
  p.ammo[name] = w.mag; p.slot = w.slot;
  feed('Ai cumpărat ' + name); renderBuy(); updateHUD(); updateSlots(); updateViewmodel();
}
function buyGear(name) {
  const p = G.player, g = GEAR.find(x => x.name === name);
  if (!g || p.money < g.price) return;
  p.money -= g.price;
  if (g.kind === 'kevlar') p.armor = 100;
  if (g.kind === 'helmet') { p.armor = 100; p.helmet = true; }
  if (g.kind === 'zeus') { p.zeus = true; feed('Zeus cumpărat: apasă 3 de două ori'); }
  if (g.kind === 'kit') p.kit = true;
  if (g.kind === 'nade') { p.nades[g.nade] = (p.nades[g.nade] || 0) + 1; if (!p.nadeSel) p.nadeSel = g.nade; }
  renderBuy(); updateHUD(); updateSlots();
}

/* ---------------- input ---------------- */
let mouseDown = false, joyVec = { x: 0, y: 0 }, touchAimId = null, lastTouch = null;
addEventListener('resize', resize);
function resize() { if (renderer) { renderer.setSize(innerWidth, innerHeight); if (camera) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); } } }
document.addEventListener('keydown', e => {
  if (!G.active) return;
  const k = e.key.toLowerCase(); G.keys[k] = true;
  if (k === 'tab') { e.preventDefault(); showScoreboard(true); }
  if (G.radioOpen && ['1','2','3','4','5','6','0'].includes(k)) { radioCommand(Number(k)); return; }
  if (['1','2','3','4','5'].includes(k)) switchSlot(Number(k));
  if (k === 'b') toggleBuy();
  if (k === 'z') toggleRadio();
  if (k === 'f') inspect();
  if (k === 'r') reload();
  if (k === ' ') e.preventDefault();
});
document.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (G.keys) G.keys[k] = false; if (k === 'tab') showScoreboard(false); });
document.addEventListener('mousemove', e => {
  if (!G.active || document.pointerLockElement !== $('gameCanvas')) return;
  const p = G.player, sens = p.scoped ? 0.0009 : 0.0022;
  p.yaw -= e.movementX * sens; p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - e.movementY * sens));
});
document.addEventListener('mousedown', e => {
  if (!G.active || e.target.closest('#buyMenu,#radioMenu,#slots,#leaveBtn,#touchUI,#radar')) return;
  if (!isTouch() && document.pointerLockElement !== $('gameCanvas')) { $('gameCanvas').requestPointerLock(); return; }
  if (e.button === 0) { mouseDown = true; tryFire(); }
  if (e.button === 2) toggleScope();
});
document.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
document.addEventListener('contextmenu', e => { if (G.active) e.preventDefault(); });
function toggleScope() { const w = WEAPONS[curWeapon()]; if (w && w.scope) { G.player.scoped = !G.player.scoped; updateHUD(); } }
function inspect() { G.player.inspectT = 1.4; }
function reload() {
  const p = G.player, w = WEAPONS[curWeapon()];
  if (w && p.ammo[w.name] < w.mag && !p.reloading) p.reloading = 1.6;
}
/* touch */
const joy = $('joystick'), stick = $('stick'); let joyId = null;
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); });
joy.addEventListener('pointermove', e => {
  if (e.pointerId !== joyId) return;
  const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / 44, dy = (e.clientY - cy) / 44;
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  joyVec = { x: dx, y: dy }; stick.style.transform = `translate(${dx * 34}px,${dy * 34}px)`;
});
const joyEnd = e => { if (e.pointerId === joyId) { joyId = null; joyVec = { x: 0, y: 0 }; stick.style.transform = ''; } };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
$('gameCanvas').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { touchAimId = e.pointerId; lastTouch = { x: e.clientX, y: e.clientY }; } });
$('gameCanvas').addEventListener('pointermove', e => {
  if (e.pointerId !== touchAimId || !G.active) return;
  const p = G.player;
  p.yaw -= (e.clientX - lastTouch.x) * 0.005; p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - (e.clientY - lastTouch.y) * 0.005));
  lastTouch = { x: e.clientX, y: e.clientY };
});
$('gameCanvas').addEventListener('pointerup', e => { if (e.pointerId === touchAimId) touchAimId = null; });
document.querySelectorAll('#touchBtns button').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault();
    if (k === 'fire') { mouseDown = true; tryFire(); }
    if (k === 'scope') toggleScope();
    if (k === 'jump') G.keys[' '] = true;
    if (k === 'reload') reload();
    if (k === 'use') G.keys['e'] = true;
    if (k === 'inspect') inspect();
    if (k === 'buy') toggleBuy();
  });
  b.addEventListener('pointerup', () => { if (k === 'fire') mouseDown = false; if (k === 'jump') G.keys[' '] = false; if (k === 'use') G.keys['e'] = false; });
});
$('radar').addEventListener('click', () => { if (G.active) toggleRadio(); });
/* radio */
const RADIO = ['Follow me', 'Go go go', 'Hold this position', 'Go to A', 'Go to B', 'Need backup'];
function toggleRadio() {
  G.radioOpen = !G.radioOpen;
  const el = $('radioMenu');
  if (!G.radioOpen) { el.classList.add('hidden'); return; }
  const mates = G.bots.filter(b => b.mate && b.alive).length;
  el.innerHTML = '<h3>📻 RADIO — Z apoi 1-6' + (mates ? '' : ' (n-ai coechipieri)') + '</h3>' +
    RADIO.map((r, i) => `<button class="radioItem" data-r="${i + 1}">${i + 1}. ${r}</button>`).join('');
  el.classList.remove('hidden');
  [...el.querySelectorAll('[data-r]')].forEach(b => b.onclick = () => radioCommand(Number(b.dataset.r)));
}
function radioCommand(n) {
  G.radioOpen = false; $('radioMenu').classList.add('hidden');
  if (!n) return;
  feed((me && me.username || 'Player') + ': ' + RADIO[n - 1] + '!');
  const mates = G.bots.filter(b => b.mate && b.alive);
  if (mates.length) setTimeout(() => feed(mates[0].name + ': Roger that!'), 350);
  for (const b of mates) {
    if (n === 1) b.order = { type: 'follow' };
    if (n === 2) b.order = { type: 'rush' };
    if (n === 3) b.order = { type: 'hold', at: b.pos.clone() };
    if (n === 4) b.order = { type: 'goto', at: new THREE.Vector3(G.map.siteA[0], 0, G.map.siteA[1]) };
    if (n === 5) b.order = { type: 'goto', at: new THREE.Vector3(G.map.siteB[0], 0, G.map.siteB[1]) };
    if (n === 6) b.order = { type: 'backup' };
  }
}
function showScoreboard(show) {
  const el = $('scoreboard');
  if (!show) { el.classList.add('hidden'); return; }
  const rows = [{ name: (me && me.username || 'Player') + ' (tu)', side: G.side, hp: Math.ceil(G.player.hp), k: G.player.kills, d: G.player.deaths }];
  if (G.remote) rows.push({ name: G.remote.username, side: G.remote.side, hp: Math.ceil(G.remote.hp || 0), k: G.remote.kills || 0, d: G.remote.deaths || 0 });
  for (const b of G.bots) rows.push({ name: b.name, side: b.side, hp: Math.ceil(b.hp), k: b.kills, d: b.deaths });
  el.innerHTML = '<h3 style="color:#d8a723">SCOREBOARD · ' + G.score.T + ' — ' + G.score.CT + '</h3><table><tr><th>Jucător</th><th>Echipă</th><th>HP</th><th>K</th><th>D</th></tr>' +
    rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.side === 'T' ? '🧣 T' : '🧣 CT'}</td><td>${r.hp}</td><td>${r.k}</td><td>${r.d}</td></tr>`).join('') + '</table>';
  el.classList.remove('hidden');
}
/* ---------------- shooting ---------------- */
function tryFire() {
  const p = G.player; if (!p || !p.alive || G.phase === 'over') return;
  const nowT = performance.now() / 1000, wname = curWeapon();
  p.inspectT = 0;
  if (p.slot === 3 && p.slot3 === 'knife') {
    if (nowT - p.lastShot < 0.45) return; p.lastShot = nowT;
    meleeHit(55, 'knife', 2.4); return;
  }
  if (p.slot === 3 && p.slot3 === 'zeus') {
    if (p.zeusCharge > 0) { centerMsg('Zeus se încarcă: ' + Math.ceil(p.zeusCharge) + 's'); return; }
    p.zeusCharge = 15; p.lastShot = nowT;
    feed('⚡ Zeus!'); meleeHit(500, 'zeus', 3.2); updateHUD(); return;
  }
  if (p.slot === 4) { throwNade(); return; }
  const w = WEAPONS[wname]; if (!w) return;
  if (nowT - p.lastShot < 60 / w.rpm) return;
  if ((p.ammo[wname] ?? w.mag) <= 0) { reload(); return; }
  p.lastShot = nowT; p.ammo[wname]--;
  const pellets = w.pellets || 1;
  for (let i = 0; i < pellets; i++) shootRay(w);
  if (p.ammo[wname] <= 0) reload();
  updateHUD();
}
function spreadFor(w) {
  const p = G.player;
  let s = 0.008;
  if (w.scope && !p.scoped) s = 0.16;                    // no-scope: foarte random, în sus
  if (!p.onGround) s += 0.14;                            // săritură = spread mare
  const moving = Math.hypot(p.vel.x, p.vel.z) > 1.2;
  if (moving) s += 0.035;
  if (G.keys['control']) s *= 0.5;
  return s;
}
function shootRay(w) {
  const p = G.player;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(p.pitch, p.yaw, 0, 'YXZ'));
  const s = spreadFor(w);
  dir.x += (Math.random() - 0.5) * 2 * s; dir.z += (Math.random() - 0.5) * 2 * s;
  dir.y += (Math.random() - 0.5) * 2 * s + (w.scope && !p.scoped ? 0.09 : 0); // no-scope zboară în sus
  dir.normalize();
  raycaster.set(p.pos.clone(), dir); raycaster.far = 160;
  const targets = [];
  for (const b of G.bots) if (b.alive && b.mesh) targets.push(b.mesh);
  if (G.remoteMesh && G.remote && G.remote.alive) targets.push(G.remoteMesh);
  const hits = raycaster.intersectObjects([...targets, ...G.wallMeshes], true);
  if (!hits.length) return;
  const hit = hits[0];
  let root = hit.object; while (root && !root.userData.figureRoot && !root.userData.wall) root = root.parent;
  if (!root || root.userData.wall) return;
  const fig = root.userData.figureRoot || root;
  const headshot = !!hit.object.userData.head;
  const dmg = Math.round(w.dmg * (headshot ? 2.2 : 1) * Math.max(0.35, 1 - hit.distance / 220));
  const bot = G.bots.find(b => b.mesh === fig);
  if (bot) {
    if (bot.side === G.side) return; // no friendly fire
    damageBot(bot, dmg, w.type, headshot);
  } else if (G.remote && fig === G.remoteMesh) {
    sendEvent({ type: 'hit', target: G.remote.username, dmg, data: { weapon: w.name, headshot } });
    feed('Ai lovit ' + G.remote.username + ' (-' + dmg + ')');
  }
}
function meleeHit(dmg, type, range) {
  const p = G.player;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(p.pitch, p.yaw, 0, 'YXZ'));
  for (const b of G.bots) {
    if (!b.alive || b.side === G.side) continue;
    const to = b.pos.clone().setY(1.2).sub(p.pos);
    if (to.length() < range && to.normalize().dot(dir) > 0.55) { damageBot(b, dmg, type, false); return; }
  }
  if (G.remote && G.remote.alive) {
    const rp = new THREE.Vector3(G.remote.x, 1.2, G.remote.z);
    const to = rp.sub(p.pos);
    if (to.length() < range && to.normalize().dot(dir) > 0.55) sendEvent({ type: 'hit', target: G.remote.username, dmg, data: { weapon: type } });
  }
}
function damageBot(bot, dmg, type, headshot) {
  if (!G.host && !G.local) { sendEvent({ type: 'bothit', target: bot.id, dmg, data: { type } }); return; }
  bot.hp -= dmg;
  if (bot.hp <= 0 && bot.alive) {
    bot.alive = false; bot.deaths++; bot.mesh.visible = false;
    G.player.kills++; G.player.money = Math.min(16000, G.player.money + KILL_REWARD(type));
    feed((me && me.username || 'Player') + ' ⚔ ' + bot.name + (headshot ? ' (headshot)' : '') + ' +$' + KILL_REWARD(type));
    checkRoundEnd(); updateHUD();
  }
}
function damagePlayer(dmg, fromName) {
  const p = G.player; if (!p.alive) return;
  let d = dmg;
  if (p.armor > 0) { const absorbed = Math.min(p.armor, d * 0.5); p.armor -= absorbed; d -= absorbed; }
  p.hp -= d;
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false; p.deaths++; p.scoped = false;
    centerMsg('💀 Ai murit' + (fromName ? ' — ' + fromName : ''));
    sendEvent({ type: 'died', target: fromName || '', dmg: 0 });
    checkRoundEnd();
  }
  updateHUD();
}
function throwNade() {
  const p = G.player, kind = p.nadeSel;
  if (!kind || !(p.nades[kind] > 0)) return;
  p.nades[kind]--;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(p.pitch + 0.25, p.yaw, 0, 'YXZ'));
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: kind === 'Flash' ? 0xf8fafc : kind === 'HE' ? 0x365314 : 0x64748b }));
  mesh.position.copy(p.pos); scene.add(mesh);
  G.projectiles.push({ kind, mesh, vel: dir.multiplyScalar(17), t: 0 });
  if (p.nades[kind] <= 0) cycleNade();
  if (!Object.values(p.nades).some(n => n > 0)) p.slot = p.primary ? 1 : 2;
  updateSlots(); updateHUD(); updateViewmodel();
}

/* ---------------- bots AI (host / local) ---------------- */
function losBlocked(a, b) {
  const dir = b.clone().sub(a), dist = dir.length(); dir.normalize();
  raycaster.set(a, dir); raycaster.far = dist - 0.6;
  return raycaster.intersectObjects(G.wallMeshes, false).length > 0;
}
function botTargets(bot) {
  const list = [];
  if (G.player.alive && G.side !== bot.side) list.push({ kind: 'player', pos: G.player.pos.clone().setY(1.2), name: me && me.username || 'Player' });
  if (G.remote && G.remote.alive && G.remote.side !== bot.side && G.host) list.push({ kind: 'remote', pos: new THREE.Vector3(G.remote.x, 1.2, G.remote.z), name: G.remote.username });
  for (const o of G.bots) if (o.alive && o.side !== bot.side) list.push({ kind: 'bot', bot: o, pos: o.pos.clone().setY(1.2), name: o.name });
  return list;
}
function updateBots(dt) {
  if (!G.host && !G.local) return;
  const diff = DIFF[G.difficulty];
  for (const bot of G.bots) {
    if (!bot.alive) continue;
    if (bot.blindT > 0) { bot.blindT -= dt; continue; }
    const eye = bot.pos.clone().setY(1.6);
    // find visible enemy
    let target = null, best = 55;
    for (const t of botTargets(bot)) {
      const d = eye.distanceTo(t.pos);
      if (d < best && !losBlocked(eye, t.pos)) { target = t; best = d; }
    }
    if (target) {
      bot.reactT += dt;
      bot.yaw = Math.atan2(-(target.pos.x - bot.pos.x), -(target.pos.z - bot.pos.z));
      bot.shootT -= dt;
      if (bot.reactT > diff.react && bot.shootT <= 0) {
        bot.shootT = 0.55 + Math.random() * 0.5;
        if (Math.random() < diff.acc) {
          const dmg = Math.round(diff.dmg * (0.7 + Math.random() * 0.7));
          if (target.kind === 'player') damagePlayer(dmg, bot.name);
          else if (target.kind === 'remote') sendEvent({ type: 'hit', target: target.name, dmg, data: { weapon: 'bot' } });
          else { target.bot.hp -= dmg; if (target.bot.hp <= 0 && target.bot.alive) { target.bot.alive = false; target.bot.deaths++; target.bot.mesh.visible = false; bot.kills++; feed(bot.name + ' ⚔ ' + target.bot.name); checkRoundEnd(); } }
        }
      }
      if (best > 9) moveBot(bot, target.pos, diff.speed * 0.7, dt);
    } else {
      bot.reactT = 0;
      botObjective(bot, diff, dt);
    }
    bot.mesh.position.copy(bot.pos); bot.mesh.rotation.y = bot.yaw + Math.PI;
  }
}
function moveBot(bot, dest, speed, dt) {
  const to = dest.clone().setY(0).sub(bot.pos.clone().setY(0));
  const d = to.length(); if (d < 0.4) return true;
  to.normalize();
  bot.yaw = Math.atan2(-to.x, -to.z);
  bot.pos.add(to.multiplyScalar(Math.min(d, speed * dt)));
  collide(bot.pos, 0.55);
  return d < 1.6;
}
function botObjective(bot, diff, dt) {
  // planted bomb: CT bots go defuse, T bots guard
  if (G.planted) {
    const bp = new THREE.Vector3(G.planted.x, 0, G.planted.z);
    if (bot.side === 'CT') {
      if (moveBot(bot, bp, diff.speed, dt) && bot.pos.distanceTo(bp) < 2.4) {
        bot.defuseT += dt;
        if (bot.defuseT > 7) { feed(bot.name + ' a defuzat bomba!'); endRound('CT', 'defuse'); }
      }
    } else moveBot(bot, bp.clone().add(new THREE.Vector3(4, 0, 4)), diff.speed * 0.6, dt);
    return;
  }
  if (bot.mate && bot.order) {
    const o = bot.order;
    if (o.type === 'follow' || o.type === 'backup') { const dest = G.player.pos.clone(); if (dest.distanceTo(bot.pos) > 3.5) moveBot(bot, dest, diff.speed + 0.7, dt); return; }
    if (o.type === 'hold') { moveBot(bot, o.at, diff.speed, dt); return; }
    if (o.type === 'goto' || o.type === 'rush') { if (moveBot(bot, o.at || new THREE.Vector3(G.map.siteA[0], 0, G.map.siteA[1]), diff.speed + (o.type === 'rush' ? 1 : 0), dt)) bot.order = { type: 'hold', at: bot.pos.clone() }; return; }
  }
  // lane following; T carrier plants at site
  if (bot.wp < bot.lane.length) {
    if (moveBot(bot, bot.lane[bot.wp], diff.speed, dt)) bot.wp++;
  } else if (bot.carrier && bot.side === 'T' && !G.planted) {
    bot.plantT += dt;
    if (bot.plantT > 3) plantBomb(bot.pos, nearestSite(bot.pos), bot.name);
  }
}
function nearestSite(pos) {
  const a = new THREE.Vector3(G.map.siteA[0], 0, G.map.siteA[1]), b = new THREE.Vector3(G.map.siteB[0], 0, G.map.siteB[1]);
  return pos.distanceTo(a) < pos.distanceTo(b) ? 'A' : 'B';
}
function plantBomb(pos, site, who) {
  if (G.planted) return;
  G.planted = { x: pos.x, z: pos.z, site, timer: 35 };
  G.bombMesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.5), new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
  G.bombMesh.position.set(pos.x, 0.2, pos.z); scene.add(G.bombMesh);
  centerMsg('💣 Bomba a fost plantată la ' + site + '!');
  feed(who + ' a plantat bomba la ' + site);
  if (who === (me && me.username)) G.player.money = Math.min(16000, G.player.money + 300);
  updateHUD();
}
function aliveCount(side) {
  let n = G.bots.filter(b => b.alive && b.side === side).length;
  if (G.player.alive && G.side === side) n++;
  if (G.remote && G.remote.alive && G.remote.side === side) n++;
  if (G.local && G.mode === '1v1' && side !== G.side) n = G.bots.filter(b => b.alive && b.side === side).length;
  return n;
}
function checkRoundEnd() {
  if (G.phase === 'over' || (!G.host && !G.local)) return;
  const tAlive = aliveCount('T'), ctAlive = aliveCount('CT');
  if (ctAlive === 0) endRound('T', G.planted ? 'explosion' : 'elimination');
  else if (tAlive === 0 && !G.planted) endRound('CT', 'elimination');
}
/* ---------------- multiplayer sync (polling) ---------------- */
function sendEvent(ev) { if (!G.local) G.pendingEvents.push(ev); }
async function syncMatch() {
  if (G.local || !G.matchId) return;
  const p = G.player;
  const body = {
    matchId: G.matchId, since: G.lastSeq,
    player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, hp: p.hp, alive: p.alive, weapon: curWeapon() || '', side: G.side, money: p.money, kills: p.kills, deaths: p.deaths },
    events: G.pendingEvents.splice(0),
  };
  if (G.host) body.hostSnapshot = {
    score: G.score, round: G.round, phase: G.phase, planted: G.planted,
    bots: G.bots.map(b => ({ id: b.id, name: b.name, side: b.side, x: b.pos.x, z: b.pos.z, yaw: b.yaw, hp: b.hp, alive: b.alive, kills: b.kills, deaths: b.deaths })),
  };
  try {
    const d = await post('/api/match/state', body);
    applyMatchView(d.match);
  } catch (e) { /* keep playing, retry */ }
}
function applyMatchView(match) {
  G.lastSeq = match.eventSeq;
  const otherName = Object.keys(match.players).find(n => n !== me.username);
  const other = match.players[otherName];
  if (other && other.state) {
    G.remote = { username: otherName, ...other.state };
    if (!G.remoteMesh) { G.remoteMesh = makeFigure(other.state.side, otherName); scene.add(G.remoteMesh); }
    G.remoteMesh.visible = !!other.state.alive;
    G.remoteMesh.position.set(other.state.x, 0, other.state.z);
    G.remoteMesh.rotation.y = other.state.yaw + Math.PI;
  }
  for (const ev of match.events) {
    if (ev.type === 'hit' && ev.target === me.username) damagePlayer(ev.dmg, ev.from);
    if (ev.type === 'bothit' && G.host) {
      const bot = G.bots.find(b => b.id === ev.target);
      if (bot && bot.alive) { bot.hp -= ev.dmg; if (bot.hp <= 0) { bot.alive = false; bot.deaths++; bot.mesh.visible = false; feed(ev.from + ' ⚔ ' + bot.name); checkRoundEnd(); } }
    }
    if (ev.type === 'died') feed(ev.from + ' a murit');
  }
  if (!G.host && match.hostSnapshot) {
    const s = match.hostSnapshot;
    const newRound = s.round !== G.round;
    G.score = s.score; G.planted = s.planted;
    if (s.planted && !G.bombMesh) { G.bombMesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.5), new THREE.MeshBasicMaterial({ color: 0xdc2626 })); G.bombMesh.position.set(s.planted.x, 0.2, s.planted.z); scene.add(G.bombMesh); }
    if (!s.planted && G.bombMesh) { scene.remove(G.bombMesh); G.bombMesh = null; }
    // mirror bots
    for (const sb of s.bots) {
      let bot = G.bots.find(b => b.id === sb.id);
      if (!bot) { bot = makeBot(sb.side, sb.side === G.side, sb.name); bot.id = sb.id; bot.mesh = makeFigure(sb.side, sb.name); scene.add(bot.mesh); G.bots.push(bot); }
      bot.pos.set(sb.x, 0, sb.z); bot.yaw = sb.yaw; bot.hp = sb.hp; bot.alive = sb.alive; bot.kills = sb.kills; bot.deaths = sb.deaths;
      bot.mesh.visible = sb.alive; bot.mesh.position.copy(bot.pos); bot.mesh.rotation.y = sb.yaw + Math.PI;
    }
    if (newRound) { G.round = s.round; startRound(); }
    else if (s.phase === 'over' && G.phase !== 'over') { G.phase = 'over'; G.phaseT = 0; centerMsg('Runda s-a terminat · ' + G.score.T + ' — ' + G.score.CT); }
    updateHUD();
  }
}
/* ---------------- player update ---------------- */
function collide(pos, r) {
  for (const w of G.map.walls) {
    if (w.h < 1.4) continue;
    const dx = pos.x - Math.max(w.x - w.w / 2, Math.min(pos.x, w.x + w.w / 2));
    const dz = pos.z - Math.max(w.z - w.d / 2, Math.min(pos.z, w.z + w.d / 2));
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r && d2 > 0.0001) { const d = Math.sqrt(d2); pos.x += dx / d * (r - d); pos.z += dz / d * (r - d); }
    else if (d2 <= 0.0001) pos.x += r;
  }
  pos.x = Math.max(-58, Math.min(58, pos.x)); pos.z = Math.max(-58, Math.min(58, pos.z));
}
function updatePlayer(dt) {
  const p = G.player; if (!p.alive) return;
  const knifeOut = p.slot === 3;
  const baseSpeed = (knifeOut ? 6.4 : 5.6) * (p.scoped ? 0.45 : 1);
  let fwd = (G.keys['w'] ? 1 : 0) - (G.keys['s'] ? 1 : 0) - joyVec.y;
  let strafe = (G.keys['d'] ? 1 : 0) - (G.keys['a'] ? 1 : 0) + joyVec.x;
  const m = Math.hypot(fwd, strafe); if (m > 1) { fwd /= m; strafe /= m; }
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const wishX = (-sin * fwd + cos * strafe), wishZ = (-cos * fwd - sin * strafe);
  if (p.onGround) {
    const speed = baseSpeed + (knifeOut ? p.bhopSpeed : 0);
    p.vel.x = wishX * speed; p.vel.z = wishZ * speed;
    if (G.keys[' ']) { p.vel.y = 6.2; p.onGround = false; if (knifeOut) p.bhopSpeed = Math.min(4.5, p.bhopSpeed + 0.9); }
    else p.bhopSpeed = Math.max(0, p.bhopSpeed - dt * 6);
  } else {
    // air strafe keeps bhop speed
    p.vel.x += wishX * dt * 14; p.vel.z += wishZ * dt * 14;
    const hs = Math.hypot(p.vel.x, p.vel.z), cap = baseSpeed + p.bhopSpeed + 1.5;
    if (hs > cap) { p.vel.x *= cap / hs; p.vel.z *= cap / hs; }
    p.vel.y -= 17 * dt;
  }
  p.pos.add(p.vel.clone().multiplyScalar(dt));
  if (p.pos.y <= 1.7) { p.pos.y = 1.7; p.vel.y = 0; p.onGround = true; }
  collide(p.pos, 0.55);
  if (mouseDown) { const w = WEAPONS[curWeapon()]; if (w && w.rpm >= 240) tryFire(); }
  if (p.reloading > 0) { p.reloading -= dt; if (p.reloading <= 0) { const w = WEAPONS[curWeapon()]; if (w) p.ammo[w.name] = w.mag; updateHUD(); } }
  if (p.zeusCharge > 0) { p.zeusCharge -= dt; if (p.zeusCharge <= 0) { feed('⚡ Zeus încărcat'); updateHUD(); } }
  if (p.flashT > 0) { p.flashT -= dt; $('flashOverlay').style.opacity = Math.max(0, Math.min(0.95, p.flashT / 2)); }
  // plant / defuse with E
  updateUse(dt);
  camera.position.copy(p.pos);
  camera.rotation.order = 'YXZ'; camera.rotation.y = p.yaw; camera.rotation.x = p.pitch;
  if (G.vmGroup) {
    const t = performance.now() / 1000;
    G.vmGroup.position.y = -0.3 + Math.sin(t * 7) * 0.008 * Math.hypot(p.vel.x, p.vel.z) / 6;
    G.vmGroup.rotation.z = p.inspectT > 0 ? Math.sin((1.4 - p.inspectT) / 1.4 * Math.PI * 2) * 0.9 : 0;
    G.vmGroup.rotation.x = p.inspectT > 0 ? Math.sin((1.4 - p.inspectT) / 1.4 * Math.PI) * -0.7 : 0;
  }
  if (p.inspectT > 0) p.inspectT -= dt;
}
function updateUse(dt) {
  const p = G.player;
  const holding = G.keys['e'];
  let action = null, need = 0;
  if (holding && G.side === 'T' && !G.planted && (nearestSite(p.pos) && siteDist(p.pos) < 8)) { action = 'Plantezi bomba…'; need = 3; }
  if (holding && G.side === 'CT' && G.planted && Math.hypot(p.pos.x - G.planted.x, p.pos.z - G.planted.z) < 2.6) { action = p.kit ? 'Defuse cu kit (5s)…' : 'Defuse fără kit (10s)…'; need = p.kit ? 5 : 10; }
  if (!action) { p.useT = 0; $('progressWrap').classList.add('hidden'); return; }
  p.useT += dt;
  $('progressWrap').classList.remove('hidden');
  $('progressBar').style.width = Math.min(100, p.useT / need * 100) + '%';
  $('progressText').textContent = action;
  if (p.useT >= need) {
    p.useT = 0; $('progressWrap').classList.add('hidden');
    if (G.side === 'T') { if (G.host || G.local) plantBomb(p.pos.clone(), nearestSite(p.pos), me && me.username || 'Player'); else sendEvent({ type: 'plant', target: nearestSite(p.pos), dmg: 0, data: { x: p.pos.x, z: p.pos.z } }); }
    else { p.money = Math.min(16000, p.money + 300); if (G.host || G.local) endRound('CT', 'defuse'); else sendEvent({ type: 'defused', target: '', dmg: 0 }); }
    updateHUD();
  }
}
function siteDist(pos) {
  const a = Math.hypot(pos.x - G.map.siteA[0], pos.z - G.map.siteA[1]);
  const b = Math.hypot(pos.x - G.map.siteB[0], pos.z - G.map.siteB[1]);
  return Math.min(a, b);
}
function updateProjectiles(dt) {
  for (const pr of [...G.projectiles]) {
    pr.t += dt; pr.vel.y -= 13 * dt;
    pr.mesh.position.add(pr.vel.clone().multiplyScalar(dt));
    if (pr.mesh.position.y < 0.15 || pr.t > 2.2) {
      const at = pr.mesh.position.clone(); scene.remove(pr.mesh);
      G.projectiles = G.projectiles.filter(x => x !== pr);
      explodeNade(pr.kind, at);
    }
  }
  for (const s of [...G.smokes]) { s.t -= dt; if (s.t <= 0) { scene.remove(s.mesh); G.smokes = G.smokes.filter(x => x !== s); } }
  for (const f of [...G.fires]) {
    f.t -= dt;
    if (G.player.alive && G.player.pos.distanceTo(f.at) < 3.4) damagePlayer(9 * dt, 'foc');
    for (const b of G.bots) if (b.alive && b.pos.distanceTo(f.at) < 3.4 && (G.host || G.local)) { b.hp -= 14 * dt; if (b.hp <= 0) { b.alive = false; b.mesh.visible = false; checkRoundEnd(); } }
    if (f.t <= 0) { scene.remove(f.mesh); G.fires = G.fires.filter(x => x !== f); }
  }
}
function explodeNade(kind, at) {
  if (kind === 'Flash') {
    for (const b of G.bots) if (b.alive && b.pos.distanceTo(at) < 26 && !losBlocked(at.clone().setY(1.5), b.pos.clone().setY(1.6))) b.blindT = 5;
    if (G.player.pos.distanceTo(at) < 22) { G.player.flashT = 2.2; }
    feed('💥 Flash! Boții sunt orbiți 5 secunde');
  } else if (kind === 'HE') {
    for (const b of G.bots) if (b.alive && b.side !== G.side) { const d = b.pos.distanceTo(at); if (d < 9) damageBot(b, Math.round(70 * (1 - d / 9)), 'he', false); }
    if (G.remote && G.remote.alive && Math.hypot(G.remote.x - at.x, G.remote.z - at.z) < 9) sendEvent({ type: 'hit', target: G.remote.username, dmg: 45, data: { weapon: 'HE' } });
  } else if (kind === 'Smoke') {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(4.2, 14, 12), new THREE.MeshLambertMaterial({ color: 0x9aa3b8, transparent: true, opacity: 0.82 }));
    mesh.position.set(at.x, 2, at.z); scene.add(mesh); G.smokes.push({ mesh, t: 16 });
  } else if (kind === 'Molotov' || kind === 'Incendiary') {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.5, 18), new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.75 }));
    mesh.position.set(at.x, 0.25, at.z); scene.add(mesh); G.fires.push({ mesh, at, t: 7 });
  } else if (kind === 'Decoy') feed('Decoy: boții se uită spre zgomot');
}
function drawRadar() {
  const c = $('radar'), g = c.getContext('2d');
  g.clearRect(0, 0, 150, 150);
  const S = v => (v + 62) / 124 * 150;
  g.fillStyle = '#d8a723'; g.font = 'bold 13px Arial';
  g.fillText('A', S(G.map.siteA[0]) - 4, S(G.map.siteA[1]) + 4);
  g.fillText('B', S(G.map.siteB[0]) - 4, S(G.map.siteB[1]) + 4);
  const dot = (x, z, color, r = 4) => { g.fillStyle = color; g.beginPath(); g.arc(S(x), S(z), r, 0, 7); g.fill(); };
  for (const b of G.bots) if (b.alive && b.mate) dot(b.pos.x, b.pos.z, G.side === 'T' ? '#ef4444' : '#3b82f6');
  if (G.remote && G.remote.alive && G.remote.side === G.side) dot(G.remote.x, G.remote.z, '#fff', 5);
  if (G.planted) dot(G.planted.x, G.planted.z, '#f97316', 6);
  dot(G.player.pos.x, G.player.pos.z, '#ffffff', 5);
  g.strokeStyle = '#fff'; g.beginPath();
  g.moveTo(S(G.player.pos.x), S(G.player.pos.z));
  g.lineTo(S(G.player.pos.x - Math.sin(G.player.yaw) * 9), S(G.player.pos.z - Math.cos(G.player.yaw) * 9)); g.stroke();
}
/* host handles guest plant/defuse events via sync loop check */
function hostEventHooks() { /* events processed in applyMatchView; plant/defuse from guest: */ }
const _origApply = applyMatchView;
applyMatchView = function (match) {
  if (G.host) for (const ev of match.events) {
    if (ev.type === 'plant' && !G.planted) plantBomb(new THREE.Vector3(ev.data.x, 0, ev.data.z), ev.target, ev.from);
    if (ev.type === 'defused') endRound('CT', 'defuse');
  }
  _origApply(match);
};
/* ---------------- main loop ---------------- */
let hudT = 0;
function loop() {
  requestAnimationFrame(loop);
  if (!G.active || !renderer) return;
  const dt = Math.min(0.05, clock.getDelta());
  // rotate overlay on phone portrait
  $('rotateOverlay').classList.toggle('hidden', !(isTouch() && innerHeight > innerWidth));
  G.phaseT += dt;
  if (G.phase === 'buy' && G.phaseT > 20) { G.phase = 'live'; $('buyMenu').classList.add('hidden'); centerMsg('GO GO GO!'); }
  if (G.planted && (G.host || G.local)) {
    G.planted.timer -= dt;
    if (G.planted.timer <= 0) { centerMsg('💥 BOMBA A EXPLODAT!'); endRound('T', 'explosion'); }
  }
  if (G.phase === 'over' && G.phaseT > 4) {
    if (G.score.T >= 13 || G.score.CT >= 13 || G.round >= 24) {
      centerMsg(G.score.T === G.score.CT ? '🤝 Egal 12-12!' : (G.score[G.side] >= 13 ? '🏆 AI CÂȘTIGAT MECIUL!' : 'Meci pierdut'));
      G.score = { T: 0, CT: 0 }; G.round = 1; G.player.money = 800;
    } else G.round++;
    if (G.host || G.local) startRound();
    else { G.phase = 'wait'; }
  }
  updatePlayer(dt);
  updateBots(dt);
  updateProjectiles(dt);
  G.syncT -= dt;
  if (G.syncT <= 0) { G.syncT = 0.18; syncMatch(); }
  hudT -= dt; if (hudT <= 0) { hudT = 0.25; updateHUD(); drawRadar(); }
  renderer.render(scene, camera);
}
refreshMe();
