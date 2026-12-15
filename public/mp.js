/* Counter Strike 3 ONLINE = the offline game (game.js) + accounts,
   invites and match sync through the polling API (lib/server.js).
   Host (inviter) simulates bots/bomb/rounds; guest mirrors the snapshot.
   The friend is rendered with the offline bot model + opposite scarf. */
(function () {
"use strict";
var $ = function (id) { return document.getElementById(id); };
var CS3 = window.CS3;
var account = null, match = null, since = 0, queue = [];
var inviteTimer = null, matchTimer = null, lastSnapRound = 0, seenDeclined = {};
var remoteTarget = null, mirrorTargets = { bots: [], mates: [] };
var lastOppTakeover = -1, suppressFeed = false;
var seenEvents = {}, evCounter = 0, pollBusy = false;
var oppSeen = false, snapSeen = false;
var remoteDeadRound = -1; /* death latch: no revive until next round */
var matchStartedAt = 0, oppGoneWarned = false, lastMvpRound = 0;
var incomingQueue = [], incomingBusy = false;
window.__mpOppTakeover = -1;

function api(path, opts) {
  opts = opts || {};
  return fetch(path, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) throw new Error(d.error || ("Eroare " + r.status));
      return d;
    });
  });
}
function msg(id, text) { var e = $(id); if (e) e.textContent = text || ""; }

/* ---------- auth ---------- */
function showAuth(which) {
  $("authOverlay").classList.remove("hidden");
  $("authBox").classList.toggle("hidden", which !== "auth");
  $("usernameBox").classList.toggle("hidden", which !== "username");
}
function enterMenu() {
  $("authOverlay").classList.add("hidden");
  $("myUsername").textContent = account.username;
  var un = $("username"); if (un) un.value = account.username;
  if (!inviteTimer) inviteTimer = setInterval(pollInvites, 2500);
  pollInvites();
}
function refreshMe() {
  return api("/api/me").then(function (d) {
    account = d.account;
    if (!d.googleConfigured) $("googleBtn").style.display = "none";
    if (!account) showAuth("auth");
    else if (!account.username) showAuth("username");
    else enterMenu();
  }).catch(function () { showAuth("auth"); });
}
function authAction(path) {
  msg("authMsg", "");
  api(path, { method: "POST", body: {
    email: $("authEmail").value.trim(), password: $("authPassword").value
  }}).then(function (d) {
    account = d.account;
    if (!account.username) showAuth("username"); else enterMenu();
  }).catch(function (e) { msg("authMsg", e.message); });
}
$("loginBtn").addEventListener("click", function () { authAction("/api/auth/login"); });
$("registerBtn").addEventListener("click", function () { authAction("/api/auth/register"); });
$("claimBtn").addEventListener("click", function () {
  msg("usernameMsg", "");
  api("/api/username", { method: "POST", body: { username: $("usernameInput").value.trim() } })
    .then(function (d) { account = d.account; enterMenu(); })
    .catch(function (e) { msg("usernameMsg", e.message); });
});
$("logoutBtn").addEventListener("click", function () {
  api("/api/auth/logout", { method: "POST", body: {} }).then(function () { location.reload(); });
});

/* ---------- invites ---------- */
function selectedSide() {
  var b = document.querySelector(".sideBtn.sel");
  return b ? b.getAttribute("data-side") : "T";
}
function sendInvite(mode) {
  var friend = $("friendUsername").value.trim();
  if (!friend) { msg("inviteMsg", "Scrie username-ul prietenului."); return; }
  msg("inviteMsg", "Se trimite invitația…");
  api("/api/invites", { method: "POST", body: {
    toUsername: friend, mode: mode, map: CS3.game.map,
    difficulty: CS3.game.diff, side: selectedSide()
  }}).then(function () {
    msg("inviteMsg", "");
    $("outgoing").textContent = "⏳ Invitație trimisă lui " + friend +
      " (" + (mode === "5v5" ? "5 vs 5" : "duel 1v1") + ") — aștepți Accept…";
  }).catch(function (e) { msg("inviteMsg", e.message); });
}
$("invite1v1").addEventListener("click", function () { sendInvite("1v1"); });
$("invite5v5").addEventListener("click", function () { sendInvite("5v5"); });

var pendingInvite = null;
function pollInvites() {
  if (!account || !account.username) return;
  api("/api/invites").then(function (d) {
    if (d.incoming && d.incoming.length && !pendingInvite) {
      pendingInvite = d.incoming[0];
      var i = pendingInvite;
      $("inviteText").innerHTML = "<b>" + i.fromUsername + "</b> te invită la " +
        (i.mode === "5v5" ? "<b>5 vs 5</b> (echipa lui vs echipa ta)" : "<b>duel 1 vs 1</b>") +
        "<br>Hartă: <b>" + (i.map === "mirage" ? "Mirage" : "Dust 2") + "</b> · " +
        "Tu ești <b>" + (i.side === "T" ? "Counter-Terorist (fular albastru)" : "Terorist (fular roșu)") + "</b>";
      $("invitePopup").classList.remove("hidden");
    }
    (d.outgoing || []).forEach(function (o) {
      if (o.status === "accepted" && o.matchId && (!match || match.id !== o.matchId)) {
        $("outgoing").textContent = "✅ " + o.toUsername + " a acceptat! Intrăm în meci…";
        api("/api/match?id=" + encodeURIComponent(o.matchId))
          .then(function (r) { startMpMatch(r.match); })
          .catch(function () {});
      } else if (o.status === "declined" && !seenDeclined[o.id]) {
        seenDeclined[o.id] = 1;
        $("outgoing").textContent = "❌ " + o.toUsername + " a refuzat invitația.";
      }
    });
  }).catch(function () {});
}
$("acceptBtn").addEventListener("click", function () {
  if (!pendingInvite) return;
  var id = pendingInvite.id; pendingInvite = null;
  $("invitePopup").classList.add("hidden");
  api("/api/invites/respond", { method: "POST", body: { id: id, accept: true } })
    .then(function (d) { startMpMatch(d.match); })
    .catch(function (e) { msg("inviteMsg", e.message); });
});
$("declineBtn").addEventListener("click", function () {
  if (!pendingInvite) return;
  var id = pendingInvite.id; pendingInvite = null;
  $("invitePopup").classList.add("hidden");
  api("/api/invites/respond", { method: "POST", body: { id: id, accept: false } }).catch(function () {});
});

/* ---------- match ---------- */
function startMpMatch(view) {
  var names = Object.keys(view.players);
  var opp = names.filter(function (n) { return n !== account.username; })[0];
  match = {
    id: view.id, host: !!view.youAreHost, mode: view.mode, opp: opp,
    mySide: view.players[account.username].side
  };
  since = view.eventSeq || 0; queue = []; lastSnapRound = 0;
  matchStartedAt = Date.now(); oppGoneWarned = false;
  oppSeen = false; snapSeen = false;
  seenEvents = {}; incomingQueue = []; remoteDeadRound = -1; lastMvpRound = 0;
  window.__mpActive = true;
  CS3.setMapDiffMode(view.map, view.difficulty, view.mode);
  CS3.setSide(match.mySide);
  var un = $("username"); if (un) un.value = account.username;
  var r = CS3.remoteBot;
  r.name = opp; r.active = true; r.alive = true; r.hp = r.maxHp = 100;
  r.kills = 0; r.deaths = 0; r.assists = 0; r.mvps = 0; r.money = 800; r.group.visible = true;
  r.dmgBy = {}; r.flashBy = null; lastOppTakeover = -1; window.__mpOppTakeover = -1;
  r.group.rotation.set(0, 0, 0);
  var sp = CS3.spawns()[match.mySide === "T" ? "CT" : "T"];
  r.group.position.set(sp.x, 0, sp.z); r.yaw = sp.yaw;
  remoteTarget = { x: sp.x, z: sp.z, yaw: sp.yaw };
  CS3.startMatch();
  var chip = $("fpsChip");
  if (chip) chip.innerHTML = "ONLINE · " + account.username + " vs " + opp +
    " · <span id=\"fpsNum\">60</span> FPS";
  CS3.showToast("🌐 Meci online cu " + opp + " — " +
    (match.mode === "5v5" ? "5 vs 5, echipa ta vs echipa lui" : "duel 1 vs 1"));
  if (matchTimer) clearInterval(matchTimer);
  matchTimer = setInterval(pollMatch, 200);
  pollMatch();
}
function stopMatch() {
  match = null; window.__mpActive = false; queue = [];
  if (matchTimer) { clearInterval(matchTimer); matchTimer = null; }
  CS3.remoteBot.active = false; CS3.remoteBot.group.visible = false;
  CS3.bots.forEach(function (b) { b.mpControlled = false; if (b.active) b.group.visible = true; });
  lastOppTakeover = -1; window.__mpOppTakeover = -1;
}
window.__mpOnShowMenu = function () { if (match) stopMatch(); };
window.__mpIsGuest = function () { return !!(match && !match.host); };
/* Round-1 freeze starts only when BOTH clients are in: whoever enters
   first used to burn the 10s freeze alone, so the other (or he, after
   the host snapshot sync) saw only ~3s of freeze. Hold at 10s until
   the friend is seen / first host snapshot arrives (15s safety). */
window.__mpFreezeHold = function () {
  if (!match || CS3.game.round !== 1) return false;
  if (Date.now() - matchStartedAt > 15000) return false;
  return match.host ? !oppSeen : !snapSeen;
};
/* Called from game.js resetRound() every round, both sides: drop combat
   events queued last round so a late hit/died cannot kill a respawned
   player, and snap the friend model to his spawn, standing. */
window.__mpOnRoundReset = function () {
  queue = []; incomingQueue = []; lastOppTakeover = -1; window.__mpOppTakeover = -1;
  if (!match) return;
  var sp = CS3.spawns()[match.mySide === "T" ? "CT" : "T"];
  remoteTarget = { x: sp.x, z: sp.z, yaw: sp.yaw, y: 0 };
};
function q(ev) {
  ev.round = CS3.game.round;
  ev.id = account.username + "-" + Date.now() + "-" + (++evCounter) + "-" +
    Math.floor(Math.random() * 1e9);
  queue.push(ev);
}

function botSnap(list) {
  return list.map(function (b) {
    return { x: +b.group.position.x.toFixed(2), z: +b.group.position.z.toFixed(2),
      y: +(b.jumpY || 0).toFixed(2),
      yaw: +b.yaw.toFixed(2), hp: Math.round(b.hp), alive: b.alive,
      active: b.active, name: b.name, kills: b.kills, deaths: b.deaths,
      assists: b.assists || 0, mvps: b.mvps || 0, money: b.money || 0 };
  });
}
function hostSnapshot() {
  var g = CS3.game, bomb = CS3.bomb;
  return {
    round: g.round, phase: g.phase, phaseT: +g.phaseT.toFixed(2), timer: Math.ceil(g.timer),
    buyTimeLeft: +Math.max(0, g.buyTimeLeft).toFixed(2),
    scoreYou: g.scoreYou, scoreBots: g.scoreBots,
    mvp: CS3.roundMvp ? CS3.roundMvp() : null,
    playerMvps: g.mvps || 0, remoteMvps: CS3.remoteBot.mvps || 0,
    bomb: { state: bomb.state, site: bomb.site, x: bomb.x, z: bomb.z,
      timer: Math.ceil(bomb.timer), wasPlanted: bomb.wasPlanted },
    bots: botSnap(CS3.bots), mates: botSnap(CS3.mates)
  };
}
function pollMatch() {
  if (!match || pollBusy) return;
  pollBusy = true;
  var p = CS3.player, inv = CS3.inv();
  var body = {
    matchId: match.id, since: since,
    player: { x: +p.pos.x.toFixed(2), y: +(p.jumpY || 0).toFixed(2),
      z: +p.pos.z.toFixed(2), yaw: +p.yaw.toFixed(3), pitch: +p.pitch.toFixed(3),
      hp: Math.round(p.hp), alive: p.alive, weapon: inv.current,
      side: match.mySide, money: CS3.ownMoney ? CS3.ownMoney() : inv.money,
      kills: CS3.game.kills, deaths: CS3.game.deaths,
      assists: CS3.game.assists || 0, mvps: CS3.game.mvps || 0,
      round: CS3.game.round,
      ownAlive: CS3.ownAlive ? CS3.ownAlive() : p.alive,
      takeover: !!(CS3.takeover && CS3.takeover.active),
      takeoverMate: CS3.takeover && CS3.takeover.active && CS3.takeover.mate
        ? CS3.mates.indexOf(CS3.takeover.mate) : -1,
      takeoverMoney: CS3.takeover && CS3.takeover.active && CS3.takeover.mate
        ? CS3.takeover.mate.money : 0 },
    events: queue.splice(0, queue.length)
  };
  if (match.host) body.hostSnapshot = hostSnapshot();
  api("/api/match/state", { method: "POST", body: body })
    .then(function (d) { pollBusy = false; applyMatchView(d.match); })
    .catch(function () { pollBusy = false; });
}
function applyMatchView(view) {
  if (!match || view.id !== match.id) return;
  since = Math.max(since, view.eventSeq || 0);
  (view.events || []).forEach(function (ev) {
    var key = ev.id || ("seq" + ev.seq);
    if (seenEvents[key]) return;          /* never apply one hit twice */
    seenEvents[key] = 1;
    incomingQueue.push(ev);
  });
  drainIncoming();
  var oppSlot = view.players[match.opp];
  if (oppSlot && view.now && Date.now() - matchStartedAt > 15000) {
    var silentMs = view.now - (oppSlot.lastSeen || 0);
    if (silentMs > 12000 && !oppGoneWarned) {
      oppGoneWarned = true;
      CS3.showToast("⚠️ " + match.opp + " s-a deconectat (nu mai răspunde). " +
        (match.host ? "Poți aștepta sau ieși la meniu." : "Hostul a plecat — meciul nu mai avansează, ieși la meniu."));
    } else if (silentMs <= 12000 && oppGoneWarned) {
      oppGoneWarned = false;
      CS3.showToast("✅ " + match.opp + " s-a reconectat.");
    }
  }
  var oppState = oppSlot && oppSlot.state;
  if (oppState) { oppSeen = true;
    remoteTarget = { x: oppState.x, z: oppState.z, yaw: oppState.yaw, y: oppState.y || 0 };
    var r = CS3.remoteBot;
    r.assists = oppState.assists || 0;
    /* --- bot takeover sync ---
       Guest in a bot: that host enemy-bot is frozen (mpControlled) and
       hidden; the remoteBot model at the guest's body position is the
       hittable representation. Host in a bot: guest hides the mirrored
       copy of that mate; remoteBot represents him. */
    var oppTake = oppState.takeover ? oppState.takeoverMate : -1;
    if (oppTake !== lastOppTakeover) {
      if (match.host && lastOppTakeover >= 0 && CS3.bots[lastOppTakeover]) {
        var prevBot = CS3.bots[lastOppTakeover];
        prevBot.mpControlled = false;
        if (oppState.round === CS3.game.round && CS3.game.phase !== "freeze") {
          prevBot.alive = false; prevBot.hp = 0; prevBot.deaths++;
          prevBot.group.visible = true; prevBot.bar.visible = false;
        }
      }
      if (!match.host && lastOppTakeover >= 0 && CS3.bots[lastOppTakeover])
        CS3.bots[lastOppTakeover].group.visible = CS3.bots[lastOppTakeover].active;
      lastOppTakeover = oppTake; window.__mpOppTakeover = oppTake;
    }
    if (match.host && oppTake >= 0 && CS3.bots[oppTake]) {
      var cb = CS3.bots[oppTake];
      cb.mpControlled = true; cb.alive = true; cb.hp = oppState.hp;
      cb.money = oppState.takeoverMoney || cb.money;
      cb.group.visible = false;
      cb.group.position.set(oppState.x, 0, oppState.z);
      cb.yaw = oppState.yaw + Math.PI;
    }
    if (!match.host && oppTake >= 0 && CS3.bots[oppTake])
      CS3.bots[oppTake].group.visible = false;
    if (!r.alive && r.hp <= 0 && CS3.game.phase !== "freeze")
      remoteDeadRound = Math.max(remoteDeadRound, CS3.game.round);
    if (match.host) {
      /* Death is FINAL for the round. The old safety-net revive here
         resurrected a just-killed guest from his stale alive=true poll,
         so he had to be killed again and again. Respawn happens only
         in resetRound() when the round number advances. */
      if (!oppState.alive && r.alive && CS3.game.phase !== "freeze" &&
          (oppState.round == null || oppState.round === CS3.game.round)) {
        r.hp = 0; CS3.killBot(r, false, { team: "mate", name: "—", kills: 0, money: 0 });
      }
      r.money = oppState.money || 0;
    } else if (oppState.round == null || oppState.round >= CS3.game.round) {
      if (remoteDeadRound >= CS3.game.round && oppState.alive &&
          (oppState.round == null || oppState.round <= CS3.game.round)) {
        /* stale alive=true from before the kill: stay dead this round */
        r.hp = 0; r.alive = false;
      } else { r.hp = oppState.hp; r.alive = oppState.alive; }
      if (r.alive) { r.group.rotation.x = 0; r.bar.visible = true; }
      r.kills = oppState.kills || 0; r.deaths = oppState.deaths || 0;
      r.assists = oppState.assists || 0; r.mvps = oppState.mvps || 0;
      r.money = oppState.money || 0; CS3.drawBar(r);
    }
  }
  if (!match.host && view.hostSnapshot) applySnapshot(view.hostSnapshot);
}
function applySnapshot(s) {
  snapSeen = true;
  var g = CS3.game;
  if (s.round !== lastSnapRound) {
    if (lastSnapRound !== 0 && s.round > lastSnapRound) {
      g.round = s.round; remoteDeadRound = -1;
      lastOppTakeover = -1; window.__mpOppTakeover = -1;
      CS3.resetRound();           /* revive, respawn, buy time, loadout rules */
      g.phase = "freeze";
      g.phaseT = Math.max(0.1, s.phaseT != null ? s.phaseT : 10);
      var r = CS3.remoteBot;
      r.active = true; r.alive = true; r.hp = r.maxHp = 100; r.group.visible = true;
      r.group.rotation.set(0, 0, 0);
    }
    lastSnapRound = s.round;
  }
  g.scoreYou = s.scoreBots; g.scoreBots = s.scoreYou;   /* mirrored perspective */
  g.timer = s.timer;
  if (s.buyTimeLeft != null && s.phase !== "roundEnd")
    g.buyTimeLeft = s.buyTimeLeft;   /* 20s buy clock synced from host */
  if (s.phase === "roundEnd") {
    /* host clock wins: 3s of continued play, synced on both screens.
       Host-computed MVP (friend/bots included) shows in the same 3s;
       counts are authoritative from the host snapshot. */
    if (s.playerMvps != null) CS3.remoteBot.mvps = s.playerMvps;
    if (s.remoteMvps != null) g.mvps = s.remoteMvps;
    var mvpNew = s.mvp && s.mvp.round !== lastMvpRound;
    if (mvpNew) lastMvpRound = s.mvp.round;
    if (g.phase !== "roundEnd" || mvpNew)
      CS3.showBanner("ROUND OVER", g.scoreYou + " — " + g.scoreBots, 3,
        "#ffd34d", s.mvp && CS3.mvpBannerText ? CS3.mvpBannerText(s.mvp) : "");
    g.phase = "roundEnd";
    if (s.phaseT != null) g.phaseT = Math.max(0.05, s.phaseT);
  } else if (s.phase === "freeze") {
    /* host clock wins: 10s freeze synced on both screens. If the guest
       slipped into live early, pull him back while host still freezes. */
    if (g.phase === "freeze" || (g.phase === "live" && s.phaseT > 0.4)) {
      g.phase = "freeze";
      if (s.phaseT != null) g.phaseT = s.phaseT;
    }
  } else if (s.phase !== "roundEnd") {
    g.phase = s.phase;
  }
  var bomb = CS3.bomb;
  if (bomb.state !== "planted" || s.bomb.state !== "planted") {
    bomb.state = s.bomb.state; bomb.site = s.bomb.site;
    bomb.x = s.bomb.x; bomb.z = s.bomb.z; bomb.wasPlanted = s.bomb.wasPlanted;
  }
  bomb.timer = s.bomb.timer;
  CS3.bombMesh.visible = s.bomb.state === "planted";
  if (s.bomb.state === "planted") CS3.bombMesh.position.set(s.bomb.x, 0, s.bomb.z);
  /* guest enemy bots = host mates; guest mates = host enemy bots */
  mirrorTargets.bots = s.mates || [];
  mirrorTargets.mates = s.bots || [];
  applyMirrorMeta(CS3.bots, mirrorTargets.bots);
  applyMirrorMeta(CS3.mates, mirrorTargets.mates);
  CS3.updateHUD();
}
function applyMirrorMeta(list, snaps) {
  list.forEach(function (b, i) {
    var s = snaps[i];
    if (!s) { b.active = false; b.group.visible = false; return; }
    if (CS3.isControlled && CS3.isControlled(b)) return; /* guest driving him */
    if (list === CS3.bots && i === lastOppTakeover) return; /* host driving him */
    b.active = s.active; b.group.visible = s.active;
    b.name = s.name; b.hp = s.hp; b.alive = s.alive;
    b.kills = s.kills; b.deaths = s.deaths;
    b.assists = s.assists || 0; b.mvps = s.mvps || 0;
    if (!CS3.isControlled || !CS3.isControlled(b)) b.money = s.money || 0;
    CS3.drawBar(b);
  });
}
function moveToward(bot, t, dt) {
  if (!t) return;
  var p = bot.group.position;
  var dx = t.x - p.x, dz = t.z - p.z;
  var d = Math.hypot(dx, dz);
  if (d > 6) { p.x = t.x; p.z = t.z; }
  else { var k = Math.min(1, dt * 10); p.x += dx * k; p.z += dz * k; }
  p.y = t.y || 0;
  /* bot model faces +z when rotated by yaw; player forward is
     (-sin yaw, -cos yaw), so the friend model needs yaw + PI */
  bot.yaw = t.yaw != null ? (bot.isRemote ? t.yaw + Math.PI : t.yaw) : bot.yaw;
  bot.group.rotation.y = bot.yaw;
  if (!bot.alive) {
    bot.group.rotation.x = Math.max(-Math.PI / 2, (bot.group.rotation.x || 0) - dt * 6);
  } else {
    bot.group.rotation.x = 0;
    bot.walkPhase += dt * (d > 0.05 ? 9 : 0);
    var sw = Math.sin(bot.walkPhase) * (d > 0.05 ? 0.55 : 0);
    bot.legL.rotation.x = sw; bot.legR.rotation.x = -sw;
  }
}
window.__mpMirrorTick = function (dt) {
  CS3.bots.forEach(function (b, i) {
    if (b.active && i !== lastOppTakeover) moveToward(b, mirrorTargets.bots[i], dt);
  });
  CS3.mates.forEach(function (m, i) {
    if (m.active && !(CS3.isControlled && CS3.isControlled(m)))
      moveToward(m, mirrorTargets.mates[i], dt);
  });
  if (CS3.remoteBot.active) moveToward(CS3.remoteBot, remoteTarget, dt);
};
window.__mpHostTick = function (dt) {
  if (CS3.remoteBot.active) moveToward(CS3.remoteBot, remoteTarget, dt);
};

/* ---------- combat events ---------- */
function hitData(head, weapon, noscope) {
  return { head: !!head, weapon: weapon || "", noscope: !!noscope,
    fromX: +CS3.player.pos.x.toFixed(2), fromZ: +CS3.player.pos.z.toFixed(2) };
}
window.__mpOnHit = function (bot, dmg, head, weapon, noscope) {
  if (!match) return;
  if (bot.isRemote) q({ type: "hit", target: match.opp,
    dmg: Math.round(dmg), data: hitData(head, weapon, noscope) });
  else if (!match.host) q({ type: "bothit", target: "mate" + bot.i,
    dmg: Math.round(dmg), data: hitData(head, weapon, noscope) });
};
window.__mpQueueHit = function (dmg, fromName, opts) {
  if (!match) return;
  var data = hitData(false, opts && opts.bomb ? "bomb" : "");
  data.fromName = fromName || "";
  if (opts && opts.bomb) data.bomb = true;
  q({ type: "hit", target: match.opp, dmg: Math.round(dmg), data: data });
};
window.__mpOnPlayerDied = function (fromBot, takeoverBody, opts) {
  if (!match) return;
  q({ type: "died", data: { takeover: !!takeoverBody,
    bomb: !!(opts && opts.bomb), noscope: !!(opts && opts.noscope) } });
  if (match.host) window.__mpCheckRoundEnd();
};
/* Assist killfeed lines ("Killer + Assister ... +$50 assist") are shown
   on BOTH screens: whoever's client produced the line sends it over. */
window.__mpOnKillfeed = function (html, opts) {
  if (!match || suppressFeed) return;
  var send = String(html).indexOf("assist") >= 0 ||
    (opts && opts.syncFeed);
  if (opts && opts.noscope && !opts.syncFeed) send = false; /* hit event covers it */
  if (!send) return;
  q({ type: "feed", data: { html: String(html).slice(0, 400) } });
};
function safeFeedHtml(html) {
  return String(html || "")
    .replace(/<(?!\/?span\b)[^>]*>/gi, "")
    .replace(/<span[^>]*>/gi, function (tag) {
      var m = tag.match(/class\s*=\s*"(you|bot|hs|assist|noscope)"/i);
      return m ? '<span class="' + m[1] + '">' : "<span>";
    }).slice(0, 400);
}
window.__mpOnRadio = function (n) {
  if (match && !match.host) q({ type: "radio", data: { n: n } });
};
window.__mpOnPlant = function (site) {
  if (match && !match.host)
    q({ type: "plant", data: { site: site.name,
      x: CS3.player.pos.x, z: CS3.player.pos.z } });
};
window.__mpOnDefuse = function () {
  if (match && !match.host) q({ type: "defuse" });
};
window.__mpOnGrenade = function (type, pos, vel) {
  if (match) q({ type: "nade", data: { t: type,
    x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2),
    vx: +vel.x.toFixed(2), vy: +vel.y.toFixed(2), vz: +vel.z.toFixed(2) } });
};
window.__mpOnSmoke = function (x, z) {
  if (match) q({ type: "smoke", data: { x: +x.toFixed(2), z: +z.toFixed(2) } });
};
window.__mpOnSmokeHole = function (x, z) {
  if (match) q({ type: "smokehole", data: { x: +x.toFixed(2), z: +z.toFixed(2) } });
};
window.__mpOnFlash = function (pos, owner) {
  if (!match) return;
  if (owner && owner !== "player" && !(CS3.isControlled && CS3.isControlled(owner)))
    return; /* only your own / your body's flash blinds the friend */
  var r = CS3.remoteBot;
  if (r.active && r.alive &&
      Math.hypot(r.group.position.x - pos.x, r.group.position.z - pos.z) < 26)
    q({ type: "flash" });
};
window.__mpCheckRoundEnd = function () {
  if (!match || CS3.game.phase !== "live" || CS3.bomb.state === "exploded") return;
  var enemyAlive = CS3.bots.filter(function (b) { return b.active && b.alive; }).length +
    ((CS3.remoteBot.active && CS3.remoteBot.alive && lastOppTakeover < 0) ? 1 : 0);
  var teamAlive = ((CS3.ownAlive ? CS3.ownAlive() : CS3.player.alive) ? 1 : 0) +
    CS3.mates.filter(function (m) { return m.active && m.alive; }).length;
  var planted = CS3.bomb.state === "planted";
  if (enemyAlive === 0) {
    if (planted && CS3.isCT()) {
      CS3.showBanner("TERRORIȘTII ELIMINAȚI", "DEFUSEAZĂ BOMBA LA " + CS3.bomb.site, 2.4, "#7db3e8");
    } else CS3.endRound("you", "ROUND WON", CS3.isCT() ? "SITE DEFENDED" : "SITE CLEARED");
  } else if (teamAlive === 0) {
    if (planted && !CS3.isCT()) {
      CS3.showBanner("ECHIPA A CĂZUT", "BOMBA E PLANTATĂ — SPERĂ CĂ NU DEFUSEAZĂ", 2.4, "#ff6a4d");
    } else CS3.endRound("bots", "ROUND LOST", "ECHIPA LUI " + match.opp + " CÂȘTIGĂ RUNDA");
  }
};
/* Apply incoming hits one at a time (~150ms apart) so HP visibly
   steps down 100 -> 74 -> 48 -> 0 with a flash per hit, instead of
   a whole burst landing in one frame as an instant death. */
function drainIncoming() {
  if (incomingBusy) return;
  var ev = incomingQueue.shift();
  if (!ev) return;
  incomingBusy = true;
  handleEvent(ev);
  var wait = (ev.type === "hit" || ev.type === "bothit") ? 150 : 0;
  setTimeout(function () { incomingBusy = false; drainIncoming(); }, wait);
}
function handleEvent(ev) {
  if (!match) return;
  if (ev.round != null && ev.round < CS3.game.round) return; /* last round */

  var r = CS3.remoteBot;
  if (ev.type === "hit") {
    if (ev.data && ev.data.fromX != null)
      r.group.position.set(ev.data.fromX, 0, ev.data.fromZ);
    /* credit the actual bot who shot (MVP/killfeed), not just friend */
    var shooter = r;
    if (ev.data && ev.data.fromName && !(ev.data && ev.data.bomb)) {
      var named = CS3.mates.concat(CS3.bots).filter(function (b) {
        return b.active && b.name === ev.data.fromName;
      })[0];
      if (named) shooter = named;
    }
    CS3.damagePlayer(ev.dmg, ev.data && ev.data.bomb
      ? { team:"enemy", name:"💣 C4", kills:0, money:0 } : shooter,
      { noscope: !!(ev.data && ev.data.noscope),
        bomb: !!(ev.data && ev.data.bomb) });
    CS3.updateHUD();
  } else if (ev.type === "bothit" && match.host) {
    var idx = parseInt(String(ev.target).replace("mate", ""), 10);
    var mate = CS3.mates[idx];
    if (mate && mate.active && mate.alive) {
      CS3.damageMate(mate, ev.dmg, CS3.remoteBot,
        { noscope: !!(ev.data && ev.data.noscope) });
      window.__mpCheckRoundEnd();
    }
  } else if (ev.type === "died") {
    remoteDeadRound = Math.max(remoteDeadRound, CS3.game.round);
    if (ev.data && ev.data.bomb && r.alive)
      CS3.killfeed('<span class="bot">💣 C4</span> ▸ <span class="bot">' +
        match.opp + "</span>");
    if (r.alive) {
      r.hp = 0; r.alive = false;
      if (!(ev.data && ev.data.takeover)) r.deaths++;
      CS3.drawBar(r);
    }
    window.__mpCheckRoundEnd();
  } else if (ev.type === "feed" && ev.data && ev.data.html) {
    suppressFeed = true;
    CS3.killfeed(safeFeedHtml(ev.data.html));
    suppressFeed = false;
    if (String(ev.data.html).indexOf("NO SCOPE") >= 0 && CS3.showNoScopePop)
      CS3.showNoScopePop();
  } else if (ev.type === "plant" && match.host) {
    var site = CS3.SITES().filter(function (s) { return s.name === ev.data.site; })[0];
    if (site && CS3.bomb.state !== "planted")
      CS3.plantBombAt(site, ev.data.x, ev.data.z, r);
  } else if (ev.type === "defuse" && match.host) {
    if (CS3.bomb.state === "planted") {
      if (CS3.creditMvpDefuse) CS3.creditMvpDefuse(r);
      CS3.bomb.state = "defused"; CS3.bombMesh.visible = false;
      CS3.endRound("bots", "BOMB DEFUSED", match.opp.toUpperCase() + " A DEFUSAT BOMBA");
    }
  } else if (ev.type === "radio" && match.host) {
    if (CS3.applyRemoteRadio && ev.data) CS3.applyRemoteRadio(ev.data.n);
  } else if (ev.type === "nade" && ev.data && CS3.spawnRemoteGrenade) {
    CS3.spawnRemoteGrenade(ev.data.t, ev.data.x, ev.data.y, ev.data.z,
      ev.data.vx, ev.data.vy, ev.data.vz);
  } else if (ev.type === "smoke" && ev.data) {
    CS3.spawnSmoke(ev.data.x, ev.data.z, 18);
  } else if (ev.type === "smokehole" && ev.data && CS3.clearSmokeHole) {
    CS3.clearSmokeHole(ev.data.x, ev.data.z);
  } else if (ev.type === "flash") {
    var fo = $("flashOverlay");
    if (fo) { fo.style.transition = "none"; fo.style.opacity = 0.92;
      setTimeout(function () { fo.style.transition = "opacity 2.2s"; fo.style.opacity = 0; }, 60); }
  }
}

/* solo start = offline bots, no MP state */
$("startBtn").addEventListener("click", function () {
  if (!match) window.__mpActive = false;
}, true);

refreshMe();
})();
