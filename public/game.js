
/* ================= Counter Strike 3 — offline game + online bridge ================= */
(function () {
"use strict";
var $ = function (id) { return document.getElementById(id); };
var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
var lerp = function (a, b, t) { return a + (b - a) * t; };
var rand = function (a, b) { return a + Math.random() * (b - a); };
var TAU = Math.PI * 2;
function angLerp(a, b, t) {
  var d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
  return a + d * t;
}

var DIFFS = {
  easy:   { label:"EASY",   bots:3, hp:70,  speed:2.15, react:0.95, hit:0.16, dmg:[4,7],   burst:3, burstGap:1.15, shotGap:0.24, strafe:0.55 },
  medium: { label:"MEDIUM", bots:4, hp:100, speed:3.0,  react:0.55, hit:0.31, dmg:[6,10],  burst:4, burstGap:0.85, shotGap:0.18, strafe:1.0 },
  hard:   { label:"HARD",   bots:5, hp:125, speed:3.75, react:0.30, hit:0.47, dmg:[9,14],  burst:5, burstGap:0.60, shotGap:0.14, strafe:1.45 }
};
var SIDE = "T";                 /* "T" Terrorist | "CT" Counter-Terrorist */
function isCT() { return SIDE === "CT"; }
function sideTag(ct) { return ct ? "CT" : "T"; }
var BOT_NAMES = ["Viper", "Rex", "Ghost", "Blaze", "Tank"];
var MATE_NAMES = ["Nova", "Kira", "Dex", "Raven"];
var BOT_SPAWNS = [[-16,-24],[16,-24],[0,-25],[-8,-22],[8,-22]];
var WIN_ROUNDS = 13, MAX_ROUNDS = 24, ROUND_TIME = 115;
function enemyCount() {
  if (window.__mpActive) return game.matchType === "1v1" ? 0 : 4;
  return game.matchType === "1v1" ? 1 : game.matchType === "5v5" ? 5 : game.cfg.bots;
}
function mateCount() { return game.matchType === "5v5" ? 4 : 0; }
function matesAlive() {
  return mates.filter(function (m) { return m.active && m.alive; }).length;
}
var SITES = [{ name:"A", x:-19, z:-14.5 }, { name:"B", x:19, z:-14.5 }];

/* ---------- renderer / scene ---------- */
var container = $("game");
var renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:"high-performance" });
var pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
else if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
container.appendChild(renderer.domElement);

var scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd8c9a8, 75, 175);
var camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 220);
camera.rotation.order = "YXZ";
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x9a7d55, 1.12));
var sun = new THREE.DirectionalLight(0xffe3b3, 1.4);
sun.position.set(30, 46, 18);
scene.add(sun);
var fill = new THREE.DirectionalLight(0xbcd4ff, 0.28);
fill.position.set(-24, 20, -30);
scene.add(fill);

/* sky dome with painted gradient */
(function sky() {
  var c = document.createElement("canvas"); c.width = 4; c.height = 256;
  var g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#6fa8cf"); gr.addColorStop(0.45, "#bcd6e4");
  gr.addColorStop(0.72, "#eed9ae"); gr.addColorStop(1, "#e8c491");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  var tex = new THREE.CanvasTexture(c);
  var dome = new THREE.Mesh(
    new THREE.SphereGeometry(180, 20, 12),
    new THREE.MeshBasicMaterial({ map:tex, side:THREE.BackSide, fog:false })
  );
  scene.add(dome);
})();

/* ---------- painted textures ---------- */
function canvasTex(w, h, draw, repeat) {
  var c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  var t = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  else if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 4;
  return t;
}
function speckle(g, w, h, n, colors, s) {
  for (var i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * s, 1 + Math.random() * s);
  }
}
var groundTex = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = "#c2a878"; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 2600, ["#b19868","#d0ba8c","#a98f5f","#cbb384"], 3);
  g.strokeStyle = "rgba(90,72,44,.35)"; g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  g.strokeStyle = "rgba(90,72,44,.16)";
  g.beginPath(); g.moveTo(w/2, 0); g.lineTo(w/2, h); g.moveTo(0, h/2); g.lineTo(w, h/2); g.stroke();
}, 15);
var crateTex = canvasTex(128, 128, function (g, w, h) {
  g.fillStyle = "#9c7648"; g.fillRect(0, 0, w, h);
  for (var i = 0; i < 4; i++) {
    g.fillStyle = ["#a67f4f","#93703f","#ab8554","#8d6a3c"][i];
    g.fillRect(0, i * 32, w, 30);
  }
  speckle(g, w, h, 500, ["#7d5c33","#b8905c"], 2);
  g.strokeStyle = "#5f4525"; g.lineWidth = 9; g.strokeRect(4, 4, w - 8, h - 8);
  g.lineWidth = 7; g.beginPath();
  g.moveTo(6, 6); g.lineTo(w - 6, h - 6); g.moveTo(w - 6, 6); g.lineTo(6, h - 6); g.stroke();
});
var wallTex = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = "#c9b088"; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 1800, ["#bda27a","#d8c096","#b09668"], 3);
  g.fillStyle = "rgba(96,74,45,.5)"; g.fillRect(0, h - 26, w, 26);
  g.strokeStyle = "rgba(96,74,45,.35)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 84); g.lineTo(w, 84); g.moveTo(0, 168); g.lineTo(w, 168); g.stroke();
}, 3);
var buildingTex = canvasTex(256, 256, function (g, w, h) {
  g.fillStyle = "#bfa27c"; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 1500, ["#b1936a","#cdb088","#a98a5e"], 3);
  g.fillStyle = "#3d4a52";
  for (var r = 0; r < 2; r++) for (var i = 0; i < 3; i++)
    g.fillRect(28 + i * 78, 34 + r * 108, 44, 62);
  g.fillStyle = "rgba(255,255,255,.28)";
  for (var r2 = 0; r2 < 2; r2++) for (var i2 = 0; i2 < 3; i2++)
    g.fillRect(32 + i2 * 78, 38 + r2 * 108, 16, 54);
  g.fillStyle = "rgba(96,74,45,.55)"; g.fillRect(0, h - 20, w, 20);
}, 1);
function signTex(letter, color) {
  return canvasTex(128, 128, function (g, w, h) {
    g.fillStyle = "#20262c"; g.fillRect(0, 0, w, h);
    g.strokeStyle = color; g.lineWidth = 7; g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = color; g.font = "900 84px Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(letter, w/2, h/2 + 4);
  });
}

var matCache = {};
function mat(color) {
  if (!matCache[color]) matCache[color] = new THREE.MeshLambertMaterial({ color:color });
  return matCache[color];
}
var MAT = {
  crate:  new THREE.MeshLambertMaterial({ map:crateTex }),
  barrel: mat(0x4d6b52),
  barrel2: mat(0x7a4a30),
  sand:   mat(0xa68f5e),
  dark:   mat(0x2b3138),
  blob:   new THREE.MeshBasicMaterial({ color:0x000000, transparent:true, opacity:0.20, depthWrite:false })
};

/* ---------- maps: Dust 2 / Mirage (inspired layouts, box-built) ----------
   Same compass on both: Terrorist spawn south, sites A (west) and
   B (east) north, bots defend from the north. Rebuilt on map pick. */
var mapGroup = null, curMats = null, mapMats = [];
var colliders = [], shootables = [];
/* Maps are 35% bigger than the original layout (81m across instead
   of 60m): every map coordinate below is authored in the original
   layout units and scaled by MAP_SCALE in the building primitives,
   so Dust 2 / Mirage stay recognisable, just roomier. */
var MAP_SCALE = 1.35, HALF = 30 * MAP_SCALE;
function ms(v) { return v * MAP_SCALE; }
var T_SPAWN = { x:0, z:25, yaw:0 };
var CT_SPAWN = { x:3, z:-16.8, yaw:Math.PI - 0.18 };
function playerSpawn() { return isCT() ? CT_SPAWN : T_SPAWN; }
var MAP_NAMES = { dust2:"DUST 2", mirage:"MIRAGE" };

function addBox(x, z, w, d, h, material, opts) {
  x = ms(x); z = ms(z); w = ms(w); d = ms(d);
  opts = opts || {};
  var y0 = opts.y0 || 0;
  var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material || curMats.wall);
  mesh.position.set(x, y0 + h / 2, z);
  if (opts.ry) mesh.rotation.y = opts.ry;
  mapGroup.add(mesh);
  if (!opts.noCollide) colliders.push({ x1:x - w/2, x2:x + w/2, z1:z - d/2, z2:z + d/2, h:y0 + h });
  if (!opts.noShoot) shootables.push(mesh);
  if (y0 === 0 && !opts.noBlob) {
    var blob = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.7, d + 0.7), MAT.blob);
    blob.rotation.x = -Math.PI / 2; blob.position.set(x + 0.35, 0.015, z + 0.35);
    blob.renderOrder = 1; mapGroup.add(blob);
  }
  return mesh;
}
function crate(x, z, s, stack) {
  s = s || 1.25;
  addBox(x, z, s, s, s, MAT.crate);
  if (stack) addBox(x, z, s * 0.92, s * 0.92, s * 0.92, MAT.crate, { y0:s });
}
function barrel(x, z, m) {
  x = ms(x); z = ms(z);
  var b = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 1.12, 12), m || MAT.barrel);
  b.position.set(x, 0.56, z); mapGroup.add(b); shootables.push(b);
  var rim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.07, 12), MAT.dark);
  rim.position.set(x, 1.1, z); mapGroup.add(rim);
  colliders.push({ x1:x - 0.44, x2:x + 0.44, z1:z - 0.44, z2:z + 0.44, h:1.12 });
}
function building(x, z, w, d, h) {
  addBox(x, z, w, d, h || 4.4, curMats.build);
  addBox(x, z, w + 0.6, d + 0.6, 0.35, curMats.roof, { y0:(h || 4.4), noCollide:true });
}
function textSign(text, color, x, y, z, ry, w) {
  w = w || Math.max(2.2, text.length * 0.42);
  var tex = canvasTex(256, 80, function (g, cw, ch) {
    g.fillStyle = "#20262c"; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = color; g.lineWidth = 5; g.strokeRect(4, 4, cw - 8, ch - 8);
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
    var fs = 44;
    g.font = "900 " + fs + "px Arial";
    while (g.measureText(text).width > cw - 22 && fs > 14) { fs -= 3; g.font = "900 " + fs + "px Arial"; }
    g.fillText(text, cw/2, ch/2 + 2);
  });
  var m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 80 / 256),
    new THREE.MeshBasicMaterial({ map:tex }));
  m.position.set(ms(x), y, ms(z)); m.rotation.y = ry || 0; mapGroup.add(m);
  return m;
}
function siteSign(letter, color, x, y, z, ry) {
  var m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4),
    new THREE.MeshBasicMaterial({ map:signTex(letter, color) }));
  m.position.set(ms(x), y, ms(z)); m.rotation.y = ry || 0; mapGroup.add(m);
}
/* archway: two pillars + lintel over a lane entrance */
function arch(x, z, gapW, signText, signColor) {
  addBox(x - gapW / 2 - 0.35, z, 0.7, 0.9, 3.0, curMats.wall);
  addBox(x + gapW / 2 + 0.35, z, 0.7, 0.9, 3.0, curMats.wall);
  addBox(x, z, gapW + 2.1, 1.0, 0.85, curMats.wall, { y0:3.0, noCollide:true });
  if (signText) textSign(signText, signColor || "#ffd34d", x, 3.42, z + 0.55, 0,
    Math.min(6.4, Math.max(3.4, signText.length * 0.46)));
}
/* low visual steps / ramp (walk-over, no collider so lanes stay open) */
function steps(x, z, w, d, n, dirZ) {
  for (var i = 0; i < n; i++)
    addBox(x, z + dirZ * i * (d / n), w, d / n + 0.06, 0.22 * (i + 1),
      curMats.wall, { noCollide:true, noBlob:true });
}
function platform(x, z, w, d, h) {
  addBox(x, z, w, d, h || 0.3, MAT.sand, { noCollide:true, noBlob:true });
}
/* dark window recess with bars, on a wall face (ry = facing) */
function windowFrame(x, y, z, ry) {
  var m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.25),
    new THREE.MeshBasicMaterial({ color:0x141a20 }));
  x = ms(x); z = ms(z);
  m.position.set(x, y, z); m.rotation.y = ry; mapGroup.add(m);
  var fx = Math.sin(ry), fz = Math.cos(ry);
  for (var i = -1; i <= 1; i++) {
    var bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.25, 0.07), MAT.dark);
    bar.position.set(x + Math.cos(ry) * i * 0.5 + fx * 0.05, y,
                     z - Math.sin(ry) * i * 0.5 + fz * 0.05);
    mapGroup.add(bar);
  }
}
function dome(x, z, r, y, color) {
  x = ms(x); z = ms(z); r = ms(r);
  var d = new THREE.Mesh(
    new THREE.SphereGeometry(r, 18, 10, 0, TAU, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color:color || 0xd8c096 }));
  d.position.set(x, y, z); mapGroup.add(d);
  var finial = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 8), mat(0x8a6f4c));
  finial.position.set(x, y + r + 0.3, z); mapGroup.add(finial);
  var drum = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.5, 18),
    curMats.wall);
  drum.position.set(x, y - 0.2, z); mapGroup.add(drum);
}
function palm(x, z, lean) {
  x = ms(x); z = ms(z);
  var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 4.4, 7),
    mat(0x7a5c3a));
  trunk.position.set(x, 2.2, z); trunk.rotation.z = lean || 0.07; mapGroup.add(trunk);
  var topX = x - Math.sin(lean || 0.07) * 4.4;
  for (var i = 0; i < 7; i++) {
    var leaf = new THREE.Mesh(new THREE.ConeGeometry(0.3, 3.0, 5), mat(0x4e7a3d));
    var ang = (i / 7) * TAU;
    leaf.position.set(topX + Math.sin(ang) * 1.15, 4.75, z + Math.cos(ang) * 1.15);
    leaf.rotation.set(Math.cos(ang) * 1.2, 0, -Math.sin(ang) * 1.2);
    mapGroup.add(leaf);
  }
  colliders.push({ x1:x - 0.3, x2:x + 0.3, z1:z - 0.3, z2:z + 0.3, h:4.4 });
}
function buildCommon(mapName) {
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), curMats.ground);
  ground.rotation.x = -Math.PI / 2; mapGroup.add(ground); shootables.push(ground);
  addBox(0, -31, 64, 2, 5.2, curMats.wall);
  addBox(0,  31, 64, 2, 5.2, curMats.wall);
  addBox(-31, 0, 2, 64, 5.2, curMats.wall);
  addBox( 31, 0, 2, 64, 5.2, curMats.wall);
  /* north CT buildings behind the sites (Dust 2 only — Mirage has
     its own backdrop, its sites sit in different corners) */
  if (mapName !== "mirage") {
    building(-20, -23.5, 12, 7);
    building(20, -23.5, 12, 7);
    building(0, -24.5, 14, 7);
    dome(0, -24.5, 3.4, 4.75, 0x9db8c4);     /* blue-tiled dome over CT */
    dome(-20, -23.5, 2.6, 4.75, 0xd8c096);
    dome(20, -23.5, 2.6, 4.75, 0xd8c096);
  }
  /* site rings + letters (positions come from the map: Dust 2 has
     A east / B west, Mirage has A west / B east) */
  SITES.forEach(function (st) {
    var color = st.name === "A" ? "#f0a35e" : "#7db3e8";
    var ring = new THREE.Mesh(new THREE.RingGeometry(ms(3.6), ms(4.05), 36),
      new THREE.MeshBasicMaterial({ color:color, transparent:true, opacity:0.75, depthWrite:false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(st.x, 0.03, st.z); ring.renderOrder = 2;
    mapGroup.add(ring);
    siteSign(st.name, color, st.x / MAP_SCALE, 3.1,
      st.z / MAP_SCALE + (st.z < 0 ? -4.8 : 4.8), st.z < 0 ? 0 : Math.PI);
  });
  /* buy-zone rings at both spawns (T and CT) */
  [T_SPAWN, CT_SPAWN].forEach(function (sp) {
    var buyRing = new THREE.Mesh(new THREE.RingGeometry(ms(6.7), ms(7.1), 40),
      new THREE.MeshBasicMaterial({ color:0x57d977, transparent:true, opacity:0.55, depthWrite:false }));
    buyRing.rotation.x = -Math.PI / 2;
    buyRing.position.set(sp.x, 0.035, sp.z); buyRing.renderOrder = 2;
    mapGroup.add(buyRing);
  });
  /* distant town silhouettes */
  var townMat = mat(0xb59a70), townMat2 = mat(0xa58a62);
  for (var i = 0; i < 26; i++) {
    var a = (i / 26) * TAU + rand(-0.06, 0.06), r = rand(72, 108);
    var w = rand(8, 16), h = rand(6, 20);
    var b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), i % 2 ? townMat : townMat2);
    b.position.set(Math.sin(a) * r, h / 2, Math.cos(a) * r);
    b.rotation.y = rand(0, TAU);
    mapGroup.add(b);
  }
  palm(-27.5, 26, 0.08); palm(27.5, 26, -0.06);
  palm(-27.5, -27, -0.05); palm(27.5, -27, 0.09);
}
function buildDust2() {
  /* REAL Dust 2 orientation, from T spawn (south, looking north):
     B tunnels LEFT (west), mid doors straight ahead, Long A RIGHT
     (east). Short/catwalk climbs east of mid doors up to A site;
     CT spawn sits north between the sites. */
  /* flanking blocks: west block split by the lower-tunnels corridor */
  building(-12.5, -1.5, 13, 15);      /* x -19..-6,  z -9..6   */
  building(-12.5, 13, 13, 6);         /* x -19..-6,  z 10..16  */
  building(12.5, 3.5, 13, 25);        /* x   6..19,  z -9..16  */
  textSign("\u2190 B TUNNELS", "#7db3e8", -10, 3.05, 16.12, 0, 4.6);
  textSign("LONG A \u2192", "#f0a35e", 10, 3.05, 16.12, 0, 4.6);
  textSign("\u2190 TUNNELS B", "#7db3e8", -5.88, 2.8, 13.5, Math.PI / 2, 4.4);
  textSign("LONG A \u2192", "#f0a35e", 5.88, 2.8, 13.5, -Math.PI / 2, 4.4);
  dome(-12.5, -1.5, 3.0, 4.75, 0xd8c096);    /* domes over the flanking blocks */
  dome(12.5, 3.5, 3.2, 4.75, 0xcbb384);
  dome(-12.5, 13, 2.2, 4.75, 0xd8c096);
  palm(-8.5, 22.5, 0.1); palm(8.5, 22.5, -0.08);   /* T spawn palms */
  palm(-7.5, -19.5, -0.07); palm(7.5, -19.5, 0.06); /* CT palms */
  palm(27.2, 11, -0.09);                            /* long A palm */
  windowFrame(-14.8, 2.4, 16.12, 0); windowFrame(14.8, 2.4, 16.12, 0);
  windowFrame(-17.2, 2.4, 16.12, 0); windowFrame(17.2, 2.4, 16.12, 0);
  textSign("T SPAWN", "#ffd9ae", 0, 2.9, 29.85, Math.PI, 4.4);

  /* --- B tunnels (west lane, roofed = upper tunnels) --- */
  addBox(-26.75, 16, 2.5, 0.7, 3.2, curMats.wall);
  addBox(-20.25, 16, 2.5, 0.7, 3.2, curMats.wall);
  arch(-23.5, 16, 4, "TUNNELS \u2192 B", "#7db3e8");
  addBox(-23.5, -1, 9.6, 15, 0.35, curMats.roof, { y0:3.2, noCollide:true }); /* tunnel roof z -8.5..6.5 */
  [-19.4, -27.6].forEach(function (px) {
    [5, -1, -7].forEach(function (pz) { addBox(px, pz, 0.55, 0.55, 3.2, curMats.wall); });
  });
  textSign("UPPER TUNNELS", "#7db3e8", -23.5, 2.75, 6.9, 0, 5.2);
  crate(-26.3, 2, 1.25); crate(-20.8, -5, 1.3, true); barrel(-27, -7.5, MAT.barrel2);
  /* lower tunnels: corridor from mid (east) into the tunnels (west) */
  addBox(-12.5, 8, 13, 4.2, 0.35, curMats.roof, { y0:3.1, noCollide:true });
  textSign("LOWER TUNNELS", "#7db3e8", -5.85, 3.35, 8, Math.PI / 2, 4.6);
  textSign("LOWER TUNNELS", "#7db3e8", -19.15, 3.35, 8, -Math.PI / 2, 4.6);
  crate(-12.5, 6.9, 1.1);

  /* --- Long A (east lane) --- */
  addBox(20.25, 16, 2.5, 0.7, 3.2, curMats.wall);
  addBox(26.75, 16, 2.5, 0.7, 3.2, curMats.wall);
  arch(23.5, 16, 4, "LONG A \u2192", "#f0a35e");
  /* long doors, ajar */
  addBox(21.7, 15.2, 0.16, 1.9, 2.9, MAT.dark, { ry:0.55, noCollide:true });
  addBox(25.3, 15.2, 0.16, 1.9, 2.9, MAT.dark, { ry:-0.55, noCollide:true });
  crate(20.6, 6, 1.3, true); crate(26.8, -1, 1.25); barrel(20.4, -6.5);
  crate(21.2, -3.5, 1.35, true);                       /* long corner */
  textSign("LONG CORNER", "#f0a35e", 19.15, 2.7, -3.5, Math.PI / 2, 4.6);
  steps(24.6, -4.6, 5.2, 5.6, 4, -1);                  /* ramp up to A */

  /* --- mid + mid doors (straight ahead from T spawn) --- */
  addBox(-3.85, -9, 4.3, 0.7, 3.6, curMats.wall);      /* x -6..-1.7 */
  addBox(3.85, -9, 4.3, 0.7, 3.6, curMats.wall);       /* x 1.7..6   */
  addBox(0, -9, 5.6, 0.9, 0.8, curMats.wall, { y0:3.0, noCollide:true });
  addBox(-1.75, -9.75, 0.16, 1.8, 2.95, MAT.dark, { ry:0.6, noCollide:true });  /* double doors */
  addBox(1.75, -9.75, 0.16, 1.8, 2.95, MAT.dark, { ry:-0.6, noCollide:true });
  textSign("MID DOORS", "#ffd34d", 0, 3.42, -8.5, 0, 4.8);
  textSign("SHORT \u2192 A", "#f0a35e", 3.85, 2.15, -8.6, 0, 3.4);
  textSign("\u2190 LOWER TUN", "#7db3e8", -3.85, 2.15, -8.6, 0, 3.4);
  crate(4.3, -11.6, 1.3, true);                        /* Xbox, under short */
  textSign("XBOX", "#ffd34d", 4.3, 1.05, -10.85, 0, 1.7);
  crate(-4.6, -3, 1.25); crate(4.6, 3, 1.25, true);
  addBox(-3.2, 9, 3.4, 0.7, 1.1, MAT.sand);
  addBox(3.2, 9, 3.4, 0.7, 1.1, MAT.sand);
  barrel(-4.8, -6.2); barrel(4.8, -6.2, MAT.barrel2);

  /* --- short / catwalk stairs east of mid doors, up toward A --- */
  steps(7.6, -11.5, 1.6, 4.6, 1, 0);
  addBox(9.2, -11.5, 1.6, 4.6, 0.48, curMats.wall, { noCollide:true, noBlob:true });
  addBox(10.8, -11.5, 1.6, 4.6, 0.72, curMats.wall, { noCollide:true, noBlob:true });
  addBox(12.2, -11.5, 1.4, 4.6, 0.96, curMats.wall, { noCollide:true, noBlob:true });
  addBox(7.2, -9.35, 0.4, 0.4, 2.7, curMats.wall);
  addBox(11.4, -9.35, 0.4, 0.4, 2.7, curMats.wall);
  textSign("SHORT / CATWALK", "#f0a35e", 9.3, 2.95, -9.3, 0, 5.0);
  crate(9.5, -16.5, 1.25); barrel(7, -18.5);           /* jungle / CT east */

  /* --- CT spawn (north, between the sites) --- */
  crate(0, -18.5, 1.35, true); crate(-4.5, -14, 1.2); barrel(4.8, -16, MAT.barrel2);
  textSign("CT SPAWN", "#bcd4ff", 0, 3.3, -20.9, 0, 4.6);

  /* --- A site (north-east): ramp from long, short entrance west --- */
  platform(20.5, -15, 11, 7.5, 0.24);
  addBox(16.5, -10, 7, 0.7, 3.4, curMats.wall);        /* south wall x 13..20 */
  textSign("A SITE", "#f0a35e", 16.5, 2.85, -9.58, 0, 3.6);
  addBox(13, -18.25, 0.7, 3.5, 3.4, curMats.wall);     /* west wall, short gap z -16.5..-13 */
  addBox(13, -11.5, 0.7, 3, 3.4, curMats.wall);
  crate(26.4, -11.6, 1.3, true);                       /* goose */
  textSign("GOOSE", "#f0a35e", 26.4, 1.7, -10.85, 0, 1.9);
  crate(18, -16, 1.4, true); crate(19.7, -16, 1.25);   /* default boxes */
  crate(23.5, -18.2, 1.3); barrel(15, -18.6); crate(15.2, -12.6, 1.15);

  /* --- B site (north-west): tunnel exit west, window, door east --- */
  platform(-22, -16, 9.5, 6.5, 0.36);                  /* B platform */
  addBox(-16.5, -10, 7, 0.7, 3.4, curMats.wall);       /* south wall x -20..-13 */
  windowFrame(-17.5, 1.95, -9.6, 0);
  textSign("B WINDOW", "#7db3e8", -17.5, 3.0, -9.58, 0, 3.6);
  textSign("B SITE", "#7db3e8", -14.3, 2.85, -9.58, 0, 3.0);
  addBox(-13, -18.25, 0.7, 3.5, 3.4, curMats.wall);    /* east wall, B door gap */
  addBox(-13, -11.5, 0.7, 3, 3.4, curMats.wall);
  addBox(-13.55, -14.75, 1.7, 0.16, 2.9, MAT.dark, { ry:0.5, noCollide:true });
  textSign("B DOOR", "#7db3e8", -12.58, 2.85, -14.75, Math.PI / 2, 3.0);
  crate(-24.5, -17, 1.5, true);                        /* big box on platform */
  crate(-20.5, -13.2, 1.3, true); barrel(-15.2, -18.4, MAT.barrel2);
  /* B car */
  addBox(-16.8, -11.9, 3.7, 1.7, 0.62, mat(0x51606e));
  addBox(-16.9, -11.9, 1.9, 1.5, 0.55, mat(0x2c3844), { y0:0.62, noCollide:true });

  /* spawn cover */
  crate(-5, 20.5, 1.25); crate(5, 20.5, 1.25);
  /* --- extra cover / hiding spots (bigger map, more angles) --- */
  crate(20.7, 11, 1.3); crate(26.6, 3.5, 1.25, true); barrel(20.6, -9.5);
  crate(26.7, -7.5, 1.2); addBox(23.5, 13.5, 3.2, 0.7, 1.1, MAT.sand);
  crate(-26.6, 9, 1.25); crate(-20.4, 0.5, 1.3, true); barrel(-26.8, -3.5);
  crate(-20.6, -8, 1.2); addBox(-23.5, -10.5, 3.2, 0.7, 1.1, MAT.sand);
  crate(-4.8, 6, 1.25, true); crate(4.8, -3.5, 1.25); barrel(-4.9, 13);
  barrel(4.9, 13, MAT.barrel2); addBox(0, 5.5, 3.6, 0.7, 1.1, MAT.sand);
  crate(6, -17, 1.2); barrel(11.5, -18.5); crate(-7, -17.5, 1.25, true);
  crate(22, -18.6, 1.3); crate(16.2, -13, 1.2); barrel(25, -15.5);
  crate(-26, -12.8, 1.25); crate(-18, -17.8, 1.2); barrel(-22.5, -11.5);
  crate(-8, 24, 1.2); crate(8, 24, 1.2); barrel(0, -20.5);
}
function buildMirage() {
  /* de_mirage like the callout reference (north up):
     T spawn EAST -> Top Mid -> Mid -> Connector -> Jungle -> A site
     SOUTH (Palace + Ramp/Main east of it, Ticket/CT south-west);
     B site NORTH-WEST via B Apartments (north lane), Arches and
     B Short/Catwalk, Underpass, Market/Window west. */
  /* backdrop buildings + domes (Moroccan sandy plaster) */
  building(2, -26.5, 44, 5);                  /* north of apartments */
  building(-25.5, 5, 7, 14);                  /* west of market/CT lane */
  dome(-8, -26.5, 2.8, 4.75, 0x9db8c4);
  dome(12, -26.5, 2.4, 4.75, 0xd8c096);
  palm(27, 10, -0.08); palm(19, -2, 0.09);    /* T spawn palms */
  palm(-2, 26.5, 0.07); palm(-24, -6, -0.06);

  /* --- blocks between the lanes --- */
  building(12.5, -10.5, 13, 9);               /* house/back alley x 6..19, z -15..-6 */
  building(0, -10.5, 2, 9);                   /* between catwalk and underpass */
  building(4, 4.5, 10, 5);                    /* south of mid x -1..9, z 2..7 */
  building(2, 12, 6, 10);                     /* x -1..5, z 7..17 (connector/ramp split) */
  building(-18.5, 5.5, 19, 9);                /* x -28..-9, z 1..10 (market/CT split) */
  building(-23, -11, 10, 4);                  /* south of B, west of market door */
  building(-14, -11, 2, 4);                   /* south of B, east of market door */
  building(-11, -11, 4, 4);                   /* arches wall x -13..-9, z -13..-9 */
  dome(12.5, -10.5, 3.0, 4.75, 0xd8c096);
  dome(-18.5, 5.5, 3.0, 4.75, 0xcbb384);

  /* --- T spawn (east) -> Top Mid -> Mid --- */
  textSign("T SPAWN", "#ffd9ae", 29.85, 2.9, 4, -Math.PI / 2, 4.4);
  textSign("TOP MID", "#ffd34d", 13, 2.9, -6.15, 0, 4.2);
  textSign("MID", "#ffd34d", -2, 2.9, 2.15, Math.PI, 3.0);
  crate(11, -4.6, 1.3, true); crate(5, 0.8, 1.25);        /* mid boxes */
  crate(-6.5, -4.5, 1.25, true); barrel(8, 1.2, MAT.barrel2); /* chair */
  addBox(15, 1.4, 4, 0.7, 1.1, MAT.sand);
  crate(21, 9, 1.25); crate(26, -1, 1.2);

  /* --- side alley + B apartments (north lane to B) --- */
  textSign("SIDE ALLEY", "#ffd9ae", 23.5, 2.8, -6.2, 0, 4.6);
  arch(14, -15, 5, null, null);
  textSign("B APARTMENTS", "#7db3e8", 6, 3.1, -23.9, 0, 6.0);
  textSign("T APARTMENTS", "#ffd9ae", 22, 3.1, -23.9, 0, 6.0);
  addBox(8, -18, 16, 6.4, 0.35, curMats.roof, { y0:3.15, noCollide:true }); /* apps roof */
  crate(16, -19.5, 1.25); crate(-4, -16.8, 1.2); barrel(24, -17, MAT.barrel2);

  /* --- B site (north-west): van, bench, arches --- */
  platform(-20, -18, 11, 8, 0.26);
  addBox(-24.5, -20.5, 4.2, 2.0, 1.15, mat(0x7a8894));      /* van */
  addBox(-24.7, -20.5, 2.2, 1.85, 0.7, mat(0x39434e), { y0:1.15, noCollide:true });
  textSign("VAN", "#7db3e8", -24.5, 2.5, -19.35, 0, 2.2);
  crate(-16.5, -15.5, 1.3, true); crate(-18.5, -21, 1.25);  /* bench / default */
  textSign("BENCH", "#7db3e8", -16.5, 1.9, -14.75, 0, 2.6);
  barrel(-14.5, -20, MAT.barrel2);
  /* arches: open archway from B short west into B site */
  addBox(-12.7, -14, 0.6, 0.8, 3.1, curMats.wall);
  addBox(-9.3, -14, 0.6, 0.8, 3.1, curMats.wall);
  addBox(-11, -14, 4.4, 0.9, 0.8, curMats.wall, { y0:3.1, noCollide:true });
  textSign("ARCHES", "#7db3e8", -8.85, 2.85, -14, Math.PI / 2, 3.6);

  /* --- catwalk / B short + underpass --- */
  textSign("CATWALK", "#ffd34d", -5.5, 2.85, -6.15, 0, 4.2);
  textSign("B SHORT", "#7db3e8", -5.5, 2.85, -14.8, Math.PI, 4.2);
  steps(-5.5, -8, 4.6, 4.5, 3, -1);
  crate(-7.5, -13, 1.2);
  addBox(3.5, -10.5, 5.4, 9, 0.35, curMats.roof, { y0:3.1, noCollide:true }); /* underpass roof */
  textSign("UNDERPASS", "#ffd34d", 3.5, 3.35, -5.85, 0, 5.0);
  crate(2, -13.5, 1.1);

  /* --- market / window / door (west) --- */
  textSign("MARKET", "#7db3e8", -17, 2.9, 1.15, Math.PI, 4.2);
  windowFrame(-14, 2.0, -8.85, 0);
  textSign("WINDOW", "#7db3e8", -14, 3.15, -8.85, 0, 3.6);
  addBox(-17.8, -9.8, 0.16, 1.8, 2.9, MAT.dark, { ry:0.55, noCollide:true }); /* market door, ajar */
  textSign("DOOR \u2192 B", "#7db3e8", -16.5, 3.15, -8.85, 0, 3.4);
  crate(-20, -2, 1.3, true); crate(-15, -6, 1.2); barrel(-23, -7, MAT.barrel2);
  addBox(-17, -4, 5, 0.7, 1.1, MAT.sand);

  /* --- connector -> jungle -> ticket/CT --- */
  textSign("CONNECTOR", "#ffd34d", -4, 2.9, 2.15, Math.PI, 5.0);
  steps(-4, 6, 4.4, 5, 3, 1);
  crate(-6, 10, 1.2);
  textSign("JUNGLE", "#f0a35e", -8, 2.9, 12.15, Math.PI, 4.0);
  crate(-11, 14.5, 1.3, true); barrel(-4, 15, MAT.barrel2);
  building(-23, 24, 8, 7);                    /* ticket booth block */
  textSign("TICKET / CT", "#bcd4ff", -18.85, 3.0, 24, Math.PI / 2, 5.2);
  crate(-17, 18, 1.25); barrel(-26, 14);

  /* --- A site (south): triple, default, firebox --- */
  platform(-6, 21.5, 13, 8.5, 0.24);
  crate(-11, 19, 1.4, true); crate(-11, 20.6, 1.25); crate(-9.4, 19.8, 1.2); /* triple */
  textSign("TRIPLE", "#f0a35e", -11, 2.2, 18.2, 0, 3.0);
  crate(-5, 23.5, 1.35, true);                /* default */
  textSign("DEFAULT", "#f0a35e", -5, 2.2, 22.7, 0, 3.2);
  crate(2.5, 25.5, 1.25);                     /* firebox */
  textSign("FIREBOX", "#f0a35e", 2.5, 1.9, 24.8, 0, 3.2);
  crate(-13.5, 25, 1.2); barrel(0, 18.5);
  /* A east wall with ramp gap */
  addBox(5, 18, 0.7, 2.5, 3.4, curMats.wall);
  addBox(5, 25.5, 0.7, 5, 3.4, curMats.wall);

  /* --- palace (east of A) + ramp/main --- */
  building(16.5, 21.5, 9, 13);                /* palace block x 12..21, z 15..28 */
  dome(16.5, 21.5, 3.0, 4.75, 0x9db8c4);
  addBox(9, 17.5, 0.7, 5, 3.4, curMats.wall); /* palace west wall, gap z 20..24 */
  addBox(9, 26, 0.7, 4, 3.4, curMats.wall);
  textSign("PALACE", "#f0a35e", 8.6, 2.9, 22, -Math.PI / 2, 4.2);
  crate(7, 20.5, 1.2); crate(7, 23.5, 1.2);   /* palace pillars crates */
  textSign("RAMP / MAIN", "#f0a35e", 13, 2.9, 7.15, Math.PI, 5.2);
  steps(12.5, 10, 6.5, 6, 4, 1);              /* ramp down toward A */
  crate(15.5, 12.5, 1.3, true); barrel(10, 8.5);
  textSign("TETRIS", "#f0a35e", 6.5, 2.6, 15.5, -Math.PI / 2, 3.4);
  crate(6.8, 16.5, 1.25, true);
  /* --- extra cover / hiding spots (bigger map, more angles) --- */
  crate(14, -3.5, 1.25); crate(-1, -4.8, 1.2); barrel(18, 2);
  addBox(8, -5.2, 3.4, 0.7, 1.1, MAT.sand); crate(24, 6, 1.25, true);
  crate(10, -21, 1.3); crate(0, -20.5, 1.25); barrel(-8, -17.5);
  addBox(18, -16.5, 3.2, 0.7, 1.1, MAT.sand);
  crate(-25, -15, 1.25); crate(-15, -17.5, 1.2); barrel(-21, -22.5);
  crate(-7.8, -10, 1.2); barrel(-3.2, -15.5); crate(1.5, -8, 1.15);
  crate(-24, -5, 1.25); crate(-13, -3, 1.2, true); barrel(-19, -8.5);
  crate(-7, 5, 1.2); barrel(-12, 10.5); crate(-15, 15, 1.25);
  crate(-8.5, 24.5, 1.3); crate(0.5, 21, 1.2); barrel(-13, 21.5);
  crate(11, 12.5, 1.2); barrel(16, 9); addBox(12.5, 14.5, 3.2, 0.7, 1.1, MAT.sand);
}
function buildMap(name) {
  if (mapGroup) {
    scene.remove(mapGroup);
    mapGroup.traverse(function (m) { if (m.geometry) m.geometry.dispose(); });
    mapMats.forEach(function (m) { m.dispose(); });
  }
  colliders = []; shootables = []; mapMats = [];
  mapGroup = new THREE.Group(); scene.add(mapGroup);
  if (name === "mirage") {
    /* Mirage like the callout map: T spawn east, B site north-west
       (apartments/arches), A site south (palace/ramp), CT south-west */
    SITES = [{ name:"A", x:ms(-6), z:ms(21) }, { name:"B", x:ms(-20), z:ms(-18) }];
    BOT_SPAWNS = [[-22,20],[-12,13],[-20,-4],[-18,-15],[-4,8]]
      .map(function (p) { return [ms(p[0]), ms(p[1])]; });
    T_SPAWN = { x:ms(23), z:ms(4), yaw:Math.PI / 2 };
    CT_SPAWN = { x:ms(-15), z:ms(22), yaw:-1.35 };   /* Ticket/CT, facing A + Jungle */
    curMats = {
      ground: new THREE.MeshLambertMaterial({ map:groundTex, color:0xe9d9c4 }),
      wall:   new THREE.MeshLambertMaterial({ map:wallTex, color:0xf4e7d2 }),
      build:  new THREE.MeshLambertMaterial({ map:buildingTex, color:0xefe0ca }),
      roof:   new THREE.MeshLambertMaterial({ color:0xa85f3d })
    };
  } else {
    name = "dust2";
    /* Dust 2: A east (long/short), B west (tunnels), CT north */
    SITES = [{ name:"A", x:ms(20.5), z:ms(-15) }, { name:"B", x:ms(-20.5), z:ms(-15) }];
    BOT_SPAWNS = [[17,-18],[-17,-18],[0,-17],[10,-18],[-10,-16]]
      .map(function (p) { return [ms(p[0]), ms(p[1])]; });
    T_SPAWN = { x:0, z:ms(25), yaw:0 };
    CT_SPAWN = { x:ms(3), z:ms(-16.8), yaw:Math.PI - 0.18 };  /* north, between sites, facing mid doors */
    curMats = {
      ground: new THREE.MeshLambertMaterial({ map:groundTex }),
      wall:   new THREE.MeshLambertMaterial({ map:wallTex }),
      build:  new THREE.MeshLambertMaterial({ map:buildingTex }),
      roof:   new THREE.MeshLambertMaterial({ color:0x8a6f4c })
    };
  }
  mapMats = [curMats.ground, curMats.wall, curMats.build, curMats.roof];
  buildCommon(name);
  if (name === "mirage") buildMirage(); else buildDust2();
  buildGrid();
  if (typeof botMeshes !== "undefined" && botMeshes.length)
    allTargets = shootables.concat(botMeshes);
}
buildMap("dust2");

/* ---------- collision + line of sight ---------- */
function collide(pos, radius) {
  pos.x = clamp(pos.x, -HALF + radius, HALF - radius);
  pos.z = clamp(pos.z, -HALF + radius, HALF - radius);
  for (var i = 0; i < colliders.length; i++) {
    var c = colliders[i];
    var nx = clamp(pos.x, c.x1, c.x2), nz = clamp(pos.z, c.z1, c.z2);
    var dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-8) {
        var d = Math.sqrt(d2);
        pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius;
      } else {
        var left = pos.x - c.x1, right = c.x2 - pos.x, top = pos.z - c.z1, bot = c.z2 - pos.z;
        var m = Math.min(left, right, top, bot);
        if (m === left) pos.x = c.x1 - radius;
        else if (m === right) pos.x = c.x2 + radius;
        else if (m === top) pos.z = c.z1 - radius;
        else pos.z = c.z2 + radius;
      }
    }
  }
}
function segHitsBox(x1, z1, x2, z2, c, pad) {
  var minx = c.x1 - pad, maxx = c.x2 + pad, minz = c.z1 - pad, maxz = c.z2 + pad;
  var dx = x2 - x1, dz = z2 - z1, t0 = 0, t1 = 1, p, q, r;
  var checks = [[-dx, x1 - minx], [dx, maxx - x1], [-dz, z1 - minz], [dz, maxz - z1]];
  for (var i = 0; i < 4; i++) {
    p = checks[i][0]; q = checks[i][1];
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; }
    else {
      r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return true;
}
/* HE blast clears a temporary hole in a smoke: full strength for
   ~1.8s, then the smoke refills over ~0.8s (total ~2.6s). */
function smokeHoleStrength(hole) {
  if (typeof game === "undefined") return 0;
  var age = game.time - hole.born;
  if (age < 0) return 1;
  if (age < 1.8) return 1;
  return clamp(1 - (age - 1.8) / 0.8, 0, 1);
}
function smokeBlocksLOS(sm, x1, z1, x2, z2) {
  var dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz) || 1;
  var t = clamp(((sm.x - x1) * dx + (sm.z - z1) * dz) / (len * len), 0, 1);
  var px = x1 + dx * t - sm.x, pz = z1 + dz * t - sm.z;
  if (px * px + pz * pz >= sm.r * sm.r) return false; /* misses smoke */
  /* the blast cleared a volume: a sightline passing through that
     volume (within the hole radius of its center) is clear, any
     other line through the smoke stays blocked */
  var holes = sm.holes || [];
  for (var hi = 0; hi < holes.length; hi++) {
    var h = holes[hi], str = smokeHoleStrength(h);
    if (str <= 0.25) continue;
    var hr = h.r * (0.35 + 0.65 * str);
    var ht = clamp(((h.x - x1) * dx + (h.z - z1) * dz) / (len * len), 0, 1);
    var hx = x1 + dx * ht - h.x, hz = z1 + dz * ht - h.z;
    if (hx * hx + hz * hz < hr * hr) return false;
  }
  return true;
}
function hasLOS(x1, z1, x2, z2) {
  for (var i = 0; i < colliders.length; i++) {
    if (colliders[i].h > 1.45 && segHitsBox(x1, z1, x2, z2, colliders[i], 0)) return false;
  }
  if (typeof smokes !== "undefined") {
    for (var s = 0; s < smokes.length; s++) {
      if (smokeBlocksLOS(smokes[s], x1, z1, x2, z2)) return false;
    }
  }
  return true;
}
function pathClear(x1, z1, x2, z2) {
  for (var i = 0; i < colliders.length; i++) {
    if (segHitsBox(x1, z1, x2, z2, colliders[i], 0.55)) return false;
  }
  return true;
}
function pointBlocked(x, z, pad) {
  pad = pad == null ? 0.5 : pad;
  if (Math.abs(x) > HALF - 0.5 || Math.abs(z) > HALF - 0.5) return true;
  for (var i = 0; i < colliders.length; i++) {
    var c = colliders[i];
    if (x > c.x1 - pad && x < c.x2 + pad && z > c.z1 - pad && z < c.z2 + pad)
      return true;
  }
  return false;
}

/* ---------- A* on a 2m grid (bots navigate the lanes) ---------- */
var GRID_N = 41;
function cellCenter(i) { return -40 + i * 2; }
function cellIndex(v) { return clamp(Math.round((v + 40) / 2), 0, GRID_N - 1); }
var gridBlocked;
function buildGrid() {
  gridBlocked = [];
  for (var gz = 0; gz < GRID_N; gz++) {
    gridBlocked.push([]);
    for (var gx = 0; gx < GRID_N; gx++) {
      var x = cellCenter(gx), z = cellCenter(gz), blocked = false;
      for (var i = 0; i < colliders.length; i++) {
        var c = colliders[i];
        if (x > c.x1 - 0.55 && x < c.x2 + 0.55 && z > c.z1 - 0.55 && z < c.z2 + 0.55) { blocked = true; break; }
      }
      gridBlocked[gz].push(blocked);
    }
  }
}
function nearestFree(gx, gz) {
  gx = clamp(gx | 0, 0, GRID_N - 1); gz = clamp(gz | 0, 0, GRID_N - 1);
  if (!gridBlocked || !gridBlocked[gz] || !gridBlocked[gz][gx]) return [gx, gz];
  for (var r = 1; r < 8; r++)
    for (var dz = -r; dz <= r; dz++)
      for (var dx = -r; dx <= r; dx++) {
        var x = gx + dx, z = gz + dz;
        if (x >= 0 && z >= 0 && x < GRID_N && z < GRID_N &&
            gridBlocked[z] && !gridBlocked[z][x]) return [x, z];
      }
  return [gx, gz];
}
function findPath(sx, sz, tx, tz) {
  /* a target inside a crate/wall (guard ring, peek offset, site
     offset) used to make bots push against it forever: aim at the
     nearest reachable point instead */
  if (pointBlocked(tx, tz, 0.5)) {
    var nf = nearestFree(cellIndex(tx), cellIndex(tz));
    tx = cellCenter(nf[0]); tz = cellCenter(nf[1]);
  }
  var s = nearestFree(cellIndex(sx), cellIndex(sz));
  var t = nearestFree(cellIndex(tx), cellIndex(tz));
  var key = function (x, z) { return z * GRID_N + x; };
  var open = [{ x:s[0], z:s[1], g:0, f:0, parent:null }];
  var seen = {}; seen[key(s[0], s[1])] = open[0];
  var dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  var goal = null, guard = 0;
  while (open.length && guard++ < 9000) {
    var bi = 0;
    for (var i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    var cur = open.splice(bi, 1)[0];
    if (cur.x === t[0] && cur.z === t[1]) { goal = cur; break; }
    for (var d = 0; d < 8; d++) {
      var nx = cur.x + dirs[d][0], nz = cur.z + dirs[d][1];
      if (nx < 0 || nz < 0 || nx >= GRID_N || nz >= GRID_N ||
          !gridBlocked[nz] || gridBlocked[nz][nx]) continue;
      if (d >= 4 && ((gridBlocked[cur.z] && gridBlocked[cur.z][nx]) ||
                     (gridBlocked[nz] && gridBlocked[nz][cur.x]))) continue;
      var g = cur.g + (d >= 4 ? 1.414 : 1);
      var k = key(nx, nz);
      if (seen[k] && seen[k].g <= g) continue;
      var node = { x:nx, z:nz, g:g, parent:cur,
        f:g + Math.hypot(t[0] - nx, t[1] - nz) };
      seen[k] = node; open.push(node);
    }
  }
  if (!goal) return [{ x:tx, z:tz }];
  var pts = [], n = goal;
  while (n) { pts.push({ x:cellCenter(n.x), z:cellCenter(n.z) }); n = n.parent; }
  pts.reverse();
  pts.push({ x:tx, z:tz });
  /* smooth: skip points we can walk straight to */
  var smooth = [], from = { x:sx, z:sz }, idx = 0;
  while (idx < pts.length) {
    var far = idx;
    for (var j = pts.length - 1; j > idx; j--) {
      if (pathClear(from.x, from.z, pts[j].x, pts[j].z)) { far = j; break; }
    }
    smooth.push(pts[far]); from = pts[far]; idx = far + 1;
  }
  return smooth;
}
/* ---------- bot navigation: anti-stuck ----------
   Bots used to wedge on crates/walls/corners and push forever.
   Now: progress is checked every ~1s; no progress while trying to
   move -> sidestep (side with clearance) + hop + repath; still
   stuck -> detour via an alternate waypoint; still stuck ->
   backtrack / bigger detour. Separation steering + positional
   separation keep bots from blocking each other in doors. */
function navReset(bot) {
  bot.path = []; bot.pathIdx = 0; bot.repath = rand(0.05, 0.5);
  bot.navTx = null; bot.navTz = null; bot.navPathing = false;
  bot.navDirX = 0; bot.navDirZ = 0;
  bot.navCheckX = bot.group ? bot.group.position.x : 0;
  bot.navCheckZ = bot.group ? bot.group.position.z : 0;
  bot.navCheckT = 0; bot.navExpected = 0; bot.stuckCount = 0;
  bot.sideT = 0; bot.sideX = 0; bot.sideZ = 0;
  bot.detour = null; bot.detourT = 0; bot.wpT = 0;
  bot.jumpY = 0; bot.jumpVy = 0; bot.navTrail = [];
}
function navOthers(bot) {
  var out = [];
  if (typeof mates !== "undefined") mates.forEach(function (o) { out.push(o); });
  if (typeof bots !== "undefined") bots.forEach(function (o) { out.push(o); });
  if (typeof remoteBot !== "undefined" && remoteBot.active) out.push(remoteBot);
  return out.filter(function (o) {
    return o !== bot && o.active && o.alive &&
      !(typeof isControlled === "function" && isControlled(o));
  });
}
function navSeparation(bot, dt) {
  var p = bot.group.position;
  navOthers(bot).forEach(function (o) {
    var sx = p.x - o.group.position.x, sz = p.z - o.group.position.z;
    var sd = Math.hypot(sx, sz);
    if (sd < 0.001) { /* exactly stacked: deterministic split */
      var a = (bot.i + 1) * 2.4 + (bot.team === "mate" ? 0.7 : 0);
      sx = Math.sin(a); sz = Math.cos(a); sd = 1;
      p.x += sx * Math.min(0.4, dt * 3); p.z += sz * Math.min(0.4, dt * 3);
    } else if (sd < 1.0) {
      var push = Math.min((1.0 - sd) * 0.6, dt * 3.2);
      p.x += sx / sd * push; p.z += sz / sd * push;
    }
  });
  if (typeof player !== "undefined" && player.alive &&
      !(typeof isControlled === "function" && isControlled(bot))) {
    var px = p.x - player.pos.x, pz = p.z - player.pos.z;
    var pd = Math.hypot(px, pz);
    if (pd > 0.001 && pd < 1.05) {
      var pp = Math.min(1.05 - pd, dt * 3.2);
      p.x += px / pd * pp; p.z += pz / pd * pp;
    }
  }
  collide(p, 0.45);
}
function navRepulsion(bot, moveX, moveZ, strength) {
  var p = bot.group.position, rx = 0, rz = 0;
  navOthers(bot).forEach(function (o) {
    var sx = p.x - o.group.position.x, sz = p.z - o.group.position.z;
    var sd = Math.hypot(sx, sz);
    if (sd > 0.001 && sd < 1.45) {
      var w = (1.45 - sd) * strength;
      rx += sx / sd * w; rz += sz / sd * w;
      /* right-hand bias so two bots in a door pass, not deadlock */
      rx += (-sz / sd) * w * 0.35 * ((bot.i % 2) ? 1 : -1);
      rz += (sx / sd) * w * 0.35 * ((bot.i % 2) ? 1 : -1);
    }
  });
  return [moveX + rx, moveZ + rz];
}
function navDetourPoint(bot, tx, tz, big) {
  var p = bot.group.position;
  var dx = tx - p.x, dz = tz - p.z, dl = Math.hypot(dx, dz) || 1;
  dx /= dl; dz /= dl;
  var base = Math.atan2(dx, dz), best = null, bestScore = -1e9;
  var angles = [1.05, -1.05, 1.65, -1.65, 2.35, -2.35, Math.PI];
  var radii = big ? [5.2, 4.2] : [3.6, 2.8];
  /* backtrack candidate: somewhere we already managed to stand */
  var trail = bot.navTrail || [];
  for (var ti = trail.length - 1; ti >= 0; ti--) {
    var tp = trail[ti];
    if (Math.hypot(tp.x - p.x, tp.z - p.z) > 2.2 && !pointBlocked(tp.x, tp.z, 0.5))
      return { x:tp.x, z:tp.z };
  }
  angles.forEach(function (off) {
    radii.forEach(function (r) {
      var x = p.x + Math.sin(base + off) * r;
      var z = p.z + Math.cos(base + off) * r;
      if (pointBlocked(x, z, 0.55)) return;
      if (!pathClear(p.x, p.z, x, z)) return;
      var score = -Math.hypot(tx - x, tz - z) - Math.abs(off) * 1.5;
      if (score > bestScore) { bestScore = score; best = { x:x, z:z }; }
    });
  });
  return best;
}
function navRecover(bot) {
  var p = bot.group.position;
  bot.stuckCount = (bot.stuckCount || 0) + 1;
  bot.jumpVy = 3.6;                       /* hop, like a player would */
  var dx = bot.navDirX, dz = bot.navDirZ;
  var dl = Math.hypot(dx, dz);
  if (dl < 0.01 && bot.navTx != null) {
    dx = bot.navTx - p.x; dz = bot.navTz - p.z; dl = Math.hypot(dx, dz);
  }
  if (dl < 0.01) { dx = Math.sin(bot.yaw || 0); dz = Math.cos(bot.yaw || 0); dl = 1; }
  dx /= dl; dz /= dl;
  /* sidestep toward the side with actual clearance */
  var sides = [1, -1];
  if ((bot.stuckCount + bot.i) % 2) sides.reverse();
  var chosen = sides[0];
  for (var i = 0; i < 2; i++) {
    var sx = -dz * sides[i], sz = dx * sides[i];
    if (!pointBlocked(p.x + sx * 1.35, p.z + sz * 1.35, 0.45) &&
        pathClear(p.x, p.z, p.x + sx * 1.35, p.z + sz * 1.35)) {
      chosen = sides[i]; break;
    }
  }
  bot.sideX = -dz * chosen; bot.sideZ = dx * chosen;
  bot.sideT = 0.5;
  bot.path = []; bot.pathIdx = 0; bot.repath = 0; bot.wpT = 0;
  if (bot.stuckCount >= 2 && bot.navPathing && bot.navTx != null) {
    var det = navDetourPoint(bot, bot.navTx, bot.navTz, bot.stuckCount >= 3);
    if (det) { bot.detour = det; bot.detourT = 3.5; }
    if (bot.stuckCount >= 4) bot.stuckCount = 2; /* keep trying, escalated */
  }
}
function navFinish(bot, intendedSpeed, dt) {
  /* jump physics (recovery hop) */
  if (bot.jumpVy || bot.jumpY) {
    bot.jumpY = (bot.jumpY || 0) + (bot.jumpVy || 0) * dt;
    bot.jumpVy = (bot.jumpVy || 0) - 12 * dt;
    if (bot.jumpY <= 0) { bot.jumpY = 0; bot.jumpVy = 0; }
  }
  var p = bot.group.position;
  if (!(intendedSpeed > 0.5)) {
    bot.navCheckX = p.x; bot.navCheckZ = p.z;
    bot.navCheckT = 0; bot.navExpected = 0;
    return;
  }
  bot.navExpected += intendedSpeed * dt;
  bot.navCheckT += dt;
  if (bot.navCheckT < 1.0) return;
  var disp = Math.hypot(p.x - bot.navCheckX, p.z - bot.navCheckZ);
  var expected = bot.navExpected;
  bot.navCheckX = p.x; bot.navCheckZ = p.z;
  bot.navCheckT = 0; bot.navExpected = 0;
  if (expected > 1.2 && disp < Math.max(0.3, expected * 0.35)) {
    navRecover(bot);
  } else {
    bot.stuckCount = 0;
    if (disp > 0.6) {
      bot.navTrail = bot.navTrail || [];
      bot.navTrail.push({ x:p.x, z:p.z });
      if (bot.navTrail.length > 8) bot.navTrail.shift();
    }
  }
}
function navIntegrate(bot, moveX, moveZ, speed, dt) {
  var p = bot.group.position;
  var ox = p.x, oz = p.z;
  var mLen = Math.hypot(moveX, moveZ);
  if (mLen > 0.01 && speed > 0) {
    bot.navDirX = moveX / mLen; bot.navDirZ = moveZ / mLen;
    p.x += moveX / mLen * speed * dt;
    p.z += moveZ / mLen * speed * dt;
    collide(p, 0.45);
    bot.walkPhase += dt * speed * 2.3;
  }
  navSeparation(bot, dt);
  navFinish(bot, mLen > 0.01 ? speed : 0, dt);
  return Math.hypot(p.x - ox, p.z - oz);
}
function navIdle(bot, dt) {
  if (bot.sideT > 0) bot.sideT -= dt;
  navFinish(bot, 0, dt);
  return 0;
}
/* direct movement (combat strafe): sidestep recovery + separation */
function navDirectMove(bot, moveX, moveZ, speed, dt, tx, tz) {
  bot.navPathing = false;
  if (tx != null) { bot.navTx = tx; bot.navTz = tz; }
  if (bot.sideT > 0) {
    bot.sideT -= dt;
    moveX = bot.sideX; moveZ = bot.sideZ;
    speed = Math.max(speed, 3.4);
  } else {
    var rep = navRepulsion(bot, moveX, moveZ, 0.55);
    moveX = rep[0]; moveZ = rep[1];
  }
  var moved = navIntegrate(bot, moveX, moveZ, speed, dt);
  return { moved:moved, moveX:moveX, moveZ:moveZ, speed:speed };
}
/* pathing movement to a target: A* + waypoint timeout + detours */
function navMove(bot, tx, tz, arrive, speed, dt) {
  var p = bot.group.position;
  bot.navPathing = true;
  if (bot.navTx == null || Math.hypot(tx - bot.navTx, tz - bot.navTz) > 2.0) {
    bot.path = []; bot.pathIdx = 0; bot.repath = 0; bot.wpT = 0;
    bot.detour = null; bot.detourT = 0;
  }
  bot.navTx = tx; bot.navTz = tz;
  var dist = Math.hypot(tx - p.x, tz - p.z);
  if (dist <= arrive && !bot.detour) {
    navIdle(bot, dt);
    return { moved:0, moveX:0, moveZ:0, speed:0, arrived:true, dist:dist,
             faceYaw:bot.yaw };
  }
  var gx = tx, gz = tz, gArrive = arrive;
  if (bot.detour) {
    bot.detourT -= dt;
    if (bot.detourT <= 0 ||
        Math.hypot(bot.detour.x - p.x, bot.detour.z - p.z) < 0.85) {
      bot.detour = null; bot.detourT = 0;
      bot.path = []; bot.pathIdx = 0; bot.repath = 0;
    } else { gx = bot.detour.x; gz = bot.detour.z; gArrive = 0.85; }
  }
  if (bot.sideT > 0) {
    bot.sideT -= dt;
    var sm = navIntegrate(bot, bot.sideX, bot.sideZ,
      Math.max(speed, 3.4), dt);
    return { moved:sm, moveX:bot.sideX, moveZ:bot.sideZ, speed:speed,
             arrived:false, dist:dist,
             faceYaw:Math.atan2(bot.sideX, bot.sideZ) };
  }
  bot.repath -= dt;
  if (bot.repath <= 0 || bot.pathIdx >= bot.path.length) {
    bot.path = findPath(p.x, p.z, gx, gz);
    bot.pathIdx = 0; bot.wpT = 0;
    bot.repath = rand(0.85, 1.25);
  }
  var wp = bot.path[bot.pathIdx];
  var moveX = 0, moveZ = 0;
  if (wp) {
    var wx = wp.x - p.x, wz = wp.z - p.z, wd = Math.hypot(wx, wz);
    bot.wpT += dt;
    if (wd < 0.75) {
      bot.pathIdx++; bot.wpT = 0;
      wp = bot.path[bot.pathIdx];
      if (wp) { wx = wp.x - p.x; wz = wp.z - p.z; wd = Math.hypot(wx, wz); }
    } else if (bot.wpT > 4 && bot.pathIdx < bot.path.length - 1) {
      /* waypoint unreachable for 4s: skip it, don't push forever */
      bot.pathIdx++; bot.wpT = 0; bot.repath = Math.min(bot.repath, 0.15);
      wp = bot.path[bot.pathIdx];
      if (wp) { wx = wp.x - p.x; wz = wp.z - p.z; wd = Math.hypot(wx, wz); }
    }
    if (wp && wd > 0.01) { moveX = wx / wd; moveZ = wz / wd; }
  }
  if (moveX === 0 && moveZ === 0) {
    var txd = gx - p.x, tzd = gz - p.z, td = Math.hypot(txd, tzd) || 1;
    moveX = txd / td; moveZ = tzd / td;
  }
  var rep = navRepulsion(bot, moveX, moveZ, 0.85);
  moveX = rep[0]; moveZ = rep[1];
  var moved = navIntegrate(bot, moveX, moveZ, speed, dt);
  return { moved:moved, moveX:moveX, moveZ:moveZ, speed:speed,
           arrived:false, dist:dist, faceYaw:Math.atan2(moveX, moveZ) };
}

/* ---------- audio (synthesised, no downloads) ---------- */
var audio = { ctx:null, master:null, noise:null, muted:false };
function initAudio() {
  if (audio.ctx) { if (audio.ctx.state === "suspended") audio.ctx.resume(); return; }
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.55;
    audio.master.connect(audio.ctx.destination);
    var len = audio.ctx.sampleRate * 0.5;
    audio.noise = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    var d = audio.noise.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { /* silent is fine */ }
}
function noiseBurst(dur, freq, gain, type) {
  if (!audio.ctx || audio.muted) return;
  var t = audio.ctx.currentTime;
  var src = audio.ctx.createBufferSource(); src.buffer = audio.noise;
  var f = audio.ctx.createBiquadFilter(); f.type = type || "lowpass";
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + dur);
  var g = audio.ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(audio.master);
  src.start(t); src.stop(t + dur + 0.02);
}
function tone(freq, dur, gain, type, delay, slideTo) {
  if (!audio.ctx || audio.muted) return;
  var t = audio.ctx.currentTime + (delay || 0);
  var o = audio.ctx.createOscillator(); o.type = type || "sine";
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  var g = audio.ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(audio.master);
  o.start(t); o.stop(t + dur + 0.02);
}
var sfx = {
  shot: function (cls, id) {
    if (id === "mp5sd") { noiseBurst(0.07, 1500, 0.22); tone(220, 0.05, 0.1, "triangle", 0, 90); return; }
    if (cls === "sniper") { noiseBurst(0.32, 1600, 0.75); tone(90, 0.28, 0.5, "triangle", 0, 40); return; }
    if (cls === "shotgun") { noiseBurst(0.22, 1100, 0.7); tone(110, 0.16, 0.4, "triangle", 0, 45); return; }
    if (cls === "pistol") { noiseBurst(0.1, 3800, 0.42); tone(190, 0.07, 0.2, "triangle", 0, 70); return; }
    if (cls === "mg") { noiseBurst(0.14, 2400, 0.55); tone(120, 0.1, 0.32, "triangle", 0, 50); return; }
    noiseBurst(0.13, 3200, 0.5); tone(150, 0.09, 0.28, "triangle", 0, 55);
  },
  botShot: function (dist) {
    var v = clamp(0.34 - dist * 0.007, 0.03, 0.3);
    noiseBurst(0.11, 1900, v);
  },
  dry: function () { tone(900, 0.04, 0.12, "square"); },
  reload: function () {
    tone(500, 0.05, 0.14, "square", 0.05); noiseBurst(0.06, 1400, 0.12, "bandpass");
    tone(700, 0.05, 0.14, "square", 0.75); tone(1100, 0.06, 0.16, "square", 1.25);
  },
  hit: function () { tone(1500, 0.05, 0.16, "sine"); },
  headshot: function () { tone(2100, 0.09, 0.2, "sine"); tone(2800, 0.12, 0.14, "sine", 0.05); },
  kill: function () { tone(660, 0.1, 0.18, "triangle"); tone(990, 0.16, 0.18, "triangle", 0.09); },
  hurt: function () { tone(110, 0.16, 0.3, "sawtooth", 0, 60); noiseBurst(0.1, 500, 0.2); },
  jump: function () { noiseBurst(0.08, 700, 0.05, "bandpass"); },
  win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.22, 0.2, "triangle", i * 0.13); }); },
  lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.3, 0.2, "triangle", i * 0.18); }); },
  click: function () { tone(800, 0.05, 0.12, "square"); }
};

/* ---------- effects: tracers, sparks, flashes ---------- */
var tracers = [];
for (var ti = 0; ti < 24; ti++) {
  var tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  var line = new THREE.Line(tg, new THREE.LineBasicMaterial({
    color:0xffd98a, transparent:true, opacity:0, blending:THREE.AdditiveBlending, depthWrite:false }));
  line.frustumCulled = false; scene.add(line);
  tracers.push({ line:line, life:0 });
}
var tracerIdx = 0;
function tracer(from, to, color) {
  var tr = tracers[tracerIdx++ % tracers.length];
  var p = tr.line.geometry.attributes.position.array;
  p[0] = from.x; p[1] = from.y; p[2] = from.z;
  p[3] = to.x; p[4] = to.y; p[5] = to.z;
  tr.line.geometry.attributes.position.needsUpdate = true;
  tr.line.material.color.setHex(color || 0xffd98a);
  tr.line.material.opacity = 0.9; tr.life = 0.07;
}
var SPARKS = 320, sparkPos = new Float32Array(SPARKS * 3), sparkVel = [], sparkLife = new Float32Array(SPARKS);
for (var si = 0; si < SPARKS; si++) { sparkVel.push(new THREE.Vector3()); sparkPos[si * 3 + 1] = -50; }
var sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
var sparkTex = canvasTex(32, 32, function (g) {
  var gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,205,120,.9)");
  gr.addColorStop(1, "rgba(255,160,60,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
});
var sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
  size:0.14, map:sparkTex, transparent:true, depthWrite:false,
  blending:THREE.AdditiveBlending, color:0xffcf8a }));
sparks.frustumCulled = false; scene.add(sparks);
var sparkIdx = 0;
function burst(point, n, speed, up) {
  for (var i = 0; i < n; i++) {
    var k = sparkIdx++ % SPARKS;
    sparkPos[k * 3] = point.x; sparkPos[k * 3 + 1] = point.y; sparkPos[k * 3 + 2] = point.z;
    sparkVel[k].set(rand(-1, 1), rand(-0.4, 1) * (up || 1), rand(-1, 1)).normalize()
      .multiplyScalar(rand(0.4, 1) * speed);
    sparkLife[k] = rand(0.18, 0.45);
  }
}
function updateEffects(dt) {
  tracers.forEach(function (tr) {
    if (tr.life > 0) { tr.life -= dt; tr.line.material.opacity = Math.max(0, tr.life / 0.07) * 0.9; }
  });
  var any = false;
  for (var i = 0; i < SPARKS; i++) {
    if (sparkLife[i] <= 0) continue;
    any = true; sparkLife[i] -= dt;
    sparkVel[i].y -= 7 * dt;
    sparkPos[i * 3] += sparkVel[i].x * dt;
    sparkPos[i * 3 + 1] += sparkVel[i].y * dt;
    sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
    if (sparkLife[i] <= 0) sparkPos[i * 3 + 1] = -50;
  }
  if (any) sparkGeo.attributes.position.needsUpdate = true;
}

/* ---------- player weapon view-model ---------- */
var gun = new THREE.Group();
var gunParts = {}, gunMats = {};
(function buildGun() {
  function gm(c) { return new THREE.MeshLambertMaterial({ color:c }); }
  gunMats = { receiver:gm(0x23272c), handguard:gm(0x8a5a33), stock:gm(0x8a5a33),
              mag:gm(0x2b3036), barrel:gm(0x1b1f24), grip:gm(0x3a3f45),
              accent:gm(0xc75b28), scope:gm(0x14181d), glove:gm(0x2e4a63) };
  var steel = gunMats.receiver, wood = gunMats.handguard, grip = gunMats.grip;
  function part(name, geo, material, x, y, z, rx, rz) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx; if (rz) m.rotation.z = rz;
    gun.add(m); gunParts[name] = m; return m;
  }
  part("receiver", new THREE.BoxGeometry(0.055, 0.085, 0.42), steel, 0, 0, -0.1);
  part("handguard", new THREE.BoxGeometry(0.045, 0.06, 0.3), gunMats.handguard, 0, -0.005, -0.42);
  part("barrel", new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8), gunMats.barrel, 0, 0.022, -0.68, Math.PI / 2);
  part("muzzle", new THREE.CylinderGeometry(0.026, 0.026, 0.07, 8), gunMats.barrel, 0, 0.022, -0.86, Math.PI / 2);
  part("magazine", new THREE.BoxGeometry(0.04, 0.16, 0.07), gunMats.mag, 0, -0.12, -0.16, 0.35);
  part("grip", new THREE.BoxGeometry(0.045, 0.11, 0.05), grip, 0, -0.1, 0.06, 0.4);
  part("stock", new THREE.BoxGeometry(0.05, 0.075, 0.24), gunMats.stock, 0, -0.03, 0.22, -0.12);
  part("frontSight", new THREE.BoxGeometry(0.012, 0.055, 0.012), steel, 0, 0.075, -0.8);
  part("rearSight", new THREE.BoxGeometry(0.04, 0.035, 0.05), steel, 0, 0.06, -0.02);
  part("scopeTube", new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), gunMats.scope, 0, 0.085, -0.14, Math.PI / 2);
  gunParts.scopeTube.visible = false;
  part("glove", new THREE.BoxGeometry(0.075, 0.06, 0.11), gunMats.glove, 0, -0.055, -0.42);
  /* detail parts shown per weapon */
  part("rail", new THREE.BoxGeometry(0.03, 0.018, 0.34), gunMats.accent, 0, 0.052, -0.16);
  part("eject", new THREE.BoxGeometry(0.058, 0.03, 0.09), gunMats.accent, 0, 0.018, -0.08);
  part("suppressor", new THREE.CylinderGeometry(0.032, 0.032, 0.24, 10), gunMats.barrel, 0, 0.022, -0.92, Math.PI / 2);
  part("drum", new THREE.CylinderGeometry(0.085, 0.085, 0.05, 14), gunMats.mag, 0, -0.13, -0.18, 0, Math.PI / 2);
  part("foregrip", new THREE.BoxGeometry(0.035, 0.1, 0.045), gunMats.grip, 0, -0.09, -0.44, 0.25);
  part("scopeBell", new THREE.CylinderGeometry(0.042, 0.034, 0.07, 10), gunMats.scope, 0, 0.085, -0.27, Math.PI / 2);
  part("zeusProngL", new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), gunMats.barrel, -0.02, 0.03, -0.5, Math.PI / 2);
  part("zeusProngR", new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), gunMats.barrel, 0.02, 0.03, -0.5, Math.PI / 2);
  part("zeusLed", new THREE.SphereGeometry(0.014, 8, 8),
    new THREE.MeshBasicMaterial({ color:0x57ff8a }), 0, 0.055, -0.3);
  ["suppressor","drum","foregrip","scopeBell","zeusProngL","zeusProngR","zeusLed"]
    .forEach(function (n) { gunParts[n].visible = false; });
  gun.position.set(0.27, -0.25, -0.5);
  gun.rotation.y = 0.045;
  camera.add(gun);
})();
/* Butterfly Knife Emerald view-model: emerald blade, twin handles */
var knifeMesh = new THREE.Group();
var knifeHandleL = null, knifeHandleR = null, knifeFlipT = 0, knifeFlipDur = 0.6, knifeSwingT = 0;
(function buildKnife() {
  var emerald = new THREE.MeshLambertMaterial({ color:0x12b76a, emissive:0x065f36 });
  var emeraldDark = new THREE.MeshLambertMaterial({ color:0x0b7a4b, emissive:0x043d24 });
  var steel = mat(0xd7dee6), dark = mat(0x14201a);
  var blade = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.042, 0.27), emerald);
  blade.position.set(0, 0.018, -0.19); blade.rotation.x = 0.06; knifeMesh.add(blade);
  var edge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.26), steel);
  edge.position.set(0, -0.004, -0.19); knifeMesh.add(edge);
  var tip = new THREE.Mesh(new THREE.ConeGeometry(0.023, 0.1, 4), emerald);
  tip.position.set(0, 0.028, -0.375); tip.rotation.x = -Math.PI / 2; tip.scale.x = 0.22;
  knifeMesh.add(tip);
  var spine = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.014, 0.24), emeraldDark);
  spine.position.set(0, 0.042, -0.18); knifeMesh.add(spine);
  /* twin butterfly handles, hinged at the pivot, held open */
  function handle(side) {
    var pivot = new THREE.Group(); pivot.position.set(0.012 * side, 0, -0.045);
    var h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.034, 0.17), dark);
    h.position.set(0.008 * side, -0.006, 0.075); pivot.add(h);
    var inlay = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.13), emerald);
    inlay.position.set(0.008 * side, 0.004, 0.075); pivot.add(inlay);
    var pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 10), steel);
    pin.rotation.z = Math.PI / 2; pivot.add(pin);
    pivot.rotation.y = 0.16 * side;
    knifeMesh.add(pivot);
    return pivot;
  }
  knifeHandleL = handle(-1); knifeHandleR = handle(1);
  var latch = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.05), steel);
  latch.position.set(0, -0.01, 0.17); knifeMesh.add(latch);
  var glove = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.1), mat(0x2e4a63));
  glove.position.set(0, -0.05, 0.13); glove.scale.set(0.8, 0.8, 0.8); knifeMesh.add(glove);
  knifeMesh.position.set(0.24, -0.23, -0.48);
  knifeMesh.scale.set(0.82, 0.82, 0.82);
  knifeMesh.rotation.y = 0.18;
  knifeMesh.visible = false;
  camera.add(knifeMesh);
})();
/* grenade in hand (slot 4) */
var grenadeMesh = new THREE.Group();
var grenadeBodyMat = new THREE.MeshLambertMaterial({ color:0x3f4a3a });
(function buildGrenadeHand() {
  var body = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), grenadeBodyMat);
  body.scale.y = 1.25; grenadeMesh.add(body);
  var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.045, 8), mat(0x8f979e));
  cap.position.y = 0.085; grenadeMesh.add(cap);
  var pin = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 12), mat(0xd8c26a));
  pin.position.set(0.045, 0.1, 0); grenadeMesh.add(pin);
  var glove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.1), mat(0x2e4a63));
  glove.position.set(0, -0.075, 0.02); grenadeMesh.add(glove);
  grenadeMesh.position.set(0.24, -0.22, -0.45);
  grenadeMesh.visible = false;
  camera.add(grenadeMesh);
})();
/* C4 in hand (slot 5) */
var bombHandMesh = new THREE.Group();
(function buildBombHand() {
  var body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.15), mat(0x2e3438));
  bombHandMesh.add(body);
  for (var i = 0; i < 3; i++) {
    var stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 8), mat(0xb03a2a));
    stick.rotation.z = Math.PI / 2;
    stick.position.set(0, 0.055, -0.05 + i * 0.05);
    bombHandMesh.add(stick);
  }
  var screen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.06),
    new THREE.MeshBasicMaterial({ color:0x57d977 }));
  screen.position.set(0.04, 0.045, 0); bombHandMesh.add(screen);
  var led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8),
    new THREE.MeshBasicMaterial({ color:0xff2a1a }));
  led.position.set(-0.07, 0.05, 0.05); bombHandMesh.add(led);
  var glove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.11), mat(0x2e4a63));
  glove.position.set(0, -0.06, 0.02); bombHandMesh.add(glove);
  bombHandMesh.position.set(0.23, -0.24, -0.48);
  bombHandMesh.rotation.set(0.35, 0.25, 0);
  bombHandMesh.visible = false;
  camera.add(bombHandMesh);
})();
var muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34),
  new THREE.MeshBasicMaterial({ map:sparkTex, transparent:true, opacity:0,
    blending:THREE.AdditiveBlending, depthWrite:false, color:0xffc46b }));
muzzleFlash.position.set(0, 0.022, -0.93);
gun.add(muzzleFlash);
var muzzleLight = new THREE.PointLight(0xffb45e, 0, 9);
muzzleLight.position.set(0.2, -0.1, -1);
camera.add(muzzleLight);

/* ---------- bots ---------- */
var bots = [], mates = [];
function makeBot(i, team) {
  var g = new THREE.Group();
  /* your team (T) wears warm tan/olive + RED scarf;
     enemies are Counter-Terrorists: blue-grey uniform + BLUE scarf */
  var uniform = new THREE.MeshLambertMaterial({ color:0x6b5a3e });
  var scarfMat = new THREE.MeshLambertMaterial({ color:0xe0231c, emissive:0x5c0a08 });
  var scarfDark = new THREE.MeshLambertMaterial({ color:0x8f130e });
  var vest = mat(0x33302a), skin = mat(0xc99872), dark = mat(0x22262b);
  function part(parent, geo, material, x, y, z, partName) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.userData.part = partName || "torso";
    parent.add(m); return m;
  }
  /* legs pivot at hip */
  function leg(side) {
    var pivot = new THREE.Group(); pivot.position.set(0.14 * side, 0.92, 0); g.add(pivot);
    part(pivot, new THREE.BoxGeometry(0.19, 0.86, 0.23), uniform, 0, -0.43, 0, "limb");
    part(pivot, new THREE.BoxGeometry(0.2, 0.11, 0.32), dark, 0, -0.87, 0.05, "limb");
    return pivot;
  }
  var legL = leg(-1), legR = leg(1);
  /* torso + vest + backpack */
  part(g, new THREE.BoxGeometry(0.52, 0.68, 0.3), uniform, 0, 1.24, 0, "torso");
  part(g, new THREE.BoxGeometry(0.56, 0.5, 0.38), vest, 0, 1.22, 0.01, "torso");
  part(g, new THREE.BoxGeometry(0.44, 0.52, 0.2), mat(0x4c4636), 0, 1.28, -0.28, "torso");
  /* THE SCARF: thick wrap around the neck + knot + tails front and
     back, bright enough to read team at distance. Red = your team,
     blue = CT. All parts count as torso hits. */
  var wrap = part(g, new THREE.TorusGeometry(0.235, 0.09, 10, 22), scarfMat, 0, 1.6, 0, "torso");
  wrap.rotation.x = Math.PI / 2; wrap.scale.set(1, 0.84, 1);
  var wrap2 = part(g, new THREE.TorusGeometry(0.225, 0.062, 10, 22), scarfDark, 0, 1.545, 0, "torso");
  wrap2.rotation.x = Math.PI / 2; wrap2.scale.set(1, 0.84, 1);
  part(g, new THREE.BoxGeometry(0.17, 0.15, 0.12), scarfMat, 0.11, 1.55, 0.2, "torso"); // knot
  var tailF = part(g, new THREE.BoxGeometry(0.19, 0.52, 0.055), scarfMat, 0.11, 1.26, 0.235, "torso");
  tailF.rotation.x = 0.07; tailF.rotation.z = -0.05;
  part(g, new THREE.BoxGeometry(0.19, 0.07, 0.06), scarfDark, 0.125, 1.03, 0.25, "torso"); // tail stripe
  var tailB = part(g, new THREE.BoxGeometry(0.19, 0.46, 0.055), scarfMat, -0.11, 1.3, -0.41, "torso");
  tailB.rotation.x = -0.06; tailB.rotation.z = 0.05;
  part(g, new THREE.BoxGeometry(0.19, 0.07, 0.06), scarfDark, -0.125, 1.1, -0.42, "torso");
  /* head + helmet + goggles */
  part(g, new THREE.BoxGeometry(0.3, 0.34, 0.3), skin, 0, 1.76, 0, "head");
  var helmetMat = new THREE.MeshLambertMaterial({ color:0x5a4632 });
  part(g, new THREE.BoxGeometry(0.38, 0.17, 0.38), helmetMat, 0, 1.95, 0, "head");
  part(g, new THREE.BoxGeometry(0.4, 0.05, 0.4), helmetMat, 0, 1.87, 0, "head");
  part(g, new THREE.BoxGeometry(0.31, 0.09, 0.05), dark, 0, 1.78, 0.16, "head");
  /* arms holding rifle forward (+z is bot facing) */
  var armL = new THREE.Group(); armL.position.set(-0.33, 1.48, 0); g.add(armL);
  part(armL, new THREE.BoxGeometry(0.15, 0.15, 0.55), uniform, 0.08, -0.08, 0.3, "limb");
  var armR = new THREE.Group(); armR.position.set(0.33, 1.48, 0); g.add(armR);
  part(armR, new THREE.BoxGeometry(0.15, 0.42, 0.15), uniform, 0, -0.18, 0.02, "limb");
  part(armR, new THREE.BoxGeometry(0.14, 0.14, 0.4), uniform, -0.06, -0.32, 0.18, "limb");
  /* rifle */
  var rifle = new THREE.Group(); rifle.position.set(0.14, 1.4, 0.18); g.add(rifle);
  part(rifle, new THREE.BoxGeometry(0.06, 0.09, 0.52), dark, 0, 0, 0.16, "limb");
  part(rifle, new THREE.CylinderGeometry(0.018, 0.018, 0.36, 7), dark, 0, 0.02, 0.58, "limb")
    .rotation.x = Math.PI / 2;
  part(rifle, new THREE.BoxGeometry(0.045, 0.17, 0.07), dark, 0, -0.13, 0.22, "limb");
  var flash = new THREE.Sprite(new THREE.SpriteMaterial({ map:sparkTex, color:0xffc46b,
    transparent:true, opacity:0, blending:THREE.AdditiveBlending, depthWrite:false }));
  flash.scale.set(0.55, 0.55, 1); flash.position.set(0, 0.02, 0.82); rifle.add(flash);
  /* blob shadow */
  var blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), MAT.blob);
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.renderOrder = 1; g.add(blob);
  /* health bar sprite */
  var barCanvas = document.createElement("canvas"); barCanvas.width = 72; barCanvas.height = 10;
  var barTex = new THREE.CanvasTexture(barCanvas);
  var bar = new THREE.Sprite(new THREE.SpriteMaterial({ map:barTex, transparent:true, depthWrite:false }));
  bar.scale.set(0.95, 0.13, 1); bar.position.y = 2.28; g.add(bar);
  /* white flash mark while blinded by a flashbang */
  var blindMark = new THREE.Sprite(new THREE.SpriteMaterial({ map:sparkTex, color:0xffffff,
    transparent:true, opacity:0.95, depthWrite:false }));
  blindMark.scale.set(0.85, 0.85, 1); blindMark.position.y = 2.42;
  blindMark.visible = false; g.add(blindMark);

  scene.add(g);
  var bot = {
    i:i, team:team || "enemy",
    name:(team === "mate" ? MATE_NAMES[i % 4] : BOT_NAMES[i % 5]),
    kills:0, deaths:0, assists:0, money:800, lane:0, plantT:0,
    mvps:0, rKills:0, rDmg:0, rAssists:0, rPlant:0, rDefuse:0, rClutch:0,
    armor:0, inv:null, mags:null, diedLast:false,
    dmgBy:{}, flashBy:null, flashAt:-99,
    group:g, legL:legL, legR:legR, armL:armL, armR:armR,
    flash:flash, barCanvas:barCanvas, barTex:barTex, bar:bar, blindMark:blindMark,
    mats:{ uniform:uniform, scarf:scarfMat, scarfDark:scarfDark, helmet:helmetMat },
    hasBomb:false, defusing:false,
    hp:100, maxHp:100, alive:true, active:true, yaw:Math.PI, walkPhase:rand(0, 6),
    path:[], pathIdx:0, repath:rand(0, 0.6), react:0, seeing:false,
    burstLeft:0, nextShot:0, strafeDir:1, strafeT:0, deathT:0, stuckT:0, blindT:0, lastPos:new THREE.Vector3(),
    order:null, route:null, routeIdx:0, speedMul:1, holdX:0, holdZ:0, faceX:0, faceZ:0,
    role:"hold", laneDef:null, rotateLaneDef:null, aiT:0, pushDelay:8, rotateAt:28,
    peekT:3, peekOff:0, peekPhase:"hide", peekPhaseT:3, holdIsLane:false,
    lastSeenX:0, lastSeenZ:0, lastSeenT:-99
  };
  g.traverse(function (m) { if (m.isMesh && m.userData.part) m.userData.bot = bot; });
  (team === "mate" ? mates : bots).push(bot);
  return bot;
}
for (var bi = 0; bi < 5; bi++) makeBot(bi, "enemy");
for (var mi = 0; mi < 4; mi++) makeBot(mi, "mate");
var remoteBot = makeBot(5, "enemy"); bots.pop();
remoteBot.isRemote = true; remoteBot.active = false; remoteBot.alive = false;
remoteBot.group.visible = false; remoteBot.name = "Prieten";
/* Scarf = side: T wears the RED scarf, CT the BLUE scarf.
   Your team wears your side's colour, enemies the opposite. */
function paintBot(bot, ct) {
  var tUniform = [0x6b5a3e, 0x5d6146, 0x71563a, 0x7a5c40, 0x66553c];
  var ctUniform = [0x3d5266, 0x46586a, 0x3a4a5e, 0x506274, 0x42566e];
  bot.mats.uniform.color.setHex(ct ? ctUniform[bot.i % 5] : tUniform[bot.i % 5]);
  bot.mats.scarf.color.setHex(ct ? 0x1e6fd9 : 0xe0231c);
  bot.mats.scarf.emissive.setHex(ct ? 0x0a2c5c : 0x5c0a08);
  bot.mats.scarfDark.color.setHex(ct ? 0x12457f : 0x8f130e);
  bot.mats.helmet.color.setHex(ct ? 0x2c4a6b : 0x5a4632);
}
function applySideColors() {
  mates.forEach(function (m) { paintBot(m, isCT()); });
  bots.forEach(function (b) { paintBot(b, !isCT()); });
  if (typeof remoteBot !== "undefined") paintBot(remoteBot, !isCT());
}
applySideColors();

function drawBar(bot) {
  var g = bot.barCanvas.getContext("2d");
  g.clearRect(0, 0, 72, 10);
  g.fillStyle = "rgba(0,0,0,.65)"; g.fillRect(0, 0, 72, 10);
  var f = clamp(bot.hp / bot.maxHp, 0, 1);
  g.fillStyle = f > 0.5 ? "#57d977" : (f > 0.25 ? "#ffd34d" : "#e8452c");
  g.fillRect(1, 1, 70 * f, 8);
  bot.barTex.needsUpdate = true;
  bot.bar.visible = bot.alive && bot.hp < bot.maxHp;
}

/* ---------- game state ---------- */
var game = {
  mode:"menu",            // menu | playing | paused | ended
  phase:"freeze",         // freeze | live | roundEnd
  diff:"medium", cfg:DIFFS.medium, map:"dust2", buyTimeLeft:20,
  matchType:"5v5", username:"Player", side:"T",
  round:1, scoreYou:0, scoreBots:0, timer:ROUND_TIME, phaseT:0, lossStreak:0,
  kills:0, deaths:0, assists:0, headshots:0, shots:0, hits:0, time:0,
  mvps:0, rKills:0, rDmg:0, rAssists:0, rPlant:0, rDefuse:0, rClutch:0
};
/* After the round is decided there are still 3 seconds of play
   (move / shoot / kill, CS2-style) before the reset; the result
   and score are already locked in endRound(). */
var ROUND_END_TIME = 3;
function combatPhase() { return game.phase === "live" || game.phase === "roundEnd"; }
var player = {
  pos:new THREE.Vector3(0, 0, 24), vel:new THREE.Vector3(),
  yaw:0, pitch:0, eye:1.65, vy:0, grounded:true,
  hp:100, armor:100, alive:true, crouch:false, bobPhase:0, shake:0
};
var weapon = { ammo:20, mag:20, reloading:0, nextShot:0, recoil:0, firing:false, spray:0 };
/* ---------- bot takeover (CS2-style) ----------
   You die in 5v5 -> you spectate a living teammate -> E (or tap the
   prompt) puts you INSIDE that bot for the rest of the round: its
   position, health, armor, weapons and money. Kills / plant / defuse /
   round money earned in there are the BOT's; your own account stays
   dead, so next round you come back with your own money and loadout
   exactly as if you had stayed dead, and the bot keeps its weapon
   and money. Die in that body and you spectate the next teammate. */
var takeover = { active:false, mate:null, spectate:null,
                 ownInv:null, ownMags:null, ownArmor:0, eBlock:false };
function ownAlive() { return player.alive && !takeover.active; }
function ownMoney() {
  return takeover.active && takeover.ownInv ? takeover.ownInv.money : inv.money;
}
function isControlled(m) { return takeover.active && takeover.mate === m; }
function livingMates() {
  return mates.filter(function (m) { return m.active && m.alive; });
}
/* ---------- assists (CS2-style) ----------
   Deal 40+ HP to an enemy (or flash him) and a teammate finishes
   him within 12s: killfeed "Killer + Assister", assist count in the
   scoreboard and +$50 to the assister. Identity is the BODY: damage
   you deal inside a bot assists for that bot, damage you dealt in
   your own body still assists for you after you take a bot over. */
var playerDmgBy = {};
var ASSIST_DMG = 40, ASSIST_WINDOW = 12, ASSIST_MONEY = 50;
function shooterIdentity() { return takeover.active ? takeover.mate : "player"; }
function identityKey(who) {
  return who === "player" ? "player" : who.team + ":" + who.name;
}
function identityName(who) {
  if (who === "player") return game.username;
  return who.name + (isControlled(who) ? " (tu)" : "");
}
function recordDamage(victim, who, dmg) {
  if (!victim || !who || who === victim || !(dmg > 0)) return;
  creditMvpDamage(who, dmg);
  if (!victim.dmgBy) victim.dmgBy = {};
  var k = identityKey(who);
  if (!victim.dmgBy[k]) victim.dmgBy[k] = { who:who, dmg:0, last:-99 };
  victim.dmgBy[k].dmg += dmg;
  victim.dmgBy[k].last = game.time;
}
function recordPlayerDamage(who, dmg) {
  if (takeover.active) { recordDamage(takeover.mate, who, dmg); return; }
  if (!who || !(dmg > 0)) return;
  creditMvpDamage(who, dmg);
  var k = identityKey(who);
  if (!playerDmgBy[k]) playerDmgBy[k] = { who:who, dmg:0, last:-99 };
  playerDmgBy[k].dmg += dmg;
  playerDmgBy[k].last = game.time;
}
function findAssister(dmgBy, killer, victim) {
  var best = null;
  if (dmgBy) {
    Object.keys(dmgBy).forEach(function (k) {
      var e = dmgBy[k];
      if (e.who === killer) return;
      if (e.dmg >= ASSIST_DMG && game.time - e.last <= ASSIST_WINDOW &&
          (!best || e.dmg > best.dmg)) best = e;
    });
  }
  if (best) return { who:best.who, flash:false };
  if (victim && victim.flashBy && victim.flashBy !== killer &&
      victim.blindT > 0)
    return { who:victim.flashBy, flash:true };
  return null;
}
function awardAssist(info) {
  if (!info) return "";
  var who = info.who;
  var mh = mvpHolder(who); mh.rAssists = (mh.rAssists || 0) + 1;
  if (who === "player") {
    game.assists++;
    /* your assist money is yours, even if you are inside a bot now */
    if (takeover.active && takeover.ownInv)
      takeover.ownInv.money = clamp(takeover.ownInv.money + ASSIST_MONEY, 0, 16000);
    else addMoney(ASSIST_MONEY);
  } else {
    who.assists = (who.assists || 0) + 1;
    creditBot(who, ASSIST_MONEY);
  }
  return ' + <span class="assist">' + escHtml(identityName(who)) + "</span>" +
    (info.flash ? ' <span class="hs">FLASH ASSIST</span>' : "") +
    ' <span style="color:#57d977">+$' + ASSIST_MONEY + " assist</span>";
}
function escHtml(t) {
  return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ---------- MVP (CS2-style) ----------
   Per-round impact: kills, damage, assists, plant, defuse and
   clutch kills (kills while last alive on your team). At round
   end the best player of the WINNING team is MVP, shown during
   the 3s of continued play; MVP count lives in the scoreboard
   and the match MVP is shown on the end screen. Online the host
   computes it and syncs it in the snapshot, so both screens —
   friend and bots included — show the same MVP. */
var roundMvp = null;
function mvpHolder(who) { return who === "player" ? game : who; }
function creditMvpDamage(who, dmg) {
  if (!who || !(dmg > 0)) return;
  if (who !== "player" && who.name === "💣 C4") return;
  var h = mvpHolder(who);
  h.rDmg = (h.rDmg || 0) + Math.min(dmg, 100);
}
function teamAliveCount(who) {
  if (who === "player" || (who && who.team === "mate"))
    return (ownAlive() ? 1 : 0) + matesAlive();
  return bots.filter(function (b) {
      return b.active && b.alive && !b.mpControlled;
    }).length +
    ((window.__mpActive && remoteBot.active && remoteBot.alive) ? 1 : 0);
}
function creditMvpKill(who) {
  if (!who) return;
  if (who !== "player" && who.name === "💣 C4") return;
  var h = mvpHolder(who);
  h.rKills = (h.rKills || 0) + 1;
  if (teamAliveCount(who) <= 1) h.rClutch = (h.rClutch || 0) + 1;
}
function creditMvpPlant(who) {
  if (!who) return;
  var h = mvpHolder(who === "player" && takeover.active ? takeover.mate : who);
  h.rPlant = (h.rPlant || 0) + 1;
}
function creditMvpDefuse(who) {
  if (!who) return;
  var h = mvpHolder(who === "player" && takeover.active ? takeover.mate : who);
  h.rDefuse = (h.rDefuse || 0) + 1;
}
function resetMvpRound() {
  roundMvp = null;
  [game].concat(bots, mates, [remoteBot]).forEach(function (h) {
    h.rKills = 0; h.rDmg = 0; h.rAssists = 0;
    h.rPlant = 0; h.rDefuse = 0; h.rClutch = 0;
  });
}
function mvpScore(h, alive) {
  return (h.rKills || 0) * 100 + (h.rDmg || 0) * 0.5 +
    (h.rAssists || 0) * 30 + (h.rPlant || 0) * 160 +
    (h.rDefuse || 0) * 220 + (h.rClutch || 0) * 90 + (alive ? 15 : 0);
}
function mvpReason(h) {
  var parts = [];
  if (h.rKills) parts.push(h.rKills + (h.rKills === 1 ? " kill" : " killuri"));
  if (h.rDefuse) parts.push("defuse");
  if (h.rPlant) parts.push("plant");
  if (h.rClutch) parts.push("clutch");
  if (h.rAssists) parts.push(h.rAssists + " assist");
  if (!parts.length && h.rDmg >= 40) parts.push(Math.round(h.rDmg) + " damage");
  if (!parts.length) parts.push("impact în rundă");
  return parts.join(" · ");
}
function computeRoundMvp(winner) {
  if (roundMvp && roundMvp.round === game.round) return roundMvp;
  var cands = [];
  if (winner === "you") {
    cands.push({ who:"player", h:game, name:game.username,
                 alive:ownAlive() || takeover.active });
    mates.forEach(function (m) {
      if (m.active) cands.push({ who:m, h:m,
        name:m.name + (isControlled(m) ? " (tu)" : ""), alive:m.alive });
    });
  } else {
    if (window.__mpActive && remoteBot.active)
      cands.push({ who:remoteBot, h:remoteBot, name:remoteBot.name,
                   alive:remoteBot.alive });
    bots.forEach(function (b) {
      if (b.active && !(window.__mpActive && window.__mpOppTakeover === b.i))
        cands.push({ who:b, h:b, name:b.name, alive:b.alive });
    });
  }
  if (!cands.length) return null;
  cands.forEach(function (c) { c.score = mvpScore(c.h, c.alive); });
  cands.sort(function (a, b) {
    return b.score - a.score || (b.h.rKills || 0) - (a.h.rKills || 0) ||
      (b.h.rDefuse || 0) - (a.h.rDefuse || 0) ||
      (b.h.rPlant || 0) - (a.h.rPlant || 0) ||
      (b.h.rDmg || 0) - (a.h.rDmg || 0);
  });
  var best = cands[0];
  best.h.mvps = (best.h.mvps || 0) + 1;
  roundMvp = { round:game.round, name:best.name, team:winner,
    reason:mvpReason(best.h), score:Math.round(best.score),
    kills:best.h.rKills || 0, mvps:best.h.mvps };
  return roundMvp;
}
function mvpBannerText(mvp) {
  mvp = mvp || roundMvp;
  return mvp ? "★ MVP: " + mvp.name + " — " + mvp.reason : "";
}
function matchMvp() {
  var cands = [{ name:game.username, mvps:game.mvps || 0, kills:game.kills }];
  mates.forEach(function (m) {
    if (m.active || m.mvps) cands.push({ name:m.name, mvps:m.mvps || 0, kills:m.kills });
  });
  if (window.__mpActive && remoteBot.active)
    cands.push({ name:remoteBot.name, mvps:remoteBot.mvps || 0, kills:remoteBot.kills });
  bots.forEach(function (b) {
    if (b.active || b.mvps) cands.push({ name:b.name, mvps:b.mvps || 0, kills:b.kills });
  });
  cands.sort(function (a, b) {
    return b.mvps - a.mvps || b.kills - a.kills;
  });
  return cands[0];
}

/* ---------- CS2 weapons (Terrorist + Counter-Terrorist) ---------- */
var WEAPONS = {
  glock:  { name:"Glock-18", slot:"secondary", cls:"pistol", price:200, dmg:26, head:72, rpm:400, mag:20, reload:1.6, auto:false, spread:0.011, recoil:0.45, move:1.0, kill:300, desc:"Starting pistol" },
  usp:    { name:"USP-S", slot:"secondary", cls:"pistol", price:200, dmg:35, head:122, rpm:400, mag:12, reload:2.2, auto:false, spread:0.008, recoil:0.5, move:1.0, kill:300, desc:"CT starting pistol · silenced" },
  p2000:  { name:"P2000", slot:"secondary", cls:"pistol", price:200, dmg:35, head:122, rpm:400, mag:13, reload:2.2, auto:false, spread:0.009, recoil:0.5, move:1.0, kill:300, desc:"CT pistol, 13 rounds" },
  fiveseven:{ name:"Five-SeveN", slot:"secondary", cls:"pistol", price:500, dmg:32, head:115, rpm:400, mag:20, reload:2.2, auto:false, spread:0.010, recoil:0.55, move:1.0, kill:300, desc:"20 rounds, armour-piercing" },
  duals:  { name:"Dual Berettas", slot:"secondary", cls:"pistol", price:300, dmg:24, head:66, rpm:600, mag:30, reload:2.2, auto:false, spread:0.013, recoil:0.4, move:1.0, kill:300, desc:"Two pistols, fast taps" },
  p250:   { name:"P250", slot:"secondary", cls:"pistol", price:300, dmg:32, head:96, rpm:400, mag:13, reload:1.8, auto:false, spread:0.010, recoil:0.6, move:1.0, kill:300, desc:"Cheap, hard-hitting" },
  tec9:   { name:"Tec-9", slot:"secondary", cls:"pistol", price:500, dmg:33, head:99, rpm:500, mag:18, reload:2.0, auto:false, spread:0.015, recoil:0.65, move:1.0, kill:300, desc:"Run-and-gun pistol" },
  cz75:   { name:"CZ75-Auto", slot:"secondary", cls:"pistol", price:500, dmg:31, head:95, rpm:600, mag:12, reload:2.2, auto:true, spread:0.014, recoil:0.6, move:1.0, kill:300, desc:"Full-auto pistol, 12 rounds" },
  deagle: { name:"Desert Eagle", slot:"secondary", cls:"pistol", price:700, dmg:53, head:205, rpm:267, mag:7, reload:2.2, auto:false, spread:0.008, recoil:1.6, move:0.97, kill:300, desc:"One-tap headshot machine" },
  r8:     { name:"R8 Revolver", slot:"secondary", cls:"pistol", price:600, dmg:86, head:240, rpm:120, mag:8, reload:2.4, auto:false, spread:0.006, recoil:1.8, move:0.97, kill:300, desc:"Slow, huge damage" },
  mac10:  { name:"MAC-10", slot:"primary", cls:"smg", price:1050, dmg:29, head:84, rpm:800, mag:30, reload:2.6, auto:true, spread:0.021, recoil:0.55, move:1.02, kill:600, desc:"Spray and pray · $600/kill" },
  mp9:    { name:"MP9", slot:"primary", cls:"smg", price:1250, dmg:26, head:78, rpm:857, mag:30, reload:2.1, auto:true, spread:0.018, recoil:0.5, move:1.02, kill:600, desc:"Fast CT SMG · $600/kill" },
  mp5sd:  { name:"MP5-SD", slot:"primary", cls:"smg", price:1500, dmg:27, head:78, rpm:750, mag:30, reload:2.6, auto:true, spread:0.015, recoil:0.5, move:1.0, kill:600, desc:"Silenced, accurate · $600/kill" },
  ump:    { name:"UMP-45", slot:"primary", cls:"smg", price:1200, dmg:35, head:100, rpm:666, mag:25, reload:2.7, auto:true, spread:0.016, recoil:0.7, move:0.98, kill:600, desc:"Heavy SMG punch · $600/kill" },
  p90:    { name:"P90", slot:"primary", cls:"smg", price:2350, dmg:26, head:76, rpm:857, mag:50, reload:3.3, auto:true, spread:0.019, recoil:0.5, move:0.98, kill:600, desc:"50 bullets of brrr · $600/kill" },
  bizon:  { name:"PP-Bizon", slot:"primary", cls:"smg", price:1400, dmg:27, head:78, rpm:750, mag:64, reload:2.4, auto:true, spread:0.018, recoil:0.5, move:1.0, kill:600, desc:"64-round drum · $600/kill" },
  nova:   { name:"Nova", slot:"primary", cls:"shotgun", price:1050, dmg:15, head:24, pellets:8, rpm:68, mag:8, reload:3.2, auto:false, spread:0.045, recoil:1.7, move:0.96, kill:900, desc:"Pump shotgun · $900/kill" },
  xm1014: { name:"XM1014", slot:"primary", cls:"shotgun", price:2000, dmg:13, head:20, pellets:7, rpm:171, mag:7, reload:3.0, auto:true, spread:0.042, recoil:1.3, move:0.95, kill:900, desc:"Auto shotgun · $900/kill" },
  sawed:  { name:"Sawed-Off", slot:"primary", cls:"shotgun", price:1100, dmg:17, head:26, pellets:8, rpm:64, mag:7, reload:3.4, auto:false, spread:0.055, recoil:1.9, move:0.96, kill:900, desc:"Close-range delete · $900/kill" },
  mag7:   { name:"MAG-7", slot:"primary", cls:"shotgun", price:1300, dmg:16, head:25, pellets:8, rpm:70, mag:5, reload:2.9, auto:false, spread:0.042, recoil:1.6, move:0.97, kill:900, desc:"CT pump shotgun · $900/kill" },
  negev:  { name:"Negev", slot:"primary", cls:"mg", price:1700, dmg:35, head:102, rpm:800, mag:150, reload:5.7, auto:true, spread:0.025, recoil:0.8, move:0.78, kill:300, desc:"150 rounds, hold the lane" },
  m249:   { name:"M249", slot:"primary", cls:"mg", price:5200, dmg:32, head:94, rpm:750, mag:100, reload:5.7, auto:true, spread:0.020, recoil:0.75, move:0.80, kill:300, desc:"100 rounds of cover fire" },
  famas:  { name:"FAMAS", slot:"primary", cls:"rifle", price:1950, dmg:30, head:105, rpm:666, mag:25, reload:3.3, auto:true, spread:0.013, recoil:0.8, move:0.94, kill:300, desc:"Budget CT rifle, 25 rounds" },
  m4a4:   { name:"M4A4", slot:"primary", cls:"rifle", price:3100, dmg:33, head:131, rpm:666, mag:30, reload:3.1, auto:true, spread:0.012, recoil:0.9, move:0.92, kill:300, desc:"CT rifle, 30 rounds" },
  m4a1s:  { name:"M4A1-S", slot:"primary", cls:"rifle", price:2900, dmg:38, head:143, rpm:600, mag:20, reload:3.1, auto:true, spread:0.010, recoil:0.8, move:0.92, kill:300, desc:"Silenced CT rifle, 20 rounds" },
  aug:    { name:"AUG", slot:"primary", cls:"rifle", price:3300, dmg:28, head:110, rpm:600, mag:30, reload:3.8, auto:true, spread:0.011, recoil:0.85, move:0.90, kill:300, scope:[50], desc:"Scoped CT rifle · right-click zoom" },
  galil:  { name:"Galil AR", slot:"primary", cls:"rifle", price:1800, dmg:30, head:105, rpm:666, mag:35, reload:2.8, auto:true, spread:0.014, recoil:0.85, move:0.94, kill:300, desc:"Budget rifle, 35 rounds" },
  ak47:   { name:"AK-47", slot:"primary", cls:"rifle", price:2700, dmg:36, head:143, rpm:600, mag:30, reload:2.5, auto:true, spread:0.013, recoil:1.1, move:0.92, kill:300, desc:"The classic. Headshot = dead" },
  sg553:  { name:"SG 553", slot:"primary", cls:"rifle", price:3000, dmg:30, head:115, rpm:545, mag:30, reload:2.8, auto:true, spread:0.011, recoil:0.9, move:0.92, kill:300, scope:[50], desc:"Scoped rifle · right-click zoom" },
  ssg08:  { name:"SSG 08", slot:"primary", cls:"sniper", price:1700, dmg:88, head:230, rpm:48, mag:10, reload:3.7, auto:false, spread:0.085, recoil:1.8, move:0.96, kill:300, scope:[42,20], desc:"Scout · right-click scope ×2" },
  awp:    { name:"AWP", slot:"primary", cls:"sniper", price:4750, dmg:140, head:320, rpm:41, mag:5, reload:3.7, auto:false, spread:0.105, recoil:2.6, move:0.84, kill:100, scope:[38,16], desc:"One shot, one kill · scope ×2" },
  g3sg1:  { name:"G3SG1", slot:"primary", cls:"sniper", price:5000, dmg:80, head:190, rpm:240, mag:20, reload:3.1, auto:false, spread:0.010, recoil:1.2, move:0.88, kill:300, scope:[45], desc:"Auto-sniper · right-click scope" },
  scar20: { name:"SCAR-20", slot:"primary", cls:"sniper", price:5000, dmg:80, head:190, rpm:240, mag:20, reload:3.1, auto:false, spread:0.010, recoil:1.2, move:0.88, kill:300, scope:[45], desc:"CT auto-sniper · right-click scope" },
  knife:  { name:"Butterfly Emerald", slot:"melee", cls:"melee", price:0, dmg:55, head:55, rpm:110, mag:0, reload:0, auto:false, spread:0, recoil:0, move:1.08, kill:1500, desc:"$1,500 per kill" },
  zeus:   { name:"Zeus x27", slot:"melee", cls:"melee", price:200, dmg:500, head:500, rpm:30, mag:1, reload:0, auto:false, spread:0, recoil:0, move:1.02, kill:0, desc:"Taser · 3 de două ori · charge 15s" }
};
var EQUIP = {
  vest:    { name:"Kevlar Vest", price:650, desc:"Armor 100" },
  helmet:  { name:"Kevlar + Helmet", price:1000, desc:"Armor + head protection" },
  zeus:    { name:"Zeus x27", price:200, desc:"Taser · apasă 3 de două ori · charge 15s" },
  he:      { name:"HE Grenade", price:300, desc:"Explosive · slot 4 · max 1" },
  flash:   { name:"Flashbang", price:200, desc:"Orbește boții 5s · max 2" },
  smoke:   { name:"Smoke Grenade", price:300, desc:"Blocks bot vision · max 1" },
  molotov: { name:"Molotov", price:400, desc:"Fire zone · max 1" },
  incendiary:{ name:"Incendiary Grenade", price:500, desc:"Fire zone (CT) · max 1" },
  defusekit:{ name:"Defuse Kit", price:400, desc:"Defuse 5s în loc de 10s · slot 5" },
  decoy:   { name:"Decoy Grenade", price:50, desc:"Fake gunfire · max 1" }
};
var NADE_MAX = { he:1, flash:2, smoke:1, molotov:1, incendiary:1, decoy:1 };
var NADE_ORDER = ["he", "flash", "smoke", "molotov", "incendiary", "decoy"];
var NADE_SHORT = { he:"HE", flash:"Flash", smoke:"Smoke", molotov:"Molotov", incendiary:"Incendiary", decoy:"Decoy" };
var NADE_CODE = { he:"HE", flash:"FL", smoke:"SM", molotov:"MOL", incendiary:"INC", decoy:"DEC" };
var NADE_COLORS = { he:0x3f4a3a, flash:0xb9c4cf, smoke:0x6b7280, molotov:0xc75b28, incendiary:0x2e5f8a, decoy:0x8a6f4c };
var NADE_TOTAL_MAX = 4, BUY_TIME = 20, FREEZE_TIME = 10;
function nadeTotal() {
  return NADE_ORDER.reduce(function (a, k) { return a + inv.nades[k]; }, 0);
}
var BUY_LAYOUT_T = [
  { title:"PISTOLS", groups:[["", ["glock","duals","p250","tec9","cz75","deagle","r8"]]] },
  { title:"MID-TIER", groups:[["SMG", ["mac10","mp5sd","ump","p90","bizon"]],
                             ["SHOTGUNS", ["nova","xm1014","sawed"]],
                             ["MACHINE GUNS", ["negev","m249"]]] },
  { title:"RIFLES", groups:[["", ["galil","ak47","sg553","ssg08","awp","g3sg1"]]] },
  { title:"EQUIPMENT", groups:[["", ["vest","helmet","zeus","he","flash","smoke","molotov","decoy"]]] }
];
var BUY_LAYOUT_CT = [
  { title:"PISTOLS", groups:[["", ["usp","p2000","duals","p250","fiveseven","cz75","deagle","r8"]]] },
  { title:"MID-TIER", groups:[["SMG", ["mp9","mp5sd","ump","p90","bizon"]],
                             ["SHOTGUNS", ["nova","xm1014","mag7"]],
                             ["MACHINE GUNS", ["negev","m249"]]] },
  { title:"RIFLES", groups:[["", ["famas","m4a4","m4a1s","aug","ssg08","awp","scar20"]]] },
  { title:"EQUIPMENT", groups:[["", ["vest","helmet","zeus","defusekit","he","flash","smoke","incendiary","decoy"]]] }
];
function buyLayout() { return isCT() ? BUY_LAYOUT_CT : BUY_LAYOUT_T; }
var inv = null, mags = {}, scopeLevel = 0, targetFov = 74, buyOpen = false;
var zeusToastPending = false, ZEUS_CHARGE = 15;
function resetLoadout() {
  var startPistol = isCT() ? "usp" : "glock";
  inv = { money:800, primary:null, secondary:startPistol, current:startPistol, last:startPistol,
          helmet:false, zeus:false, zeusReadyAt:0, diedLast:false, defuseKit:false,
          nades:{ he:0, flash:0, smoke:0, molotov:0, incendiary:0, decoy:0 }, selNade:"he" };
  mags = {};
  scopeLevel = 0; targetFov = 74;
}
resetLoadout();
function curWeapon() {
  if (!inv) resetLoadout();
  if (WEAPONS[inv.current]) return WEAPONS[inv.current];
  if (inv.current === "grenade") {
    if (!EQUIP[inv.selNade]) inv.selNade = ownedNades()[0] || "he";
    return { name:EQUIP[inv.selNade].name, cls:"grenade",
    mag:0, auto:false, rpm:90, recoil:0.3, move:1.02, kill:300, scope:null };
  }
  return { name:"Bombă C4", cls:"bomb", mag:0, auto:false, rpm:60,
    recoil:0, move:0.95, kill:0, scope:null };
}
function moneyFmt(n) { return "$" + n.toLocaleString("en-US"); }
function addMoney(n) {
  inv.money = clamp(inv.money + n, 0, 16000);
  /* while you are inside a bot, every leu you earn is the bot's */
  if (takeover.active && takeover.mate) takeover.mate.money = inv.money;
}
function creditBot(bot, n) {
  bot.money = clamp((bot.money || 0) + n, 0, 16000);
  if (bot.inv) bot.inv.money = bot.money;
}
/* Teammates carry a real loadout of their own: they auto-buy at round
   start with their own money, keep their weapon if they survive and
   lose it if they die — so taking one over means playing with ITS
   gun, armor and cash, and all of it stays with the bot next round. */
function newMateInv(m) {
  var startPistol = isCT() ? "usp" : "glock";
  return { money:m.money, primary:null, secondary:startPistol,
           current:startPistol, last:startPistol, helmet:false,
           zeus:false, zeusReadyAt:0, diedLast:false, defuseKit:false,
           nades:{ he:0, flash:0, smoke:0, molotov:0, incendiary:0, decoy:0 },
           selNade:"he" };
}
function ensureMateLoadout(m, buyAtRoundStart) {
  if (!m.inv) { m.inv = newMateInv(m); m.mags = {}; m.armor = 0; }
  if (m.diedLast) {
    /* died last round (as AI or with you inside): gear gone, money stays */
    m.inv = newMateInv(m); m.mags = {}; m.armor = 0; m.diedLast = false;
  }
  m.inv.money = m.money;
  if (!buyAtRoundStart || game.mode !== "playing" || !m.active) return;
  autoBuyMate(m);
  m.inv.current = m.inv.primary || m.inv.secondary;
  m.inv.last = m.inv.secondary;
  m.mags = {};
  if (m.inv.primary && WEAPONS[m.inv.primary])
    m.mags[m.inv.primary] = WEAPONS[m.inv.primary].mag;
  if (WEAPONS[m.inv.secondary])
    m.mags[m.inv.secondary] = WEAPONS[m.inv.secondary].mag;
  m.inv.money = m.money;
}
function autoBuyMate(m) {
  var iv = m.inv;
  function spend(price) { m.money -= price; }
  /* one CT always carries the defuse kit if he can afford it, so a
     takeover defuse can be the fast 5s one */
  if (isCT() && m.i === 0 && !iv.defuseKit && m.money >= 400) {
    spend(400); iv.defuseKit = true;
  }
  if (m.armor < 100) {
    if (!iv.helmet && m.money >= 1000) { spend(1000); m.armor = 100; iv.helmet = true; }
    else if (m.money >= 650) { spend(650); m.armor = 100; }
  }
  if (isCT() && !iv.defuseKit && m.money >= 1400) {
    spend(400); iv.defuseKit = true;
  }
  if (!iv.primary) {
    var pick = null;
    if (m.i === 2 && m.money >= 4750) pick = "awp";
    else if (isCT()) {
      if (m.money >= 2900) pick = "m4a1s";
      else if (m.money >= 1950) pick = "famas";
      else if (m.money >= 1250) pick = "mp9";
    } else {
      if (m.money >= 2700) pick = "ak47";
      else if (m.money >= 1800) pick = "galil";
      else if (m.money >= 1050) pick = "mac10";
    }
    if (pick) { spend(WEAPONS[pick].price); iv.primary = pick; }
  }
  if (iv.primary && iv.secondary !== "deagle" && m.money >= 1600) {
    spend(700); iv.secondary = "deagle";
  }
  if (!iv.nades.he && m.money >= 900) { spend(300); iv.nades.he = 1; }
  if (!iv.nades.flash && m.money >= 700) { spend(200); iv.nades.flash = 1; }
  if (!iv.nades.smoke && m.money >= 1000) { spend(300); iv.nades.smoke = 1; }
  iv.selNade = iv.nades.he ? "he" : iv.nades.flash ? "flash" : "smoke";
}

var viewScale = { x:1, y:1, z:1 }, baseGunScale = 1;
function refreshGunScale() {
  gun.scale.set(baseGunScale * viewScale.x, baseGunScale * viewScale.y, baseGunScale * viewScale.z);
}
function updateCrosshair() {
  if (typeof el === "undefined" || !el || !el.crosshair) return;
  var w = curWeapon();
  /* CS2 no-scope: a scoped rifle held unscoped shows NO crosshair */
  var hide = scopeLevel > 0 || (w.scope && scopeLevel === 0) ||
    game.mode !== "playing" || !player.alive;
  el.crosshair.style.display = hide ? "none" : "";
}
var GUN_PALETTES = {
  /* receiver, handguard, stock, mag, accent */
  ak47:[0x23272c,0xa8642e,0xa8642e,0x2b3036,0xc75b28],
  galil:[0x2e3328,0x55603f,0x3c4433,0x23272c,0x8a9455],
  sg553:[0x1f242a,0x2c333c,0x1f242a,0x23272c,0x7db3e8],
  awp:[0x2f4034,0x3d5244,0x2f4034,0x1c2620,0x57d977],
  ssg08:[0x3a4148,0x4d5a52,0x3a4148,0x23272c,0xbcd4ff],
  g3sg1:[0x20262c,0x2c333c,0x20262c,0x23272c,0x9fb0be],
  glock:[0x22262b,0x22262b,0x22262b,0x2b3036,0x57d977],
  duals:[0x9aa4ae,0x6b4a2e,0x6b4a2e,0x39434e,0xd8c26a],
  p250:[0x2b3036,0x2b3036,0x2b3036,0x39434e,0x9fb0be],
  tec9:[0x8a7a5a,0x6e6046,0x6e6046,0x2b3036,0xd8c26a],
  cz75:[0x23272c,0x5a4028,0x5a4028,0x2b3036,0xc75b28],
  deagle:[0xb9c4cf,0x8f979e,0x5a4028,0x6b7682,0xd8c26a],
  r8:[0xc7d0da,0x6b4a2e,0x6b4a2e,0x8f979e,0xd8a812],
  mac10:[0x1e2227,0x1e2227,0x1e2227,0x2b3036,0x9fb0be],
  mp5sd:[0x232a30,0x2c353d,0x232a30,0x2b3036,0x57d977],
  ump:[0x262b31,0x333a42,0x262b31,0x2b3036,0x9fb0be],
  p90:[0x39434e,0x454f5a,0x39434e,0x6b7682,0xf0a35e],
  bizon:[0x2e3a34,0x3d4a42,0x2e3a34,0x23272c,0x57d977],
  nova:[0x2b3036,0x8a5a33,0x8a5a33,0x2b3036,0xd8c26a],
  xm1014:[0x23272c,0x333a42,0x23272c,0x2b3036,0xe8452c],
  sawed:[0x39434e,0x7a4a26,0x7a4a26,0x2b3036,0xc75b28],
  negev:[0x6e6046,0x8a7a5a,0x6e6046,0x4d4433,0xd8a812],
  m249:[0x2f4034,0x3d5244,0x2f4034,0x39434e,0x57d977],
  usp:[0x23272c,0x23272c,0x23272c,0x39434e,0x7db3e8],
  p2000:[0x2b3036,0x2b3036,0x39434e,0x39434e,0x9fb0be],
  fiveseven:[0x39434e,0x39434e,0x2b3036,0x23272c,0x7db3e8],
  mp9:[0x2e3a42,0x3d4a54,0x2e3a42,0x23272c,0x7db3e8],
  mag7:[0x2b3036,0x39434e,0x39434e,0x2b3036,0x7db3e8],
  famas:[0x3a4148,0x4d565e,0x3a4148,0x23272c,0x7db3e8],
  m4a4:[0x23272c,0x333a42,0x23272c,0x39434e,0x7db3e8],
  m4a1s:[0x1f242a,0x2c333c,0x1f242a,0x39434e,0x57d977],
  aug:[0x2e3a34,0x3d4a42,0x2e3a34,0x23272c,0x7db3e8],
  scar20:[0x8a7a5a,0x6e6046,0x6e6046,0x39434e,0xd8a812],
  zeus:[0xd8a812,0x2b3036,0x2b3036,0x2b3036,0x7dd8ff]
};
function applyWeaponView() {
  var w = curWeapon(), cls = w.cls, id = inv.current;
  var isKnife = id === "knife";
  var inGame = game.mode === "playing" && scopeLevel === 0 && player.alive;
  knifeMesh.visible = isKnife && inGame;
  grenadeMesh.visible = id === "grenade" && inGame;
  bombHandMesh.visible = id === "bomb" && inGame;
  if (id === "grenade") grenadeBodyMat.color.setHex(NADE_COLORS[inv.selNade] || 0x3f4a3a);
  gun.visible = !!WEAPONS[id] && !isKnife && inGame;
  updateCrosshair();
  if (!WEAPONS[id] || isKnife) return;
  gunParts.stock.visible = cls === "rifle" || cls === "sniper" || cls === "shotgun" || cls === "mg";
  gunParts.handguard.visible = cls !== "pistol" && id !== "zeus";
  gunParts.magazine.visible = cls !== "shotgun" && id !== "bizon" && id !== "zeus";
  gunParts.scopeTube.visible = !!w.scope;
  gunParts.scopeBell.visible = !!w.scope;
  gunParts.glove.visible = cls !== "pistol";
  gunParts.suppressor.visible = id === "mp5sd" || id === "usp" || id === "m4a1s";
  gunParts.drum.visible = id === "bizon" || id === "p90";
  gunParts.foregrip.visible = cls === "smg" || cls === "mg" || id === "xm1014";
  gunParts.rail.visible = cls !== "pistol" && id !== "zeus";
  gunParts.eject.visible = cls !== "pistol" && id !== "zeus";
  var zeusParts = id === "zeus";
  gunParts.zeusProngL.visible = zeusParts;
  gunParts.zeusProngR.visible = zeusParts;
  gunParts.zeusLed.visible = zeusParts;
  var pal = GUN_PALETTES[id] || [0x23272c,0x3c4148,0x3c4148,0x2b3036,0xc75b28];
  gunMats.receiver.color.setHex(pal[0]);
  gunMats.handguard.color.setHex(pal[1]);
  gunMats.stock.color.setHex(pal[2]);
  gunMats.mag.color.setHex(pal[3]);
  gunMats.accent.color.setHex(pal[4]);
  gunMats.grip.color.setHex(cls === "pistol" ? pal[2] : 0x3a3f45);
  if (cls === "pistol") viewScale = { x:0.9, y:0.95, z:0.52 };
  else if (id === "zeus") viewScale = { x:0.95, y:1.0, z:0.62 };
  else if (id === "p90") viewScale = { x:1.05, y:1.1, z:0.72 };
  else if (cls === "smg") viewScale = { x:0.95, y:1, z:0.78 };
  else if (cls === "shotgun") viewScale = { x:1.35, y:1.2, z:id === "sawed" ? 0.72 : 0.95 };
  else if (cls === "mg") viewScale = { x:1.3, y:1.35, z:1.05 };
  else if (cls === "sniper") viewScale = { x:1, y:1.05, z:id === "awp" ? 1.35 : 1.2 };
  else viewScale = { x:1, y:1, z:1 };
  gunParts.magazine.scale.set(cls === "mg" ? 1.9 : 1,
    cls === "mg" ? 1.7 : (cls === "pistol" ? 0.7 : 1), cls === "mg" ? 1.6 : 1);
  gunParts.scopeTube.scale.set(id === "awp" ? 1.35 : 1, id === "awp" ? 1.35 : 1, 1);
  refreshGunScale();
}
function setScope(level) {
  var w = curWeapon();
  scopeLevel = (w.scope && level > 0) ? Math.min(level, w.scope.length) : 0;
  targetFov = scopeLevel > 0 ? w.scope[scopeLevel - 1] : 74;
  $("scopeOverlay").className = scopeLevel > 0 ? "on" : "";
  applyWeaponView();
}
function toggleScope() {
  var w = curWeapon();
  if (!w.scope || game.mode !== "playing" || !player.alive) return;
  setScope(scopeLevel >= w.scope.length ? 0 : scopeLevel + 1);
  sfx.click();
}
function switchWeapon(id) {
  if (!id || typeof id !== "string" || id === inv.current || game.mode !== "playing" ||
      !player.alive) return false;
  var ok = id === inv.primary || id === inv.secondary || id === "knife" ||
    (id === "zeus" && inv.zeus) ||
    (id === "grenade" && ownedNades().length > 0) ||
    (id === "bomb" && bomb.state === "carried" && playerHasBomb());
  if (!ok) return false;
  mags[inv.current] = weapon.ammo;
  if (WEAPONS[inv.current]) inv.last = inv.current;
  inspectT = 0; knifeFlipT = 0;
  inv.current = id;
  if (id === "knife") { knifeFlipT = 0.6; knifeFlipDur = 0.6; } /* butterfly flip on equip */
  var w = curWeapon();
  weapon.mag = w.mag || 0;
  weapon.ammo = WEAPONS[id]
    ? ((mags[id] !== undefined) ? mags[id] : w.mag) : 0;
  weapon.reloading = 0;
  setScope(0);
  applyWeaponView();
  updateHUD();
  sfx.click();
  return true;
}
/* Slots 1-5, like CS2: 1 primary, 2 pistol, 3 knife, 4 grenade
   (press again = next grenade type), 5 bomb. */
function switchSlot(n) {
  n = parseInt(n, 10);
  if (!(n >= 1 && n <= 5) || game.mode !== "playing" || buyOpen || !player.alive) return;
  initAudio();
  if (n === 1) {
    if (inv.primary) switchWeapon(inv.primary);
    else { showToast("N-ai armă principală — cumpără din spawn (B)"); sfx.dry(); }
  } else if (n === 2) {
    switchWeapon(inv.secondary);
  } else if (n === 3) {
    /* knife, and Zeus if bought: press 3 again to swap between them */
    if (inv.current === "knife" && inv.zeus) switchWeapon("zeus");
    else switchWeapon("knife");
  } else if (n === 4) {
    if (!ownedNades().length) {
      showToast("N-ai grenade — cumpără din spawn (B)"); sfx.dry(); return;
    }
    if (inv.current === "grenade") {
      cycleGrenade();               /* flash -> HE -> smoke ... */
      applyWeaponView(); updateHUD();
    } else {
      if (!inv.nades[inv.selNade]) inv.selNade = ownedNades()[0];
      switchWeapon("grenade");
    }
  } else if (n === 5) {
    if (isCT()) {
      if (bomb.state === "planted")
        showToast("Bomba e la " + bomb.site + " — ține E lângă ea ca s-o defusezi (" +
          (inv.defuseKit ? "5s cu kit" : "10s fără kit") + ")");
      else if (inv.defuseKit) showToast("Defuse kit ✓ — defuse în 5s, ține E pe bombă");
      else showToast("N-ai defuse kit — $400 din spawn (B) · fără kit defuse = 10s");
      sfx.click();
    }
    else if (bomb.state === "carried" && playerHasBomb()) switchWeapon("bomb");
    else if (bomb.state === "planted") { showToast("Bomba e plantată la " + bomb.site); sfx.dry(); }
    else { showToast("Nu mai ai bombă"); sfx.dry(); }
  }
}

/* ---------- buy menu (B) ---------- */
function itemOwned(id) {
  if (WEAPONS[id]) return inv.primary === id || inv.secondary === id;
  if (id === "vest") return player.armor >= 100;
  if (id === "helmet") return inv.helmet && player.armor >= 100;
  if (id === "zeus") return inv.zeus;
  if (id === "defusekit") return !!inv.defuseKit;
  if (NADE_MAX[id]) return inv.nades[id] >= NADE_MAX[id] || nadeTotal() >= NADE_TOTAL_MAX;
  return false;
}
function renderBuy() {
  el.buyMoney.textContent = moneyFmt(inv.money);
  var nadeList = Object.keys(inv.nades).filter(function (k) { return inv.nades[k] > 0; })
    .map(function (k) { return EQUIP[k].name + " ×" + inv.nades[k]; }).join(", ") || "none";
  var bt = document.getElementById("buyTitle");
  if (bt) bt.innerHTML = (isCT() ? "Counter-Terrorist" : "Terrorist") + " <span>Buy Menu</span>";
  el.buyLoadout.innerHTML = (MAP_NAMES[game.map] || "DUST 2") + " · <b>" +
    (isCT() ? "CT · fular albastru" : "T · fular roșu") + "</b> · Primary <b>" + (inv.primary && WEAPONS[inv.primary] ? WEAPONS[inv.primary].name : "—") +
    "</b> · Pistol <b>" + (WEAPONS[inv.secondary] ? WEAPONS[inv.secondary].name : "Glock-18") + "</b> · Armor <b>" +
    Math.ceil(player.armor) + (inv.helmet ? " + helmet" : "") + "</b> · Grenades <b>" + nadeList + "</b>" +
    (inv.zeus ? " · Zeus <b>apasă 3 de două ori</b>" : "") +
    (isCT() ? (inv.defuseKit ? " · Defuse kit <b>✓ 5s</b>" : " · Defuse kit <b>✗ 10s</b>") : "");
  var html = "";
  buyLayout().forEach(function (col) {
    html += '<div class="buyCol"><h3>' + col.title + "</h3>";
    col.groups.forEach(function (grp) {
      if (grp[0]) html += "<h4>" + grp[0] + "</h4>";
      grp[1].forEach(function (id) {
        var it = WEAPONS[id] || EQUIP[id];
        var owned = itemOwned(id);
        var afford = inv.money >= it.price;
        var count = NADE_MAX[id] && inv.nades[id] > 0 ? " ×" + inv.nades[id] : "";
        var ownedLabel = NADE_MAX[id] ? "MAX" + (inv.nades[id] ? " ×" + inv.nades[id] : "") : "OWNED";
        html += '<button type="button" class="buyItem' + (owned ? " owned" : "") +
          '" data-buy="' + id + '"' + (owned || !afford ? " disabled" : "") + ">" +
          '<span><span class="bn">' + it.name + count + '</span>' +
          '<span class="bd">' + (it.desc || "") + "</span></span>" +
          '<span class="bp">' + (owned ? ownedLabel : moneyFmt(it.price)) + "</span></button>";
      });
    });
    html += "</div>";
  });
  el.buyGrid.innerHTML = html;
}
function inBuyZone() {
  var sp = playerSpawn();
  return Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z) <= ms(7.2);
}
function canBuyNow() {
  return game.mode === "playing" && player.alive && !takeover.active &&
    game.buyTimeLeft > 0 &&
    inBuyZone() && (game.phase === "freeze" || game.phase === "live");
}
function openBuy() {
  if (game.mode !== "playing" || buyOpen) return;
  if (!canBuyNow()) {
    showToast(takeover.active
      ? "Ești în " + takeover.mate.name + " — banii și arma rămân la el"
      : takeover.spectate
      ? "Ești mort — apasă E ca să intri în " + takeover.spectate.name
      : game.buyTimeLeft <= 0 || game.phase === "roundEnd"
      ? "Timpul de cumpărare a expirat"
      : "Cumpără doar din spawn");
    sfx.dry();
    return;
  }
  closeRadio();
  buyOpen = true;
  mouseFire = false; btnFire = false;
  renderBuy();
  el.buyOverlay.classList.remove("hidden");
  suppressLockPause = true; /* buy menu must NEVER pause via pointer lock */
  if (document.exitPointerLock) document.exitPointerLock();
}
function closeBuy() {
  if (!buyOpen) return;
  buyOpen = false;
  el.buyOverlay.classList.add("hidden");
  if (game.mode === "playing") {
    tryPointerLock();
    /* Chrome refuses an instant re-lock after Esc/buy — retry once,
       mouse-move aiming covers the gap either way */
    setTimeout(function () {
      if (game.mode === "playing" && !buyOpen && !pointerLocked) tryPointerLock();
    }, 450);
    if (zeusToastPending) {
      zeusToastPending = false;
      showToast("Zeus cumpărat — apasă 3 de două ori (cuțit → Zeus)");
    }
  }
}
function buyItem(id) {
  var it = WEAPONS[id] || EQUIP[id];
  var inLayout = buyLayout().some(function (col) {
    return col.groups.some(function (g) { return g[1].indexOf(id) >= 0; });
  });
  if (!canBuyNow() || !it || !inLayout || itemOwned(id) || inv.money < it.price) { sfx.dry(); return; }
  inv.money -= it.price;
  if (id === "zeus") {
    /* Zeus lives on slot 3 with the knife — never as the pistol */
    inv.zeus = true; inv.zeusReadyAt = 0; mags.zeus = 1;
    zeusToastPending = true;   /* equip it yourself: press 3 twice */
  } else if (WEAPONS[id] && id !== "knife") {
    var w = WEAPONS[id];
    if (w.slot === "primary") inv.primary = id; else inv.secondary = id;
    mags[id] = w.mag;
    /* equip what you just bought, CS-style */
    var prev = inv.current;
    inv.current = id; inv.last = prev;
    weapon.mag = w.mag; weapon.ammo = w.mag; weapon.reloading = 0;
    setScope(0); applyWeaponView();
  } else if (id === "defusekit") {
    inv.defuseKit = true;
    showToast("Defuse kit cumpărat — defuse în 5 secunde (slot 5)");
  } else if (id === "vest") {
    player.armor = 100;
  } else if (id === "helmet") {
    player.armor = 100; inv.helmet = true;
  } else if (NADE_MAX[id]) {
    inv.nades[id]++;
    inv.selNade = id;
    if (inv.current === "grenade") applyWeaponView();
  }
  sfx.kill();
  renderBuy();
  updateHUD();
}

/* ---------- grenades ---------- */
var grenades = [], smokes = [], fires = [], decoy = null, flashA = 0;
var nadeMeshGeo = null;
function ownedNades() {
  return NADE_ORDER.filter(function (k) { return inv.nades[k] > 0; });
}
function cycleGrenade() {
  var list = ownedNades();
  if (!list.length) return;
  var i = list.indexOf(inv.selNade);
  inv.selNade = list[(i + 1) % list.length];
  updateHUD(); sfx.click();
}
function throwGrenade(fromSlot) {
  if (game.mode !== "playing" || !combatPhase() || !player.alive || buyOpen) return false;
  var type = inv.selNade;
  if (!inv.nades[type]) {
    var list = ownedNades();
    if (!list.length) return false;
    type = inv.selNade = list[0];
  }
  inv.nades[type]--;
  if (!nadeMeshGeo) nadeMeshGeo = new THREE.SphereGeometry(0.09, 10, 8);
  var mesh = new THREE.Mesh(nadeMeshGeo, mat(NADE_COLORS[type]));
  var dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  mesh.position.copy(camera.position).addScaledVector(dir, 0.5);
  scene.add(mesh);
  /* Jump-throw (CS2): throwing while airborne inherits your jump
     velocity and gets extra power, so the grenade flies much farther.
     Running throws inherit part of your movement too. Works with
     click, G, and phone JUMP + FIRE on slot 4. */
  var airborne = !player.grounded;
  var power = airborne ? 19.5 : 15;
  var vel = dir.multiplyScalar(power).add(new THREE.Vector3(0, airborne ? 4.4 : 3.2, 0));
  vel.x += player.vel.x * (airborne ? 1 : 0.45);
  vel.z += player.vel.z * (airborne ? 1 : 0.45);
  if (airborne) vel.y += Math.max(0, player.vy) * 0.65;
  grenades.push({ type:type, mesh:mesh, owner:shooterIdentity(),
    vel:vel, t:0, landed:false, jumpThrow:airborne });
  if (window.__mpOnGrenade) window.__mpOnGrenade(type, mesh.position, vel);
  sfx.jump();
  weapon.recoil = 0.7;
  weapon.nextShot = game.time + 0.6;
  var left = ownedNades();
  if (fromSlot && inv.current === "grenade") {
    if (left.length) {
      /* stay on slot 4 with the next grenade type */
      var idx = NADE_ORDER.indexOf(type);
      inv.selNade = left.filter(function (k) { return NADE_ORDER.indexOf(k) > idx; })[0] || left[0];
      applyWeaponView();
    } else {
      /* none left: back to the previous weapon */
      var back = (inv.last && inv.last !== "grenade") ? inv.last : inv.secondary;
      if (!switchWeapon(back)) switchWeapon(inv.secondary);
    }
  } else if (!inv.nades[inv.selNade] && left.length) {
    inv.selNade = left[0];
  }
  updateHUD();
  return true;
}
/* Friend's grenade, synced for visuals only: damage/flash/smoke
   effects arrive through their own synced events, never twice. */
function spawnRemoteGrenade(type, x, y, z, vx, vy, vz) {
  if (!nadeMeshGeo) nadeMeshGeo = new THREE.SphereGeometry(0.09, 10, 8);
  var mesh = new THREE.Mesh(nadeMeshGeo, mat(NADE_COLORS[type] || 0x3f4a3a));
  mesh.position.set(x, y, z);
  scene.add(mesh);
  grenades.push({ type:type, mesh:mesh, owner:remoteBot, remote:true,
    vel:new THREE.Vector3(vx, vy, vz), t:0, landed:false });
}
function explodeHE(pos, owner) {
  burst(pos, 46, 5.5, 1.4);
  /* CS2: HE exploding in/near a smoke blows a hole in it for a
     few seconds, then the smoke refills. Synced to the friend. */
  clearSmokeHole(pos.x, pos.z);
  if (window.__mpOnSmokeHole) window.__mpOnSmokeHole(pos.x, pos.z);
  noiseBurst(0.5, 900, 0.7); tone(70, 0.45, 0.5, "triangle", 0, 38);
  muzzleLight.position.copy(pos); muzzleLight.intensity = 5;
  bots.concat(remoteBot.active ? [remoteBot] : []).forEach(function (b) {
    if (!b.active || !b.alive) return;
    var d = b.group.position.distanceTo(pos);
    if (d < 7.5) {
      var dmg = clamp(105 - d * 13, 8, 105);
      recordDamage(b, owner || shooterIdentity(), dmg);
      b.hp -= dmg; drawBar(b);
      if (window.__mpOnHit) window.__mpOnHit(b, dmg, false);
      showHitmarker(b.hp <= 0);
      if (b.hp <= 0) killBot(b, false,
        owner && owner !== "player" && !isControlled(owner) ? owner : null);
    }
  });
  var pd = player.pos.distanceTo(pos);
  if (player.alive && pd < 5) damagePlayer(clamp(55 - pd * 10, 0, 55), null);
}
function popFlash(pos, owner) {
  if (window.__mpOnFlash) window.__mpOnFlash(pos, owner || shooterIdentity());
  burst(pos, 30, 3.5, 1);
  if (remoteBot.active && remoteBot.alive &&
      remoteBot.group.position.distanceTo(pos) < 26 &&
      hasLOS(remoteBot.group.position.x, remoteBot.group.position.z, pos.x, pos.z)) {
    remoteBot.flashBy = owner || shooterIdentity();
    remoteBot.flashAt = game.time;
  }
  tone(2400, 0.25, 0.25, "sine", 0, 900);
  bots.forEach(function (b) {
    if (!b.active || !b.alive) return;
    var d = b.group.position.distanceTo(pos);
    if (d < 26 && hasLOS(b.group.position.x, b.group.position.z, pos.x, pos.z)) {
      b.blindT = Math.max(b.blindT, clamp(5.6 - d * 0.07, 2.5, 5));
      b.flashBy = owner || shooterIdentity();
      b.flashAt = game.time;
    }
  });
  var eyePos = takeover.spectate
    ? new THREE.Vector3(takeover.spectate.group.position.x, 1.65,
                        takeover.spectate.group.position.z)
    : camera.position;
  var toFlash = pos.clone().sub(eyePos);
  var dist = toFlash.length();
  var facing = 0;
  if (dist > 0.1) {
    var dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    facing = dir.dot(toFlash.normalize());
  }
  if (dist < 26 && facing > 0.15 &&
      hasLOS(eyePos.x, eyePos.z, pos.x, pos.z))
    flashA = clamp(facing * (1.15 - dist / 30), 0.25, 1);
}
/* Dense opaque smoke: a cluster of solid puffs you cannot see
   through (hasLOS blocks bot/mate vision through it, and standing
   inside whites out your own view), ~18s, synced to the friend. */
var SMOKE_TIME = 18, SMOKE_R = 3.6;
function spawnSmoke(x, z, dur) {
  var group = new THREE.Group();
  var puffs = [[0,0,3.3],[1.9,0.6,2.5],[-1.9,0.5,2.5],[0.7,-1.8,2.4],
               [-0.8,1.8,2.4],[1.4,1.6,2.0],[-1.5,-1.5,2.0],[0,0,2.2]];
  puffs.forEach(function (pf, i) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(pf[2], 14, 10),
      new THREE.MeshLambertMaterial({ color: i % 2 ? 0x8b939c : 0x9aa3ab,
        transparent:true, opacity:0.98 }));
    m.position.set(pf[0], i === 7 ? 3.1 : 1.55, pf[1]);
    m.scale.y = 0.78;
    m.userData.puff = { bx:pf[0], by:m.position.y, bz:pf[1], br:pf[2] };
    group.add(m);
  });
  group.position.set(x, 0, z);
  group.scale.set(0.35, 0.5, 0.35);   /* blooms open */
  scene.add(group);
  smokes.push({ x:x, z:z, r:SMOKE_R, until:game.time + (dur || SMOKE_TIME),
                born:game.time, mesh:group, holes:[] });
  noiseBurst(0.5, 1200, 0.15, "bandpass");
}
var SMOKE_HOLE_R = 1.9, SMOKE_HOLE_TIME = 2.6;
function clearSmokeHole(x, z) {
  var cleared = 0;
  smokes.forEach(function (sm) {
    if (Math.hypot(x - sm.x, z - sm.z) < sm.r + 2.2) {
      sm.holes = sm.holes || [];
      sm.holes.push({ x:x, z:z, r:SMOKE_HOLE_R,
                      born:game.time, until:game.time + SMOKE_HOLE_TIME });
      if (sm.holes.length > 3) sm.holes.shift();
      cleared++;
    }
  });
  return cleared;
}
function updateGrenades(dt) {
  for (var i = grenades.length - 1; i >= 0; i--) {
    var g = grenades[i];
    g.t += dt;
    if (!g.landed) {
      g.vel.y -= 16 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      var p = g.mesh.position;
      p.x = clamp(p.x, -HALF + 0.2, HALF - 0.2);
      p.z = clamp(p.z, -HALF + 0.2, HALF - 0.2);
      if (p.y <= 0.1) {
        p.y = 0.1;
        if (g.type === "molotov" || g.type === "incendiary") {
          if (!g.remote)
            fires.push({ x:p.x, z:p.z, until:game.time + 6, tick:0, owner:g.owner });
          burst(p, 34, 3, 1.6); noiseBurst(0.4, 700, 0.4);
          scene.remove(g.mesh); grenades.splice(i, 1); continue;
        }
        if (Math.abs(g.vel.y) > 2.2) { g.vel.y *= -0.42; g.vel.x *= 0.7; g.vel.z *= 0.7; }
        else { g.landed = true; g.vel.set(0, 0, 0); }
      }
    }
    var fuse = g.type === "he" || g.type === "flash" ? 1.6 : 0.9;
    if ((g.landed && g.t > fuse) || g.t > 2.6) {
      var pos = g.mesh.position.clone(); pos.y = Math.max(pos.y, 0.6);
      if (g.remote) { burst(pos, 26, 4, 1); noiseBurst(0.35, 900, 0.4); }
      else if (g.type === "he") explodeHE(pos, g.owner);
      else if (g.type === "flash") popFlash(pos, g.owner);
      else if (g.type === "smoke") {
        spawnSmoke(pos.x, pos.z, SMOKE_TIME);
        if (window.__mpOnSmoke) window.__mpOnSmoke(pos.x, pos.z);
      } else if (g.type === "decoy") {
        decoy = { x:pos.x, z:pos.z, until:game.time + 10, next:0 };
      } else if (g.type === "molotov" || g.type === "incendiary") {
        if (!g.remote)
          fires.push({ x:pos.x, z:pos.z, until:game.time + 6, tick:0, owner:g.owner });
      }
      scene.remove(g.mesh); grenades.splice(i, 1);
    }
  }
  var smokeInside = 0;
  for (var s = smokes.length - 1; s >= 0; s--) {
    var sm = smokes[s], left = sm.until - game.time;
    if (left <= 0) { scene.remove(sm.mesh); smokes.splice(s, 1); continue; }
    var age = game.time - (sm.born || game.time);
    var grow = clamp(age / 0.8, 0.35, 1);
    sm.mesh.scale.set(grow, 0.5 + 0.5 * grow, grow);
    var fade = left < 2 ? left / 2 : 1;
    /* HE holes: puffs near a hole shrink/fade and get pushed aside,
       then refill as the hole strength decays */
    sm.holes = (sm.holes || []).filter(function (h) {
      return game.time < h.until;
    });
    sm.mesh.children.forEach(function (m) {
      var base = m.userData.puff;
      if (!base) { m.material.opacity = 0.98 * fade; return; }
      var inf = 0, pushX = 0, pushZ = 0;
      sm.holes.forEach(function (h) {
        var str = smokeHoleStrength(h);
        if (str <= 0) return;
        var hx = (h.x - sm.x) / grow, hz = (h.z - sm.z) / grow;
        var d = Math.hypot(base.bx - hx, base.bz - hz);
        var reach = (h.r + base.br * 0.7) / grow;
        var k = clamp(1 - d / reach, 0, 1) * str;
        if (k > inf) {
          inf = k;
          var pd = d || 1;
          pushX = (base.bx - hx) / pd; pushZ = (base.bz - hz) / pd;
        }
      });
      var sc = 1 - 0.85 * inf;
      m.scale.set(sc, 0.78 * sc, sc);
      m.position.set(base.bx + pushX * inf * 0.9, base.by,
                     base.bz + pushZ * inf * 0.9);
      m.material.opacity = 0.98 * fade * (1 - 0.93 * inf);
    });
    var eyeX = takeover.spectate ? takeover.spectate.group.position.x : player.pos.x;
    var eyeZ = takeover.spectate ? takeover.spectate.group.position.z : player.pos.z;
    var sd = Math.hypot(eyeX - sm.x, eyeZ - sm.z);
    if (sd < sm.r + 0.6) {
      var insideAmt = clamp(1 - sd / (sm.r + 0.6), 0, 1) * fade;
      sm.holes.forEach(function (h) {
        var hd = Math.hypot(eyeX - h.x, eyeZ - h.z);
        if (hd < h.r)
          insideAmt *= 1 - 0.85 * smokeHoleStrength(h) *
            clamp(1 - hd / h.r, 0, 1);
      });
      smokeInside = Math.max(smokeInside, insideAmt);
    }
  }
  var so = $("smokeOverlay");
  if (so) so.style.opacity = game.mode === "playing" ? smokeInside.toFixed(2) : 0;
  for (var f = fires.length - 1; f >= 0; f--) {
    var fire = fires[f];
    if (game.time > fire.until) { fires.splice(f, 1); continue; }
    burst(new THREE.Vector3(fire.x + rand(-2, 2), 0.25, fire.z + rand(-2, 2)), 3, 1.1, 2.2);
    fire.tick -= dt;
    if (fire.tick <= 0) {
      fire.tick = 0.25;
      bots.concat(remoteBot.active ? [remoteBot] : []).forEach(function (b) {
        if (!b.active || !b.alive) return;
        if (Math.hypot(b.group.position.x - fire.x, b.group.position.z - fire.z) < 3.1) {
          recordDamage(b, fire.owner, 9);
          b.hp -= 9; drawBar(b);
          if (window.__mpOnHit) window.__mpOnHit(b, 9, false);
          if (b.hp <= 0) killBot(b, false,
            fire.owner && fire.owner !== "player" && !isControlled(fire.owner)
              ? fire.owner : null);
        }
      });
      if (player.alive &&
          Math.hypot(player.pos.x - fire.x, player.pos.z - fire.z) < 3.1)
        damagePlayer(6, null);
    }
  }
  if (decoy) {
    if (game.time > decoy.until) decoy = null;
    else if (game.time >= decoy.next) {
      decoy.next = game.time + rand(0.35, 0.8);
      sfx.botShot(Math.hypot(player.pos.x - decoy.x, player.pos.z - decoy.z));
      tracer(new THREE.Vector3(decoy.x, 0.5, decoy.z),
        new THREE.Vector3(decoy.x + rand(-6, 6), rand(1, 2.5), decoy.z + rand(-6, 6)), 0xff9a5e);
    }
  }
  flashA = Math.max(0, flashA - dt * 0.45);
  el.flashOverlay.style.opacity = flashA;
}

/* ---------- C4 bomb: T plants at A/B, CT defuses ---------- */
var bomb = { state:"carried", site:null, x:0, z:0, timer:35, plantProgress:0,
             defuseProgress:0, beepT:0, wasPlanted:false, planting:false,
             carrier:"player", defusingBy:null, playerDefusing:false,
             defuseGraceUntil:0 };
function playerHasBomb() {
  if (isCT()) return false;
  if (takeover.active) return bomb.carrier === takeover.mate;
  return bomb.carrier === "player" && player.alive;
}
function bombCarrierMate() {
  return bomb.carrier && typeof bomb.carrier === "object" ? bomb.carrier : null;
}
/* C4 changes hands when its carrier falls: your death hands it to a
   teammate, that teammate's death (AI or with you inside) hands it
   to the next living one — enter him with E and you plant as him. */
function passBombToMate() {
  if (isCT() || bomb.state !== "carried") return null;
  var next = livingMates()[0] || null;
  mates.forEach(function (m) { m.hasBomb = m === next; });
  bomb.carrier = next || "player";
  return next;
}
var bombMesh = new THREE.Group();
(function buildBomb() {
  var body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.3), mat(0x2e3438));
  body.position.y = 0.1; bombMesh.add(body);
  for (var i = 0; i < 3; i++) {
    var stick = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8), mat(0xb03a2a));
    stick.rotation.z = Math.PI / 2;
    stick.position.set(0, 0.23, -0.1 + i * 0.1);
    bombMesh.add(stick);
  }
  var screen = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.12),
    new THREE.MeshBasicMaterial({ color:0x57d977 }));
  screen.position.set(0.08, 0.2, 0); bombMesh.add(screen);
  var led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8),
    new THREE.MeshBasicMaterial({ color:0xff2a1a }));
  led.position.set(-0.14, 0.22, 0.1); led.name = "led"; bombMesh.add(led);
  bombMesh.visible = false;
  scene.add(bombMesh);
})();
function siteAt(x, z) {
  for (var i = 0; i < SITES.length; i++)
    if (Math.hypot(x - SITES[i].x, z - SITES[i].z) < ms(4.3)) return SITES[i];
  return null;
}
function resetBomb() {
  bomb.state = "carried"; bomb.site = null; bomb.timer = 35;
  bomb.plantProgress = 0; bomb.defuseProgress = 0; bomb.beepT = 0;
  bomb.wasPlanted = false; bomb.planting = false;
  bomb.defusingBy = null; bomb.playerDefusing = false;
  bomb.defuseGraceUntil = 0;
  /* T player carries the C4; as CT an enemy terrorist bot carries it */
  bomb.carrier = isCT() ? "enemy" : "player";
  bombMesh.visible = false;
  bots.concat(mates).forEach(function (b) {
    b.defusing = false; b.hasBomb = false; b.group.scale.y = 1;
  });
}
/* the teammate who should defuse: closest living mate — unless you
   are standing on the bomb yourself, then it's your job (hold E) */
function mateDefuser() {
  if (bomb.state !== "planted") return null;
  if (player.alive &&
      Math.hypot(player.pos.x - bomb.x, player.pos.z - bomb.z) < 3.5) return null;
  var best = null, bd = 999;
  mates.forEach(function (m) {
    if (!m.active || !m.alive || isControlled(m)) return;
    var d = Math.hypot(m.group.position.x - bomb.x, m.group.position.z - bomb.z);
    if (d < bd) { bd = d; best = m; }
  });
  return best;
}
function updateBombHUD() {
  if (!el.bombStatus) return;
  /* Objective banner removed: it covered the phone screen.
     Plant/defuse progress bar below stays. */
  el.bombStatus.style.display = "none";
  var show = game.mode === "playing";
  if (!show) { el.plantBar.style.display = "none"; return; }
  if (bomb.state === "planted") {
    var near = player.alive &&
      Math.hypot(player.pos.x - bomb.x, player.pos.z - bomb.z) < 2.3;
    el.bombStatus.className = "plate planted";
    el.bombStatus.textContent = "BOMB PLANTED AT " + bomb.site + " · " +
      Math.ceil(bomb.timer) + "s" +
      (bomb.defusingBy ? " · DEFUSING: " + bomb.defusingBy + "!"
       : isCT() ? (near ? " · ȚINE E = DEFUSE (" + (inv.defuseKit ? "5s cu kit" : "10s fără kit") + ")"
                        : " · MERGI LA BOMBĂ + ȚINE E")
       : " · APĂRĂ BOMBA");
  } else if (bomb.state === "carried" && playerHasBomb() && player.alive) {
    var site = siteAt(player.pos.x, player.pos.z);
    el.bombStatus.className = "plate" + (site ? " ready" : "");
    el.bombStatus.textContent = site
      ? "SITE " + site.name + " · ȚINE E · PLANTEAZĂ C4"
      : "C4 · 5 = BOMBĂ · PLANTEAZĂ LA A SAU B";
  } else if (bomb.state === "carried" && isCT()) {
    el.bombStatus.className = "plate";
    el.bombStatus.textContent = "APĂRĂ A/B · TERRORIȘTII VIN CU C4 · KIT: " +
      (inv.defuseKit ? "✓ DEFUSE 5s" : "✗ $400 ÎN SPAWN (B)");
  } else if (bomb.state === "carried" && bombCarrierMate()) {
    el.bombStatus.className = "plate";
    el.bombStatus.textContent = bombCarrierMate().name.toUpperCase() +
      " ARE C4 · PLANTEAZĂ LA A/B" +
      (takeover.spectate === bombCarrierMate() ? " · E = INTRI ÎN EL" : "");
  } else {
    el.bombStatus.style.display = "none";
  }
  if (bomb.planting) {
    el.plantBar.style.display = "block";
    el.plantLabel.textContent = "PLANTING C4…";
    el.plantFill.className = "";
    el.plantFill.style.width = (bomb.plantProgress * 100) + "%";
  } else if (bomb.state === "planted" && bomb.defuseProgress > 0) {
    el.plantBar.style.display = "block";
    el.plantLabel.textContent = bomb.playerDefusing
      ? "DEFUSING… (" + (inv.defuseKit ? "KIT · 5s" : "FĂRĂ KIT · 10s") + ")"
      : (bomb.defusingBy || "BOT") + " DEFUSING…";
    el.plantFill.className = "defuse";
    el.plantFill.style.width = (bomb.defuseProgress * 100) + "%";
  } else {
    el.plantBar.style.display = "none";
  }
}
/* planter: "player", or a bot/mate object. Plant reward +$300. */
function plantBombAt(site, x, z, planter) {
  creditMvpPlant(planter);
  bomb.state = "planted"; bomb.site = site.name; bomb.wasPlanted = true;
  bomb.x = x; bomb.z = z; bomb.timer = 35; bomb.beepT = 0;
  bomb.planting = false; bomb.plantProgress = 0; bomb.defuseProgress = 0;
  bomb.carrier = null; bomb.defusingBy = null; bomb.playerDefusing = false;
  bots.concat(mates).forEach(function (b) { b.hasBomb = false; b.plantT = 0; });
  bombMesh.position.set(bomb.x, 0, bomb.z);
  bombMesh.rotation.y = planter === "player" ? player.yaw : planter.yaw;
  bombMesh.visible = true;
  tone(880, 0.09, 0.2, "square"); tone(880, 0.09, 0.2, "square", 0.16);
  tone(1320, 0.14, 0.22, "square", 0.32);
  var mine = planter === "player" || planter.team === "mate";
  var who = planter === "player"
    ? (takeover.active ? takeover.mate.name + " (tu)" : game.username)
    : planter.name;
  if (planter === "player") addMoney(300);   /* in a bot: the bot's $300 */
  else creditBot(planter, 300);
  if (mine) {
    showBanner("BOMB PLANTED", "SITE " + site.name + " · DEFEND IT · +$300", 2.2, "#ff6a4d");
  } else {
    showBanner("BOMB PLANTED", "TERRORISTS AT SITE " + site.name +
      " · DEFUSEAZĂ: ȚINE E PE BOMBĂ", 2.4, "#ff2a1a");
  }
  killfeed('<span class="' + (mine ? "you" : "bot") + '">' + who +
    '</span> planted the bomb at <span class="hs">' + site.name + "</span>");
  bots.concat(mates).forEach(function (b) { b.repath = 0; });
  if (planter === "player") {
    var back = (inv.last && WEAPONS[inv.last]) ? inv.last : (inv.primary || inv.secondary);
    if (!switchWeapon(back)) switchWeapon(inv.secondary);
  }
  updateHUD();
}
function plantBomb(site) {
  plantBombAt(site, player.pos.x, player.pos.z, "player");
  if (window.__mpOnPlant) window.__mpOnPlant(site);
}
/* C4 blast, CS2-style: lethal inside ~14m, heavy falloff 14-22m,
   nothing beyond. HP color preview uses this exact function. Both teams take it. Host/solo applies the damage
   authoritatively; the guest only plays the visual locally and gets
   his own damage as a hit event, his bots via the host snapshot. */
function bombBlastDamage(dist) {
  if (dist <= 14) return 500;
  if (dist >= 22) return 0;
  return Math.round(95 * (22 - dist) / 8);
}
var bombKiller = { team:"enemy", name:"💣 C4", kills:0, money:0 };
function explodeBomb() {
  if (bomb.state !== "planted") return;
  bomb.state = "exploded";
  bomb.defusingBy = null; bomb.playerDefusing = false;
  var pos = new THREE.Vector3(bomb.x, 0.8, bomb.z);
  burst(pos, 90, 8, 2);
  burst(pos, 50, 4.5, 1.2);
  noiseBurst(0.9, 700, 0.95); tone(55, 0.9, 0.7, "triangle", 0, 30);
  muzzleLight.position.copy(pos); muzzleLight.intensity = 8;
  flashA = Math.max(flashA, 0.55);
  bombMesh.visible = false;
  var guest = window.__mpIsGuest && window.__mpIsGuest();
  if (!guest) {
    var blast = function (x, z) {
      return bombBlastDamage(Math.hypot(x - bomb.x, z - bomb.z));
    };
    /* enemy bots + the friend (remoteBot): the friend's damage is
       also queued to his client so he dies on his own screen too.
       A bot the guest is driving (mpControlled) is represented by
       remoteBot, so it is skipped here to avoid double damage. */
    bots.concat(window.__mpActive && remoteBot.active ? [remoteBot] : [])
      .forEach(function (b) {
        if (!b.active || !b.alive || b.mpControlled) return;
        var dmg = blast(b.group.position.x, b.group.position.z);
        if (!dmg) return;
        b.hp -= dmg; drawBar(b);
        if (b.isRemote && window.__mpQueueHit)
          window.__mpQueueHit(dmg, "💣 C4", { bomb:true });
        if (b.hp <= 0 && (!b.isRemote || dmg >= 500)) killBot(b, false, bombKiller);
        else if (b.isRemote && b.hp <= 0) b.hp = 1; /* armor may save him; died event decides */
      });
    mates.forEach(function (m) {
      if (!m.active || !m.alive || isControlled(m)) return;
      var dmg = blast(m.group.position.x, m.group.position.z);
      if (dmg) damageMate(m, dmg, bombKiller, { bomb:true, syncFeed:!!window.__mpActive });
    });
    if (player.alive) {
      var pdmg = blast(player.pos.x, player.pos.z);
      if (pdmg) damagePlayer(pdmg, bombKiller, { bomb:true });
    }
  }
  /* explosion = Terrorists win the round, whichever side you picked */
  endRound(isCT() ? "bots" : "you", "BOMB EXPLODED",
    "SITE " + bomb.site + " DESTROYED", 3500);
}
function updateBomb(dt) {
  bomb.planting = false;
  bomb.playerDefusing = false;
  if (game.mode === "playing" && game.phase === "live" && !buyOpen) {
    if (bomb.state === "carried" && playerHasBomb() && player.alive) {
      var site = siteAt(player.pos.x, player.pos.z);
      if (site && keys["e"] && !takeover.eBlock && player.grounded) {
        if (inv.current !== "bomb") switchWeapon("bomb");
        bomb.planting = true;
        bomb.plantProgress += dt / 3.2;
        weapon.firing = false;
        if (bomb.plantProgress >= 1) plantBomb(site);
      } else {
        bomb.plantProgress = Math.max(0, bomb.plantProgress - dt * 0.8);
      }
    } else if (bomb.state === "planted") {
      bomb.timer -= dt;
      bomb.beepT -= dt;
      var interval = bomb.timer > 20 ? 1 : bomb.timer > 10 ? 0.5 :
                     bomb.timer > 5 ? 0.25 : 0.12;
      if (bomb.beepT <= 0) {
        bomb.beepT = interval;
        tone(1560, 0.06, 0.16, "square");
        var led = bombMesh.getObjectByName("led");
        if (led) led.visible = !led.visible;
      }
      /* who is defusing? CT player holds E (5s kit / 10s no kit),
         a CT teammate bot (10s), or — when you play T — an enemy
         CT bot standing on the bomb (10s, no kit) */
      var defuser = null, rate = 0;
      bots.concat(mates).forEach(function (b) { b.defusing = false; });
      if (isCT()) {
        if (player.alive && keys["e"] && !takeover.eBlock && player.grounded &&
            Math.hypot(player.pos.x - bomb.x, player.pos.z - bomb.z) < 2.3) {
          defuser = "player";
          rate = 1 / (inv.defuseKit ? 5 : 10);
          bomb.playerDefusing = true;
          weapon.firing = false;
        } else if (!(window.__mpIsGuest && window.__mpIsGuest())) {
          var md = mateDefuser();
          if (md && Math.hypot(md.group.position.x - bomb.x,
                               md.group.position.z - bomb.z) < 1.7) {
            defuser = md; rate = 1 / 10;
          }
        }
      } else if (!(window.__mpIsGuest && window.__mpIsGuest())) {
        bots.forEach(function (b) {
          if (!defuser && b.active && b.alive && !(b.blindT > 0) &&
              Math.hypot(b.group.position.x - bomb.x, b.group.position.z - bomb.z) < 1.7)
            defuser = b;
        });
        rate = 1 / 10;
      }
      bomb.defusingBy = defuser === "player" ? game.username
        : defuser ? defuser.name : null;
      if (defuser) {
        if (defuser !== "player") defuser.defusing = true;
        bomb.defuseProgress += dt * rate;
        if (bomb.defuseProgress >= 1) {
          creditMvpDefuse(defuser);
          bomb.state = "defused";
          bombMesh.visible = false;
          bomb.defusingBy = null; bomb.playerDefusing = false;
          if (isCT()) {
            if (defuser === "player" && window.__mpOnDefuse) window.__mpOnDefuse();
            if (defuser === "player") addMoney(300);
            else creditBot(defuser, 300);
            endRound("you", "BOMB DEFUSED",
              (defuser === "player"
                ? (takeover.active ? takeover.mate.name.toUpperCase() + " (TU)" : "YOU")
                : defuser.name.toUpperCase()) +
              " DEFUSED · +$300 DEFUSE", 3500);
          } else {
            endRound("bots", "BOMB DEFUSED", defuser.name.toUpperCase() + " SAVED THE SITE");
          }
        }
      } else if (game.time > (bomb.defuseGraceUntil || 0)) {
        bomb.defuseProgress = 0;
      }
      if (bomb.state === "planted" && bomb.timer <= 0) explodeBomb();
    }
  }
  bots.concat(mates).forEach(function (b) { b.group.scale.y = b.defusing ? 0.8 : 1; });
  updateBombHUD();
}
/* ---------- HUD ---------- */
var el = {};
["hud","scoreYou","scoreBots","timer","roundLabel","aliveBar","takeoverPrompt","takeoverBtn",
 "takeoverTitle","takeoverSub","spectateNextBtn","controlChip","killfeed","healthNum","armorNum",
 "healthFill","ammoNum","reloadMsg","banner","bannerTitle","bannerSub","bannerMvp","hitmarker","dmgVin","lowHp",
 "crosshair","dmgDir","freezeChip","fpsNum","menu","pauseOverlay","endOverlay","pauseInfo","endKicker","endTitle","endSub",
 "stKills","stHead","stAcc","stScore","stMvp","joyBase","joyKnob","fireBtn","jumpBtn","reloadBtn","crouchBtn","scopeBtn",
 "soundBtn","pauseBtn","mouseHint","inspectBtn","buyOverlay","buyMoney","buyLoadout","buyGrid","buyBtn",
 "weaponName","moneyNum","nadeInfo","flashOverlay","bombStatus","plantBar","plantLabel",
 "plantFill","plantBtn","buyChip","toast","radar","scoreOverlay","scoreBody","scoreTitle","scoreBtn",
 "radioMenu","radioFeed","radioFoot"].forEach(function (id) { el[id] = $(id); });
var bannerT = 0, dmgVinA = 0, lastTimerSec = -1, lastZeusSec = 0;
function renderScoreboard() {
  if (!el.scoreBody) return;
  var modeLabel = game.matchType === "1v1" ? "1 VS 1" :
    game.matchType === "5v5" ? "5 VS 5" : "SOLO";
  el.scoreTitle.textContent = (MAP_NAMES[game.map] || "") + " · " + modeLabel +
    " · " + game.scoreYou + " — " + game.scoreBots;
  function row(name, k, a, d, mvps, money, cls, dead, extra) {
    return '<tr class="' + (dead ? "dead " : "") + (extra || "") +
      '"><td class="' + cls + '">' + escHtml(name) + "</td><td>" + k +
      "</td><td>" + a + "</td><td>" + d + "</td><td>" +
      (mvps ? "★" + mvps : "0") + "</td><td>" +
      moneyFmt(money) + "</td></tr>";
  }
  var html = '<table class="scoreTable"><tr><th>ECHIPA TA · ' +
    (isCT() ? "CT · FULAR ALBASTRU" : "T · FULAR ROȘU") + '</th><th>K</th><th>A</th><th>D</th><th>MVP</th><th>$</th></tr>';
  html += row(game.username + (takeover.active ? " (tu · mort)" : " (tu)"),
    game.kills, game.assists, game.deaths, game.mvps || 0, ownMoney(), "teamYou", !ownAlive());
  mates.forEach(function (m) {
    if (!m.active) return;
    html += row(m.name + (isControlled(m) ? " (tu acum)"
                           : takeover.spectate === m ? " (spectate)" : "") +
                (m.hasBomb && bomb.state === "carried" ? " 💣" : ""),
      m.kills, m.assists || 0, m.deaths, m.mvps || 0, m.money, "teamYou", !m.alive,
      isControlled(m) ? "controlled" : "");
  });
  html += '<tr><th>BOȚI · ' +
    (isCT() ? "T · FULAR ROȘU" : "CT · FULAR ALBASTRU") + '</th><th>K</th><th>A</th><th>D</th><th>MVP</th><th>$</th></tr>';
  if (window.__mpActive && remoteBot.active)
    html += row(remoteBot.name + " (prieten)", remoteBot.kills, remoteBot.assists || 0,
      remoteBot.deaths, remoteBot.mvps || 0, remoteBot.money || 0, "teamBots", !remoteBot.alive);
  bots.forEach(function (b) {
    if (window.__mpActive && window.__mpOppTakeover === b.i) return;
    if (b.active) html += row(b.name + (b.hasBomb && bomb.state === "carried" ? " 💣" : ""),
      b.kills, b.assists || 0, b.deaths, b.mvps || 0, b.money || 0, "teamBots", !b.alive);
  });
  html += "</table>";
  el.scoreBody.innerHTML = html;
}
function showScoreboard(on) {
  if (!el.scoreOverlay) return;
  if (on) renderScoreboard();
  el.scoreOverlay.classList.toggle("hidden", !on);
}
function showBanner(title, sub, dur, color, mvpText) {
  el.bannerTitle.textContent = title;
  el.bannerTitle.style.color = color || "#fff";
  el.bannerSub.textContent = sub || "";
  if (el.bannerMvp) {
    el.bannerMvp.textContent = mvpText || "";
    el.bannerMvp.style.display = mvpText ? "block" : "none";
  }
  el.banner.classList.add("on");
  bannerT = dur || 1.8;
}
var toastTimer = null;
function showToast(msg) {
  if (!el.toast) return;
  el.toast.textContent = msg;
  el.toast.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.toast.classList.remove("on"); }, 1900);
}
var slotEls = Array.prototype.slice.call(document.querySelectorAll(".slot"));
function setSlot(i, name, sub, active, empty) {
  var b = slotEls[i];
  if (!b) return;
  b.querySelector(".sname").textContent = name;
  b.querySelector(".ssub").textContent = sub;
  b.classList.toggle("active", !!active);
  b.classList.toggle("empty", !!empty);
}
function updateSlots() {
  setSlot(0, inv.primary && WEAPONS[inv.primary] ? WEAPONS[inv.primary].name : "—",
    inv.primary ? (inv.current === inv.primary ? weapon.ammo + " gloanțe" : "ARMĂ") : "ARMĂ · B",
    inv.current === inv.primary, !inv.primary);
  setSlot(1, WEAPONS[inv.secondary] ? WEAPONS[inv.secondary].name : (isCT() ? "USP-S" : "Glock-18"),
    inv.current === inv.secondary ? weapon.ammo + " gloanțe" : "PISTOL",
    inv.current === inv.secondary, false);
  var zeusLeft = inv.zeus ? Math.ceil((inv.zeusReadyAt || 0) - game.time) : 0;
  setSlot(2, inv.current === "zeus" ? "Zeus x27" : "Butterfly",
    inv.current === "zeus" ? (zeusLeft > 0 ? "CHARGE " + zeusLeft + "s" : "ZEUS GATA")
      : inv.zeus ? (zeusLeft > 0 ? "ZEUS " + zeusLeft + "s" : "3 \u2192 ZEUS")
      : "EMERALD",
    inv.current === "knife" || inv.current === "zeus", false);
  var nades = ownedNades();
  if (nades.length) {
    if (!inv.nades[inv.selNade] || !NADE_SHORT[inv.selNade]) inv.selNade = nades[0];
    setSlot(3, (NADE_SHORT[inv.selNade] || "Grenadă") + " ×" + (inv.nades[inv.selNade] || 0),
      nades.map(function (k) { return NADE_CODE[k] + "×" + inv.nades[k]; }).join(" · "),
      inv.current === "grenade", false);
  } else {
    setSlot(3, "Grenadă", "— B", false, true);
  }
  if (isCT()) {
    setSlot(4, "Defuse",
      bomb.state === "planted" ? "E · " + (inv.defuseKit ? "5s" : "10s")
        : inv.defuseKit ? "KIT ✓ 5s" : "KIT — $400",
      !!bomb.playerDefusing, !inv.defuseKit);
  } else {
    var carrier = bombCarrierMate();
    setSlot(4, "Bombă",
      bomb.state === "planted" ? "PLANTATĂ " + bomb.site :
      playerHasBomb() ? "C4 · A/B" :
      carrier ? "C4 · " + carrier.name : "—",
      inv.current === "bomb", !playerHasBomb());
  }
}
/* While the C4 is planted the HP number/bar predict the blast at
   your current distance: GREEN = no damage, YELLOW = hurt but you
   survive, RED = the explosion kills you. Uses the exact blast
   falloff + your armor absorb, updated live as you move. */
var bombHpKey = "";
function updateBombHpColor(force) {
  if (!el.healthNum || !el.healthFill) return;
  var spec = takeover.spectate;
  var hp = spec ? spec.hp : player.hp;
  var armor = spec ? (spec.armor || 0) : player.armor;
  var alive = spec ? spec.alive : player.alive;
  var state = "";
  if (bomb.state === "planted" && alive && game.mode === "playing") {
    var bx = spec ? spec.group.position.x : player.pos.x;
    var bz = spec ? spec.group.position.z : player.pos.z;
    var dmg = bombBlastDamage(Math.hypot(bx - bomb.x, bz - bomb.z));
    if (!dmg) state = "safe";
    else {
      var helmet = spec ? !!(spec.inv && spec.inv.helmet) : !!inv.helmet;
      var absorbRate = armor > 0 ? (helmet ? 0.55 : 0.5) : 0;
      var hpLoss = dmg - Math.min(armor, dmg * absorbRate);
      state = hpLoss >= hp ? "die" : "hurt";
    }
  }
  var key = state + "|" + Math.ceil(hp);
  if (!force && key === bombHpKey) return;
  bombHpKey = key;
  var color = state === "safe" ? "#57d977"
            : state === "hurt" ? "#ffd34d"
            : state === "die" ? "#ff3b30" : "";
  el.healthNum.style.color = color;
  el.healthFill.style.background = color ||
    (hp <= 30 ? "#e8452c" : "#57d977");
}
var lastBuyChipKey = "";
function updateBuyChip() {
  var show = game.mode === "playing" && player.alive && !takeover.active &&
    game.buyTimeLeft > 0 &&
    inBuyZone() && (game.phase === "freeze" || game.phase === "live");
  var sec = Math.ceil(Math.max(0, game.buyTimeLeft));
  var key = show ? "on" + sec : "off";
  if (key === lastBuyChipKey) return;
  lastBuyChipKey = key;
  el.buyChip.style.display = show ? "block" : "none";
  if (show) el.buyChip.textContent = "BUY ZONE · B · 0:" + ("0" + sec).slice(-2);
}
function updateHUD() {
  var yl = document.getElementById("sideYouLbl"), bl = document.getElementById("sideBotsLbl");
  if (yl) yl.textContent = "YOU · " + (isCT() ? "CT" : "T");
  if (bl) bl.textContent = isCT() ? "T" : "CT";
  if (el.plantBtn) el.plantBtn.textContent = takeover.spectate ? "INTRĂ"
    : isCT() ? "DEFUSE" : "PLANT";
  el.scoreYou.textContent = game.scoreYou;
  el.scoreBots.textContent = game.scoreBots;
  el.roundLabel.textContent = (MAP_NAMES[game.map] || "DUST 2") + " · ROUND " + game.round + "/" + MAX_ROUNDS +
    " · FIRST TO " + WIN_ROUNDS;
  /* spectating: the vitals are the teammate's, not your corpse's */
  var spec = takeover.spectate;
  var dispHp = spec ? spec.hp : player.hp;
  var dispArmor = spec ? (spec.armor || 0) : player.armor;
  el.healthNum.textContent = Math.max(0, Math.ceil(dispHp));
  el.armorNum.textContent = Math.max(0, Math.ceil(dispArmor));
  el.healthFill.style.width = clamp(dispHp, 0, 100) + "%";
  el.healthFill.className = dispHp <= 30 ? "low" : "";
  el.healthFill.id = "healthFill";
  updateBombHpColor(true);
  el.ammoNum.textContent = inv.current === "zeus"
      ? (game.time < (inv.zeusReadyAt || 0)
          ? Math.ceil(inv.zeusReadyAt - game.time) + "s" : "1")
    : inv.current === "knife" ? "—" :
    inv.current === "grenade" ? "×" + inv.nades[inv.selNade] :
    inv.current === "bomb" ? "C4" : weapon.ammo;
  el.ammoNum.className = weapon.ammo === 0 && WEAPONS[inv.current] &&
    inv.current !== "knife" ? "empty" : "";
  el.ammoNum.id = "ammoNum";
  var cw = curWeapon();
  var coarseHud = window.matchMedia && window.matchMedia("(pointer:coarse)").matches;
  el.weaponName.textContent = inv.current === "grenade"
    ? cw.name.toUpperCase() + " · 4 = ALTĂ GRENADĂ"
    : inv.current === "bomb" ? "BOMBĂ C4 · ȚINE E LA A/B"
    : cw.name.toUpperCase() + " · " +
      (inv.current === "zeus"
        ? (game.time < (inv.zeusReadyAt || 0) ? "SE ÎNCARCĂ" : "GATA · CLICK = ZAP")
       : cw.scope ? (scopeLevel > 0 ? "SCOPED" :
           (coarseHud ? "SCOPE BUTTON · NO CROSSHAIR" : "RIGHT-CLICK SCOPE · NO CROSSHAIR"))
       : cw.cls === "melee" ? "MELEE $1500" : cw.auto ? "AUTO" : "SEMI");
  if (el.scopeBtn) el.scopeBtn.style.opacity = cw.scope ? "1" : "0.45";
  el.moneyNum.textContent = moneyFmt(spec ? spec.money : inv.money);
  if (spec && spec.inv) {
    var specW = WEAPONS[spec.inv.primary || spec.inv.secondary];
    el.weaponName.textContent = "SPECTATE " + spec.name.toUpperCase() +
      (specW ? " · " + specW.name.toUpperCase() : "");
    el.ammoNum.textContent = specW ? specW.mag : "—";
  }
  var nades = ownedNades();
  el.nadeInfo.textContent = nades.length
    ? "4 GRENADĂ: " + nades.map(function (k) {
        return (k === inv.selNade ? "[" : "") + NADE_SHORT[k] + "×" + inv.nades[k] +
          (k === inv.selNade ? "]" : "");
      }).join(" · ") + (nades.length > 1 ? " · apasă 4 iar" : "")
    : "";
  updateSlots();
  updateBuyChip();
  el.reloadMsg.textContent = weapon.reloading > 0 ? "RELOADING…" :
    (weapon.ammo === 0 && cw.mag > 1 ? (coarseHud ? "TAP RELOAD" : "PRESS R TO RELOAD") : "");
  el.lowHp.style.opacity = ((player.alive || spec) && dispHp <= 30) ? 0.75 : 0;
  renderAliveBar();
  updateTakeoverUI();
}
/* Top centre: who is still alive on BOTH teams, live. Dead greyed
   out, you ringed green, the bot you are inside lit gold, the one
   you spectate ringed white. */
var aliveBarKey = "";
function renderAliveBar() {
  if (!el.aliveBar) return;
  var you = [{ name:game.username + " (tu)", alive:ownAlive(),
               hp:ownAlive() ? player.hp : 0, cls:"you", bomb:playerHasBomb() && !takeover.active }];
  mates.forEach(function (m) {
    if (m.active) you.push({ name:m.name + (isControlled(m) ? " ▶TU" : ""),
      alive:m.alive, hp:m.alive ? (isControlled(m) ? player.hp : m.hp) : 0,
      cls:isControlled(m) ? "controlled"
          : takeover.spectate === m ? "spectating" : "",
      bomb:m.hasBomb && bomb.state === "carried" });
  });
  var foe = [];
  if (window.__mpActive && remoteBot.active)
    foe.push({ name:remoteBot.name, alive:remoteBot.alive,
      hp:remoteBot.alive ? remoteBot.hp : 0, cls:"enemy",
      bomb:false });
  bots.forEach(function (b) {
    if (window.__mpActive && window.__mpOppTakeover === b.i) return;
    if (b.active) foe.push({ name:b.name, alive:b.alive,
      hp:b.alive ? b.hp : 0, cls:"enemy",
      bomb:b.hasBomb && bomb.state === "carried" });
  });
  var key = (isCT() ? "CT" : "T") + "|" +
    you.concat(foe).map(function (e) {
      return e.name + (e.alive ? Math.ceil(e.hp) : "x") + e.cls + (e.bomb ? "B" : "");
    }).join(",");
  if (key === aliveBarKey) return;
  aliveBarKey = key;
  function rowHtml(label, list) {
    return '<div class="aliveRow"><span class="aliveLbl">' + label + "</span>" +
      list.map(function (e) {
        return '<span class="achip ' + e.cls + (e.alive ? "" : " dead") + '">' +
          '<span class="aname">' + escHtml(e.name) + (e.bomb ? " 💣" : "") +
          '</span><i class="ahp" style="width:' +
          clamp(e.hp, 0, 100) + '%"></i></span>';
      }).join("") + "</div>";
  }
  el.aliveBar.innerHTML = rowHtml(isCT() ? "CT" : "T", you) +
                          rowHtml(isCT() ? "T" : "CT", foe);
}
function killfeed(html, opts) {
  if (window.__mpOnKillfeed) window.__mpOnKillfeed(html, opts);
  var d = document.createElement("div");
  d.innerHTML = html;
  el.killfeed.appendChild(d);
  while (el.killfeed.children.length > 4) el.killfeed.removeChild(el.killfeed.firstChild);
  setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 3600);
}
var noscopeTimer = null;
function showNoScopePop() {
  var pop = $("noscopePop");
  if (!pop) return;
  pop.classList.remove("on");
  void pop.offsetWidth;              /* restart the pop animation */
  pop.classList.add("on");
  clearTimeout(noscopeTimer);
  noscopeTimer = setTimeout(function () { pop.classList.remove("on"); }, 1550);
  tone(880, 0.12, 0.22, "square"); tone(1320, 0.16, 0.22, "square", 0.09);
}
var hitmarkTimer = null;
function showHitmarker(kill, dmg) {
  el.hitmarker.className = "show" + (kill ? " kill" : "");
  var dn = el.hitmarker.querySelector(".dmgNum");
  if (!dn) { dn = document.createElement("span"); dn.className = "dmgNum";
    el.hitmarker.appendChild(dn); }
  dn.textContent = dmg ? "-" + Math.round(dmg) : "";
  clearTimeout(hitmarkTimer);
  hitmarkTimer = setTimeout(function () { el.hitmarker.className = ""; }, kill ? 260 : 130);
}

/* ---------- bot takeover: spectate -> E -> play as the bot ---------- */
var takeoverUiKey = "";
function canTakeover() {
  return game.mode === "playing" && combatPhase() &&
    !takeover.active && !player.alive && !buyOpen && !orientationHold &&
    !!takeover.spectate && takeover.spectate.active && takeover.spectate.alive;
}
function refreshMateVisibility() {
  mates.forEach(function (m) {
    m.group.visible = m.active && !isControlled(m) && takeover.spectate !== m;
    if (isControlled(m) || takeover.spectate === m) m.bar.visible = false;
  });
}
function pickSpectate(afterIdx) {
  var alive = livingMates();
  if (!alive.length) return null;
  if (afterIdx !== undefined && afterIdx !== null) {
    for (var i = 1; i <= mates.length; i++) {
      var m = mates[(afterIdx + i) % mates.length];
      if (m.active && m.alive) return m;
    }
    return alive[0];
  }
  var carrier = bombCarrierMate();
  if (carrier && carrier.alive) return carrier;
  if (bomb.state === "planted" && isCT()) {
    var md = mateDefuser();
    if (md) return md;
  }
  return alive[0];
}
function setSpectate(m) {
  takeover.spectate = m && m.active && m.alive ? m : null;
  refreshMateVisibility();
  updateTakeoverUI();
  renderAliveBar();
}
function cycleSpectate() {
  if (!takeover.spectate || takeover.active) return;
  var next = pickSpectate(mates.indexOf(takeover.spectate));
  if (next && next !== takeover.spectate) {
    setSpectate(next);
    sfx.click();
    showToast("Spectate: " + next.name + " · E = intri în el");
  }
}
function updateTakeoverUI() {
  if (document.body) {
    document.body.classList.toggle("spectating", !!takeover.spectate);
    document.body.classList.toggle("controlling", !!takeover.active);
  }
  if (!el.takeoverPrompt) return;
  var showPrompt = canTakeover();
  var key = (showPrompt ? "P" + takeover.spectate.name : "") + "|" +
    (takeover.active ? "C" + takeover.mate.name +
      (playerHasBomb() ? "B" : "") + (inv.defuseKit ? "K" : "") : "");
  if (key === takeoverUiKey) return;
  takeoverUiKey = key;
  el.takeoverPrompt.classList.toggle("on", showPrompt);
  if (showPrompt) {
    var coarse = window.matchMedia &&
      window.matchMedia("(pointer:coarse)").matches;
    el.takeoverTitle.textContent = (coarse ? "INTRĂ ÎN " : "Apasă E ca să intri în ") +
      takeover.spectate.name;
    el.takeoverSub.textContent = "Joci în locul lui runda asta · banii și arma rămân la " +
      takeover.spectate.name + (coarse ? " · › = alt coechipier" : " · Q = alt coechipier");
  }
  var showChip = takeover.active && game.mode === "playing";
  el.controlChip.classList.toggle("on", showChip);
  if (showChip) {
    el.controlChip.textContent = "🎮 Ești în " + takeover.mate.name +
      " · arma și banii rămân la " + takeover.mate.name +
      (playerHasBomb() ? " · ai C4 — ține E la A/B"
       : isCT() && bomb.state === "planted"
         ? (inv.defuseKit ? " · ai defuse kit (5s)" : " · fără kit, defuse 10s")
         : "");
  }
  if (el.plantBtn) el.plantBtn.textContent = takeover.spectate ? "INTRĂ"
    : isCT() ? "DEFUSE" : "PLANT";
}
function enterBot(mate) {
  mate = mate || takeover.spectate;
  if (!mate || !mate.active || !mate.alive || takeover.active ||
      game.mode !== "playing" || !combatPhase() || player.alive)
    return false;
  ensureMateLoadout(mate);
  /* your own dead account is parked untouched until next round */
  takeover.ownInv = inv;
  takeover.ownMags = mags;
  takeover.ownArmor = player.armor;
  takeover.active = true;
  takeover.mate = mate;
  takeover.spectate = null;
  inv = mate.inv;
  mags = mate.mags || (mate.mags = {});
  player.pos.set(mate.group.position.x, 0, mate.group.position.z);
  player.vel.set(0, 0, 0); player.vy = 0; player.jumpY = 0;
  player.grounded = true; player.crouch = false; player.shake = 0;
  player.yaw = mate.yaw + Math.PI;
  player.pitch = 0;
  player.hp = mate.hp;
  player.armor = mate.armor || 0;
  player.alive = true;
  if (inv.current === "bomb" && !playerHasBomb())
    inv.current = inv.primary || inv.secondary;
  if (inv.current === "grenade" && !ownedNades().length)
    inv.current = inv.primary || inv.secondary;
  var w = curWeapon();
  weapon.mag = w.mag || 0;
  weapon.ammo = WEAPONS[inv.current]
    ? (mags[inv.current] !== undefined ? mags[inv.current] : w.mag) : 0;
  weapon.reloading = 0; weapon.firing = false; weapon.nextShot = 0;
  /* the E that got you in must not instantly plant/defuse */
  keys["e"] = false;
  takeover.eBlock = true;
  /* mid-plant / mid-defuse progress survives the swap briefly */
  if (mate.plantT > 0 && playerHasBomb())
    bomb.plantProgress = Math.max(bomb.plantProgress, mate.plantT / 3.2);
  if (mate.defusing && bomb.state === "planted")
    bomb.defuseGraceUntil = game.time + 1.4;
  mate.defusing = false; mate.plantT = 0;
  setScope(0);
  applyWeaponView();
  refreshMateVisibility();
  showBanner("EȘTI ÎN " + mate.name.toUpperCase(),
    w.name.toUpperCase() + " · " + Math.ceil(player.hp) + " HP · " +
    Math.ceil(player.armor) + " ARMOR · " + moneyFmt(mate.money) + " AI LUI",
    1.7, "#ffd34d");
  killfeed('<span class="you">' + game.username + '</span> a intrat în <span class="you">' +
    mate.name + "</span>");
  sfx.kill();
  updateHUD();
  return true;
}
function tryTakeover() {
  if (!canTakeover()) return false;
  initAudio();
  return enterBot(takeover.spectate);
}
/* park the bot's body state back on the bot, restore your own
   (dead) inventory exactly as it was when you fell */
function restoreOwnInventory() {
  if (!takeover.active) return;
  var mate = takeover.mate;
  if (mate) {
    mate.hp = Math.max(0, player.hp);
    mate.armor = Math.max(0, player.armor);
    if (mate.mags && inv.current) mate.mags[inv.current] = weapon.ammo;
    if (mate.inv) mate.inv.money = mate.money;
    mate.group.position.set(player.pos.x, 0, player.pos.z);
    mate.yaw = player.yaw + Math.PI;
    mate.group.rotation.y = mate.yaw;
  }
  inv = takeover.ownInv || inv;
  mags = takeover.ownMags || {};
  player.armor = takeover.ownArmor || 0;
  takeover.active = false;
  takeover.mate = null;
  takeover.ownInv = null;
  takeover.ownMags = null;
  refreshMateVisibility();
}
function clearTakeover() {
  restoreOwnInventory();
  takeover.spectate = null;
  takeover.eBlock = false;
  refreshMateVisibility();
  updateTakeoverUI();
}

/* ---------- match flow ---------- */
/* ---------- lanes: bots split in different directions ----------
   Every round the lanes are shuffled: each enemy holds / pushes /
   rotates on a different lane (Long, Short, Mid, Tunnels...), and
   each teammate attacks down a different lane — nobody all-in-one-
   direction unless the player radios them together. */
function shuffledIdx(n) {
  var a = [], i, j, t;
  for (i = 0; i < n; i++) a.push(i);
  for (i = n - 1; i > 0; i--) {
    j = (Math.random() * (i + 1)) | 0; t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function laneDefs() {
  var lanes = game.map === "mirage" ? [
    { id:"palace", name:"Palace/Ramp A", site:0,
      mateRoute:[{x:12,z:10},{x:7,z:14},{x:6.5,z:22}],
      enemyHold:{x:-2,z:19}, enemyFace:{x:9,z:20},
      enemyPush:{x:7,z:22}, enemyPushFace:{x:16,z:12} },
    { id:"connector", name:"Mid/Connector", site:0,
      mateRoute:[{x:-2,z:-1},{x:-4,z:8},{x:-8,z:13}],
      enemyHold:{x:-8,z:13.5}, enemyFace:{x:-4,z:0},
      enemyPush:{x:-4,z:1}, enemyPushFace:{x:12,z:-2} },
    { id:"apps", name:"B Apartments", site:1,
      mateRoute:[{x:12,z:-18},{x:-2,z:-18}],
      enemyHold:{x:-17,z:-19}, enemyFace:{x:4,z:-18},
      enemyPush:{x:8,z:-18}, enemyPushFace:{x:22,z:-14} },
    { id:"bshort", name:"B Short", site:1,
      mateRoute:[{x:-5,z:-4},{x:-5,z:-12}],
      enemyHold:{x:-10,z:-16.5}, enemyFace:{x:-5,z:-8},
      enemyPush:{x:-5,z:-5}, enemyPushFace:{x:8,z:-2} },
    { id:"mid", name:"Mid", site:0,
      mateRoute:[{x:8,z:-2},{x:-2,z:-1},{x:-4,z:8}],
      enemyHold:{x:-2.5,z:-3}, enemyFace:{x:14,z:-2},
      enemyPush:{x:9,z:-2}, enemyPushFace:{x:23,z:4} }
  ] : [
    { id:"long", name:"Long A", site:0,
      mateRoute:[{x:23.5,z:8},{x:23.5,z:-4}],
      enemyHold:{x:24,z:-6.5}, enemyFace:{x:24,z:12},
      enemyPush:{x:23.5,z:7}, enemyPushFace:{x:10,z:20} },
    { id:"short", name:"Short/Catwalk", site:0,
      mateRoute:[{x:0,z:-5},{x:5.5,z:-12.5},{x:9,z:-13.5}],
      enemyHold:{x:10.5,z:-14.5}, enemyFace:{x:3,z:-9},
      enemyPush:{x:1,z:-6}, enemyPushFace:{x:0,z:14} },
    { id:"mid", name:"Mid Doors", site:0,
      mateRoute:[{x:0,z:-5},{x:0,z:-12}],
      /* CT holds WEST of the doors, behind the wall segment — NOT
         dead-center in the T-spawn sightline through the gap, where
         he was a free first kill. He peeks the gap edge in short
         bursts, then ducks back behind the wall. */
      enemyHold:{x:-3.6,z:-12.4}, enemyFace:{x:0,z:8},
      enemyPeek:{x:-0.9,z:-11.8},
      enemyPush:{x:0,z:1}, enemyPushFace:{x:0,z:22} },
    { id:"tunnels", name:"B Tunnels", site:1,
      mateRoute:[{x:-23.5,z:10},{x:-23.5,z:-2}],
      enemyHold:{x:-23,z:-12}, enemyFace:{x:-23.5,z:6},
      enemyPush:{x:-23.5,z:8}, enemyPushFace:{x:-8,z:20} },
    { id:"bdoor", name:"B Door", site:1,
      mateRoute:[{x:0,z:-12},{x:-6,z:-15},{x:-10,z:-15}],
      enemyHold:{x:-14.5,z:-16.5}, enemyFace:{x:-8,z:-15},
      enemyPush:{x:-6,z:-15}, enemyPushFace:{x:0,z:-8} }
  ];
  /* authored in original layout units, scaled to the bigger map */
  lanes.forEach(function (l) {
    l.mateRoute.forEach(function (w) { w.x = ms(w.x); w.z = ms(w.z); });
    ["enemyHold","enemyFace","enemyPush","enemyPushFace","enemyPeek"]
      .forEach(function (k) {
        if (l[k]) { l[k].x = ms(l[k].x); l[k].z = ms(l[k].z); }
      });
  });
  return lanes;
}
/* peek/hide cycle for cover holds (Dust 2 mid): hide behind the
   wall a few seconds, peek the angle briefly, duck back. Called
   once per AI update; returns true while peeking out. */
function tickPeek(bot, dt) {
  if (!bot.peekPhase) { bot.peekPhase = "hide"; bot.peekPhaseT = rand(2.5, 4.5); }
  bot.peekPhaseT -= dt;
  if (bot.peekPhaseT <= 0) {
    if (bot.peekPhase === "hide") {
      bot.peekPhase = "peek"; bot.peekPhaseT = rand(1.3, 2.1);
    } else {
      bot.peekPhase = "hide"; bot.peekPhaseT = rand(2.5, 4.5);
    }
  }
  return bot.peekPhase === "peek";
}
function resetPeek(bot) {
  bot.peekPhase = "hide"; bot.peekPhaseT = rand(2.5, 4.5);
}
var SITE_OFFS = [[-2.5,2],[2.5,2],[0,3.2],[-3.5,-0.5]];
function routeToSite(mate, lane) {
  var site = SITES[lane.site], o = SITE_OFFS[mate.i % SITE_OFFS.length];
  var lat = [-0.8, 0.8, -0.4, 0.4][mate.i % 4];
  var route = lane.mateRoute.map(function (w) { return { x:w.x + lat, z:w.z }; });
  route.push({ x:site.x + ms(o[0]), z:site.z + ms(o[1]) });
  mate.faceX = lane.enemyHold.x; mate.faceZ = lane.enemyHold.z;
  return route;
}
function placeBots(count) {
  count = clamp(count | 0, 0, bots.length);
  var lanes = laneDefs(), order = shuffledIdx(lanes.length);
  var rolePool = count <= 1 ? [Math.random() < 0.5 ? "hold" : "push"]
    : count === 2 ? ["hold", "push"]
    : count === 3 ? ["hold", "hold", "push"]
    : count === 4 ? ["hold", "hold", "push", "rotate"]
    : ["hold", "hold", "hold", "push", "rotate"];
  var roleOrder = shuffledIdx(rolePool.length);
  /* enemy terrorists (you play CT) spawn together at T spawn and
     split down different lanes; one of them carries the C4 */
  var tOffs = [[0, 0], [-2.2, 1.6], [2.2, 1.6], [-3.6, 3.2], [3.6, 3.2]];
  var tfx = -Math.sin(T_SPAWN.yaw), tfz = -Math.cos(T_SPAWN.yaw);
  var trx = Math.cos(T_SPAWN.yaw), trz = -Math.sin(T_SPAWN.yaw);
  bots.forEach(function (b, i) {
    b.active = i < count;
    b.group.visible = b.active;
    b.alive = true; b.hp = b.maxHp = game.cfg.hp; b.deathT = 0;
    b.dmgBy = {}; b.flashBy = null; b.flashAt = -99;
    b.hasBomb = false; b.defusing = false; b.plantT = 0;
    /* split: a different lane each, shuffled every round */
    b.lane = order[i % lanes.length];
    b.laneDef = lanes[b.lane];
    var others = lanes.filter(function (l) { return l.site !== b.laneDef.site; });
    b.rotateLaneDef = others.length
      ? others[(Math.random() * others.length) | 0] : b.laneDef;
    b.role = rolePool[roleOrder[i % rolePool.length]] || "hold";
    b.aiT = 0; b.pushDelay = rand(5, 15); b.rotateAt = rand(20, 38);
    b.peekT = rand(2, 5); b.peekOff = 0; resetPeek(b); b.lastSeenT = -99;
    b.order = null;
    b.group.rotation.set(0, 0, 0);
    if (isCT()) {
      var o = tOffs[i % tOffs.length];
      b.group.position.set(T_SPAWN.x + trx * o[0] - tfx * o[1], 0,
                           T_SPAWN.z + trz * o[0] - tfz * o[1]);
      collide(b.group.position, 0.45);
      b.yaw = Math.atan2(tfx, tfz);
      b.route = routeToSite(b, b.laneDef);
      b.routeIdx = 0;
    } else {
      b.route = null; b.routeIdx = 0;
      var hold = b.laneDef.enemyHold;
      b.group.position.set(hold.x, 0, hold.z);
      collide(b.group.position, 0.45);
      b.yaw = Math.atan2(b.laneDef.enemyFace.x - hold.x,
                         b.laneDef.enemyFace.z - hold.z);
    }
    navReset(b); b.repath = rand(0.1, 0.7);
    b.group.position.y = 0;
    b.seeing = false; b.react = 0; b.burstLeft = 0; b.nextShot = 0; b.blindT = 0;
    b.flash.material.opacity = 0;
    drawBar(b);
  });
  if (isCT() && count > 0) {
    var carrier = bots[(Math.random() * count) | 0];
    carrier.hasBomb = true;
  }
  applySideColors();
}
function placeMates() {
  var n = mateCount();
  var offs = [[-2.2, 1.6], [2.2, 1.6], [-3.6, 3.2], [3.6, 3.2]];
  var lanes = laneDefs(), order = shuffledIdx(lanes.length);
  var sp = playerSpawn();
  mates.forEach(function (m, i) {
    m.active = i < n;
    m.group.visible = m.active && !isControlled(m) && takeover.spectate !== m;
    ensureMateLoadout(m, true);
    m.alive = true; m.hp = m.maxHp = 100; m.deathT = 0; m.plantT = 0;
    m.dmgBy = {}; m.flashBy = null; m.flashAt = -99;
    m.defusing = false; m.hasBomb = false;
    m.group.rotation.set(0, 0, 0);
    navReset(m); m.repath = rand(0.1, 0.7);
    m.group.position.y = 0;
    m.seeing = false; m.react = 0; m.burstLeft = 0; m.nextShot = 0; m.blindT = 0;
    resetPeek(m); m.holdIsLane = false;
    /* split: a different lane each, shuffled every round, until
       the player radios a different order */
    m.lane = order[i % lanes.length];
    m.laneDef = lanes[m.lane];
    m.speedMul = 1;
    if (isCT()) {
      /* CT teammates split the defence: each holds a different lane
         angle (Long, Short, Mid, Tunnels...) from round start */
      var hold = m.laneDef.enemyHold, face = m.laneDef.enemyFace;
      m.group.position.set(hold.x, 0, hold.z);
      collide(m.group.position, 0.45);
      m.yaw = Math.atan2(face.x - hold.x, face.z - hold.z);
      m.order = "hold"; m.route = null; m.routeIdx = 0; m.holdIsLane = true;
      m.holdX = hold.x; m.holdZ = hold.z;
      m.faceX = face.x; m.faceZ = face.z;
    } else {
      /* spawn beside the player, facing the same way, then attack
         down their own lane */
      var fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw);
      var rx = Math.cos(sp.yaw), rz = -Math.sin(sp.yaw);
      var o = offs[i % offs.length];
      m.group.position.set(sp.x + rx * o[0] - fx * o[1], 0,
                           sp.z + rz * o[0] - fz * o[1]);
      collide(m.group.position, 0.45);
      m.yaw = Math.atan2(fx, fz);
      m.order = null;
      m.route = routeToSite(m, m.laneDef);
      m.routeIdx = 0;
      m.holdX = m.group.position.x; m.holdZ = m.group.position.z;
    }
    m.flash.material.opacity = 0;
    drawBar(m);
  });
  applySideColors();
}
function laneTarget(mate) {
  if (mate.route && mate.route.length)
    return mate.route[Math.min(mate.routeIdx, mate.route.length - 1)];
  var lane = mate.laneDef || laneDefs()[0];
  return SITES[lane.site];
}
/* formation slot behind the player (follow / regroup) */
function followTarget(mate) {
  var slots = [[-1.7,-2.5],[1.7,-2.5],[-3.0,-4.2],[3.0,-4.2]];
  var o = slots[mate.i % slots.length];
  /* anchor on the body you are in / watching, not your corpse */
  var ax = player.pos.x, az = player.pos.z, ayaw = player.yaw;
  if (takeover.spectate) {
    ax = takeover.spectate.group.position.x;
    az = takeover.spectate.group.position.z;
    ayaw = takeover.spectate.yaw + Math.PI;
  }
  var fx = -Math.sin(ayaw), fz = -Math.cos(ayaw);
  var rx = Math.cos(ayaw), rz = -Math.sin(ayaw);
  return {
    x: ax + rx * o[0] + fx * o[1],
    z: az + rz * o[0] + fz * o[1],
    faceX: ax + fx * 8, faceZ: az + fz * 8
  };
}

/* ---------- radio commands: only the player gives orders ----------
   Laptop: Z opens the menu, then 1-6 chooses (Z / 0 closes).
   Phone: tap the radar, then tap a command. */
var radioOpen = false, radioTimer = null;
var RADIO_CMDS = [
  null,
  { key:"follow",  label:"Follow me!",         toast:"Coechipierii te urmează" },
  { key:"rush",    label:"Go go go!",          toast:"Rush! Coechipierii atacă site-ul" },
  { key:"hold",    label:"Hold this position!",toast:"Coechipierii țin poziția" },
  { key:"goA",     label:"Go to A!",           toast:"Coechipierii merg la A" },
  { key:"goB",     label:"Go to B!",           toast:"Coechipierii merg la B" },
  { key:"regroup", label:"Need backup!",       toast:"Coechipierii vin la tine" }
];
function radioMates() {
  return mates.filter(function (m) {
    return m.active && m.alive && !isControlled(m);
  });
}
function updateRadioFoot() {
  if (!el.radioFoot) return;
  var alive = radioMates().length,
      total = mates.filter(function (m) { return m.active && !isControlled(m); }).length;
  el.radioFoot.textContent = total === 0
    ? "N-ai coechipieri în modul ăsta (1 VS 1 / SOLO) — ordinele n-au efect. Joacă 5 VS 5 ca să dai ordine."
    : alive === 0
    ? "Coechipierii au căzut — nimeni nu mai ascultă runda asta."
    : alive + (alive === 1 ? " coechipier ascultă" : " coechipieri ascultă") +
      " · doar tu dai ordine";
}
function openRadio() {
  if (game.mode !== "playing" || buyOpen || orientationHold) return;
  radioOpen = true;
  updateRadioFoot();
  if (el.radioMenu) el.radioMenu.classList.add("on");
  clearTimeout(radioTimer);
  radioTimer = setTimeout(closeRadio, 30000);
  tone(1250, 0.06, 0.1, "square"); tone(950, 0.06, 0.08, "square", 0.07);
}
function closeRadio() {
  radioOpen = false;
  clearTimeout(radioTimer);
  if (el.radioMenu) el.radioMenu.classList.remove("on");
}
function toggleRadio() { if (radioOpen) closeRadio(); else openRadio(); }
function radioFeedMsg(who, text, cls) {
  if (!el.radioFeed) return;
  var d = document.createElement("div");
  var w = document.createElement("span");
  w.className = cls || "rwho";
  w.textContent = "📻 " + who + ": ";
  d.appendChild(w);
  d.appendChild(document.createTextNode(text));
  el.radioFeed.appendChild(d);
  while (el.radioFeed.children.length > 4)
    el.radioFeed.removeChild(el.radioFeed.firstChild);
  setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 5200);
}
function giveRadioOrder(n) {
  var cmd = RADIO_CMDS[n];
  if (!cmd || game.mode !== "playing") return;
  closeRadio();
  initAudio();
  tone(1250, 0.07, 0.12, "square"); tone(1600, 0.07, 0.1, "square", 0.08);
  radioFeedMsg(game.username, cmd.label, "rwho");
  /* online guest: your mates are simulated by the host, so the order
     must travel to him or it does nothing */
  if (window.__mpOnRadio) window.__mpOnRadio(n);
  var alive = radioMates();
  var total = mates.filter(function (m) { return m.active && !isControlled(m); }).length;
  if (!alive.length) {
    radioFeedMsg("Radio", total === 0
      ? "N-ai coechipieri în modul ăsta — ordinul n-are efect."
      : "Coechipierii au căzut — nimeni nu ascultă.", "rsys");
    showToast(total === 0 ? "📻 N-ai coechipieri (joacă 5 VS 5)" : "📻 Coechipierii au căzut");
    return;
  }
  /* nearest site to the player = the rush target */
  var rushSite = Math.hypot(SITES[0].x - player.pos.x, SITES[0].z - player.pos.z) <
                 Math.hypot(SITES[1].x - player.pos.x, SITES[1].z - player.pos.z) ? 0 : 1;
  var siteIdx = cmd.key === "goA" ? 0 : cmd.key === "goB" ? 1 : rushSite;
  var siteLanes = laneDefs().filter(function (l) { return l.site === siteIdx; });
  var laneOrder = shuffledIdx(siteLanes.length);
  alive.forEach(function (m, idx) {
    m.order = cmd.key; m.holdIsLane = false;
    m.path = []; m.pathIdx = 0; m.repath = 0; m.plantT = 0;
    m.speedMul = cmd.key === "rush" ? 1.45 : 1;
    if (cmd.key === "follow") {
      m.route = null; m.routeIdx = 0;
    } else if (cmd.key === "regroup") {
      var t = followTarget(m);
      m.route = null; m.routeIdx = 0;
      m.holdX = t.x; m.holdZ = t.z; m.faceX = t.faceX; m.faceZ = t.faceZ;
    } else if (cmd.key === "hold") {
      m.route = null; m.routeIdx = 0;
      m.holdX = m.group.position.x; m.holdZ = m.group.position.z;
      m.faceX = m.group.position.x + Math.sin(m.yaw) * 6;
      m.faceZ = m.group.position.z + Math.cos(m.yaw) * 6;
    } else if (isCT()) { /* goA / goB / rush as CT: retake / rotate to the site */
      var st = SITES[siteIdx], so = SITE_OFFS[idx % SITE_OFFS.length];
      m.route = [{ x:st.x + so[0], z:st.z + so[1] }];
      m.routeIdx = 0;
      m.faceX = st.x; m.faceZ = st.z;
    } else { /* goA / goB / rush: split across that site's lanes */
      var lane = siteLanes[laneOrder[idx % siteLanes.length]];
      m.laneDef = lane;
      m.route = routeToSite(m, lane);
      m.routeIdx = 0;
    }
  });
  showToast("📻 " + cmd.label + " — " +
    (cmd.key === "rush" && isCT() ? "Retake! Coechipierii merg la site-ul" : cmd.toast) +
    (cmd.key === "rush" ? " " + SITES[rushSite].name : ""));
  var ack1 = alive[0], ack2 = alive.length >= 3 ? alive[1] : null;
  setTimeout(function () {
    if (game.mode === "playing" && ack1.alive) {
      radioFeedMsg(ack1.name, "Roger that!", "rack");
      tone(950, 0.06, 0.09, "square");
    }
  }, 480);
  if (ack2) setTimeout(function () {
    if (game.mode === "playing" && ack2.alive)
      radioFeedMsg(ack2.name, "Copy that — moving!", "rack");
  }, 980);
}

function resetRound() {
  closeRadio();
  resetMvpRound();
  /* back to your own body/account: if you died, your gear resets
     below and your money is whatever YOU earned; the bot you were
     in keeps its weapon, armor and money for this round */
  clearTakeover();
  playerDmgBy = {};
  keys["e"] = false;
  var sp = playerSpawn();
  player.pos.set(sp.x, 0, sp.z); player.vel.set(0, 0, 0); player.bhopBoost = 0;
  player.yaw = sp.yaw; player.pitch = 0; player.vy = 0; player.jumpY = 0;
  game.buyTimeLeft = BUY_TIME; lastBuyChipKey = "";
  player.hp = 100; player.alive = true; player.shake = 0;
  if (inv.diedLast) {
    /* died last round: lose gear, back to Glock/USP-S like CS2 (money stays) */
    var keepMoney = inv.money;
    resetLoadout();
    inv.money = keepMoney;
    player.armor = 0;
  }
  inv.diedLast = false;
  if (!WEAPONS[inv.secondary] || inv.secondary === "zeus" || inv.secondary === "knife")
    inv.secondary = isCT() ? "usp" : "glock";
  if (isCT() && inv.current === "bomb") inv.current = inv.secondary;
  if (inv.primary && !WEAPONS[inv.primary]) inv.primary = null;
  if (!inv.nades) inv.nades = { he:0, flash:0, smoke:0, molotov:0, incendiary:0, decoy:0 };
  if (inv.nades.incendiary === undefined) inv.nades.incendiary = 0;
  if (inv.current === "zeus" && !inv.zeus) inv.current = inv.secondary;
  inv.zeusReadyAt = 0; lastZeusSec = 0;
  if (inv.current === "grenade" && !ownedNades().length) inv.current = inv.secondary;
  if (inv.current !== inv.primary && inv.current !== inv.secondary &&
      inv.current !== "knife" && inv.current !== "zeus" &&
      inv.current !== "grenade" && inv.current !== "bomb")
    inv.current = inv.secondary;
  if (!inv.last || !WEAPONS[inv.last]) inv.last = inv.secondary;
  mags = {};
  var cw = curWeapon();
  weapon.mag = cw.mag || 0; weapon.ammo = cw.mag || 0;
  weapon.reloading = 0; weapon.firing = false;
  inspectT = 0; knifeFlipT = 0;
  setScope(0);
  applyWeaponView();
  grenades.forEach(function (g) { scene.remove(g.mesh); }); grenades = [];
  smokes.forEach(function (s) { scene.remove(s.mesh); }); smokes = [];
  fires = []; decoy = null; flashA = 0;
  if (el.flashOverlay) el.flashOverlay.style.opacity = 0;
  var so2 = $("smokeOverlay"); if (so2) so2.style.opacity = 0;
  placeBots(enemyCount()); placeMates();
  /* MP: the friend must respawn every round too — without this the host
     kept him dead/lying/hittable=false from the previous round. */
  bots.forEach(function (b) { b.mpControlled = false; });
  if (window.__mpActive && remoteBot.active) {
    var rsp = isCT() ? T_SPAWN : CT_SPAWN;
    remoteBot.alive = true; remoteBot.hp = remoteBot.maxHp = 100;
    remoteBot.deathT = 0; remoteBot.blindT = 0; remoteBot.hasBomb = false;
    remoteBot.dmgBy = {}; remoteBot.flashBy = null; remoteBot.flashAt = -99;
    remoteBot.group.visible = true; remoteBot.bar.visible = true;
    remoteBot.group.rotation.set(0, rsp.yaw + Math.PI, 0);
    remoteBot.group.position.set(rsp.x, 0, rsp.z); remoteBot.yaw = rsp.yaw + Math.PI;
    remoteBot.legL.rotation.x = 0; remoteBot.legR.rotation.x = 0;
    drawBar(remoteBot);
    if (window.__mpOnRoundReset) window.__mpOnRoundReset(game.round);
  }
  resetBomb();
  game.timer = ROUND_TIME; lastTimerSec = -1;
  game.phase = "freeze"; game.phaseT = FREEZE_TIME;
  var coarse = window.matchMedia && window.matchMedia("(pointer:coarse)").matches;
  showBanner((MAP_NAMES[game.map] || "DUST 2") + " · ROUND " + game.round,
    game.round === 1
      ? (coarse ? "SLOTURI 1–5 SUS ÎN COLȚ · $ CUMPĂRĂ DIN SPAWN"
                : "1–5 ARME · B CUMPĂRĂ DIN SPAWN (20s: 10 freeze + 10 în rundă) · CLICK = SHOOT")
      : (game.scoreYou === WIN_ROUNDS - 1 || game.scoreBots === WIN_ROUNDS - 1
          ? "MATCH POINT · " : "") +
        (isCT() ? "DEFEND A/B · DEFUSE CU E · " : "PLANT AT A/B OR ELIMINATE · ") +
        moneyFmt(inv.money) + " · B DIN SPAWN",
    2.4, "#fff");
  updateHUD();
}
function startMatch() {
  game.cfg = DIFFS[game.diff];
  game.side = SIDE;
  applySideColors();
  applySideUI();
  game.round = 1; game.scoreYou = 0; game.scoreBots = 0; game.lossStreak = 0;
  game.kills = 0; game.deaths = 0; game.assists = 0; game.mvps = 0;
  game.headshots = 0; game.shots = 0; game.hits = 0;
  var un = ($("username") && $("username").value || "").replace(/[<>&"'`]/g, "").trim().slice(0, 16);
  game.username = un || "Player";
  clearTakeover();
  remoteBot.kills = 0; remoteBot.deaths = 0; remoteBot.assists = 0; remoteBot.mvps = 0;
  remoteBot.money = 800; remoteBot.dmgBy = {}; remoteBot.flashBy = null;
  bots.concat(mates).forEach(function (b) {
    b.kills = 0; b.deaths = 0; b.assists = 0; b.mvps = 0; b.money = 800;
    b.dmgBy = {}; b.flashBy = null;
    b.armor = 0; b.inv = null; b.mags = null; b.diedLast = false; b.hasBomb = false;
  });
  resetLoadout();
  player.armor = 0;
  buyOpen = false; el.buyOverlay.classList.add("hidden");
  closeRadio();
  el.killfeed.innerHTML = "";
  if (el.radioFeed) el.radioFeed.innerHTML = "";
  el.menu.classList.add("hidden");
  el.endOverlay.classList.add("hidden");
  el.pauseOverlay.classList.add("hidden");
  el.hud.classList.add("on");
  game.mode = "playing";
  resetRound();
}
function endRound(winner, title, sub, winBonus) {
  /* a bomb explosion decides the round itself: deaths it causes in
     the same instant must not end the round first with another title */
  if (bomb.state === "exploded" && title !== "BOMB EXPLODED") return;
  if (window.__mpIsGuest && window.__mpIsGuest()) {
    if (game.phase !== "roundEnd") { game.phase = "roundEnd"; game.phaseT = ROUND_END_TIME;
      showBanner(title, sub, ROUND_END_TIME, winner === "you" ? "#57d977" : "#ff6a4d");
      updateTakeoverUI(); }
    return;
  }
  if (game.phase === "roundEnd") return;   /* result locked: 3s of play left */
  closeRadio();
  game.phase = "roundEnd"; game.phaseT = ROUND_END_TIME;
  var earned;
  if (winner === "you") {
    game.scoreYou++; game.lossStreak = 0; earned = winBonus || 3250; sfx.win();
  } else {
    game.scoreBots++;
    earned = [1400, 1900, 2400, 2900, 3400][clamp(game.lossStreak | 0, 0, 4)] +
      (!isCT() && bomb.wasPlanted ? 800 : 0);   /* +$800 plant bonus is T-only */
    game.lossStreak++; sfx.lose();
  }
  /* your own account gets its round money even if you spent the
     round inside a bot; that bot gets its own share once, below */
  if (takeover.active && takeover.ownInv)
    takeover.ownInv.money = clamp(takeover.ownInv.money + earned, 0, 16000);
  else addMoney(earned);
  mates.forEach(function (m) {
    if (m.active) creditBot(m, earned);
  });
  bots.forEach(function (b) {
    if (!b.active) return;
    var botEarned = winner === "bots" ? (winBonus || 3250)
      : 1400 + (isCT() && bomb.wasPlanted ? 800 : 0);
    b.money = clamp((b.money || 0) + botEarned, 0, 16000);
  });
  var mvp = computeRoundMvp(winner);
  showBanner(title, sub + "  ·  " + (isCT() ? "CT " : "T ") + game.scoreYou +
    " — " + game.scoreBots + (isCT() ? " T" : " CT") + "  ·  +" + moneyFmt(earned),
    ROUND_END_TIME, winner === "you" ? "#57d977" : "#ff6a4d",
    mvpBannerText(mvp));
  updateHUD();
  updateTakeoverUI();
}
function endMatch() {
  clearTakeover();
  game.mode = "ended";
  buyOpen = false; el.buyOverlay.classList.add("hidden");
  setScope(0);
  applyWeaponView();
  suppressLockPause = pointerLocked;
  if (document.exitPointerLock) document.exitPointerLock();
  var won = game.scoreYou > game.scoreBots;
  var draw = game.scoreYou === game.scoreBots;
  el.endKicker.textContent = game.cfg.label + " BOTS · MATCH OVER";
  el.endTitle.textContent = draw ? "DRAW" : won ? "VICTORY" : "DEFEAT";
  el.endTitle.style.color = draw ? "#ffd34d" : won ? "#57d977" : "#ff6a4d";
  el.endSub.textContent = draw
    ? "12–12. Nobody takes it — run it back and settle it."
    : won
    ? "You took the match " + game.scoreYou + "–" + game.scoreBots + ". The bots want a rematch."
    : "The bots took it " + game.scoreBots + "–" + game.scoreYou + ". Drop a difficulty or run it back.";
  el.stKills.textContent = game.kills;
  el.stHead.textContent = game.headshots;
  el.stAcc.textContent = (game.shots ? Math.round(game.hits / game.shots * 100) : 0) + "%";
  el.stScore.textContent = game.scoreYou + "–" + game.scoreBots;
  var mm = matchMvp();
  if (el.stMvp) el.stMvp.textContent = mm ? mm.name : "—";
  if (mm && mm.mvps > 0)
    el.endSub.textContent += " ★ Match MVP: " + mm.name +
      " (" + mm.mvps + (mm.mvps === 1 ? " MVP" : " MVP-uri") + ").";
  el.endOverlay.classList.remove("hidden");
}
function showMenu() {
  if (window.__mpOnShowMenu) window.__mpOnShowMenu();
  clearTakeover();
  game.mode = "menu";
  game.cfg = DIFFS[game.diff];
  el.hud.classList.remove("on");
  el.pauseOverlay.classList.add("hidden");
  el.endOverlay.classList.add("hidden");
  el.menu.classList.remove("hidden");
  buyOpen = false; el.buyOverlay.classList.add("hidden");
  setScope(0);
  applyWeaponView();
  suppressLockPause = pointerLocked;
  if (document.exitPointerLock) document.exitPointerLock();
  placeBots(enemyCount()); placeMates();
}
function pauseGame() {
  if (game.mode !== "playing" || buyOpen) return; /* buy menu never pauses */
  closeRadio();
  buyOpen = false; el.buyOverlay.classList.add("hidden");
  game.mode = "paused";
  weapon.firing = false;
  el.pauseInfo.textContent = "Round " + game.round + " · " + (isCT() ? "CT " : "T ") +
    game.scoreYou + " — " + game.scoreBots + (isCT() ? " T" : " CT") + " · " + bots.filter(function (b) { return b.active && b.alive; }).length + " bots left.";
  el.pauseOverlay.classList.remove("hidden");
  suppressLockPause = pointerLocked;
  if (document.exitPointerLock) document.exitPointerLock();
}
function resumeGame() {
  if (game.mode !== "paused") return;
  el.pauseOverlay.classList.add("hidden");
  game.mode = "playing";
  initAudio();
}

/* ---------- input ---------- */
var keys = {}, joy = { x:0, y:0, id:null };
var mouseFire = false, btnFire = false, pointerLocked = false, suppressLockPause = false;
var lookDrag = { id:null, x:0, y:0 };
var fireDrag = { id:null, x:0, y:0 }; /* drag on FIRE also aims */
var mousePos = { x:null, y:null };
var finePointer = !!(window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches);

/* ---------- phone landscape: fullscreen + orientation lock ----------
   An FPS needs the wide screen. On phones the game only plays lying
   flat (landscape): Start asks for fullscreen and locks orientation
   where the browser allows it; held upright, a "Întoarce telefonul"
   overlay holds the match paused until the phone is turned. */
var orientationHold = false;
function isCoarsePhone() {
  return !!(window.matchMedia && window.matchMedia("(pointer:coarse)").matches) &&
    Math.min(window.innerWidth, window.innerHeight) <= 560;
}
function updateOrientation() {
  var hold = isCoarsePhone() && window.innerHeight > window.innerWidth;
  if (hold && !orientationHold) {
    /* freeze every held input so nothing fires while turning */
    keys = {}; mouseFire = false; btnFire = false;
    joy.id = null; joy.x = 0; joy.y = 0; lookDrag.id = null; fireDrag.id = null;
    player.crouch = false;
    el.joyKnob.style.transform = "translate(-50%,-50%)";
    document.querySelectorAll(".tbtn.held").forEach(function (b) { b.classList.remove("held"); });
  }
  orientationHold = hold;
  document.body.classList.toggle("portrait-hold", hold);
}
function lockLandscape() {
  try {
    if (screen.orientation && screen.orientation.lock) {
      var p = screen.orientation.lock("landscape");
      if (p && p.catch) p.catch(function () { /* manual rotate still works */ });
    }
  } catch (e) { /* unsupported (iOS) — overlay tells the player to turn it */ }
}
function requestLandscape() {
  if (!isCoarsePhone()) return; /* laptop/desktop: untouched */
  var root = document.documentElement;
  function fullscreenThenLock() {
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) { lockLandscape(); return; }
    try {
      var p = req.call(root);
      if (p && p.then) p.then(lockLandscape, lockLandscape);
      else setTimeout(lockLandscape, 60);
    } catch (e) { lockLandscape(); }
  }
  if (document.fullscreenElement || document.webkitFullscreenElement) lockLandscape();
  else fullscreenThenLock();
}
updateOrientation();

function tryPointerLock() {
  /* Pointer Lock: cursor is captured, so mouse movement turns the view
     forever in every direction — it can never hit the screen edge and
     stop. Esc exits the lock, which pauses the game (see below). */
  if (pointerLocked) return;
  if (window.matchMedia && window.matchMedia("(pointer:coarse)").matches) return;
  var elx = renderer.domElement;
  if (!elx.requestPointerLock) return;
  function plain() {
    try {
      var p = elx.requestPointerLock();
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* mouse-move + edge-turn fallback still aims */ }
  }
  try {
    /* unadjustedMovement = raw input, no OS mouse acceleration (CS feel) */
    var p = elx.requestPointerLock({ unadjustedMovement:true });
    if (p && p.catch) p.catch(plain);
  } catch (e) { plain(); }
}
document.addEventListener("pointerlockchange", function () {
  var was = pointerLocked;
  pointerLocked = document.pointerLockElement === renderer.domElement;
  /* Race that paused the game in the buy menu: a pending lock request
     engages AFTER B was pressed, the engage event ate the suppress
     flag, then Esc/unlock paused. Buy open = never pause, and the
     suppress flag is only consumed by an actual unlock. */
  if (was && !pointerLocked) {
    if (game.mode === "playing" && !buyOpen && !suppressLockPause) pauseGame();
    suppressLockPause = false;
  }
});
document.addEventListener("mousemove", function (e) {
  mousePos.x = e.clientX; mousePos.y = e.clientY;
  if (game.mode !== "playing") return;
  /* Mouse aims with pointer lock AND without it: if the browser/iframe
     refuses pointer lock, plain mouse movement still turns the view, so
     laptop play never depends on the FIRE button. Skip HUD buttons so
     reaching for pause/sound doesn't spin the camera. */
  if (!pointerLocked && !mouseFire && e.target !== renderer.domElement) return;
  if (buyOpen || orientationHold) return;
  var dx = e.movementX || 0, dy = e.movementY || 0;
  var sens = 0.0021 * clamp(camera.fov / 74, 0.22, 1);
  player.yaw -= dx * sens;
  player.pitch = clamp(player.pitch - dy * sens, -1.35, 1.35);
});
document.addEventListener("mouseleave", function () { mousePos.x = null; mousePos.y = null; });
renderer.domElement.addEventListener("pointerdown", function (e) {
  initAudio();
  if (game.mode !== "playing") return;
  if (e.pointerType === "mouse") {
    if (buyOpen) return;
    if (e.button === 0) {
      /* Left click always shoots — locked or not. Also (re)try pointer
         lock so the cursor gets captured for proper FPS aiming. */
      mouseFire = true;
      tryShootNow(false);
      if (!pointerLocked) tryPointerLock();
    } else if (e.button === 2) {
      /* Right click: scope on AWP / SSG 08 / SG 553 / G3SG1,
         heavy stab with the knife. */
      if (curWeapon().scope) toggleScope();
      else if (inv.current === "knife") tryShootNow(true);
      else if (inv.current === "grenade") { cycleGrenade(); applyWeaponView(); }
      if (!pointerLocked) tryPointerLock();
    }
  } else if (lookDrag.id === null) {
    /* aim finger: tracked by its own pointerId, independent of the
       FIRE / joystick fingers, so you can aim while shooting */
    lookDrag.id = e.pointerId; lookDrag.x = e.clientX; lookDrag.y = e.clientY;
  }
});
window.addEventListener("pointermove", function (e) {
  if (joy.id === e.pointerId) { joyMove(e); return; }
  if (game.mode !== "playing" || pointerLocked || orientationHold || buyOpen) return;
  var drag = lookDrag.id === e.pointerId ? lookDrag
           : fireDrag.id === e.pointerId ? fireDrag : null;
  if (!drag) return;
  var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  var s = (e.pointerType === "mouse" ? 0.0042 : 0.0048) *
    clamp(camera.fov / 74, 0.25, 1);
  player.yaw -= dx * s;
  player.pitch = clamp(player.pitch - dy * s, -1.35, 1.35);
});
function endPointer(e) {
  if (lookDrag.id === e.pointerId) lookDrag.id = null;
  if (fireDrag.id === e.pointerId) fireDrag.id = null;
  if (e.pointerType === "mouse" && e.button === 0) mouseFire = false;
}
window.addEventListener("pointerup", endPointer);
window.addEventListener("pointercancel", endPointer);
window.addEventListener("contextmenu", function (e) { e.preventDefault(); });

window.addEventListener("keydown", function (e) {
  var k = (e.key || "").toLowerCase();
  if (e.code === "KeyF") k = "f"; else if (e.code === "KeyB") k = "b";
  if (!k) return;
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  keys[k] = true;
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright", "tab"].indexOf(k) >= 0) e.preventDefault();
  if (k === "tab" && game.mode === "playing") { showScoreboard(true); return; }
  if (game.mode !== "playing") return;
  if (k === "b") { if (buyOpen) closeBuy(); else openBuy(); return; }
  if (buyOpen) {
    if (k === "escape") closeBuy();
    else if (k === "f" && !e.repeat) { closeBuy(); inspectWeapon(); }
    return;
  }
  if (k === "e" && !e.repeat && canTakeover()) { tryTakeover(); return; }
  if (k === "q" && takeover.spectate && !takeover.active) { cycleSpectate(); return; }
  if (k === "z") { toggleRadio(); return; }
  if (radioOpen) {
    if (k === "escape" || k === "0") { closeRadio(); return; }
    if (k >= "1" && k <= "6") { giveRadioOrder(parseInt(k, 10)); return; }
    /* movement keys still work with the menu open */
  }
  if (k === " ") jump();
  if (k === "r") startReload();
  if (k === "f" && !e.repeat) inspectWeapon();
  if (k >= "1" && k <= "5") switchSlot(parseInt(k, 10));
  if (k === "q" && inv.last && inv.last !== inv.current) switchWeapon(inv.last);
  if (k === "g") throwGrenade(false);
  if (k === "p" || k === "escape") pauseGame();
});
window.addEventListener("keyup", function (e) {
  var k = (e.key || "").toLowerCase();
  keys[k] = false;
  if (k === "e") takeover.eBlock = false;
  if (k === "tab") showScoreboard(false);
});

/* joystick */
function joyMove(e) {
  var r = el.joyBase.getBoundingClientRect();
  var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  var max = r.width / 2 - 8, d = Math.hypot(dx, dy);
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  joy.x = dx / max; joy.y = dy / max;
  el.joyKnob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
}
el.joyBase.addEventListener("pointerdown", function (e) {
  e.preventDefault(); initAudio();
  if (joy.id !== null) return;
  joy.id = e.pointerId;
  joyMove(e);
});
function joyEnd(e) {
  if (joy.id !== e.pointerId) return;
  joy.id = null; joy.x = 0; joy.y = 0;
  el.joyKnob.style.transform = "translate(-50%,-50%)";
}
window.addEventListener("pointerup", joyEnd);
window.addEventListener("pointercancel", joyEnd);

function holdButton(elm, down, up, aimDrag) {
  var ids = {};
  elm.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation(); initAudio();
    var first = Object.keys(ids).length === 0;
    ids[e.pointerId] = true;
    elm.classList.add("held");
    if (aimDrag && fireDrag.id === null) {
      fireDrag.id = e.pointerId; fireDrag.x = e.clientX; fireDrag.y = e.clientY;
    }
    if (first) down();
  });
  ["pointerup", "pointercancel"].forEach(function (ev) {
    window.addEventListener(ev, function (e) {
      if (!ids[e.pointerId]) return;
      delete ids[e.pointerId];
      if (Object.keys(ids).length === 0) {
        elm.classList.remove("held");
        if (up) up();
      }
    });
  });
}
holdButton(el.fireBtn, function () { btnFire = true; tryShootNow(); },
  function () { btnFire = false; }, true);
holdButton(el.jumpBtn, function () { jump(); });
holdButton(el.reloadBtn, function () { startReload(); });
holdButton(el.crouchBtn, function () { player.crouch = true; }, function () { player.crouch = false; });
holdButton(el.plantBtn, function () {
  if (canTakeover()) { tryTakeover(); return; }
  keys["e"] = true;
}, function () { keys["e"] = false; takeover.eBlock = false; });
if (el.takeoverBtn) {
  el.takeoverBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    tryTakeover();
    el.takeoverBtn.blur();
  });
}
if (el.spectateNextBtn) {
  el.spectateNextBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    cycleSpectate();
    el.spectateNextBtn.blur();
  });
}
holdButton(el.scopeBtn, function () {
  if (game.mode === "playing" && !buyOpen && curWeapon().scope) toggleScope();
});
if (el.inspectBtn) holdButton(el.inspectBtn, function () { inspectWeapon(); });

/* tap the radar (phone) or click it (laptop) = radio menu */
if (el.radar) {
  el.radar.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation(); initAudio();
    if (game.mode === "playing") toggleRadio();
  });
}
document.querySelectorAll("[data-radio]").forEach(function (btn) {
  btn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    giveRadioOrder(parseInt(btn.getAttribute("data-radio"), 10));
    btn.blur();
  });
  btn.addEventListener("click", function (e) {
    if (e.detail === 0) /* keyboard Enter/Space on the focused button */
      giveRadioOrder(parseInt(btn.getAttribute("data-radio"), 10));
  });
});
var radioCloseBtn = $("radioClose");
if (radioCloseBtn) {
  radioCloseBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation(); closeRadio(); radioCloseBtn.blur();
  });
  radioCloseBtn.addEventListener("click", function (e) {
    if (e.detail === 0) closeRadio();
  });
}
slotEls.forEach(function (btn) {
  btn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    switchSlot(parseInt(btn.getAttribute("data-slot"), 10));
    btn.blur();
  });
});
/* ---------- side select: Terrorist or Counter-Terrorist ---------- */
function applySideUI() {
  document.body.classList.toggle("ct-side", isCT());
  var mission = document.getElementById("missionText");
  if (mission) mission.innerHTML = isCT()
    ? 'You are the <b>Counter-Terrorist</b> vs Terrorist bots. <b style="color:#7db3e8">Coechipierii tăi au fular albastru</b>, <b style="color:#ff6b5e">teroriștii au fular roșu</b>. <b>Apără site-urile A și B</b> — un terorist vine cu C4 și plantează; <b>defusează bomba ținând E</b> pe ea (<b>5s cu defuse kit $400</b>, 10s fără) sau elimină toți boții. First to <b>13 rounds</b>. You start with a <b>USP-S and $800</b>. <b>Cumpără doar din spawn-ul CT</b>, primele <b>20 de secunde</b> (<b>B</b>): M4A4, M4A1-S, AUG, MP9, Five-SeveN, defuse kit.'
    : 'You are the Terrorist vs Counter-Terrorist bots. <b style="color:#ff6b5e">Coechipierii tăi au fular roșu</b>, <b style="color:#7db3e8">CT-ii au fular albastru</b>. <b>Plant the C4 at A or B</b> (hold <b>E</b>) or eliminate every bot — first to <b>13 rounds</b> wins. You start with a <b>Glock-18 and $800</b>. <b>Cumpără doar din spawn</b>, în primele <b>20 de secunde</b> ale rundei (<b>B</b>), earn cash per kill, save for the <b>AWP</b>.';
  var m5 = document.getElementById("mode5Desc");
  if (m5) m5.innerHTML = isCT()
    ? "tu + 4 coechipieri CT (fular albastru)<br>vs 5 teroriști (fular roșu)"
    : "tu + 4 coechipieri (fular roșu)<br>vs 5 CT (fular albastru)";
  document.querySelectorAll(".sideBtn").forEach(function (b) {
    b.classList.toggle("sel", b.getAttribute("data-side") === SIDE);
  });
  if (el.plantBtn) el.plantBtn.textContent = isCT() ? "DEFUSE" : "PLANT";
}
function setSide(side) {
  SIDE = side === "CT" ? "CT" : "T";
  game.side = SIDE;
  mates.forEach(function (m) {
    m.inv = null; m.mags = null; m.armor = 0; m.diedLast = false;
  });
  applySideColors();
  applySideUI();
  resetLoadout();          /* Glock-18 for T, USP-S for CT */
  player.armor = 0;
  if (game.mode === "menu") { placeBots(enemyCount()); placeMates(); resetBomb(); }
  updateHUD();
  updateBombHUD();
}
document.querySelectorAll(".sideBtn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    initAudio(); sfx.click();
    setSide(btn.getAttribute("data-side"));
    btn.blur();
  });
});
/* map select: rebuild the world behind the menu */
document.querySelectorAll(".mapBtn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    initAudio(); sfx.click();
    game.map = btn.getAttribute("data-map") === "mirage" ? "mirage" : "dust2";
    document.querySelectorAll(".mapBtn").forEach(function (b) { b.classList.remove("sel"); });
    btn.classList.add("sel");
    buildMap(game.map);
    if (game.mode === "menu") placeBots(enemyCount()); placeMates();
    updateHUD();
    btn.blur();
  });
});
/* Space must jump, never re-press the last clicked button */
document.addEventListener("click", function (e) {
  var b = e.target.closest ? e.target.closest("button") : null;
  if (b) b.blur();
});
el.pauseBtn.addEventListener("click", function () { pauseGame(); });
if (el.scoreBtn) {
  el.scoreBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault(); showScoreboard(true);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    el.scoreBtn.addEventListener(ev, function () { showScoreboard(false); });
  });
}
document.querySelectorAll(".modeBtn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    initAudio(); sfx.click();
    var m = btn.getAttribute("data-mode");
    game.matchType = (m === "1v1" || m === "5v5") ? m : "solo";
    document.querySelectorAll(".modeBtn").forEach(function (b) { b.classList.remove("sel"); });
    btn.classList.add("sel");
    if (game.mode === "menu") { placeBots(enemyCount()); placeMates(); }
    btn.blur();
  });
});
el.buyBtn.addEventListener("click", function () { initAudio(); openBuy(); });
$("buyCloseBtn").addEventListener("click", function () { sfx.click(); closeBuy(); });
el.buyGrid.addEventListener("click", function (e) {
  var btn = e.target.closest ? e.target.closest("[data-buy]") : null;
  if (btn && !btn.disabled) { initAudio(); buyItem(btn.getAttribute("data-buy")); }
});
el.soundBtn.addEventListener("click", function () {
  initAudio();
  audio.muted = !audio.muted;
  el.soundBtn.textContent = audio.muted ? "∅" : "♪";
});
document.querySelectorAll(".diff").forEach(function (btn) {
  btn.addEventListener("click", function () {
    initAudio(); sfx.click();
    game.diff = DIFFS[btn.getAttribute("data-diff")] ? btn.getAttribute("data-diff") : "medium";
    document.querySelectorAll(".diff").forEach(function (b) { b.classList.remove("sel"); });
    btn.classList.add("sel");
    if (game.mode === "menu") { game.cfg = DIFFS[game.diff]; placeBots(enemyCount()); placeMates(); }
  });
});
$("startBtn").addEventListener("click", function () { initAudio(); sfx.click(); requestLandscape(); startMatch(); tryPointerLock(); });
$("againBtn").addEventListener("click", function () { initAudio(); sfx.click(); requestLandscape(); startMatch(); tryPointerLock(); });
$("menuBtn").addEventListener("click", function () { sfx.click(); showMenu(); });
$("resumeBtn").addEventListener("click", function () { requestLandscape(); resumeGame(); tryPointerLock(); });
$("rotateBtn").addEventListener("click", function () { initAudio(); sfx.click(); requestLandscape(); });
$("quitBtn").addEventListener("click", function () { showMenu(); });
document.addEventListener("visibilitychange", function () {
  if (document.hidden && game.mode === "playing") pauseGame();
});
window.addEventListener("blur", function () {
  keys = {}; mouseFire = false; btnFire = false; mousePos.x = null; mousePos.y = null;
});
/* ---------- combat ---------- */
var raycaster = new THREE.Raycaster();
raycaster.far = 120;
var botMeshes = [];
bots.forEach(function (b) {
  b.group.traverse(function (m) { if (m.isMesh && m.userData.part) botMeshes.push(m); });
});
remoteBot.group.traverse(function (m) { if (m.isMesh && m.userData.part) botMeshes.push(m); });
var allTargets = shootables.concat(botMeshes);
var tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

var inspectT = 0, INSPECT_TIME = 2.8;
function inspectWeapon() {
  /* F on laptop / INSPECT button on phone: show off the current
     weapon — butterfly flip, gun tilt, grenade/bomb turn, ~2.8s.
     Movement keeps working; firing cancels it. While the animation
     runs, inspect cannot be retriggered (silently — no message). */
  if (game.mode !== "playing" || !player.alive) return;
  if (inspectT > 0) return;
  if (buyOpen) closeBuy(); /* F right after buying = inspect the new gun */
  if (scopeLevel > 0) setScope(0);
  applyWeaponView(); /* viewmodel must be visible for the animation */
  inspectT = INSPECT_TIME;
  if (inv.current === "knife") { knifeFlipT = INSPECT_TIME; knifeFlipDur = INSPECT_TIME; }
  sfx.click();
}
function jump() {
  if (game.mode !== "playing" || !combatPhase() || !player.alive || buyOpen) return;
  if (player.grounded) { player.vy = 4.7; player.grounded = false; sfx.jump(); }
}
function startReload() {
  if (game.mode !== "playing" || !player.alive || buyOpen) return;
  var w = curWeapon();
  if (w.mag <= 1 || weapon.reloading > 0 || weapon.ammo >= weapon.mag) return;
  weapon.reloading = w.reload;
  weapon.reloadTotal = w.reload;
  setScope(0);
  sfx.reload();
  updateHUD();
}
var pendingNoScope = false;   /* set only while an AWP/SSG shot resolves */
function killBot(bot, headshot, killer) {
  if (!bot.alive) return;
  var nsKill = !killer && pendingNoScope;
  var nsTag = nsKill ? ' <span class="noscope">NO SCOPE!</span>' : "";
  var nsOpts = nsKill ? { noscope:true, syncFeed:!bot.isRemote } : null;
  if (nsKill) showNoScopePop();
  if (bot.isRemote) {
    bot.alive = false; bot.deathT = 0; bot.bar.visible = false; bot.deaths++;
    bot.diedLast = true;
    var rKillerId = killer && killer.team === "mate" ? killer : shooterIdentity();
    var rAssist = awardAssist(findAssister(bot.dmgBy, rKillerId, bot));
    if (!killer && takeover.active) {
      var rHost = takeover.mate;
      rHost.kills++; creditMvpKill(rHost); addMoney(curWeapon().kill);
      killfeed('<span class="you">' + rHost.name + ' (tu)</span>' + rAssist +
        ' [' + curWeapon().name + '] ▸ <span class="bot">' + bot.name + "</span>" +
        (headshot ? ' <span class="hs">HEADSHOT</span>' : "") + nsTag, nsOpts);
    } else if (!killer) {
      game.kills++; creditMvpKill("player"); if (headshot) game.headshots++;
      addMoney(curWeapon().kill);
      killfeed('<span class="you">' + escHtml(game.username) + "</span>" + rAssist +
        ' [' + curWeapon().name + '] ▸ <span class="bot">' + bot.name + "</span>" +
        (headshot ? ' <span class="hs">HEADSHOT</span>' : "") + nsTag, nsOpts);
    } else if (killer.team === "mate") {
      killer.kills++; creditMvpKill(killer); creditBot(killer, 300);
      killfeed('<span class="you">' + escHtml(identityName(killer)) + "</span>" +
        rAssist + ' ▸ <span class="bot">' + bot.name + "</span>" +
        (headshot ? ' <span class="hs">HEADSHOT</span>' : ""));
    } else {
      creditMvpKill(killer);
      killfeed('<span class="bot">' + escHtml(killer.name || "Bot") + "</span>" +
        rAssist + ' ▸ <span class="bot">' + bot.name + "</span>");
    }
    sfx.kill(); updateHUD();
    if (window.__mpCheckRoundEnd) window.__mpCheckRoundEnd();
    return;
  }
  bot.alive = false; bot.deathT = 0; bot.bar.visible = false; bot.deaths++;
  bot.diedLast = true;
  var byMate = killer && killer.team === "mate";
  var killerId = byMate ? killer : shooterIdentity();
  var assistHtml = awardAssist(findAssister(bot.dmgBy, killerId, bot));
  if (!killer && takeover.active) {
    /* you pulled the trigger inside his body: his kill, his money */
    var host = takeover.mate, reward2 = curWeapon().kill;
    host.kills++; creditMvpKill(host);
    addMoney(reward2);
    killfeed('<span class="you">' + host.name + ' (tu)</span>' + assistHtml +
      ' [' + curWeapon().name + '] ▸ <span class="bot">' + bot.name + "</span>" +
      (headshot ? ' <span class="hs">HEADSHOT</span>' : "") +
      (reward2 ? ' <span style="color:#57d977">+' + moneyFmt(reward2) +
        " la " + host.name + "</span>" : "") + nsTag, nsOpts);
  } else if (byMate) {
    killer.kills++; creditMvpKill(killer);
    creditBot(killer, 300);
    killfeed('<span class="you">' + escHtml(identityName(killer)) + "</span>" +
      assistHtml + ' ▸ <span class="bot">' + bot.name + "</span>" +
      (headshot ? ' <span class="hs">HEADSHOT</span>' : ""));
  } else if (killer && killer.team === "enemy") {
    creditMvpKill(killer);
    /* killed by the C4 blast / enemy side: no kill credit for you */
    killfeed('<span class="bot">' + escHtml(killer.name || "Bot") + "</span>" +
      assistHtml + ' ▸ <span class="bot">' + bot.name + "</span>",
      { syncFeed: !bot.isRemote && killer.name === "💣 C4" });
  } else {
    game.kills++; creditMvpKill("player"); if (headshot) game.headshots++;
    var reward = curWeapon().kill;
    addMoney(reward);
    killfeed('<span class="you">' + escHtml(game.username) + "</span>" +
      assistHtml + ' [' + curWeapon().name + '] ▸ <span class="bot">' +
      bot.name + "</span>" +
      (headshot ? ' <span class="hs">HEADSHOT</span>' : "") +
      (reward ? ' <span style="color:#57d977">+' + moneyFmt(reward) + "</span>" : "") + nsTag, nsOpts);
  }
  sfx.kill();
  burst(tmpV.set(bot.group.position.x, 1.3, bot.group.position.z), 22, 2.6, 1);
  var left = bots.filter(function (b) { return b.active && b.alive; }).length +
    ((window.__mpActive && remoteBot.active && remoteBot.alive) ? 1 : 0);
  if (bot.hasBomb && bomb.state === "carried") {
    bot.hasBomb = false;
    if (left > 0) {
      /* C4 dropped — the nearest living terrorist picks it up */
      var pick = null, pd = 999;
      bots.forEach(function (b) {
        if (!b.active || !b.alive) return;
        var d = Math.hypot(b.group.position.x - bot.group.position.x,
                           b.group.position.z - bot.group.position.z);
        if (d < pd) { pd = d; pick = b; }
      });
      if (pick) {
        pick.hasBomb = true; pick.repath = 0;
        showToast("💣 C4 căzut — " + pick.name + " a luat bomba");
        killfeed('<span class="bot">' + pick.name + '</span> picked up the C4');
      }
    }
  }
  updateHUD();
  if (left === 0 && game.phase === "live" && bomb.state !== "exploded") {
    if (isCT() && bomb.state === "planted") {
      /* all terrorists dead, but the bomb still has to be defused */
      showBanner("TERRORIȘTII ELIMINAȚI", "DEFUSEAZĂ BOMBA LA " + bomb.site +
        " · ȚINE E PE EA", 2.4, "#7db3e8");
    } else {
      endRound("you", "ROUND WON", isCT() ? "SITE DEFENDED" : "SITE CLEARED");
    }
  }
  else if (left > 0 && player.alive)
    showBanner(left + (left === 1 ? " BOT LEFT" : " BOTS LEFT"), "", 1.1, "#ffd9ae");
}
function tryShootNow(heavy) {
  if (game.mode !== "playing" || !combatPhase() || !player.alive || buyOpen ||
      orientationHold || bomb.planting || bomb.playerDefusing) return;
  inspectT = 0; /* firing cancels inspect */
  if (inv.current === "grenade") {
    if (game.time >= weapon.nextShot) throwGrenade(true);
    return;
  }
  if (inv.current === "bomb") {
    showToast("Ține E la site A sau B ca să plantezi bomba");
    return;
  }
  if (isCT() && bomb.state === "planted" && keys["e"] && !takeover.eBlock &&
      Math.hypot(player.pos.x - bomb.x, player.pos.z - bomb.z) < 2.3) return;
  if (game.time >= weapon.nextShot) {
    shootPlayer(heavy);
    var interval = 60 / curWeapon().rpm;
    if (weapon.nextShot < game.time + interval) weapon.nextShot = game.time + interval;
  }
}
function rayHitBot(range) {
  camera.getWorldDirection(tmpV);
  raycaster.set(camera.position, tmpV);
  raycaster.far = range;
  var hits = raycaster.intersectObjects(allTargets, false);
  raycaster.far = 120;
  for (var i = 0; i < hits.length; i++) {
    var obj = hits[i].object;
    if (obj.userData.bot) {
      if (!obj.userData.bot.alive || !obj.userData.bot.active) continue;
      return { bot:obj.userData.bot, part:obj.userData.part, point:hits[i].point, dist:hits[i].distance };
    }
    return { bot:null, point:hits[i].point, dist:hits[i].distance };
  }
  return null;
}
function shootPlayer(heavy) {
  if (!combatPhase() || !player.alive || weapon.reloading > 0 || buyOpen) return;
  inspectT = 0; knifeFlipT = 0; /* firing cancels inspect */
  if (!WEAPONS[inv.current]) return;
  var w = curWeapon();
  pendingNoScope = false;
  game.shots++;
  weapon.recoil = Math.max(weapon.recoil, w.recoil);

  if (inv.current === "knife") {
    knifeFlipT = 0; inspectT = 0;
    knifeSwingT = 0.32;
    noiseBurst(0.09, 2600, 0.12, "bandpass");
    var kh = rayHitBot(heavy ? 2.7 : 2.35);
    if (kh && kh.bot) {
      game.hits++;
      var b = kh.bot;
      var fwdX = Math.sin(b.yaw), fwdZ = Math.cos(b.yaw);
      var toPX = player.pos.x - b.group.position.x, toPZ = player.pos.z - b.group.position.z;
      var tl = Math.hypot(toPX, toPZ) || 1;
      var behind = (fwdX * toPX + fwdZ * toPZ) / tl < -0.35;
      var kdmg = behind ? (heavy ? 190 : 165) : (heavy ? 90 : 55);
      recordDamage(b, shooterIdentity(), kdmg);
      b.hp -= kdmg; drawBar(b);
      if (window.__mpOnHit) window.__mpOnHit(b, kdmg, false);
      burst(kh.point, 12, 2, 0.8);
      showHitmarker(b.hp <= 0);
      if (b.hp <= 0) killBot(b, false); else sfx.hit();
    }
    updateHUD();
    return;
  }
  if (inv.current === "zeus") {
    if (game.time < (inv.zeusReadyAt || 0)) {
      sfx.dry();
      showToast("Zeus se încarcă… " + Math.ceil(inv.zeusReadyAt - game.time) + "s");
      weapon.nextShot = game.time + 0.35;
      return;
    }
    inv.zeusReadyAt = game.time + ZEUS_CHARGE;   /* hit or miss: 15s recharge */
    weapon.ammo = 0; mags.zeus = 0;
    tone(1800, 0.22, 0.3, "sawtooth", 0, 300);
    noiseBurst(0.18, 5200, 0.35, "highpass");
    var zh = rayHitBot(3.4);
    var zend = zh ? zh.point : camera.position.clone()
      .add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).multiplyScalar(-3.4));
    var zm = new THREE.Vector3(); muzzleFlash.getWorldPosition(zm);
    /* jagged electric arc: a few offset tracer segments */
    var arcFrom = zm.clone();
    for (var ai = 1; ai <= 4; ai++) {
      var arcTo = zm.clone().lerp(zend, ai / 4);
      if (ai < 4) {
        arcTo.x += rand(-0.09, 0.09); arcTo.y += rand(-0.09, 0.09); arcTo.z += rand(-0.09, 0.09);
      }
      tracer(arcFrom, arcTo, 0x7dd8ff);
      arcFrom = arcTo;
    }
    burst(zend, 18, 2.6, 1);
    muzzleLight.position.copy(zend); muzzleLight.intensity = 4;
    if (zh && zh.bot) {
      game.hits++;
      recordDamage(zh.bot, shooterIdentity(), 500);
      zh.bot.hp -= 500; drawBar(zh.bot);
      if (window.__mpOnHit) window.__mpOnHit(zh.bot, 500, false);
      burst(zh.point, 26, 3.4, 1.2);
      showHitmarker(true);
      killBot(zh.bot, false);
    }
    updateHUD();
    return;
  }

  if (weapon.ammo <= 0) { game.shots--; sfx.dry(); startReload(); weapon.nextShot = game.time + 0.3; return; }
  weapon.ammo--;
  weapon.spray = Math.min(18, weapon.spray + 1);
  muzzleFlash.material.opacity = 0.95;
  muzzleFlash.rotation.z = rand(0, TAU);
  var fs = rand(0.8, 1.25) * (w.cls === "sniper" || w.cls === "shotgun" ? 1.7 : 1);
  muzzleFlash.scale.set(fs, fs, 1);
  muzzleLight.intensity = w.cls === "sniper" ? 3.6 : 2.4;
  sfx.shot(w.cls, inv.current);
  player.pitch = clamp(player.pitch + 0.0065 * w.recoil * (scopeLevel ? 0.55 : 1), -1.35, 1.35);
  player.yaw += rand(-0.0016, 0.0016) * w.recoil;

  var noScope = !!w.scope && scopeLevel === 0;
  /* NO SCOPE callout is for the bolt snipers only, unscoped */
  pendingNoScope = (inv.current === "awp" || inv.current === "ssg08") &&
    scopeLevel === 0;
  var spread;
  if (scopeLevel > 0) spread = w.cls === "sniper" ? 0.0006 : 0.0022;
  else if (noScope) spread = 0.105;               /* no-scope: wild */
  else spread = w.spread + weapon.spray * 0.0011;
  /* CS2 movement inaccuracy: running is loose, jumping is a lottery,
     standing still / crouching is accurate — scoped or not */
  spread += player.speedMag * (scopeLevel > 0 ? 0.0032 : 0.0042);
  if (!player.grounded) spread += scopeLevel > 0 ? 0.085 : 0.075;
  if (player.grounded && player.speedMag < 0.4) spread *= player.crouch ? 0.45 : 0.6;
  else if (player.crouch && player.grounded) spread *= 0.7;
  spread = Math.max(0.0004, spread);

  var pellets = w.pellets || 1, anyHit = false, mpAgg = null, shotDmg = 0;
  var muzzlePos = new THREE.Vector3();
  muzzleFlash.getWorldPosition(muzzlePos);
  for (var p = 0; p < pellets; p++) {
    camera.getWorldDirection(tmpV);
    tmpV2.setFromMatrixColumn(camera.matrixWorld, 0);
    tmpV3.setFromMatrixColumn(camera.matrixWorld, 1);
    tmpV.addScaledVector(tmpV2, rand(-spread, spread))
        .addScaledVector(tmpV3, rand(-spread, spread));
    if (noScope) tmpV.addScaledVector(tmpV3, rand(0.05, 0.17)); /* no-scope shot flies UP */
    tmpV.normalize();
    raycaster.set(camera.position, tmpV);
    var hits = raycaster.intersectObjects(allTargets, false);
    var end = null, hitBot = null, hitPart = null, hitDist = 0;
    for (var i = 0; i < hits.length; i++) {
      var obj = hits[i].object;
      if (obj.userData.bot) {
        if (!obj.userData.bot.alive || !obj.userData.bot.active) continue;
        hitBot = obj.userData.bot; hitPart = obj.userData.part;
      }
      end = hits[i].point; hitDist = hits[i].distance;
      break;
    }
    if (!end) end = tmpV.clone().multiplyScalar(90).add(camera.position);
    tracer(muzzlePos, end, 0xffd98a);
    if (hitBot) {
      anyHit = true;
      var dmg = hitPart === "head" ? w.head : (hitPart === "torso" ? w.dmg : w.dmg * 0.75);
      if (w.cls === "shotgun") dmg *= clamp(1 - Math.max(0, hitDist - 7) * 0.045, 0.22, 1);
      else if (w.cls === "smg" || w.cls === "pistol")
        dmg *= clamp(1 - Math.max(0, hitDist - 20) * 0.011, 0.5, 1);
      recordDamage(hitBot, shooterIdentity(), dmg);
      hitBot.hp -= dmg; shotDmg += dmg;
      drawBar(hitBot);
      if (window.__mpOnHit) {
        if (!mpAgg) mpAgg = { bot: hitBot, dmg: 0, head: false, noscope: pendingNoScope };
        mpAgg.dmg += dmg; mpAgg.head = mpAgg.head || hitPart === "head";
      }
      burst(end, hitPart === "head" ? 16 : 10, 2.0, 0.8);
      if (hitBot.hp <= 0 && hitBot.alive) {
        showHitmarker(true, shotDmg);
        killBot(hitBot, hitPart === "head");
      } else if (hitBot.alive) {
        showHitmarker(false, shotDmg);
        if (hitPart === "head") sfx.headshot(); else sfx.hit();
      }
    } else if (p < 3) {
      burst(end, 6, 1.5, 0.7);
    }
  }
  if (mpAgg && window.__mpOnHit)
    window.__mpOnHit(mpAgg.bot, mpAgg.dmg, mpAgg.head, inv.current, mpAgg.noscope);
  pendingNoScope = false;
  if (anyHit) game.hits++;
  updateHUD();
}
var lastHurtSfx = 0;
function damagePlayer(dmg, fromBot, opts) {
  opts = opts || {};
  if (!player.alive || !combatPhase()) return;
  var absorbRate = player.armor > 0 ? (inv.helmet ? 0.55 : 0.5) : 0;
  var absorbed = Math.min(player.armor, dmg * absorbRate);
  player.armor -= absorbed;
  var hpLoss = Math.min(Math.max(0, player.hp), dmg - absorbed);
  player.hp -= (dmg - absorbed);
  if (fromBot) recordPlayerDamage(fromBot, hpLoss);
  if (takeover.active) {
    takeover.mate.hp = Math.max(0, player.hp);
    takeover.mate.armor = Math.max(0, player.armor);
  }
  dmgVinA = Math.min(1, dmgVinA + 0.85);
  /* red arc pointing toward whoever shot you */
  if (fromBot && fromBot.group && el.dmgDir) {
    var ddx = fromBot.group.position.x - player.pos.x;
    var ddz = fromBot.group.position.z - player.pos.z;
    var rel = Math.atan2(ddx, ddz) + player.yaw + Math.PI;
    el.dmgDir.style.transform = "rotate(" + rel + "rad)";
    el.dmgDir.style.transition = "none"; el.dmgDir.style.opacity = 1;
    requestAnimationFrame(function () {
      el.dmgDir.style.transition = "opacity .55s"; el.dmgDir.style.opacity = 0;
    });
  }
  player.shake = Math.min(0.5, player.shake + 0.22);
  if (game.time - lastHurtSfx > 0.18) { sfx.hurt(); lastHurtSfx = game.time; }
  updateHUD();
  if (player.hp > 0) return;
  player.hp = 0;
  setScope(0);
  if (fromBot) { fromBot.kills++; creditMvpKill(fromBot); creditBot(fromBot, 300); }
  if (takeover.active) {
    /* the body you were in falls: HIS death, not a second one for
       you. Spectate the next teammate and press E again. */
    var host = takeover.mate, hostIdx = mates.indexOf(host);
    host.hp = 0; host.alive = false; host.deathT = 0;
    host.bar.visible = false; host.deaths++; host.diedLast = true;
    host.group.position.set(player.pos.x, 0, player.pos.z);
    host.yaw = player.yaw + Math.PI;
    host.group.rotation.set(0, host.yaw, 0);
    killfeed('<span class="bot">' + (fromBot ? fromBot.name : "Bot") + "</span>" +
      (fromBot && !opts.bomb ? awardAssist(findAssister(host.dmgBy, fromBot, host)) : "") +
      ' ▸ <span class="you">' + host.name + ' (tu)</span>' +
      (opts.noscope ? ' <span class="noscope">NO SCOPE!</span>' : ""));
    if (opts.noscope) showNoScopePop();
    burst(tmpV.set(player.pos.x, 1.3, player.pos.z), 18, 2.4, 1);
    var wasCarrier = bomb.carrier === host;
    if (window.__mpOnPlayerDied) window.__mpOnPlayerDied(fromBot, true, opts);
    restoreOwnInventory();
    player.alive = false; player.hp = 0; player.armor = 0;
    player.vel.set(0, 0, 0); weapon.firing = false;
    if (wasCarrier) passBombToMate();
    refreshMateVisibility();
    applyWeaponView();
    updateCrosshair();
    var next = pickSpectate(hostIdx);
    setSpectate(next);
    if (next) {
      showBanner(host.name.toUpperCase() + " A CĂZUT",
        "APASĂ E = INTRI ÎN " + next.name.toUpperCase() +
        " · BANII/ARMA RĂMÂN LA EL", 2.6, "#ff6a4d");
    } else if (bomb.state === "planted" && isCT()) {
      explodeBomb();   /* no CT left to defuse */
    } else if (bomb.state === "planted") {
      showBanner("ECHIPA A CĂZUT", "BOMB IS TICKING AT " + bomb.site +
        " — HOPE THEY CAN'T DEFUSE", 2.4, "#ff6a4d");
    } else {
      endRound("bots", "ECHIPA A CĂZUT", isCT() ? "TERRORIȘTII AU LUAT SITE-UL"
                                                : "THE BOTS HOLD THE SITE");
    }
    updateHUD();
    return;
  }
  /* your own death: counts once, gear lost next round, then you
     spectate a teammate and can take him over with E */
  player.alive = false; game.deaths++;
  inv.diedLast = true;
  if (window.__mpOnPlayerDied) window.__mpOnPlayerDied(fromBot, false, opts);
  killfeed('<span class="bot">' + (fromBot ? fromBot.name : "Bot") + "</span>" +
    (fromBot && !opts.bomb ? awardAssist(findAssister(playerDmgBy, fromBot, null)) : "") +
    ' ▸ <span class="you">' + escHtml(game.username) + "</span>" +
    (opts.noscope ? ' <span class="noscope">NO SCOPE!</span>' : ""));
  if (opts.noscope) showNoScopePop();
  if (bomb.carrier === "player") passBombToMate();
  var spec = matesAlive() > 0 ? pickSpectate() : null;
  setSpectate(spec);
  applyWeaponView();
  updateCrosshair();
  if (bomb.state === "planted" && isCT() && matesAlive() === 0) {
    explodeBomb();   /* no CT left to defuse */
  } else if (spec) {
    showBanner("AI MURIT",
      "APASĂ E = INTRI ÎN " + spec.name.toUpperCase() +
      " · BANII/ARMA RĂMÂN LA EL", 2.6, "#ff6a4d");
  } else if (bomb.state === "planted") {
    showBanner("YOU DIED", isCT()
      ? "BOMB IS TICKING AT " + bomb.site + " — COECHIPIERII DEFUSEAZĂ"
      : "BOMB IS TICKING AT " + bomb.site + " — HOPE THEY CAN'T DEFUSE", 2.4, "#ff6a4d");
  } else if (matesAlive() > 0) {
    showBanner("AI MURIT", "COECHIPIERII CONTINUĂ · " + matesAlive() +
      (isCT() ? " ÎN VIAȚĂ · APĂRĂ SITE-URILE"
              : " ÎN VIAȚĂ · UNUL IA BOMBA ȘI PLANTEAZĂ"), 2.6, "#ff6a4d");
  } else {
    endRound("bots", "YOU DIED", isCT() ? "TERRORIȘTII AU LUAT SITE-UL"
                                        : "THE BOTS HOLD THE SITE");
  }
  updateHUD();
}
function damageMate(mate, dmg, fromBot, opts) {
  opts = opts || {};
  if (isControlled(mate)) { damagePlayer(dmg, fromBot, opts); return; }
  if (!mate.alive || !combatPhase()) return;
  var absorbRate = mate.armor > 0 ? 0.5 : 0;
  var absorbed = Math.min(mate.armor || 0, dmg * absorbRate);
  mate.armor = Math.max(0, (mate.armor || 0) - absorbed);
  if (fromBot)
    recordDamage(mate, fromBot,
      Math.min(Math.max(0, mate.hp), dmg - absorbed));
  mate.hp -= (dmg - absorbed);
  drawBar(mate);
  if (mate.hp <= 0) {
    mate.hp = 0; mate.alive = false; mate.deathT = 0; mate.bar.visible = false;
    mate.deaths++; mate.diedLast = true;
    if (fromBot) { fromBot.kills++; creditMvpKill(fromBot); creditBot(fromBot, 300); }
    killfeed('<span class="bot">' + (fromBot ? fromBot.name : "Bot") + "</span>" +
      (fromBot && !opts.bomb ? awardAssist(findAssister(mate.dmgBy, fromBot, mate)) : "") +
      ' ▸ <span class="you">' + mate.name + "</span>" +
      (opts.noscope ? ' <span class="noscope">NO SCOPE!</span>' : ""),
      { syncFeed: !!opts.syncFeed });
    if (opts.noscope) showNoScopePop();
    burst(tmpV.set(mate.group.position.x, 1.3, mate.group.position.z), 18, 2.4, 1);
    if (bomb.carrier === mate) passBombToMate();
    if (takeover.spectate === mate) {
      var next = pickSpectate(mates.indexOf(mate));
      setSpectate(next);
      if (next && !player.alive && game.phase === "live")
        showBanner(mate.name.toUpperCase() + " A CĂZUT",
          "APASĂ E = INTRI ÎN " + next.name.toUpperCase(), 2.2, "#ff6a4d");
    }
    refreshMateVisibility();
    if (!player.alive && matesAlive() === 0 && game.phase === "live" && bomb.state !== "exploded") {
      if (bomb.state === "planted" && isCT()) explodeBomb();
      else if (bomb.state !== "planted")
        endRound("bots", "ECHIPA A CĂZUT", isCT() ? "TERRORIȘTII AU LUAT SITE-UL"
                                                  : "THE BOTS HOLD THE SITE");
    }
    updateHUD();
  }
}
function botShoot(bot, dist, target) {
  bot.flash.material.opacity = 1;
  var fs = rand(0.75, 1.15); bot.flash.scale.set(fs, fs, 1);
  sfx.botShot(dist);
  var muzzlePos = new THREE.Vector3();
  bot.flash.getWorldPosition(muzzlePos);
  var isPlayer = !target || target.isPlayer;
  if (target && target.isRemote) isPlayer = false;
  var tx = isPlayer ? player.pos.x : target.group.position.x;
  var tz = isPlayer ? player.pos.z : target.group.position.z;
  var moving = isPlayer && player.speedMag > 1.2;
  var chance = game.cfg.hit * clamp(1.18 - dist / 52, 0.42, 1.12)
    * (moving ? 0.7 : 1) * (isPlayer && player.crouch ? 0.78 : 1) *
      (isPlayer && !player.grounded ? 0.8 : 1);
  var chest = new THREE.Vector3(tx,
    isPlayer ? player.eyeNow - 0.28 + (player.jumpY || 0) : 1.35, tz);
  if (Math.random() < chance) {
    tracer(muzzlePos, chest, 0xff9a5e);
    if (target && target.isRemote) {
      var rdmg = rand(game.cfg.dmg[0], game.cfg.dmg[1]);
      recordDamage(target, bot, rdmg);
      target.hp -= rdmg; drawBar(target);
      if (window.__mpQueueHit) window.__mpQueueHit(rdmg, bot.name);
      if (target.hp <= 0 && target.alive) killBot(target, false, bot);
    }
    else if (isPlayer) damagePlayer(rand(game.cfg.dmg[0], game.cfg.dmg[1]), bot);
    else damageMate(target, rand(game.cfg.dmg[0], game.cfg.dmg[1]) * 1.6, bot);
  } else {
    var miss = chest.clone();
    miss.x += rand(-1.7, 1.7); miss.z += rand(-1.7, 1.7);
    miss.y = clamp(miss.y + rand(-0.9, 0.9), 0.15, 3.2);
    tracer(muzzlePos, miss, 0xff9a5e);
    burst(miss, 4, 1.1, 0.6);
  }
}

/* ---------- bot AI ---------- */
function updateBot(bot, dt) {
  if (bot.mpControlled) return; /* guest human is driving this body */
  if (!bot.active) return;
  if (!bot.alive) {
    bot.blindMark.visible = false;
    bot.deathT += dt;
    bot.group.rotation.x = lerp(bot.group.rotation.x, -Math.PI / 2, 1 - Math.exp(-7 * dt));
    if (bot.deathT > 2.4) bot.group.position.y = Math.max(-1.4, bot.group.position.y - dt * 0.5);
    return;
  }
  bot.flash.material.opacity = Math.max(0, bot.flash.material.opacity - dt * 14);
  var p = bot.group.position;
  if (bot.blindT > 0) bot.blindT -= dt;
  /* nearest opponent: you or a living teammate (5v5) */
  var foe = null, foeX = player.pos.x, foeZ = player.pos.z;
  var dist = player.alive ? Math.hypot(player.pos.x - p.x, player.pos.z - p.z) : 999;
  mates.forEach(function (m) {
    if (!m.active || !m.alive || isControlled(m)) return;
    var md = Math.hypot(m.group.position.x - p.x, m.group.position.z - p.z);
    if (md < dist) { dist = md; foe = m; foeX = m.group.position.x; foeZ = m.group.position.z; }
  });
  if (window.__mpActive && remoteBot.active && remoteBot.alive) {
    var rd = Math.hypot(remoteBot.group.position.x - p.x, remoteBot.group.position.z - p.z);
    if (rd < dist) { dist = rd; foe = remoteBot;
      foeX = remoteBot.group.position.x; foeZ = remoteBot.group.position.z; }
  }
  var dx = foeX - p.x, dz = foeZ - p.z;
  var canSee = (player.alive || foe) && dist < 62 && !(bot.blindT > 0) &&
    hasLOS(p.x, p.z, foeX, foeZ);
  if (canSee && !bot.seeing) bot.react = game.cfg.react * rand(0.8, 1.25);
  bot.seeing = canSee;
  if (canSee) {
    bot.react -= dt;
    bot.lastSeenX = foeX; bot.lastSeenZ = foeZ; bot.lastSeenT = game.time;
  }

  var moveX = 0, moveZ = 0, speed = 0, faceYaw = bot.yaw;
  var navMoved = false, navDist = 0;
  var planted = bomb.state === "planted";
  var bombDist = planted ? Math.hypot(bomb.x - p.x, bomb.z - p.z) : 999;
  /* closest living bot is the defuser; the rest guard the site */
  var isDefuser = false;
  if (planted && !isCT()) {
    isDefuser = true;
    bots.forEach(function (o) {
      if (o !== bot && o.active && o.alive &&
          Math.hypot(bomb.x - o.group.position.x, bomb.z - o.group.position.z) < bombDist - 0.01)
        isDefuser = false;
    });
  }
  if (combatPhase()) bot.aiT += dt;
  if (combatPhase() && (player.alive || matesAlive() > 0 || planted ||
      (window.__mpActive && remoteBot.alive))) {
    if (bot.defusing) {
      faceYaw = Math.atan2(bomb.x - p.x, bomb.z - p.z);
    } else if (canSee && dist < 57 && !(isDefuser && bombDist < 2.2)) {
      bot.plantT = 0;
      faceYaw = Math.atan2(dx, dz);
      bot.strafeT -= dt;
      if (bot.strafeT <= 0) {
        bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
        bot.strafeT = rand(0.8, 1.9);
      }
      var ux = dx / (dist || 1), uz = dz / (dist || 1);
      var rangePush = dist > 17 ? 1 : (dist < 7.5 ? -0.85 : 0);
      moveX = -uz * bot.strafeDir * game.cfg.strafe + ux * rangePush;
      moveZ = ux * bot.strafeDir * game.cfg.strafe + uz * rangePush;
      speed = game.cfg.speed * 0.82;
      /* cover hold (Dust 2 mid): never charge down the sightline.
         Peek-shoot from the gap edge, then duck back behind the
         wall when the peek timer ends (still firing on the way). */
      var peekLane = !isCT() && !planted
        ? ((bot.laneDef && bot.laneDef.enemyPeek &&
            (bot.role === "hold" ||
             (bot.role === "push" && bot.aiT <= bot.pushDelay) ||
             (bot.role === "rotate" && bot.aiT <= bot.rotateAt)))
           ? bot.laneDef
           : (bot.role === "rotate" && bot.aiT > bot.rotateAt &&
              bot.rotateLaneDef && bot.rotateLaneDef.enemyPeek)
             ? bot.rotateLaneDef : null)
        : null;
      if (peekLane && dist > 12 &&
          Math.hypot(peekLane.enemyHold.x - p.x,
                     peekLane.enemyHold.z - p.z) < 9) {
        if (tickPeek(bot, dt)) {
          moveX = -uz * bot.strafeDir * 0.35;
          moveZ = ux * bot.strafeDir * 0.35;
          speed = game.cfg.speed * 0.5;
        } else {
          var hx = peekLane.enemyHold.x - p.x,
              hz = peekLane.enemyHold.z - p.z;
          var hd = Math.hypot(hx, hz) || 1;
          moveX = hx / hd; moveZ = hz / hd;
          speed = game.cfg.speed * 0.95;
        }
      }
      /* shooting */
      if (bot.react <= 0 && game.time >= bot.nextShot) {
        if (bot.burstLeft <= 0) bot.burstLeft = game.cfg.burst;
        botShoot(bot, dist, foe || { isPlayer:true });
        bot.burstLeft--;
        bot.nextShot = game.time + (bot.burstLeft > 0
          ? game.cfg.shotGap
          : game.cfg.burstGap * rand(0.8, 1.35));
      }
    } else {
      var tx, tz, faceX = foeX, faceZ = foeZ, arriveDist = 1.0, speedMul = 1;
      if (planted) {
        if (isDefuser) { tx = bomb.x; tz = bomb.z; arriveDist = 1.15; }
        else {
          var ga = bot.i * 1.9 + 0.6;
          tx = bomb.x + Math.sin(ga) * 5.5;
          tz = bomb.z + Math.cos(ga) * 5.5;
          arriveDist = 1.4;
        }
        faceX = bomb.x; faceZ = bomb.z; speedMul = 1.12;
      } else if (decoy) {
        tx = decoy.x; tz = decoy.z; faceX = decoy.x; faceZ = decoy.z;
        arriveDist = 2.2;
      } else if (isCT() && game.phase === "live" && (game.time - bot.lastSeenT >= 7 ||
                 (bot.hasBomb && siteAt(p.x, p.z)))) {
        /* TERRORIST ATTACK: follow your lane to the site; the C4
           carrier plants, the others take guard angles on site */
        if (!bot.route || !bot.route.length) {
          bot.route = routeToSite(bot, bot.laneDef || laneDefs()[0]);
          bot.routeIdx = 0;
        }
        bot.routeIdx = clamp(bot.routeIdx, 0, bot.route.length - 1);
        var wpT = bot.route[bot.routeIdx];
        var isFinalT = bot.routeIdx >= bot.route.length - 1;
        var siteHere = siteAt(p.x, p.z);
        if (bot.hasBomb && bomb.state === "carried" && siteHere &&
            (isFinalT || Math.hypot(wpT.x - p.x, wpT.z - p.z) < 2.6)) {
          tx = p.x; tz = p.z; arriveDist = 1.0;
          faceX = siteHere.x; faceZ = siteHere.z;
          bot.plantT += dt;
          if (bot.plantT > 0.4 && bot.plantT - dt <= 0.4)
            showBanner(bot.name.toUpperCase() + " PLANTEAZĂ", "SITE " + siteHere.name +
              " · OPREȘTE-L!", 1.6, "#ff6a4d");
          if (bot.plantT >= 3.2) {
            bot.plantT = 0;
            plantBombAt(siteHere, p.x, p.z, bot);
          }
        } else {
          bot.plantT = 0;
          if (!isFinalT && Math.hypot(wpT.x - p.x, wpT.z - p.z) < 2.3) {
            bot.routeIdx++; bot.repath = 0; bot.path = []; bot.pathIdx = 0;
            wpT = bot.route[bot.routeIdx];
            isFinalT = bot.routeIdx >= bot.route.length - 1;
          }
          tx = wpT.x; tz = wpT.z;
          arriveDist = isFinalT ? 1.7 : 2.3;
          faceX = bot.faceX; faceZ = bot.faceZ;
          speedMul = bot.hasBomb ? 1.02 : 1.1;
        }
      } else if (game.time - bot.lastSeenT < 7 &&
                 !(!isCT() && bot.laneDef && bot.laneDef.enemyPeek &&
                   bot.role === "hold" &&
                   Math.hypot(bot.lastSeenX - p.x,
                              bot.lastSeenZ - p.z) > 12)) {
        /* lost sight: investigate where the foe was, then go back
           (a cover-hold bot stays on his angle instead of chasing
           a vanished foe out into the open) */
        tx = bot.lastSeenX; tz = bot.lastSeenZ;
        faceX = bot.lastSeenX; faceZ = bot.lastSeenZ;
        arriveDist = 1.6; speedMul = 1.08;
      } else {
        /* split defence: hold your lane angle, push it after a
           delay, or rotate to the other site — per bot, per round */
        var lane = bot.laneDef || laneDefs()[0];
        var dest = lane.enemyHold, face = lane.enemyFace;
        if (bot.mpOrder && bot.mpDest) { /* guest radio order */
          dest = bot.mpDest; face = bot.mpDest;
          if (bot.mpOrder === "follow" || bot.mpOrder === "regroup")
            dest = { x: remoteBot.group.position.x, z: remoteBot.group.position.z };
        }
        if (bot.role === "push" && bot.aiT > bot.pushDelay) {
          dest = lane.enemyPush; face = lane.enemyPushFace; speedMul = 1.08;
        } else if (bot.role === "rotate" && bot.aiT > bot.rotateAt &&
                   bot.rotateLaneDef) {
          dest = bot.rotateLaneDef.enemyHold;
          face = bot.rotateLaneDef.enemyFace; speedMul = 1.1;
        } else if (game.timer < 32 && bot.role !== "hold" &&
                   (player.alive || foe)) {
          dest = { x:foeX, z:foeZ }; face = { x:foeX, z:foeZ };
          arriveDist = 2.2; speedMul = 1.12;
        }
        if (!isCT() && dest === lane.enemyHold && lane.enemyPeek) {
          /* cover hold: hide behind the wall, peek the gap edge
             for a moment, duck back — no random shuffle into the
             open sightline */
          var peekDest = tickPeek(bot, dt) ? lane.enemyPeek
                                           : lane.enemyHold;
          tx = peekDest.x; tz = peekDest.z;
          speedMul = 1.15;
        } else {
          /* peek: shuffle the hold angle every few seconds */
          bot.peekT -= dt;
          if (bot.peekT <= 0) { bot.peekT = rand(2.5, 5); bot.peekOff = rand(-1.3, 1.3); }
          var fdx = face.x - dest.x, fdz = face.z - dest.z;
          var fl = Math.hypot(fdx, fdz) || 1;
          tx = dest.x + (-fdz / fl) * bot.peekOff;
          tz = dest.z + (fdx / fl) * bot.peekOff;
        }
        faceX = face.x; faceZ = face.z;
      }
      var nr = navMove(bot, tx, tz, arriveDist,
        game.cfg.speed * speedMul, dt);
      navMoved = true; navDist = nr.moved;
      moveX = nr.moveX; moveZ = nr.moveZ; speed = nr.speed;
      faceYaw = nr.arrived ? Math.atan2(faceX - p.x, faceZ - p.z)
                           : nr.faceYaw;
    }
  }
  bot.blindMark.visible = bot.blindT > 0;
  if (bot.blindT > 0) {
    bot.plantT = 0;
    /* flashbanged: stops, turns away, cannot aim or shoot */
    moveX = 0; moveZ = 0; speed = 0;
    faceYaw = bot.yaw + 1.4;
  }
  var mLen = Math.hypot(moveX, moveZ);
  if (!navMoved) {
    if (mLen > 0.01 && speed > 0 && !(bot.blindT > 0)) {
      var dr = navDirectMove(bot, moveX, moveZ, speed, dt, foeX, foeZ);
      navDist = dr.moved;
    } else navIdle(bot, dt);
  }
  bot.yaw = angLerp(bot.yaw, faceYaw, 1 - Math.exp(-9 * dt));
  bot.group.rotation.y = bot.yaw;
  var swing = navDist > 0.001 ? Math.sin(bot.walkPhase) * 0.62 : 0;
  bot.legL.rotation.x = lerp(bot.legL.rotation.x, swing, 0.5);
  bot.legR.rotation.x = lerp(bot.legR.rotation.x, -swing, 0.5);
  bot.group.position.y = (navDist > 0.001
    ? Math.abs(Math.sin(bot.walkPhase)) * 0.055 : 0) + (bot.jumpY || 0);
}

/* ---------- teammate AI (5v5): lanes, fights, plants if you die ---------- */
function mateShoot(mate, enemy, dist) {
  mate.flash.material.opacity = 1;
  var fs = rand(0.75, 1.15); mate.flash.scale.set(fs, fs, 1);
  sfx.botShot(dist);
  var muzzlePos = new THREE.Vector3();
  mate.flash.getWorldPosition(muzzlePos);
  var skill = game.diff === "hard" ? 0.42 : game.diff === "easy" ? 0.2 : 0.31;
  var chance = skill * clamp(1.18 - dist / 52, 0.42, 1.12);
  var chest = new THREE.Vector3(enemy.group.position.x, 1.35, enemy.group.position.z);
  if (Math.random() < chance) {
    tracer(muzzlePos, chest, 0x7dd8ff);
    var head = Math.random() < 0.16;
    var mdmg = head ? rand(70, 110) : rand(14, 30);
    recordDamage(enemy, mate, mdmg);
    enemy.hp -= mdmg;
    drawBar(enemy);
    if (enemy.isRemote && window.__mpQueueHit) window.__mpQueueHit(mdmg, mate.name);
    burst(chest, head ? 14 : 9, 2.0, 0.8);
    if (enemy.hp <= 0 && enemy.alive) killBot(enemy, head, mate);
  } else {
    var miss = chest.clone();
    miss.x += rand(-1.7, 1.7); miss.z += rand(-1.7, 1.7);
    miss.y = clamp(miss.y + rand(-0.9, 0.9), 0.15, 3.2);
    tracer(muzzlePos, miss, 0x7dd8ff);
    burst(miss, 4, 1.1, 0.6);
  }
}
function updateMate(mate, dt) {
  if (!mate.active) return;
  if (isControlled(mate)) {
    /* you are driving this body; keep its record in sync */
    mate.group.position.set(player.pos.x, 0, player.pos.z);
    mate.yaw = player.yaw + Math.PI;
    mate.group.rotation.y = mate.yaw;
    mate.hp = Math.max(0, player.hp);
    mate.armor = Math.max(0, player.armor);
    mate.bar.visible = false;
    return;
  }
  if (!mate.alive) {
    mate.blindMark.visible = false;
    mate.deathT += dt;
    mate.group.rotation.x = lerp(mate.group.rotation.x, -Math.PI / 2, 1 - Math.exp(-7 * dt));
    if (mate.deathT > 2.4) mate.group.position.y = Math.max(-1.4, mate.group.position.y - dt * 0.5);
    return;
  }
  mate.flash.material.opacity = Math.max(0, mate.flash.material.opacity - dt * 14);
  var p = mate.group.position;
  /* nearest visible enemy */
  var foe = null, dist = 999;
  bots.forEach(function (b) {
    if (!b.active || !b.alive) return;
    var d = Math.hypot(b.group.position.x - p.x, b.group.position.z - p.z);
    if (d < dist && d < 62 && hasLOS(p.x, p.z, b.group.position.x, b.group.position.z)) {
      dist = d; foe = b;
    }
  });
  if (window.__mpActive && remoteBot.active && remoteBot.alive) {
    var rd2 = Math.hypot(remoteBot.group.position.x - p.x, remoteBot.group.position.z - p.z);
    if (rd2 < dist && rd2 < 46 &&
        hasLOS(p.x, p.z, remoteBot.group.position.x, remoteBot.group.position.z)) {
      dist = rd2; foe = remoteBot;
    }
  }
  if (foe && !mate.seeing) mate.react = game.cfg.react * rand(0.9, 1.4);
  mate.seeing = !!foe;
  if (foe) mate.react -= dt;
  var moveX = 0, moveZ = 0, speed = 0, faceYaw = mate.yaw;
  var navMoved = false, navDist = 0, navTx = null, navTz = null;
  if (combatPhase()) {
    if (mate.defusing && bomb.state === "planted") {
      faceYaw = Math.atan2(bomb.x - p.x, bomb.z - p.z);
    } else if (foe && dist < 57) {
      var dx = foe.group.position.x - p.x, dz = foe.group.position.z - p.z;
      faceYaw = Math.atan2(dx, dz);
      mate.strafeT -= dt;
      if (mate.strafeT <= 0) {
        mate.strafeDir = Math.random() < 0.5 ? -1 : 1;
        mate.strafeT = rand(0.8, 1.9);
      }
      var ux = dx / (dist || 1), uz = dz / (dist || 1);
      var push = dist > 16 ? 1 : (dist < 7 ? -0.8 : 0);
      var holding = mate.order === "hold" || mate.order === "regroup";
      moveX = -uz * mate.strafeDir * (holding ? 0.25 : 0.9) +
              ux * (holding ? 0 : push);
      moveZ = ux * mate.strafeDir * (holding ? 0.25 : 0.9) +
              uz * (holding ? 0 : push);
      speed = game.cfg.speed * 0.85;
      if (mate.holdIsLane && mate.laneDef && mate.laneDef.enemyPeek &&
          dist > 12 && !tickPeek(mate, dt)) {
        var mhx = mate.laneDef.enemyHold.x - p.x,
            mhz = mate.laneDef.enemyHold.z - p.z;
        var mhd = Math.hypot(mhx, mhz) || 1;
        moveX = mhx / mhd; moveZ = mhz / mhd;
        speed = game.cfg.speed * 0.95;
      }
      if (mate.order === "follow" && (player.alive || takeover.spectate)) {
        var pd = Math.hypot(followTarget(mate).x - p.x, followTarget(mate).z - p.z);
        if (pd > 7.5) { /* keep up with the player, shoot on the move */
          var ft = followTarget(mate);
          var fdx2 = ft.x - p.x, fdz2 = ft.z - p.z;
          var fd = Math.hypot(fdx2, fdz2) || 1;
          moveX = fdx2 / fd; moveZ = fdz2 / fd;
          speed = 6.0;
        }
      }
      if (mate.react <= 0 && game.time >= mate.nextShot) {
        if (mate.burstLeft <= 0) mate.burstLeft = game.cfg.burst;
        mateShoot(mate, foe, dist);
        mate.burstLeft--;
        mate.nextShot = game.time + (mate.burstLeft > 0
          ? game.cfg.shotGap + 0.04
          : game.cfg.burstGap * rand(0.9, 1.4));
      }
      mate.plantT = 0;
    } else {
      /* objective: radio order if the player gave one, else the
         mate's own lane; bomb carrier / planted bomb override */
      var target, arrive = 2.0, facePoint = null;
      var objSpeed = Math.max(game.cfg.speed * 0.95, 3.5);
      var carrier = !isCT() && bomb.state === "carried" &&
        bomb.carrier === mate;
      if (bomb.state === "planted" && isCT() && !bomb.playerDefusing &&
          mateDefuser() === mate) {
        /* closest CT teammate runs to the bomb and defuses (10s) */
        target = { x:bomb.x, z:bomb.z }; arrive = 0.9;
        facePoint = { x:bomb.x, z:bomb.z };
        objSpeed = 5.6;
      } else if (bomb.state === "planted") {
        var ga = mate.i * 1.7 + 0.4;
        target = { x:bomb.x + Math.sin(ga) * 5, z:bomb.z + Math.cos(ga) * 5 };
        facePoint = { x:bomb.x, z:bomb.z };
      } else if (carrier) {
        var s0 = Math.hypot(SITES[0].x - p.x, SITES[0].z - p.z);
        var s1 = Math.hypot(SITES[1].x - p.x, SITES[1].z - p.z);
        target = s0 < s1 ? SITES[0] : SITES[1];
        arrive = 1.6;
      } else if (mate.order === "follow" && (player.alive || takeover.spectate)) {
        var ft2 = followTarget(mate);
        target = ft2; arrive = 0.9;
        facePoint = { x:ft2.faceX, z:ft2.faceZ };
        var pd2 = Math.hypot(ft2.x - p.x, ft2.z - p.z);
        objSpeed = clamp(3.6 + pd2 * 0.32, 4.2, 6.3);
      } else if (mate.order === "hold" || mate.order === "regroup") {
        target = { x:mate.holdX, z:mate.holdZ }; arrive = 0.8;
        if (mate.holdIsLane && mate.laneDef && mate.laneDef.enemyPeek)
          target = tickPeek(mate, dt) ? mate.laneDef.enemyPeek
                                      : mate.laneDef.enemyHold;
        facePoint = { x:mate.faceX, z:mate.faceZ };
        objSpeed = mate.order === "regroup" ? 5.0 : objSpeed;
      } else {
        if (!mate.route || !mate.route.length) {
          mate.route = routeToSite(mate, mate.laneDef || laneDefs()[0]);
          mate.routeIdx = 0;
        }
        mate.routeIdx = clamp(mate.routeIdx, 0, mate.route.length - 1);
        target = mate.route[mate.routeIdx];
        var isFinal = mate.routeIdx >= mate.route.length - 1;
        arrive = isFinal ? 1.7 : 2.3;
        facePoint = { x:mate.faceX, z:mate.faceZ };
        objSpeed = mate.order === "rush" ? 5.4
          : (mate.order === "goA" || mate.order === "goB") ? 4.5 : objSpeed;
        /* reached a lane waypoint: take the next one */
        if (!isFinal && Math.hypot(target.x - p.x, target.z - p.z) < arrive) {
          mate.routeIdx++;
          mate.repath = 0; mate.path = []; mate.pathIdx = 0;
          target = mate.route[mate.routeIdx];
          arrive = mate.routeIdx >= mate.route.length - 1 ? 1.7 : 2.3;
        }
      }
      var td = Math.hypot(target.x - p.x, target.z - p.z);
      if (carrier && td < 2.4 && game.phase === "live") {
        faceYaw = Math.atan2(target.x - p.x, target.z - p.z);
        mate.plantT += dt;
        if (mate.plantT > 0.4 && mate.plantT < 0.5)
          showBanner(mate.name.toUpperCase() + " PLANTEAZĂ", "SITE " + target.name, 1.6, "#7db3e8");
        if (mate.plantT >= 3.2) {
          mate.plantT = 0;
          plantBombAt(target, p.x, p.z, mate);
        }
      } else {
        mate.plantT = 0;
        navTx = target.x; navTz = target.z;
        var nr = navMove(mate, target.x, target.z, arrive, objSpeed, dt);
        navMoved = true; navDist = nr.moved;
        moveX = nr.moveX; moveZ = nr.moveZ; speed = nr.speed;
        faceYaw = nr.arrived && facePoint
          ? Math.atan2(facePoint.x - p.x, facePoint.z - p.z)
          : nr.faceYaw;
      }
    }
  }
  var mLen = Math.hypot(moveX, moveZ);
  if (!navMoved) {
    if (mLen > 0.01 && speed > 0) {
      var dr = navDirectMove(mate, moveX, moveZ, speed, dt,
        foe ? foe.group.position.x : navTx,
        foe ? foe.group.position.z : navTz);
      navDist = dr.moved;
    } else navIdle(mate, dt);
  }
  mate.yaw = angLerp(mate.yaw, faceYaw, 1 - Math.exp(-9 * dt));
  mate.group.rotation.y = mate.yaw;
  var swing = navDist > 0.001 ? Math.sin(mate.walkPhase) * 0.62 : 0;
  mate.legL.rotation.x = lerp(mate.legL.rotation.x, swing, 0.5);
  mate.legR.rotation.x = lerp(mate.legR.rotation.x, -swing, 0.5);
  mate.group.position.y = (navDist > 0.001
    ? Math.abs(Math.sin(mate.walkPhase)) * 0.055 : 0) + (mate.jumpY || 0);
}

/* ---------- player update ---------- */
player.eyeNow = 1.65; player.jumpY = 0; player.speedMag = 0;
function updatePlayer(dt) {
  /* No pointer lock (iframe refused it): resting the cursor at a screen
     edge keeps turning that way, so you can still spin a full 360°. */
  if (finePointer && !pointerLocked && !buyOpen && mousePos.x !== null && player.alive) {
    var edge = 26, w = window.innerWidth, h = window.innerHeight;
    if (mousePos.x < edge) player.yaw += (1 - mousePos.x / edge) * 1.9 * dt;
    else if (mousePos.x > w - edge) player.yaw -= (1 - (w - mousePos.x) / edge) * 1.9 * dt;
    if (mousePos.y < edge) player.pitch = clamp(player.pitch + (1 - mousePos.y / edge) * 1.1 * dt, -1.35, 1.35);
    else if (mousePos.y > h - edge) player.pitch = clamp(player.pitch - (1 - (h - mousePos.y) / edge) * 1.1 * dt, -1.35, 1.35);
  }
  var ix = 0, iz = 0;
  if (keys["a"] || keys["arrowleft"]) ix -= 1;
  if (keys["d"] || keys["arrowright"]) ix += 1;
  if (keys["w"] || keys["arrowup"]) iz += 1;
  if (keys["s"] || keys["arrowdown"]) iz -= 1;
  ix += joy.x; iz += -joy.y;
  if (buyOpen) { ix = 0; iz = 0; } /* menu open: you stand still, game runs on */
  var mag = Math.hypot(ix, iz);
  if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }
  var crouchKey = keys["c"] || keys["control"];
  var crouching = !buyOpen && (player.crouch || crouchKey);
  var sprint = (keys["shift"] || (Math.hypot(joy.x, joy.y) > 0.93 && iz > 0.4)) && !crouching;
  var bhop = inv.current === "knife" && keys[" "] && player.alive &&
    combatPhase() && !crouching && !buyOpen;
  if (bhop && player.grounded) {
    /* hop again the instant you land: speed builds toward the cap */
    player.vy = 4.7; player.grounded = false;
    player.bhopBoost = Math.min(4.2, (player.bhopBoost || 0) + 0.55);
    sfx.jump();
  }
  if (!bhop && player.grounded) player.bhopBoost = 0;
  var speed = !player.alive || !combatPhase() || bomb.planting ||
    bomb.playerDefusing || buyOpen ? 0
    : ((crouching ? 2.7 : sprint ? 7.5 : 5.6) +
       (inv.current === "knife" ? (player.bhopBoost || 0) : 0)) *
      curWeapon().move * (scopeLevel > 0 ? 0.55 : 1);
  weapon.spray = Math.max(0, weapon.spray - dt * 7);
  var fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  var rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  var wishX = (fx * iz + rx * ix) * speed;
  var wishZ = (fz * iz + rz * ix) * speed;
  /* air-strafe: A/D in the air keeps/builds bhop speed, ground is snappy */
  var blend = 1 - Math.exp(-(player.grounded ? 11 : (bhop ? 2.2 : 3.2)) * dt);
  if (!player.grounded && bhop && ix !== 0)
    player.bhopBoost = Math.min(4.2, (player.bhopBoost || 0) + dt * 0.9);
  player.vel.x = lerp(player.vel.x, wishX, blend);
  player.vel.z = lerp(player.vel.z, wishZ, blend);
  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;
  collide(player.pos, 0.45);
  player.speedMag = Math.hypot(player.vel.x, player.vel.z);

  if (!player.grounded) {
    player.vy -= 17 * dt;
    player.jumpY += player.vy * dt;
    if (player.jumpY <= 0) {
      player.jumpY = 0; player.vy = 0; player.grounded = true;
      if (!(inv.current === "knife" && keys[" "])) player.bhopBoost = 0;
    }
  }
  var eyeTarget = takeover.spectate ? 1.65
    : !player.alive ? 0.55 : crouching ? 1.12 : 1.65;
  player.eyeNow = lerp(player.eyeNow, eyeTarget, 1 - Math.exp(-12 * dt));
  if (player.grounded && player.speedMag > 0.6) {
    var prevBob = player.bobPhase;
    player.bobPhase += dt * player.speedMag * 1.55;
    if (Math.floor(prevBob / Math.PI) !== Math.floor(player.bobPhase / Math.PI) &&
        player.speedMag > 2.2 && !crouching)
      noiseBurst(0.05, 480, player.speedMag > 6 ? 0.075 : 0.045, "lowpass");
  }
  var bobY = Math.sin(player.bobPhase * 2) * 0.032 * clamp(player.speedMag / 5.6, 0, 1.3);
  player.shake = Math.max(0, player.shake - dt * 1.6);
  var shX = (Math.random() - 0.5) * player.shake * 0.05;
  var shY = (Math.random() - 0.5) * player.shake * 0.05;
  if (takeover.spectate && takeover.spectate.alive) {
    /* first-person spectate: through the teammate's eyes until E */
    var sp2 = takeover.spectate.group.position;
    var sBob = Math.abs(Math.sin(takeover.spectate.walkPhase)) * 0.04;
    camera.position.set(sp2.x, 1.65 + sBob, sp2.z);
    camera.rotation.set(-0.03, takeover.spectate.yaw + Math.PI, 0);
  } else {
    camera.position.set(player.pos.x + shX, player.eyeNow + player.jumpY + bobY + shY, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw,
      -ix * 0.011 + (player.alive ? 0 : 0.5) + (Math.random() - 0.5) * player.shake * 0.03);
  }
  if (takeover.active && takeover.mate) {
    takeover.mate.group.position.set(player.pos.x, 0, player.pos.z);
    takeover.mate.yaw = player.yaw + Math.PI;
    takeover.mate.hp = Math.max(0, player.hp);
    takeover.mate.armor = Math.max(0, player.armor);
  }

  /* weapon feel */
  weapon.recoil = Math.max(0, weapon.recoil - dt * 9);
  muzzleFlash.material.opacity = Math.max(0, muzzleFlash.material.opacity - dt * 16);
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 26);
  var gunBobX = Math.sin(player.bobPhase) * 0.012 * clamp(player.speedMag / 5.6, 0, 1.3);
  var gunBobY = Math.abs(Math.cos(player.bobPhase)) * 0.014 * clamp(player.speedMag / 5.6, 0, 1.3);
  gun.position.set(gunBaseX + gunBobX, -0.235 - gunBobY + weapon.recoil * 0.018,
    -0.52 + weapon.recoil * 0.055);
  var reloadTilt = 0;
  if (weapon.reloading > 0) {
    var prog = 1 - weapon.reloading / (weapon.reloadTotal || 1.55);
    reloadTilt = -0.85 * Math.sin(prog * Math.PI);
  }
  gun.rotation.x = weapon.recoil * 0.07 + reloadTilt;
  grenadeMesh.position.set(0.24 + gunBobX, -0.22 - gunBobY + weapon.recoil * 0.05, -0.45);
  grenadeMesh.rotation.x = -weapon.recoil * 0.8;
  bombHandMesh.position.set(0.23 + gunBobX, -0.24 - gunBobY, -0.48);
  if (knifeFlipT > 0) knifeFlipT = Math.max(0, knifeFlipT - dt);
  if (knifeSwingT > 0) knifeSwingT = Math.max(0, knifeSwingT - dt);
  if (inspectT > 0) inspectT = Math.max(0, inspectT - dt);
  var flipP = knifeFlipT > 0 ? 1 - knifeFlipT / (knifeFlipDur || 0.6) : 0;
  var flipSpin = knifeFlipT > 0 ? Math.sin(flipP * Math.PI * 2) * 2.4 : 0;
  var swingP = knifeSwingT > 0 ? Math.sin((1 - knifeSwingT / 0.32) * Math.PI) : 0;
  knifeMesh.rotation.set(-weapon.recoil * 0.55 - swingP * 0.7,
    0.18 + flipSpin - swingP * 0.9, flipSpin * 0.35);
  knifeMesh.position.set(0.24 - swingP * 0.14,
    -0.24 + Math.sin(flipP * Math.PI) * 0.07 + swingP * 0.05,
    -0.45 - weapon.recoil * 0.12 - swingP * 0.08);
  if (knifeHandleL && knifeHandleR) {
    var open = 0.14 + (knifeFlipT > 0 ? Math.abs(Math.sin(flipP * Math.PI * 3)) * 0.5 : 0);
    knifeHandleL.rotation.y = -open;
    knifeHandleR.rotation.y = open;
  }
  var ip = inspectT > 0 ? Math.sin((1 - inspectT / INSPECT_TIME) * Math.PI) : 0;
  gun.rotation.y = 0.045 + ip * 0.95;
  gun.rotation.z = ip * 0.38;
  gun.position.y += ip * 0.045;
  gun.position.x -= ip * 0.05;
  grenadeMesh.rotation.set(-weapon.recoil * 0.8 + ip * 0.45, ip * 1.7, ip * 0.4);
  grenadeMesh.position.y += ip * 0.05;
  grenadeMesh.position.x -= ip * 0.04;
  bombHandMesh.rotation.set(0.35 - ip * 0.25, 0.25 + ip * 0.95, ip * 0.3);
  bombHandMesh.position.y += ip * 0.05;
  bombHandMesh.position.x -= ip * 0.04;
  el.crosshair.style.setProperty("--gap",
    (6 + player.speedMag * 1.5 + weapon.recoil * 7 + (player.grounded ? 0 : 9)) + "px");

  weapon.firing = (mouseFire || btnFire) && combatPhase() && player.alive && !buyOpen;
  if (weapon.firing && curWeapon().auto && game.time >= weapon.nextShot) {
    shootPlayer(false);
    var interval = 60 / curWeapon().rpm;
    if (weapon.nextShot < game.time) weapon.nextShot = game.time + interval;
  }
  if (weapon.reloading > 0) {
    weapon.reloading -= dt;
    if (weapon.reloading <= 0) { weapon.ammo = weapon.mag; updateHUD(); }
  }
}

/* ---------- radar: the real layout at a glance (north up) ---------- */
var radarFrame = 0;
function drawRadar() {
  if (!el.radar || game.mode === "menu") return;
  var g = el.radar.getContext("2d");
  if (!g) return;
  var W = el.radar.width, sc = W / 86;
  var X = function (x) { return (x + 43) * sc; };
  var Y = function (z) { return (z + 43) * sc; };
  g.clearRect(0, 0, W, W);
  g.fillStyle = "rgba(16,20,24,.72)"; g.fillRect(0, 0, W, W);
  /* buy zone */
  g.strokeStyle = "rgba(87,217,119,.8)"; g.lineWidth = 2;
  var rsp = playerSpawn();
  g.beginPath(); g.arc(X(rsp.x), Y(rsp.z), ms(7.2) * sc, 0, TAU); g.stroke();
  /* walls / buildings */
  g.fillStyle = "rgba(216,192,150,.85)";
  colliders.forEach(function (c) {
    if (c.h < 1.35) return;
    g.fillRect(X(c.x1), Y(c.z1), Math.max(1.5, (c.x2 - c.x1) * sc),
               Math.max(1.5, (c.z2 - c.z1) * sc));
  });
  /* sites */
  SITES.forEach(function (st) {
    g.strokeStyle = st.name === "A" ? "#f0a35e" : "#7db3e8"; g.lineWidth = 3;
    g.beginPath(); g.arc(X(st.x), Y(st.z), ms(4.1) * sc, 0, TAU); g.stroke();
    g.fillStyle = g.strokeStyle;
    g.font = "900 " + Math.round(W * 0.085) + "px Arial";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(st.name, X(st.x), Y(st.z));
  });
  if (bomb.state === "planted") {
    g.fillStyle = "#ff2a1a";
    g.beginPath(); g.arc(X(bomb.x), Y(bomb.z), W * 0.022, 0, TAU); g.fill();
  }
  /* teammates in your scarf colour — split across lanes / follow you */
  mates.forEach(function (m) {
    if (!m.active || !m.alive) return;
    g.fillStyle = isCT() ? "#2f8fff" : "#ff3b30";
    g.beginPath();
    g.arc(X(m.group.position.x), Y(m.group.position.z), W * 0.023, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.5; g.stroke();
    if (m.order === "follow" || m.order === "regroup" ||
        isControlled(m) || takeover.spectate === m) {
      g.strokeStyle = isControlled(m) ? "#ffd34d" : "#57ff8a"; g.lineWidth = 2;
      g.beginPath();
      g.arc(X(m.group.position.x), Y(m.group.position.z), W * 0.034, 0, TAU);
      g.stroke();
    }
  });
  /* player arrow (on the body you are in / watching) */
  var arrowX = takeover.spectate ? takeover.spectate.group.position.x : player.pos.x;
  var arrowZ = takeover.spectate ? takeover.spectate.group.position.z : player.pos.z;
  var arrowYaw = takeover.spectate ? takeover.spectate.yaw + Math.PI : player.yaw;
  g.save();
  g.translate(X(arrowX), Y(arrowZ));
  g.rotate(-arrowYaw);
  g.fillStyle = "#57ff8a";
  g.beginPath();
  g.moveTo(0, -W * 0.045); g.lineTo(W * 0.03, W * 0.035);
  g.lineTo(0, W * 0.018); g.lineTo(-W * 0.03, W * 0.035);
  g.closePath(); g.fill();
  g.restore();
  g.fillStyle = "rgba(255,217,174,.95)";
  g.font = "900 " + Math.round(W * 0.062) + "px Arial";
  g.textAlign = "left"; g.textBaseline = "top";
  g.fillText(MAP_NAMES[game.map] || "", 7, 5);
}

/* ---------- main loop ---------- */
var clock = new THREE.Clock();
var menuAngle = 0, fpsEMA = 60, fpsTimer = 0, adaptTimer = 0;
player.pos.set(0, 0, 24);
placeBots(enemyCount()); placeMates();
gun.visible = false;

var frameErrAt = 0;
function frame() {
  requestAnimationFrame(frame);
  try {
    frameTick();
  } catch (err) {
    /* a single bad tick (slot switch, buy, bot path...) must never
       freeze the match or paint a red banner over it */
    if (game.time - frameErrAt > 5) {
      frameErrAt = game.time;
      console.warn("CS3 frame recovered:", err && err.message);
    }
    try { renderer.render(scene, camera); } catch (e2) { /* next frame retries */ }
  }
  window.__cs3Booted = true;
}
function frameTick() {
  var dt = Math.min(clock.getDelta(), 0.05);
  if (dt > 0) fpsEMA = lerp(fpsEMA, 1 / dt, 0.05);
  fpsTimer += dt; adaptTimer += dt;
  if (fpsTimer > 0.5) { el.fpsNum.textContent = Math.round(fpsEMA); fpsTimer = 0; }
  if (adaptTimer > 2.5) {
    adaptTimer = 0;
    if (fpsEMA < 42 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
    }
  }
  if (bannerT > 0 && !orientationHold) { bannerT -= dt; if (bannerT <= 0) el.banner.classList.remove("on"); }
  var hintOn = finePointer && game.mode === "playing" && !buyOpen &&
    (!pointerLocked || game.phase === "freeze");
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-16 * dt));
    camera.updateProjectionMatrix();
  }
  if ((el.mouseHint.style.display === "block") !== hintOn)
    el.mouseHint.style.display = hintOn ? "block" : "none";
  dmgVinA = Math.max(0, dmgVinA - dt * 1.4);
  el.dmgVin.style.opacity = dmgVinA;

  if (game.mode === "menu") {
    menuAngle += dt * 0.07;
    camera.position.set(Math.sin(menuAngle) * 45, 20 + Math.sin(menuAngle * 0.7) * 3,
      Math.cos(menuAngle) * 45);
    camera.lookAt(0, 1.2, -4);
    bots.concat(mates).forEach(function (b) {
      if (b.active) {
        b.group.rotation.y = Math.sin(game.time * 0.5 + b.i * 1.7) * 0.35;
        b.legL.rotation.x = 0; b.legR.rotation.x = 0;
      }
    });
    game.time += dt;
  } else if (game.mode === "playing") {
   var freezeHold = game.phase === "freeze" && window.__mpFreezeHold &&
     window.__mpFreezeHold();
   if (!orientationHold && !freezeHold && game.buyTimeLeft > 0 &&
       (game.phase === "freeze" || game.phase === "live")) {
     game.buyTimeLeft -= dt;
     if (game.buyTimeLeft <= 0) {
       game.buyTimeLeft = 0;
       if (buyOpen) { closeBuy(); showToast("Timpul de cumpărare a expirat"); }
     }
     updateBuyChip();
   }
   if (buyOpen && (!player.alive || game.phase === "roundEnd")) closeBuy();
   if (!orientationHold) {
    /* buy menu open does NOT pause: freeze/round timers, bots and the
       friend keep going; only your own movement/firing are blocked */
    game.time += dt;
    if (game.phase === "freeze" && freezeHold) {
      game.phaseT = FREEZE_TIME; /* waiting for friend: full 10s for both */
    } else if (game.phase === "freeze") {
      game.phaseT -= dt;
      if (game.phaseT <= 0) { game.phase = "live"; }
    } else if (game.phase === "live") {
      if (bomb.state !== "planted") {
        game.timer -= dt;
        if (game.timer <= 0) {
          game.timer = 0;
          if (isCT()) endRound("you", "TIME UP", "TERRORIȘTII N-AU PLANTAT · CT CÂȘTIGĂ");
          else endRound("bots", "TIME UP", "NO PLANT, NO WIN");
        }
      }
    } else if (game.phase === "roundEnd") {
      game.phaseT -= dt;
      if (game.phaseT <= 0) {
        if (window.__mpIsGuest && window.__mpIsGuest()) {
          game.phaseT = 0.5; /* wait for host snapshot: next round */
        } else if (game.scoreYou >= WIN_ROUNDS || game.scoreBots >= WIN_ROUNDS ||
            game.round >= MAX_ROUNDS) endMatch();
        else { game.round++; resetRound(); }
      }
    }
    if (el.freezeChip) {
      var fz = game.phase === "freeze";
      el.freezeChip.style.display = fz ? "block" : "none";
      if (fz) el.freezeChip.textContent = "⏳ FREEZE · CUMPĂRĂ (B) · " +
        Math.ceil(game.phaseT);
    }
    var buyClockEl = document.getElementById("buyClock");
    if (buyClockEl && buyOpen) {
      buyClockEl.textContent = game.phase === "freeze"
        ? "⏳ FREEZE " + Math.ceil(game.phaseT) + "s · BUY " +
          Math.ceil(game.buyTimeLeft) + "s — jocul continuă"
        : "▶ RUNDA MERGE · BUY " + Math.ceil(game.buyTimeLeft) +
          "s — jocul continuă cât cumperi";
    }
    var sec = Math.ceil(game.phase === "freeze" || game.phase === "roundEnd"
      ? game.phaseT
      : bomb.state === "planted" ? bomb.timer : game.timer);
    if (sec !== lastTimerSec) {
      lastTimerSec = sec;
      el.timer.textContent = Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2);
      el.timer.style.color = (bomb.state === "planted" ||
        (sec <= 10 && game.phase === "live")) ? "#ff6a4d" : "#fff";
    }
    updateBomb(dt);
    if (inv.zeus && game.time < (inv.zeusReadyAt || 0)) {
      var zsec = Math.ceil(inv.zeusReadyAt - game.time);
      if (zsec !== lastZeusSec) { lastZeusSec = zsec; updateHUD(); }
    } else if (lastZeusSec !== 0) {
      lastZeusSec = 0;
      if (inv.current === "zeus") { weapon.ammo = 1; mags.zeus = 1; }
      updateHUD();
    }
    if (gunParts.zeusLed)
      gunParts.zeusLed.material.color.setHex(
        game.time < (inv.zeusReadyAt || 0) ? 0xff2a1a : 0x57ff8a);
    if (takeover.spectate &&
        (!takeover.spectate.active || !takeover.spectate.alive))
      setSpectate(pickSpectate(mates.indexOf(takeover.spectate)));
    updatePlayer(dt);
    if (window.__mpIsGuest && window.__mpIsGuest()) {
      if (window.__mpMirrorTick) window.__mpMirrorTick(dt);
      /* controlled mate body sync (takeover) still runs locally */
      mates.forEach(function (m) { if (isControlled(m)) updateMate(m, dt); });
    } else {
      bots.forEach(function (b) { updateBot(b, dt); });
      mates.forEach(function (m) { updateMate(m, dt); });
      if (window.__mpHostTick) window.__mpHostTick(dt);
    }
    renderAliveBar();
    updateBombHpColor();
    updateTakeoverUI();
    updateGrenades(dt);
    updateEffects(dt);
   }
  } else if (game.mode === "ended") {
    game.time += dt;
    bots.forEach(function (b) { if (b.active && b.alive) b.group.rotation.y += dt * 0.4; });
    updateEffects(dt);
  }
  if ((radarFrame++ & 3) === 0) drawRadar();
  renderer.render(scene, camera);
}
frame();

var gunBaseX = 0.27;
function layoutGun() {
  var a = window.innerWidth / window.innerHeight;
  gunBaseX = a < 0.8 ? 0.155 : (a < 1.25 ? 0.21 : 0.27);
  baseGunScale = a < 0.8 ? 0.92 : 1;
  refreshGunScale();
}
layoutGun();
function handleResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  layoutGun();
  updateOrientation();
}
window.addEventListener("resize", handleResize);
window.addEventListener("orientationchange", function () {
  /* iOS reports the old size during the turn — re-check after it settles */
  handleResize();
  setTimeout(handleResize, 120);
  setTimeout(handleResize, 400);
});
if (window.visualViewport) window.visualViewport.addEventListener("resize", handleResize);
document.addEventListener("fullscreenchange", function () { setTimeout(handleResize, 60); });

/* Host side of guest radio: guest mates are this client's enemy bots.
   Apply the order to them (route/hold/follow the guest model). */
function applyRemoteRadio(n) {
  var cmd = RADIO_CMDS[n];
  if (!cmd) return;
  var alive = bots.filter(function (b) { return b.active && b.alive && !b.mpControlled; });
  if (!alive.length) return;
  var rp = remoteBot.group.position;
  var rushSite = Math.hypot(SITES[0].x - rp.x, SITES[0].z - rp.z) <
                 Math.hypot(SITES[1].x - rp.x, SITES[1].z - rp.z) ? 0 : 1;
  var siteIdx = cmd.key === "goA" ? 0 : cmd.key === "goB" ? 1 : rushSite;
  var siteLanes = laneDefs().filter(function (l) { return l.site === siteIdx; });
  var laneOrder = shuffledIdx(siteLanes.length);
  alive.forEach(function (b, idx) {
    b.mpOrder = cmd.key; b.path = []; b.pathIdx = 0; b.repath = 0;
    b.speedMul = cmd.key === "rush" ? 1.45 : 1;
    if (cmd.key === "hold") {
      b.mpDest = { x: b.group.position.x, z: b.group.position.z };
      b.route = [{ x: b.mpDest.x, z: b.mpDest.z }]; b.routeIdx = 0;
    } else if (cmd.key === "follow" || cmd.key === "regroup") {
      b.mpDest = { x: rp.x, z: rp.z };
      b.route = [{ x: rp.x, z: rp.z }]; b.routeIdx = 0;
    } else if (!isCT()) { /* guest is CT: his bots retake the site */
      var st = SITES[siteIdx], so = SITE_OFFS[idx % SITE_OFFS.length];
      b.mpDest = { x: st.x + so[0], z: st.z + so[1] };
      b.route = [{ x: b.mpDest.x, z: b.mpDest.z }]; b.routeIdx = 0;
    } else { /* guest is T: his bots split across the site lanes */
      var lane = siteLanes[laneOrder[idx % siteLanes.length]];
      b.laneDef = lane; b.mpDest = null;
      b.route = routeToSite(b, lane); b.routeIdx = 0;
    }
  });
  radioFeedMsg(remoteBot.name, cmd.label, "rwho");
}
/* ===== Multiplayer bridge (online version = this same game) ===== */
window.CS3 = {
  game:game, player:player, bots:bots, mates:mates, remoteBot:remoteBot,
  takeover:takeover, isControlled:isControlled, ownAlive:ownAlive, ownMoney:ownMoney,
  bomb:bomb, bombMesh:bombMesh, inv:function(){return inv;},
  startMatch:startMatch, showMenu:showMenu, setSide:setSide,
  buildMap:buildMap, resetRound:resetRound, endRound:endRound,
  damagePlayer:damagePlayer, damageMate:damageMate, killBot:killBot,
  plantBombAt:plantBombAt, explodeBomb:explodeBomb, drawBar:drawBar,
  showBanner:showBanner, showToast:showToast, killfeed:killfeed,
  showNoScopePop:showNoScopePop, bombBlastDamage:bombBlastDamage,
  spawnSmoke:spawnSmoke, clearSmokeHole:clearSmokeHole,
  smokes:function(){return smokes;}, inspectWeapon:inspectWeapon,
  inspectState:function(){return {t:inspectT,knifeT:knifeFlipT,
    gunRotY:gun.rotation.y,gunVisible:gun.visible,
    knifeVisible:knifeMesh.visible};},
  buyOpen:function(){return buyOpen;}, openBuy:openBuy, closeBuy:closeBuy,
  throwGrenade:throwGrenade, spawnRemoteGrenade:spawnRemoteGrenade,
  grenades:function(){return grenades;}, pauseGame:pauseGame,
  roundMvp:function(){return roundMvp;}, computeRoundMvp:computeRoundMvp,
  matchMvp:matchMvp, mvpBannerText:mvpBannerText,
  creditMvpKill:creditMvpKill, creditMvpPlant:creditMvpPlant,
  creditMvpDefuse:creditMvpDefuse, resetMvpRound:resetMvpRound,
  navMove:navMove, navDirectMove:navDirectMove, navReset:navReset,
  hasLOS:hasLOS, tickPeek:tickPeek,
  findPath:findPath, laneDefs:laneDefs, routeToSite:routeToSite,
  colliders:function(){return colliders;}, pointBlocked:pointBlocked,
  updateBot:updateBot, updateMate:updateMate,
  updateHUD:updateHUD, isCT:isCT, applyRemoteRadio:applyRemoteRadio, siteAt:siteAt, SITES:function(){return SITES;},
  spawns:function(){return {T:T_SPAWN, CT:CT_SPAWN};},
  setMapDiffMode:function(map,diff,mode){
    game.map = map==="mirage"?"mirage":"dust2";
    game.diff = DIFFS[diff]?diff:"medium"; game.cfg = DIFFS[game.diff];
    game.matchType = (mode==="1v1"||mode==="5v5")?mode:"solo";
    document.querySelectorAll(".mapBtn").forEach(function(b){b.classList.toggle("sel",b.getAttribute("data-map")===game.map);});
    document.querySelectorAll(".diff").forEach(function(b){b.classList.toggle("sel",b.getAttribute("data-diff")===game.diff);});
    document.querySelectorAll(".modeBtn").forEach(function(b){b.classList.toggle("sel",b.getAttribute("data-mode")===game.matchType);});
    buildMap(game.map);
  }
};
})();
