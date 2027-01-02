// Browser GP Lap Lab: reads the game's own window.__apx hooks.
// It also downloads the public all-time board for the circuit, and Copy lap the public top-10 lap recordings, from browsergp.com. Nothing is sent anywhere else.
(() => {
  if (window.__lapLab) return;
  window.__lapLab = true;

  const $ = (id) => document.getElementById(id);
  const fmt = (t) => t == null ? "–" : t >= 60 ? Math.floor(t / 60) + ":" + (t % 60).toFixed(3).padStart(6, "0") : t.toFixed(3);
  const sg = (d) => d == null ? "–" : (d > 0 ? "+" : "") + d.toFixed(2);

  const st = { n: 0, laps: [], prevS: null, lapStart: null, ts: [], tt: [], sawAuto: false, sawManual: false, invalid: false, bestAuto: null, bestMan: null, min: false, note: "", delta: null, deltaLabel: "" };

  const KEY = "lapLab.v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  const db = load(); db.log = db.log || []; db.best = db.best || {};
  st.cid = ""; st.pilot = false; st.inp = {};

  const css = document.createElement("style");
  css.textContent = `
  #lapLab{position:fixed;top:12px;right:12px;z-index:99999;width:318px;font:12px/1.35 system-ui,sans-serif;color:#eee;background:rgba(14,16,22,.88);border:1px solid #333a48;border-radius:8px;padding:8px 10px;backdrop-filter:blur(6px)}
  #lapLab .h{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
  #lapLab .h b{flex:1;font-size:13px;cursor:move;user-select:none;touch-action:none}
  #lapLab .g{display:block;width:100%;height:44px;margin-bottom:4px}
  #lapLab .bk{display:none;font-size:16px;height:24px;font-variant-numeric:tabular-nums;color:#9aa3b5}#lapLab .bk.near{color:#e8c46a}#lapLab .bk.now{color:#ff7a6e;font-weight:700}
  #lapLab .trk{display:none;margin-top:6px}
  #lapLab .trk td:nth-child(2),#lapLab .trk th:nth-child(2){text-align:right}
  #lapLab .d small{font-size:12px;color:#9aa3b5;margin-left:8px}
  #lapLab button{background:#232836;color:#eee;border:1px solid #3b4254;border-radius:5px;padding:3px 8px;font:inherit;cursor:pointer}
  #lapLab button.on{background:#1f6f3d;border-color:#2f9d58}
  #lapLab .d{font-size:20px;font-variant-numeric:tabular-nums;height:26px}
  #lapLab .dl{color:#9aa3b5;font-size:11px;margin-bottom:4px}
  #lapLab .up{color:#ff7a6e}#lapLab .down{color:#74e08f}
  #lapLab table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  #lapLab th{font-weight:400;color:#9aa3b5;text-align:right}#lapLab td{text-align:right;padding:1px 0}
  #lapLab th:first-child,#lapLab td:first-child,#lapLab th:nth-child(2),#lapLab td:nth-child(2){text-align:left}
  #lapLab .sum{margin:6px 0 4px;color:#cfd5e3}
  #lapLab .rec{color:#9fc4ff;white-space:pre-line;margin-bottom:4px;user-select:text}
  #lapLab .note{color:#e8c46a;min-height:14px}
  #lapLab .dbg{color:#6f778a;font-size:10px;margin-top:4px}
  #lapLab.min .b{display:none}`;
  document.head.append(css);

  // Hides the on-screen "Auto drive is on" label (your screen only). Uses CSS, so the game keeps working normally.
  st.hideTag = db.hideTag !== false;
  function applyTag() {
    let el = document.getElementById("lapLabHideTag");
    if (st.hideTag && !el) {
      el = document.createElement("style"); el.id = "lapLabHideTag";
      el.textContent = "#autoTag{visibility:hidden !important}";
      document.head.append(el);
    } else if (!st.hideTag && el) el.remove();
  }
  applyTag();

  const box = document.createElement("div");
  box.id = "lapLab";
  box.innerHTML = `<div class="h"><b title="Drag to move. Double-click to put it back.">Lap Lab v1.12.0</b><button data-a="exp">Export</button><button data-a="min">–</button></div><div class="h"><button data-a="auto">Auto drive: off</button><button data-a="pilot">Counted auto: off</button><button data-a="copy">Copy lap: off</button><button data-a="learn">Learn: off</button><button data-a="tag">Hide tag: on</button><button data-a="chase" title="While you drive: your gap to the quickest recorded lap of this track, and its braking points for Brake coach">Chase: off</button><button data-a="coach" title="Counts you down to each braking point of the lap you're chasing, the best auto lap, or your own best">Brake coach: off</button><button data-a="tracks">Tracks</button></div>
  <div class="b"><div class="d"></div><div class="dl"></div><div class="bk"></div><canvas class="g" width="592" height="88" title="Time gap around the lap. Above the line is slower, below is quicker. Faint: the lap before."></canvas><div class="sum"></div><div class="rec"></div><table class="laps"></table><table class="trk"></table><div class="note"></div><div class="dbg"></div></div>`;
  document.body.append(box);
  box.addEventListener("keydown", (e) => e.stopPropagation());

  // Drag the panel by its title. Where you leave it, and whether it's folded up, is remembered.
  function setMin(on) { st.min = on; box.classList.toggle("min", on); box.querySelector('[data-a="min"]').textContent = on ? "+" : "–"; }
  function place() {
    const p = db.pos;
    if (!p) { box.style.left = box.style.top = box.style.right = ""; return; }
    const r = box.getBoundingClientRect(); // always leave the title bar within reach
    box.style.right = "auto";
    box.style.left = Math.max(0, Math.min(innerWidth - r.width, p[0])) + "px";
    box.style.top = Math.max(0, Math.min(innerHeight - 36, p[1])) + "px";
  }
  const title = box.querySelector(".h b");
  let drag = null;
  title.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const r = box.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top, moved: false };
    title.setPointerCapture(e.pointerId); e.preventDefault();
  });
  title.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.moved = true; db.pos = [Math.round(e.clientX - drag.x), Math.round(e.clientY - drag.y)]; place();
  });
  const drop = () => { if (drag && drag.moved) save(db); drag = null; };
  title.addEventListener("pointerup", drop);
  title.addEventListener("pointercancel", drop);
  title.addEventListener("dblclick", () => { delete db.pos; save(db); place(); });
  addEventListener("resize", place);
  setMin(!!db.min); place();

  const autoOn = () => { const el = $("autoTag"); return !!el && !el.classList.contains("hidden"); };
  const api = () => { try { return window.__apx || null; } catch { return null; } };

  // The game only refreshes #autoTag on the grid and while driving, so in menus it is stale.
  // st.want remembers what was asked for; syncAuto() makes the game match it once the tag is live.
  st.want = false; st.setAt = 0; st.pKey = false;
  const live = (a) => a.state === "grid" || a.state === "drive";
  const autoShown = (a) => a && live(a) && performance.now() - st.setAt > 300 ? autoOn() : st.want;
  function setAuto(a, on) { st.want = on; st.setAt = performance.now(); st.pKey = false; a.auto(on); }
  function syncAuto(a) {
    if (!live(a) || performance.now() - st.setAt < 300) return;
    const on = autoOn();
    if (on !== st.want) {
      if (st.pKey) st.want = on;     // you pressed the game's own P key: follow it
      else setAuto(a, st.want);      // anything else: put your choice back
    }
    st.pKey = false;
  }
  addEventListener("keydown", (e) => {
    if (e.code !== "KeyP" || e.repeat) return;
    st.pKey = true; st.setAt = performance.now(); // give the tag time to update
  }, true);

  box.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const a = api();
    if (b.dataset.a === "min") { setMin(!st.min); db.min = st.min; save(db); place(); }
    if (b.dataset.a === "pilot" && a) {
      if (st.pilot) { st.pilot = false; st.note = ""; }
      else if (account() !== COUNTED_ACCOUNT) st.note = "Counted auto only works on the account \"" + COUNTED_ACCOUNT + "\".";
      else if (permit(a) && hiddenOk()) {
        st.pilot = true; st.copy = st.learn = false;
        if (autoOn() || st.want) setAuto(a, false);
        st.note = "Counted auto is on: laps are recorded like your own.";
        announce(a);
      }
    }
    if (b.dataset.a === "copy") {
      if (st.copy && !st.learn) { st.copy = false; st.note = ""; }
      else if (!a) st.note = "The game hasn't loaded yet. Try again in a moment.";
      else if (account() !== COUNTED_ACCOUNT) st.note = "Copy lap only works on the account \"" + COUNTED_ACCOUNT + "\".";
      else if (permit(a) && hiddenOk()) {
        st.copy = true; st.learn = st.pilot = false; st.cp = null; st.note = "Copy lap is on. It takes over when you're on track.";
        if (autoOn() || st.want) setAuto(a, false);
        announce(a);
      }
    }
    if (b.dataset.a === "learn") {
      if (st.learn) { st.learn = st.copy = false; st.note = "Learning stopped. Press Copy lap to drive what it learned."; }
      else if (!a || !live(a) && a.state !== "pause") st.note = "Start a solo time trial first, then press Learn.";
      else if (inRoom(a)) st.note = "Learning only works in solo sessions.";
      else if (autoOn() || st.want) { setAuto(a, false); st.note = "Auto drive is now off. Press Learn again."; }
      else { st.learn = st.copy = true; st.pilot = false; st.cp = null; if (a.state === "pause") prepareCopy(a.S); }
    }
    if (b.dataset.a === "tag") { st.hideTag = !st.hideTag; db.hideTag = st.hideTag; save(db); applyTag(); }
    if (b.dataset.a === "coach") { db.coach = !db.coach; save(db); st.cue = null; if (db.coach) beep(660, 0.06); }
    if (b.dataset.a === "chase") {
      db.chase = !db.chase; st.chase = st.cue = null; st.gaps = []; st.ghostLine = [];
      if (db.chase && !db.coach) { db.coach = true; beep(660, 0.06); }
      save(db);
    }
    if (b.dataset.a === "tracks") { st.tracks = !st.tracks; st.trkKey = ""; }
    if (b.dataset.a === "exp") {
      const head = "date,circuit,who,clean,time,s1,s2,s3,driver,setup,game_counted,off_track_s,steer_movement,steer_reversals_per_s,full_throttle_share,braking_points,brake_point_change_m";
      const rows = db.log.map((r) => [new Date(r.at).toISOString(), r.circuit, r.kind, r.clean ? 1 : 0, r.time.toFixed(3), ...(r.sec || [null, null, null]).map((x) => x == null ? "" : x.toFixed(3)),
        r.mode, r.setup, r.counted == null ? "" : r.counted ? 1 : 0, r.off, r.steer, r.turns, r.full, r.brakes, r.repeat].map((x) => x == null ? "" : x).join(","));
      const url = URL.createObjectURL(new Blob([[head, ...rows].join("\n")], { type: "text/csv" }));
      const l = document.createElement("a"); l.href = url; l.download = "browsergp-laps.csv"; document.body.append(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    if (b.dataset.a === "auto") {
      if (!a) st.note = "The game hasn't loaded yet. Try again in a moment.";
      else if (autoShown(a)) { setAuto(a, false); st.note = ""; }
      else if (permit(a)) { st.pilot = st.copy = st.learn = false; setAuto(a, true); st.note = live(a) ? "" : "Auto drive is ready: it takes over on the grid."; announce(a); }
    }
    b.blur();
  });

  // Multiplayer rule: only in a private, invite-only room, after you confirm that
  // everyone in it knows and agrees. Never in public rooms, Quick Match or spectating.
  // Counted auto is only for the account the game's creator agreed to (laps on it are meant not to count,
  // so the account has to be hidden from the public leaderboards: see hiddenOk).
  const COUNTED_ACCOUNT = "driver";
  const account = () => { const el = $("menuPlayer"); return el ? el.textContent.trim() : ""; };
  const inRoom = (a) => !!(a && a.mp && a.mp.racing);
  function allowed(a) {
    if (!inRoom(a)) return true;
    const m = a.mp;
    return !m.open && !m.sched && !m.watching && st.okRoom === m.room;
  }
  function permit(a) {
    if (!inRoom(a)) return true;
    const m = a.mp;
    if (m.open || m.sched || m.watching) { st.note = "Only in private invite-only rooms, never in public rooms, Quick Match or spectating."; return false; }
    if (st.okRoom === m.room) return true;
    if (confirm("This is a private room. Turn on a bot driver here?\n\nOnly do this if everyone in the room knows and agrees.")) { st.okRoom = m.room; return true; }
    st.note = "Cancelled."; return false;
  }
  // Bot laps look hand-driven to the game, so they must be hidden from the public boards on the game's side first.
  function hiddenOk() {
    if (db.hidden) return true;
    if (confirm("Bot laps are recorded like normal laps.\n\nHas the game's creator confirmed that the \"" + COUNTED_ACCOUNT + "\" account is hidden from the public leaderboards, including the daily one?")) { db.hidden = Date.now(); save(db); return true; }
    st.note = "Ask the game's creator to hide this account from the public leaderboards first."; return false;
  }
  function announce(a) {
    if (!inRoom(a) || st.said === a.mp.room) return;
    st.said = a.mp.room;
    try { a.mp.ws.send(JSON.stringify({ t: "chat", text: "I turned on a bot driver (Lap Lab). Tell me if you object." })); } catch {}
  }

  function refAt(rec, s) {
    const x = rec.ts, y = rec.tt;
    if (!x.length || s < x[0] || s > x[x.length - 1]) return null;
    let lo = 0, hi = x.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; x[m] <= s ? lo = m : hi = m; }
    const f = (s - x[lo]) / ((x[hi] - x[lo]) || 1);
    return y[lo] + (y[hi] - y[lo]) * f;
  }

  // ---- Copy lap: drive a recorded lap through the car's normal throttle, brake and steering ----
  const RKEY = "lapLab.recs";
  const recs = () => { try { return JSON.parse(localStorage.getItem(RKEY)) || {}; } catch { return {}; } };

  const get = (url) => fetch(url, { signal: AbortSignal.timeout(6000) }); // give up if the server doesn't answer

  // The circuit's all-time record. The game shares its time, sectors and setup, but not a recording,
  // so it can't be copied: it's shown to compare with the lap being copied. Asked for again after 10 minutes.
  const wr = {};
  async function loadRecord(cid) {
    const w = wr[cid] = wr[cid] || { at: 0 };
    if (Date.now() - w.at < 6e5) return;
    w.at = Date.now();
    try {
      const b = await (await get("/api/board?" + new URLSearchParams({ circuit: cid }))).json();
      const l = b.laps.filter((x) => x.time > 0).sort((x, y) => x.time - y.time)[0], i = l && l.info || {};
      w.all = b.laps.filter((x) => x.time > 0).map((x) => ({ handle: String(x.handle), time: x.time, setup: setupCode((x.info || {}).setup) }));
      w.lap = l ? { handle: String(l.handle), time: l.time, sec: Array.isArray(i.s) && i.s.length === 3 && i.s.every((t) => t > 0) ? i.s : null, setup: setupCode(i.setup) } : null;
    } catch { w.at = Date.now() - 54e4; } // no answer: try again in a minute
  }
  function recordText(cid) {
    const w = wr[cid] && wr[cid].lap; if (!w) return "";
    const out = ["Track record: " + w.handle + " " + fmt(w.time)];
    if (w.sec) out.push("S1 " + fmt(w.sec[0]) + " · S2 " + fmt(w.sec[1]) + " · S3 " + fmt(w.sec[2]));
    if (w.setup) out.push("Setup " + w.setup);
    const c = st.copy && !st.learn && st.cp && st.cp.D.c.id === cid && st.cp.src;
    if (c) out.push("Copying " + (c.handle || "your own best") + " " + fmt(c.time) + (c.time - w.time > 0.0005 ? ": best recording, " + (c.time - w.time).toFixed(3) + " s off the record" : ": that's the record"));
    const l = st.cid === cid && st.laps.find((x) => x.kind === "auto");
    if (l) out.push("Bot's last lap against the record: " + sg(l.time - w.time) + (w.sec && l.sec ? " (" + [0, 1, 2].map((i) => "S" + (i + 1) + " " + (l.sec[i] == null ? "–" : sg(l.sec[i] - w.sec[i]))).join(", ") + ")" : ""));
    return out.join("\n");
  }

  // Laps available for this circuit, quickest first: today's public top 10, one kept from an earlier day, or your own best.
  async function findLaps(D) {
    st.netFail = false;
    const cid = D.c.id, kept = recs(), found = [];
    if (kept[cid]) found.push(kept[cid]);
    try {
      const day = await (await get("/api/daily")).json();
      const top = day.circuit === cid && day.laps.filter((l) => l.replay).sort((x, y) => x.time - y.time)[0];
      if (top && !(kept[cid] && kept[cid].v && kept[cid].time <= top.time)) {
        const q = new URLSearchParams({ day: day.day, handle: top.handle, time: top.time });
        const res = await get("/api/daily/recording?" + q);
        if (!res.ok) st.netFail = true;
        const cols = res.ok && (await res.json()).cols;
        if (cols && cols[0].length > 50 && cols[0].length === cols[2].length) {
          const rec = { handle: top.handle, time: top.time, x: cols[0], z: cols[2] }; // centimetres
          if ([6, 7, 10, 12].every((i) => cols[i] && cols[i].length === cols[0].length)) { rec.steer = cols[6]; rec.v = cols[7]; rec.thr = cols[10]; rec.brk = cols[12]; }
          const old = found.findIndex((l) => l.handle && l.time >= rec.time); if (old >= 0) found.splice(old, 1);
          found.push(rec); kept[cid] = rec;
          try { localStorage.setItem(RKEY, JSON.stringify(kept)); } catch {}
        }
      }
    } catch (e) { st.netFail = true; st.err = "recording: " + ((e && e.message) || e); }
    try {
      const g = D.ghost;
      if (g && g.time > 5) {
        const n = Math.floor(g.time * 20), x = [], z = [], o = {};
        for (let i = 0; i <= n; i++) { g.pose(Math.min(g.time - 1e-3, i * g.time / n), o); x.push(o.x * 100); z.push(o.z * 100); }
        found.push({ handle: "", time: g.time, x, z });
      }
    } catch {}
    return found.sort((a, b) => a.time - b.time);
  }

  const smoothRing = (a, w) => a.map((_, i) => { let q = 0; for (let j = -w; j <= w; j++) q += a[(i + j + a.length) % a.length]; return q / (2 * w + 1); });

  // Positions and bends of a line given as sideways offsets, kept clear of the walls.
  function shapeLine(d, T) {
    const N = T.N, mod = (q) => ((q % N) + N) % N, room = T.halfW + ROOM;
    d = d.map((o) => Math.max(-room, Math.min(room, o)));
    const x = d.map((o, i) => T.x[i] + T.nx[i] * o), z = d.map((o, i) => T.z[i] + T.nz[i] * o);
    const kap = d.map((_, i) => {
      const a = mod(i - 4), c = mod(i + 4);
      let q = Math.atan2(z[c] - z[i], x[c] - x[i]) - Math.atan2(z[i] - z[a], x[i] - x[a]); q -= 2 * Math.PI * Math.round(q / 2 / Math.PI);
      return q / (4 * T.ds);
    });
    return { d, x, z, kap: smoothRing(kap, 4) };
  }

  // Limits found by driving: sideways grip G0 + G1 * speed^2 (m/s^2), braking strength, metres allowed past the road edge.
  const G0 = 16, G1 = 0.0055, BR = 27, ROOM = 0;

  // Fast plans found by an offline search (about 6,500 simulated laps), eased off until they stayed on the road in
  // repeat tests. Each only works with its own car setup: [setup, G0, G1, BR, metres kept from the road edge].
  const FAST = {
    bahrain: [[0, 0, 44, 2, 20, 50, 70], 14.58, 0.00800, 33.5, 0.94],
    baku: [[0, 5, 16, 7, 12, 45, 82], 16.74, 0.00717, 39.5, 0.97],
    catalunya: [[1, 0, 69, 17, 17, 52, 90], 15.86, 0.00688, 37.3, 0.99],
    cota: [[0, 4, 13, 0, 19, 45, 71], 17.29, 0.00628, 33.2, 1.47],
    eight: [[0, 0, 30, 18, 15, 63, 100], 18.51, 0.00614, 18.9, 1.49],
    hungaroring: [[13, 44, 10, 1, 20, 50, 93], 17.59, 0.00838, 33.6, 0.79],
    imola: [[14, 37, 79, 10, 8, 45, 100], 16.03, 0.00837, 45.0, 0.99],
    interlagos: [[0, 1, 26, 20, 16, 45, 73], 16.63, 0.00528, 30.8, 1.17],
    jeddah: [[0, 0, 19, 10, 18, 49, 80], 17.14, 0.00593, 35.5, 0.72],
    lusail: [[9, 5, 30, 11, 20, 47, 74], 17.77, 0.00593, 37.5, 0.82],
    madrid: [[12, 9, 16, 6, 10, 51, 90], 14.99, 0.00850, 38.5, 0.68],
    mexico: [[22, 0, 20, 6, 12, 47, 74], 16.04, 0.00769, 37.0, 1.59],
    miami: [[0, 38, 78, 0, 20, 45, 100], 15.07, 0.00740, 43.7, 0.75],
    monaco: [[0, 0, 10, 0, 0, 54, 100]],
    montreal: [[0, 0, 10, 1, 7, 63, 70], 16.29, 0.00639, 30.8, 1.00],
    monza: [[0, 0, 10, 0, 4, 56, 100]],
    oval: [[0, 0, 22, 20, 12, 51, 70], 15.84, 0.00533, 22.3, 0.51],
    paperclip: [[2, 4, 10, 3, 20, 58, 76], 15.43, 0.00787, 27.9, 1.22],
    redbullring: [[6, 14, 50, 6, 11, 57, 79], 15.42, 0.00764, 34.4, 1.39],
    sepang: [[6, 0, 52, 1, 15, 46, 70], 15.50, 0.00651, 37.9, 1.90],
    shanghai: [[0, 1, 46, 9, 19, 47, 70], 16.86, 0.00608, 32.0, 1.90],
    silverstone: [[0, 2, 10, 0, 7, 57, 100]],
    spa: [[0, 0, 33, 15, 19, 48, 99], 13.58, 0.00740, 35.8, 1.13],
    suzuka: [[19, 23, 22, 6, 16, 50, 83], 16.19, 0.00611, 29.3, 1.23],
    trioval: [[0, 0, 31, 20, 8, 65, 75], 11.13, 0.00742, 35.8, 1.08],
    yasmarina: [[0, 0, 39, 2, 18, 45, 70], 16.05, 0.00742, 35.9, 1.90],
    zandvoort: [[2, 0, 10, 9, 20, 48, 97], 15.74, 0.00680, 40.9, 1.02],
  };
  // Laps learned corner by corner in the simulator, eased off until 24 of 24 three-lap tests stayed on the road:
  // sideways offset (cm) and target speed (0.1 m/s) at every second track point; n is the number of track points.
  // Silverstone started from a public recording on the daily board. Each needs the setup listed in FAST.
  const LEARNED = {
    monaco: { n: 1655, gains: [5.476936, 0.3400214, 0.09916858, 3.043828, 0.6669818, 17.55254, 0.326207, 5.522921, 1.473397, 2.816795, 0.01761464, 4.181172, 0.3625919, 9.539873, 0.02340712, 0.1859797, 0.0, 0.1634975, 0.1197951, 34.01173, 0.5585848, 0.0, 2.728182, 0.04349722, 0.0, 0.003738968, 0.1605652, 0.0, 0.37313],
      d: "369 369 375 384 392 392 385 367 341 308 271 235 204 182 168 157 149 145 146 150 156 164 170 177 181 184 183 181 177 176 178 193 221 258 299 338 370 405 439 463 470 456 419 362 269 145 12 -129 -230 -281 -279 -233 -166 -103 -33 43 121 200 279 350 404 437 455 465 470 470 469 469 470 470 468 462 453 442 432 421 409 395 379 360 338 312 282 248 211 172 133 94 56 19 -16 -49 -78 -105 -132 -159 -185 -209 -231 -251 -268 -281 -290 -293 -290 -281 -266 -246 -220 -190 -156 -119 -78 -29 35 109 187 261 320 359 381 387 380 362 339 313 279 237 191 143 96 50 8 -33 -80 -130 -182 -234 -283 -330 -371 -407 -434 -453 -464 -469 -470 -468 -464 -457 -448 -437 -424 -410 -387 -348 -297 -246 -200 -163 -128 -90 -44 -1 43 100 160 213 263 305 339 362 377 386 392 395 400 405 406 405 405 409 418 431 441 447 450 454 452 443 429 414 400 389 381 376 373 374 382 396 416 435 451 460 464 451 407 330 233 138 55 -23 -94 -155 -207 -264 -327 -382 -414 -431 -444 -447 -424 -374 -305 -234 -171 -116 -66 -14 44 110 172 232 283 323 364 415 469 517 547 551 530 502 478 464 454 443 433 426 423 428 444 466 486 491 482 466 454 452 458 465 465 462 455 442 422 395 360 314 257 187 104 6 -113 -228 -317 -369 -394 -400 -400 -395 -395 -405 -415 -409 -370 -297 -207 -106 14 123 199 254 277 257 203 141 88 34 -11 -38 -43 -25 17 94 193 312 396 436 458 469 470 467 454 425 364 255 137 45 -20 -63 -102 -148 -200 -256 -319 -390 -449 -486 -504 -505 -494 -468 -419 -341 -244 -133 -12 93 166 217 243 243 214 160 90 10 -81 -170 -246 -326 -427 -521 -569 -551 -458 -318 -166 -34 75 151 208 251 282 294 292 288 291 303 319 330 334 339 348 360 374 385 396 403 407 407 404 399 392 380 366 348 327 305 281 256 230 205 180 154 125 94 62 28 -6 -39 -71 -101 -129 -154 -174 -193 -211 -229 -249 -271 -293 -314 -333 -348 -359 -364 -363 -355 -343 -329 -314 -301 -291 -287 -286 -288 -294 -303 -317 -335 -357 -382 -407 -429 -448 -461 -469 -472 -471 -469 -465 -457 -447 -434 -419 -403 -387 -371 -356 -338 -317 -295 -271 -249 -227 -208 -191 -177 -168 -162 -160 -160 -160 -163 -166 -170 -175 -180 -187 -195 -203 -213 -226 -241 -258 -277 -297 -318 -339 -358 -376 -394 -412 -429 -446 -463 -480 -496 -511 -525 -538 -550 -559 -562 -559 -550 -538 -523 -508 -494 -479 -462 -444 -426 -409 -390 -365 -335 -302 -263 -215 -159 -92 -13 80 161 197 149 24 -126 -246 -311 -326 -313 -292 -270 -213 -104 62 180 256 276 255 233 216 202 195 190 176 152 126 100 74 50 28 6 -14 -32 -50 -68 -86 -106 -126 -149 -172 -194 -214 -234 -252 -271 -288 -307 -330 -357 -386 -417 -450 -480 -499 -506 -510 -514 -520 -522 -515 -503 -487 -466 -435 -394 -329 -234 -114 23 167 268 304 260 159 31 -90 -188 -260 -312 -349 -377 -400 -418 -428 -436 -443 -448 -444 -425 -407 -396 -391 -378 -362 -351 -344 -337 -329 -318 -299 -274 -246 -211 -160 -87 8 113 218 320 396 430 423 382 315 220 111 10 -80 -161 -211 -221 -191 -124 -46 24 93 157 210 255 293 328 363 413 474 517 526 516 515 528 539 545 541 523 483 423 347 245 109 -45 -213 -356 -444 -466 -428 -326 -169 14 196 310 365 370 333 268 187 104 32 -23 -69 -107 -128 -133 -127 -115 -97 -70 -37 -4 27 61 97 137 180 227 286 345 391 423 448 469 478 475 467 449 409 348 279 208 115 8 -104 -227 -324 -384 -415 -431 -443 -443 -428 -400 -344 -262 -171 -94 -23 45 109 169 221 253 260 242 189 99 -5 -113 -225 -329 -397 -432 -424 -359 -222 -60 103 223 318 369 372 345 310 271 227 189 162 140 112 67 28 14 14 1 -16 -33 -46 -52 -51 -40 -18 11 46 85 124 163 200 234 264 289 310 330 348 364 379 392 405 415 424 434 444 454 462 468 474 479 482 485 487 488 489 490 491 493 493 493 491 489 485 480 474 467 460 447 412 387 397 417 413 404 395 386 378 371",
      v: "1102 1108 1114 1117 1118 1117 1114 1108 1102 1095 1088 1083 1071 1067 1071 1053 1015 987 971 953 933 912 893 875 856 837 817 797 776 754 731 707 681 655 644 641 627 594 549 508 462 415 378 347 318 291 267 249 241 234 236 261 319 422 571 811 998 1006 1014 1023 1032 1040 1049 1056 1062 1068 1072 1075 1077 1078 1078 1076 1063 1043 1025 1018 1025 1043 1063 1076 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1079 1079 1080 1081 1079 1064 1048 1031 1015 1000 987 975 964 955 949 945 940 932 919 899 873 841 805 769 734 704 679 658 639 623 607 591 575 559 545 534 524 515 505 496 486 477 468 459 450 450 467 506 561 619 681 692 685 678 671 663 655 647 639 634 630 625 613 597 580 562 544 524 503 474 435 408 399 396 392 386 380 375 369 367 382 422 491 604 778 1036 1052 1056 1061 1063 1061 1058 1055 1054 1063 1069 1054 1028 1011 997 982 966 943 922 903 883 857 830 804 784 768 754 740 722 700 675 649 623 598 573 548 524 500 476 453 429 404 379 353 329 307 284 262 251 245 240 243 263 296 321 324 332 368 424 519 672 668 644 615 585 554 520 483 443 404 369 339 313 291 271 252 234 216 196 178 170 165 159 156 158 162 171 191 232 326 465 456 433 405 374 345 318 297 280 263 250 245 241 235 233 246 269 311 390 449 445 441 434 424 414 405 396 384 367 345 322 300 279 259 242 236 232 245 297 424 673 1039 1086 1075 1082 1100 1118 1127 1127 1127 1127 1118 1109 1102 1096 1092 1090 1090 1092 1094 1096 1097 1098 1099 1100 1100 1099 1098 1097 1096 1094 1093 1096 1100 1098 1090 1082 1080 1079 1078 1077 1076 1076 1075 1075 1074 1074 1074 1075 1075 1076 1077 1078 1080 1082 1083 1085 1086 1087 1087 1088 1087 1087 1086 1085 1083 1082 1081 1080 1079 1078 1078 1078 1078 1078 1078 1078 1078 1078 1079 1079 1080 1081 1083 1084 1085 1086 1087 1087 1088 1088 1088 1088 1087 1087 1086 1085 1084 1082 1081 1080 1079 1079 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1074 1051 1019 996 996 1019 1052 1075 1078 1078 1079 1081 1073 1065 1054 1039 1021 997 971 943 916 892 871 850 828 806 784 760 736 711 691 668 612 550 519 516 512 488 461 435 410 381 334 299 295 307 304 306 324 318 296 276 267 260 272 303 341 399 592 986 940 895 866 860 867 885 917 959 1006 1046 1064 1072 1074 1076 1078 1063 1028 994 982 1001 1041 1082 1102 1107 1108 1075 1028 974 924 892 880 885 895 894 868 827 793 770 769 796 840 888 927 946 936 894 831 755 675 601 538 491 462 443 427 424 433 483 731 1007 974 928 899 898 903 902 898 890 878 866 851 832 811 783 746 705 664 626 593 565 544 533 529 532 541 555 572 579 572 567 563 569 692 1001 978 985 990 940 883 981 883 804 748 703 686 680 684 722 805 857 847 835 818 798 778 760 747 740 734 728 718 703 694 693 685 656 606 547 508 477 457 432 406 376 341 318 314 319 362 353 337 319 293 280 269 290 446 620 734 882 916 909 893 881 872 858 850 862 890 913 913 905 892 873 846 815 783 757 736 715 689 656 647 646 625 581 529 484 445 400 375 367 355 331 307 284 263 246 232 221 212 206 198 192 193 212 259 347 430 427 421 415 409 402 394 388 384 381 377 371 361 346 326 302 289 279 306 440 1037 1078 1078 1078 1078 1076 1070 1061 1051 1042 1038 1037 1036 1032 1021 1012 1015 1036 1092 1101 1111 1119 1125 1074 1062 1051 1042 1049 1066 1075 1077 1078 1078 1078 1078 1078 1078 1078 1078 1076 1075 1078 1086 1097 1107 1112 1111 1105 1095 1085 1079 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1078 1081 1085 1091 1098" },
    monza: { n: 2897,
      d: "155 160 165 171 176 181 187 191 196 199 202 205 206 207 207 207 206 205 204 203 201 200 198 196 195 193 191 189 187 184 182 180 177 175 172 170 167 165 162 159 157 154 151 148 145 142 139 135 131 127 124 120 116 112 109 105 102 99 96 94 91 89 87 85 83 82 80 79 78 77 76 75 75 74 74 74 74 74 74 74 74 74 75 75 76 76 77 78 79 80 81 82 83 85 87 89 90 92 94 96 98 100 102 104 105 107 109 111 113 115 117 119 122 124 127 131 134 137 141 144 148 151 154 157 159 161 162 163 164 165 166 167 168 169 170 172 174 176 178 180 183 185 187 190 193 195 198 201 204 207 210 213 216 219 222 226 230 234 238 242 247 251 256 261 266 271 276 281 286 291 296 301 306 311 316 321 326 330 335 339 344 348 352 355 359 361 361 359 355 350 346 343 341 342 345 351 358 368 379 390 400 410 418 426 435 445 454 462 468 470 470 465 457 447 438 428 418 407 392 371 343 308 264 211 144 53 -63 -184 -311 -395 -425 -413 -358 -257 -102 70 203 314 385 423 435 423 405 360 276 155 20 -87 -152 -207 -262 -308 -343 -370 -389 -401 -408 -411 -413 -416 -419 -420 -420 -417 -412 -405 -404 -406 -410 -416 -420 -423 -421 -415 -404 -388 -368 -346 -322 -295 -267 -237 -206 -174 -142 -109 -77 -42 -4 34 71 107 142 176 209 239 267 292 314 334 353 369 380 385 384 379 371 362 354 348 343 335 322 300 270 234 201 169 139 110 82 52 20 -13 -46 -79 -111 -141 -170 -196 -219 -240 -258 -275 -291 -305 -319 -331 -342 -352 -362 -370 -378 -384 -390 -396 -400 -405 -408 -411 -414 -416 -417 -419 -419 -420 -420 -420 -420 -420 -420 -420 -420 -420 -420 -420 -419 -418 -417 -416 -415 -413 -412 -411 -410 -410 -409 -408 -405 -403 -400 -396 -393 -391 -389 -387 -387 -387 -388 -390 -391 -392 -394 -396 -398 -400 -402 -404 -407 -409 -411 -413 -415 -417 -418 -419 -420 -420 -420 -419 -417 -415 -413 -410 -406 -401 -395 -388 -380 -371 -360 -348 -333 -316 -297 -277 -256 -233 -211 -188 -165 -143 -121 -98 -73 -46 -18 9 36 63 87 110 130 147 162 176 188 200 210 219 226 233 237 240 241 241 240 237 233 228 221 214 206 197 187 176 165 152 139 125 111 96 80 64 48 32 16 0 -16 -33 -49 -66 -83 -99 -115 -131 -147 -162 -177 -191 -204 -217 -229 -241 -253 -264 -275 -286 -297 -308 -319 -330 -341 -352 -362 -372 -382 -391 -400 -407 -413 -417 -420 -421 -424 -428 -433 -439 -447 -453 -454 -448 -435 -413 -384 -347 -300 -243 -171 -82 22 126 229 319 364 357 306 220 129 27 -76 -170 -271 -356 -405 -414 -364 -251 -117 37 177 283 358 400 416 423 436 453 463 465 461 454 445 435 423 411 397 383 369 356 345 336 327 320 313 308 305 303 303 303 304 304 305 308 313 321 331 342 352 361 370 379 388 395 400 403 406 408 410 412 416 420 422 421 418 415 413 409 402 393 380 359 331 297 261 223 183 140 96 50 6 -41 -95 -155 -218 -279 -335 -383 -418 -439 -452 -461 -469 -477 -491 -510 -531 -550 -566 -574 -575 -567 -552 -531 -506 -477 -447 -415 -378 -336 -291 -245 -197 -140 -76 -11 54 115 169 216 254 281 303 322 339 353 364 374 382 388 393 397 399 401 403 405 406 407 407 408 408 408 408 407 406 405 404 404 405 407 408 411 413 414 413 412 412 413 413 413 410 403 390 374 352 321 283 236 184 131 75 8 -77 -175 -276 -369 -444 -494 -509 -493 -447 -375 -291 -207 -112 -14 76 153 213 263 304 337 363 382 397 407 413 417 419 420 420 419 419 417 415 413 409 403 392 378 361 342 321 301 280 261 246 236 229 225 221 218 215 211 206 203 201 202 207 215 222 228 232 234 233 232 232 231 229 226 223 221 219 220 222 226 231 237 244 252 263 276 290 300 305 306 303 301 302 305 311 320 331 342 354 366 368 353 336 332 348 377 406 419 420 420 418 416 412 407 401 394 385 375 362 347 331 314 296 277 258 239 220 201 181 160 138 115 92 69 45 23 1 -21 -40 -59 -78 -96 -114 -132 -149 -165 -181 -196 -211 -224 -237 -249 -261 -272 -282 -292 -302 -311 -319 -328 -336 -344 -351 -359 -367 -375 -382 -389 -395 -401 -406 -410 -413 -416 -418 -419 -420 -420 -420 -420 -420 -419 -419 -419 -418 -418 -417 -416 -415 -414 -413 -411 -410 -409 -409 -408 -407 -406 -406 -405 -404 -404 -403 -403 -403 -403 -403 -402 -400 -398 -394 -390 -384 -378 -371 -361 -350 -340 -329 -320 -314 -310 -310 -317 -326 -335 -337 -336 -333 -333 -335 -337 -339 -341 -344 -348 -353 -358 -365 -373 -381 -389 -399 -408 -414 -418 -420 -421 -421 -420 -418 -416 -415 -415 -411 -401 -389 -379 -375 -380 -391 -405 -416 -428 -441 -449 -445 -431 -409 -381 -347 -295 -230 -153 -62 42 148 245 331 408 458 469 441 385 308 210 110 17 -75 -167 -246 -308 -354 -395 -441 -482 -512 -530 -537 -535 -524 -512 -502 -495 -490 -488 -489 -493 -507 -527 -546 -557 -557 -546 -525 -501 -479 -457 -409 -333 -234 -123 -15 80 187 296 390 448 470 458 419 367 298 217 133 56 -9 -65 -114 -158 -198 -233 -266 -294 -318 -337 -350 -356 -356 -352 -346 -339 -334 -332 -334 -340 -349 -361 -373 -384 -392 -397 -400 -401 -403 -406 -409 -411 -411 -410 -410 -409 -409 -410 -410 -410 -407 -401 -393 -386 -381 -380 -379 -376 -372 -368 -364 -362 -359 -358 -356 -356 -355 -355 -354 -354 -354 -353 -352 -351 -349 -347 -344 -343 -345 -348 -351 -353 -351 -341 -324 -301 -275 -251 -230 -216 -211 -212 -217 -225 -233 -240 -244 -243 -240 -235 -230 -223 -217 -210 -204 -198 -193 -188 -183 -178 -172 -166 -159 -153 -146 -140 -133 -127 -121 -115 -108 -102 -95 -89 -82 -76 -69 -62 -54 -47 -39 -31 -23 -15 -6 2 9 17 25 32 39 46 53 60 67 74 81 87 94 100 107 114 120 127 133 139 145 152 158 164 170 176 183 189 195 201 207 212 218 224 230 235 241 246 252 257 262 267 272 277 282 287 292 297 302 306 311 316 321 326 330 335 339 343 348 352 356 360 363 367 371 374 378 381 384 387 390 392 395 397 400 402 404 406 408 409 411 412 413 415 416 417 418 419 419 420 420 420 420 418 414 408 400 389 375 358 338 315 289 259 223 176 119 56 -12 -81 -148 -209 -261 -300 -336 -367 -391 -409 -419 -424 -423 -420 -416 -411 -409 -408 -409 -413 -417 -421 -422 -422 -422 -421 -419 -416 -413 -409 -404 -396 -386 -372 -357 -339 -322 -306 -292 -282 -276 -275 -279 -288 -302 -319 -338 -358 -376 -391 -402 -410 -416 -421 -426 -430 -433 -437 -440 -444 -447 -449 -448 -443 -437 -429 -421 -414 -408 -404 -400 -396 -392 -385 -375 -363 -350 -336 -322 -308 -294 -280 -267 -253 -238 -220 -200 -179 -156 -133 -109 -86 -63 -42 -19 6 34 60 84 104 122 141 162 185 206 226 245 265 285 305 325 344 362 378 392 403 411 416 419 420 420 418 415 411 406 399 392 384 375 365 353 339 324 309 293 278 262 247 233 219 206 193 181 168 156 144 133 122 113 105 98 93 88 85 84 83 82 83 84 86 88 90 93 97 101 107 113 120 127 134 141 147 152",
      v: "1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1095 1090 1086 1058 1027 987 958 929 902 878 855 834 814 794 774 753 738 723 705 679 650 622 598 576 553 530 507 485 463 441 420 399 379 360 341 322 303 284 264 245 226 210 198 192 203 242 271 250 226 205 189 179 177 188 209 242 298 389 504 627 784 1022 1035 1036 1037 1036 1036 1036 1038 1041 1045 1050 1056 1063 1070 1077 1083 1089 1094 1097 1099 1100 1100 1100 1104 1117 1137 1147 1146 1145 1143 1142 1142 1141 1141 1141 1127 1109 1099 1097 1097 1098 1099 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1101 1102 1105 1108 1110 1093 1060 1027 984 953 923 896 870 847 825 802 780 761 749 742 733 717 695 669 644 624 602 580 558 538 519 499 479 459 439 418 396 374 353 333 315 301 293 300 346 456 473 459 438 412 384 357 334 320 329 372 484 727 1148 1136 1121 1110 1105 1102 1101 1099 1098 1096 1094 1093 1091 1090 1090 1090 1090 1091 1090 1089 1085 1080 1074 1066 1056 1045 1033 1022 1011 1003 987 984 985 989 1006 1015 1023 1031 1038 1046 1054 1062 1072 1081 1089 1094 1098 1099 1099 1098 1097 1096 1095 1064 1033 1002 963 934 910 900 896 886 861 824 784 752 734 722 713 704 694 681 664 645 629 615 600 583 563 545 532 518 503 490 479 472 473 479 488 498 506 514 524 537 558 585 621 667 731 817 931 1083 1113 1109 1106 1103 1101 1099 1099 1099 1100 1101 1102 1103 1104 1106 1107 1108 1109 1111 1112 1113 1112 1109 1106 1104 1103 1103 1103 1103 1104 1105 1107 1107 1107 1096 1065 1037 1011 977 953 928 902 873 844 814 786 760 738 719 702 686 671 656 642 628 614 600 588 578 568 559 548 534 514 492 472 458 448 449 476 527 612 758 989 1150 1148 1146 1144 1142 1140 1140 1140 1141 1141 1136 1128 1123 1122 1123 1124 1124 1124 1123 1123 1123 1123 1123 1120 1116 1111 1106 1102 1100 1100 1100 1100 1100 1100 1100 1101 1104 1109 1114 1119 1121 1119 1109 1097 1088 1086 1088 1094 1101 1105 1105 1105 1104 1104 1103 1103 1102 1102 1101 1101 1100 1100 1100 1100 1100 1100 1101 1102 1103 1104 1105 1105 1105 1104 1101 1098 1095 1093 1090 1087 1083 1078 1074 1071 1068 1067 1067 1068 1071 1075 1079 1084 1088 1093 1096 1099 1101 1101 1101 1101 1101 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1099 1099 1099 1098 1098 1097 1098 1098 1099 1099 1100 1100 1101 1102 1102 1103 1106 1114 1124 1132 1133 1127 1115 1103 1093 1086 1082 1081 1083 1086 1090 1095 1099 1103 1105 1106 1106 1102 1079 1055 1034 1008 975 960 949 934 908 868 828 793 766 747 732 714 690 662 632 604 576 551 529 509 491 474 458 443 430 418 411 407 418 462 561 794 1149 1149 1133 1074 1016 952 905 867 835 810 791 776 765 756 748 748 778 811 805 800 794 786 777 768 787 834 828 819 807 795 789 787 788 788 786 780 769 756 742 729 714 694 674 655 666 756 943 1149 1150 1150 1150 1150 1150 1149 1149 1149 1148 1148 1148 1147 1144 1133 1122 1112 1104 1100 1097 1097 1098 1102 1105 1106 1105 1103 1101 1100 1099 1098 1095 1090 1084 1077 1069 1063 1062 1065 1067 1066 1063 1061 1061 1061 1061 1059 1058 1058 1058 1061 1065 1071 1079 1085 1092 1097 1100 1100 1098 1097 1099 1102 1104 1104 1104 1103 1103 1102 1102 1100 1097 1093 1088 1084 1079 1076 1073 1070 1066 1062 1062 1067 1075 1083 1088 1092 1096 1099 1101 1103 1106 1111 1118 1122 1121 1116 1109 1101 1097 1099 1106 1116 1126 1134 1138 1137 1134 1132 1129 1126 1124 1121 1118 1115 1112 1110 1107 1105 1103 1101 1101 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1074 1042 1010 969 939 907 877 849 826 807 792 777 763 746 729 712 695 679 663 648 633 619 607 595 585 576 567 559 559 563 561 552 544 536 528 521 517 514 515 518 523 528 534 541 551 564 581 602 626 654 687 724 766 810 856 903 952 1012 1062 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1101 1101 1101 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1102 1105 1110 1114 1118 1121 1123 1123 1122 1120 1117 1113 1109 1105 1102 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100" },
    silverstone: { n: 2940,
      d: "415 425 429 429 430 430 431 431 431 432 432 432 433 433 434 434 435 436 436 436 437 437 438 438 439 439 440 440 440 441 441 441 442 442 442 443 444 444 444 445 445 446 446 447 447 448 449 449 450 450 451 451 451 452 453 453 453 454 454 454 454 455 455 455 456 456 456 457 458 459 459 460 461 462 462 464 465 466 466 465 462 458 451 440 429 420 405 375 325 258 182 104 21 -73 -175 -282 -386 -483 -564 -623 -657 -668 -661 -641 -610 -570 -521 -465 -406 -345 -284 -222 -162 -106 -57 -14 26 64 98 130 157 180 199 216 230 240 247 249 245 237 226 215 203 194 187 184 184 189 196 204 212 220 230 245 267 295 328 363 398 430 459 485 508 530 550 569 588 607 626 643 657 665 664 657 643 625 605 583 559 532 502 471 443 419 403 394 393 398 404 408 410 413 420 430 440 446 447 446 443 441 441 444 446 445 443 443 447 454 465 477 487 491 494 505 522 537 544 540 528 514 504 499 489 463 415 339 237 116 -13 -137 -249 -345 -419 -470 -494 -493 -465 -402 -302 -172 -31 99 206 288 345 378 387 372 333 270 185 83 -24 -129 -221 -299 -359 -402 -426 -429 -408 -358 -281 -177 -57 67 180 275 351 406 438 438 405 340 245 122 -44 -221 -360 -441 -481 -517 -573 -617 -640 -646 -637 -618 -594 -568 -543 -520 -500 -481 -463 -445 -425 -402 -375 -344 -312 -277 -241 -205 -169 -133 -95 -56 -14 32 81 133 185 243 308 378 448 508 557 590 604 597 569 516 439 341 230 118 9 -89 -175 -246 -297 -330 -346 -348 -340 -326 -309 -291 -273 -255 -238 -223 -210 -201 -196 -194 -195 -198 -201 -206 -211 -217 -222 -227 -232 -237 -241 -246 -250 -254 -259 -263 -267 -271 -275 -279 -283 -287 -291 -295 -299 -302 -306 -310 -313 -317 -321 -325 -329 -333 -337 -341 -345 -349 -353 -357 -362 -366 -371 -375 -379 -383 -388 -392 -396 -401 -405 -410 -415 -419 -424 -430 -435 -439 -444 -448 -452 -456 -460 -463 -465 -465 -465 -463 -461 -458 -455 -452 -449 -446 -443 -439 -435 -431 -427 -422 -417 -412 -406 -401 -395 -390 -385 -381 -377 -374 -372 -371 -372 -373 -374 -376 -378 -381 -383 -386 -389 -392 -396 -401 -406 -411 -416 -422 -428 -433 -439 -445 -451 -452 -427 -384 -340 -314 -315 -344 -391 -437 -466 -469 -465 -457 -442 -419 -389 -349 -302 -248 -194 -138 -80 -20 33 74 107 139 176 225 281 336 379 415 446 471 488 497 500 503 505 511 533 567 606 634 645 634 613 596 572 534 476 386 273 149 20 -109 -231 -328 -390 -414 -406 -373 -329 -281 -222 -158 -94 -35 15 51 74 86 88 83 75 67 64 64 68 71 70 65 56 42 22 -3 -32 -62 -92 -123 -154 -186 -217 -247 -276 -306 -338 -370 -399 -423 -441 -453 -458 -458 -454 -449 -443 -436 -423 -404 -376 -339 -292 -232 -161 -79 10 105 198 284 359 419 465 499 522 534 538 534 526 516 503 489 473 452 430 412 400 389 376 356 333 306 277 244 207 166 123 80 34 -18 -77 -138 -197 -249 -292 -326 -353 -373 -388 -402 -415 -427 -437 -446 -455 -464 -471 -477 -483 -489 -495 -495 -490 -487 -490 -499 -508 -512 -509 -506 -505 -506 -510 -513 -515 -515 -514 -512 -508 -502 -493 -480 -462 -441 -417 -391 -365 -337 -308 -279 -254 -231 -209 -188 -163 -137 -108 -79 -51 -24 2 27 48 67 85 102 119 138 157 177 197 217 238 257 277 295 313 331 348 364 379 392 404 415 425 433 439 443 443 441 437 431 424 417 410 403 398 393 391 390 390 392 395 398 401 405 409 413 418 422 427 431 436 441 447 452 457 463 468 474 479 483 486 489 491 492 494 495 497 497 497 496 494 491 487 484 480 477 474 470 467 461 452 440 425 406 382 353 319 280 236 182 118 46 -34 -118 -204 -289 -368 -436 -490 -530 -557 -575 -584 -587 -586 -585 -585 -586 -584 -577 -563 -544 -520 -491 -457 -418 -374 -323 -267 -206 -144 -80 -16 48 112 174 234 291 344 392 434 469 496 515 526 528 521 509 493 477 459 438 414 386 355 322 289 257 228 203 179 156 133 108 82 55 27 -2 -29 -56 -81 -105 -127 -148 -168 -186 -203 -218 -233 -248 -269 -299 -331 -356 -367 -366 -356 -346 -343 -344 -344 -344 -345 -346 -347 -348 -348 -349 -349 -349 -349 -349 -349 -347 -345 -342 -343 -346 -353 -361 -368 -374 -381 -386 -391 -394 -395 -394 -390 -385 -378 -369 -358 -343 -323 -298 -269 -236 -199 -158 -115 -70 -23 25 74 123 170 216 259 301 343 386 429 470 507 539 564 582 593 596 591 580 563 543 521 500 478 452 419 375 321 257 184 102 9 -96 -211 -329 -445 -551 -638 -703 -746 -766 -766 -747 -712 -667 -617 -567 -515 -460 -403 -348 -299 -260 -231 -210 -194 -183 -176 -174 -176 -182 -188 -190 -186 -172 -147 -113 -70 -21 31 82 132 180 228 276 325 376 429 480 528 566 593 609 618 619 613 599 577 545 505 457 404 352 303 259 219 181 143 104 63 15 -41 -105 -174 -241 -299 -346 -379 -401 -417 -430 -441 -449 -452 -451 -446 -438 -426 -410 -389 -362 -331 -297 -262 -223 -178 -127 -71 -12 47 106 162 216 264 306 338 362 382 400 419 438 458 478 497 515 532 548 565 582 600 618 635 650 663 671 673 671 663 649 629 601 567 525 477 422 363 304 248 196 149 104 61 21 -15 -47 -76 -101 -124 -143 -160 -173 -183 -191 -198 -204 -210 -215 -219 -221 -222 -222 -221 -220 -219 -217 -216 -215 -215 -214 -215 -215 -216 -218 -219 -221 -222 -223 -224 -225 -227 -228 -229 -230 -229 -228 -226 -223 -219 -216 -213 -209 -206 -202 -199 -195 -192 -188 -185 -181 -178 -174 -170 -166 -163 -158 -154 -149 -144 -138 -133 -127 -121 -115 -109 -104 -98 -91 -85 -78 -72 -66 -60 -53 -47 -40 -34 -28 -21 -15 -9 -3 3 9 15 21 27 33 40 46 53 60 67 74 81 88 96 103 111 120 128 137 147 156 166 177 187 198 209 220 231 242 252 261 270 277 284 291 297 304 312 320 329 338 348 358 370 381 393 404 414 425 436 447 458 469 478 486 494 500 506 510 513 513 512 510 507 504 501 497 493 488 482 476 470 465 460 455 452 449 447 445 444 443 440 437 432 426 416 402 382 355 323 283 234 179 118 54 -14 -83 -151 -218 -281 -336 -380 -413 -438 -456 -472 -486 -500 -513 -525 -534 -543 -552 -558 -562 -561 -556 -544 -529 -510 -490 -470 -450 -429 -406 -381 -353 -321 -287 -251 -210 -165 -115 -60 -3 57 119 184 249 311 367 413 450 479 502 521 537 551 561 568 570 568 561 549 533 514 493 470 445 420 394 368 340 310 279 247 214 182 149 116 83 49 14 -20 -57 -96 -135 -175 -212 -247 -279 -309 -336 -360 -379 -391 -398 -401 -401 -400 -392 -381 -372 -370 -376 -389 -406 -422 -432 -434 -435 -436 -436 -437 -438 -439 -440 -441 -441 -435 -420 -401 -382 -367 -359 -359 -365 -369 -366 -352 -323 -281 -229 -166 -83 17 128 225 289 314 304 271 220 160 99 47 8 -27 -68 -126 -205 -300 -397 -482 -544 -583 -603 -608 -596 -563 -506 -425 -323 -209 -92 20 116 194 255 300 329 345 352 358 365 374 382 388 388 382 368 350 329 308 289 270 252 233 210 183 150 111 66 15 -45 -111 -183 -258 -333 -404 -466 -516 -548 -558 -543 -504 -449 -381 -309 -238 -168 -104 -47 5 51 92 131 177 234 281 303 300 291 295 312 328 344 359 373 386 402",
      v: "1100 1098 1096 1095 1096 1098 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1101 1101 1101 1101 1101 1102 1104 1105 1106 1107 1106 1105 1104 1102 1098 1077 1044 1008 951 941 951 1008 1044 1077 1097 1100 1100 1100 1100 1100 1099 1098 1097 1095 1093 1090 1088 1087 1087 1088 1090 1092 1094 1094 1094 1094 1093 1093 1094 1094 1092 1086 1080 1076 1073 1071 1070 1069 1070 1072 1075 1079 1084 1089 1094 1098 1100 1102 1103 1103 1102 1101 1101 1103 1105 1108 1110 1112 1112 1112 1111 1110 1109 1108 1106 1104 1102 1100 1099 1099 1099 1099 1099 1100 1100 1100 1100 1100 1100 1100 1100 1099 1099 1099 1099 1100 1101 1103 1105 1107 1110 1113 1116 1119 751 752 754 754 750 741 724 701 673 641 607 570 531 494 457 423 392 370 358 353 347 341 335 329 322 317 313 311 308 307 307 311 317 324 330 336 341 349 357 364 372 380 387 395 404 1100 1100 751 435 439 436 423 401 377 357 337 321 311 304 297 292 283 275 268 264 259 255 250 247 246 248 255 264 273 1080 1081 1083 1084 1086 1088 1089 1091 1093 1094 1096 1097 1098 1099 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1102 1107 1113 1121 1129 1138 1146 1150 1150 1150 1150 1149 1141 1131 1119 1106 1089 1068 1045 1021 966 942 920 902 887 878 875 877 886 899 918 939 963 1018 1043 1064 1080 1091 1099 1101 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1103 1108 1114 1117 1118 1122 1119 1123 1132 1142 897 913 927 934 932 924 922 923 915 886 834 771 702 637 598 581 575 569 553 534 520 510 507 508 510 507 497 486 480 478 477 475 473 470 462 453 445 438 431 423 416 410 404 400 396 396 399 405 411 416 421 424 427 1120 1115 1110 1106 450 455 458 457 449 441 435 430 422 414 405 396 390 385 381 377 372 366 361 357 354 355 358 362 364 366 369 373 375 375 373 1103 1100 1100 1100 388 392 396 400 1100 1100 1100 1100 1100 1100 1100 439 443 446 449 453 457 1105 1107 1108 1107 1104 1099 1091 1082 1072 1063 1053 1043 1035 1028 1023 1018 1015 1012 1010 1004 966 958 954 954 960 968 1007 1013 1016 1021 1026 1033 1039 1045 1049 1053 1056 1059 1061 1063 1065 1068 1072 1077 1082 1087 1091 1088 1081 1074 1072 1075 1083 1093 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1097 1094 1090 1085 1079 1073 1067 1061 1055 1050 1047 1044 1043 1043 1044 1047 1050 1055 1061 1067 1073 1079 1085 1090 1094 1097 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1096 1091 1089 1091 1096 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1099 1099 1099 1099 1099 1099 1099 1099 1100 1100 1100 1101 1101 1100 1100 1100 1099 1099 1099 1099 1099 1099 1099 1099 1099 1100 1100 1100 1099 1098 1097 1096 1095 1093 1092 1091 1089 1089 1088 1088 1088 1089 1090 722 723 724 725 722 712 703 698 697 692 678 659 643 629 612 591 572 557 544 533 525 520 519 1102 1102 1103 1104 1105 1106 1106 1107 1108 1108 1108 1108 1108 1108 1108 1108 1107 1107 1106 1105 1104 1103 1102 1102 1101 1101 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1101 1102 1103 1105 1108 825 827 828 829 827 822 812 798 785 775 765 755 746 738 731 724 717 709 699 690 683 678 672 667 662 657 652 647 643 639 638 1109 1108 1106 1104 1103 1102 1104 1111 1121 1131 1137 1138 637 632 628 624 621 619 617 1108 1104 1100 1100 1099 1096 1092 1087 1081 1075 1070 1066 1065 1065 1068 1072 1078 1084 1090 1095 1098 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1099 1099 1099 1098 1098 1098 1098 1099 1099 1099 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 698 699 698 690 674 651 622 591 560 527 495 462 431 403 376 348 320 299 287 280 275 269 264 259 256 256 263 275 288 305 323 338 345 343 338 334 329 326 323 322 324 328 331 335 340 348 358 367 375 381 386 392 400 410 741 1141 1148 1150 1150 1147 1140 1131 1121 1112 1104 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100 1100" },
  };
  function learnedLine(q, T) {
    if (q.n !== T.N) return null; // the circuit has changed since: don't trust it
    const N = T.N, fill = (text, k) => { const a = text.split(" "), m = a.length; return Float32Array.from({ length: N }, (_, i) => (i % 2 ? (+a[i >> 1] + +a[((i >> 1) + 1) % m]) / 2 : +a[i >> 1]) / k); };
    const d = fill(q.d, 100), plan = fill(q.v, 10);
    return { d, x: d.map((o, i) => T.x[i] + T.nx[i] * o), z: d.map((o, i) => T.z[i] + T.nz[i] * o), plan, learned: true, gains: q.gains };
  }
  const setupCode = (a) => Array.isArray(a) ? "BGP1-" + a.join("-") : "";
  const sameSetup = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

  // The smoothest line that stays "margin" metres inside the road edges: coarse passes first, then finer ones.
  function wideLine(T, margin) {
    const N = T.N, lim = T.halfW - margin, o = new Float32Array(N), x = Float32Array.from(T.x), z = Float32Array.from(T.z);
    for (const [d, times] of [[24, 500], [12, 400], [6, 300], [3, 200], [1, 120]]) for (let n = 0; n < times; n++) for (let i = 0; i < N; i++) {
      const a = (i - 2 * d + 2 * N) % N, b = (i - d + N) % N, c = (i + d) % N, e = (i + 2 * d) % N;
      const px = (4 * (x[b] + x[c]) - x[a] - x[e]) / 6, pz = (4 * (z[b] + z[c]) - z[a] - z[e]) / 6;
      const to = Math.max(-lim, Math.min(lim, (px - T.x[i]) * T.nx[i] + (pz - T.z[i]) * T.nz[i]));
      o[i] += (to - o[i]) * 0.5; x[i] = T.x[i] + T.nx[i] * o[i]; z[i] = T.z[i] + T.nz[i] * o[i];
    }
    return o;
  }
  function fastLine(D) {
    const f = FAST[D.c.id]; if (!f || !sameSetup(f[0], D.lapSetup)) return null;
    if (LEARNED[D.c.id]) return learnedLine(LEARNED[D.c.id], D.T);
    const d = f[4] >= 1.895 ? Float32Array.from(D.line.d) : wideLine(D.T, f[4]);
    return { ...shapeLine(d, D.T), v: new Float32Array(D.T.N).fill(110), lim: f.slice(1, 4) };
  }

  // Turn recorded positions into a line: sideways offset and speed at every point of the track.
  // Returns null if the recording is damaged (missing parts, or positions far off the track).
  function buildLine(rec, T) {
    if (!(rec.time > 0) || rec.x.length < 50 || rec.x.length !== rec.z.length) return null;
    const N = T.N, n = rec.x.length, X = rec.x.map((v) => v / 100), Z = rec.z.map((v) => v / 100), dt = rec.time / (n - 1);
    const mod = (q) => ((q % N) + N) % N, P = [], sp = [];
    let g = -1;
    for (let k = 0; k < n; k++) {
      if (!Number.isFinite(X[k] + Z[k])) return null;
      if (k && Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1]) > 120 * dt) return null; // a jump: over 430 km/h
      let best = -1, bd = Infinity;
      for (let q = g < 0 ? 0 : g - 5, hi = g < 0 ? N : g + 40; q < hi; q++) {
        const i = mod(q), dx = X[k] - T.x[i], dz = Z[k] - T.z[i], d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = q; }
      }
      g = best;
      const i = mod(g), dx = X[k] - T.x[i], dz = Z[k] - T.z[i];
      P.push([g * T.ds + dx * T.tx[i] + dz * T.tz[i], dx * T.nx[i] + dz * T.nz[i]]);
      if (Math.abs(P[k][1]) > T.halfW + 6) return null; // far off the track
      const a = Math.max(0, k - 2), b = Math.min(n - 1, k + 2);
      let q = 0; for (let j = a; j < b; j++) q += Math.hypot(X[j + 1] - X[j], Z[j + 1] - Z[j]);
      sp.push(q / ((b - a) * dt));
    }
    if (Math.abs(P[n - 1][0] - P[0][0] - T.len) > 60) return null; // not one full lap
    let d = new Float32Array(N), v = new Float32Array(N);
    for (let m = 0, k = 0; m < N; m++) {
      const s = P[0][0] + m * T.ds, i = mod(Math.round(s / T.ds));
      while (k < n - 2 && P[k + 1][0] < s) k++;
      const f = Math.min(1, Math.max(0, (s - P[k][0]) / ((P[k + 1][0] - P[k][0]) || 1)));
      d[i] = P[k][1] + (P[k + 1][1] - P[k][1]) * f; v[i] = sp[k] + (sp[k + 1] - sp[k]) * f;
    }
    d = smoothRing(smoothRing(d, 8), 8); v = smoothRing(v, 3);
    const ts = [], tt = [], s0 = Math.round(P[0][0] / T.len) * T.len; // when the copied lap was where, for live gaps
    P.forEach((q, k) => { const s = q[0] - s0; if (!ts.length || s > ts[ts.length - 1]) { ts.push(s); tt.push(k * dt); } });
    return { ...shapeLine(d, T), v, ts, tt };
  }

  // The game's own racing line, driven as fast as the tyres allow. Works on every circuit without a recording.
  const gripLine = (D) => ({ ...shapeLine(Float32Array.from(D.line.d), D.T), v: new Float32Array(D.T.N).fill(110) });

  // Target speed at every point of a line, plus a rough lap time used only to pick the quicker line.
  function planSpeed(L, T) {
    const N = T.N, mod = (x) => ((x % N) + N) % N, [g0, g1, br] = L.lim || [G0, G1, BR];
    // Target speed: the recording, with braking the bot can manage.
    // Never faster than the tyres can hold: sideways grip grows with speed because of the wings.
    const V = L.v.map((v, i) => { const k = Math.abs(L.kap[i]); return k > g1 ? Math.min(v, Math.sqrt(g0 / (k - g1))) : v; });
    for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) {
      const n = V[mod(i + 1)], side = n * n * Math.abs(L.kap[i]) / (g0 + g1 * n * n); // less braking while turning
      V[i] = Math.min(V[i], Math.sqrt(n * n + 2 * T.ds * br * (0.35 + n * n / 4200) * Math.sqrt(Math.max(0.1, 1 - side * side))));
    }
    const real = V.slice(); // what the engine can reach, for the estimate
    for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) {
      const u = real[mod(i - 1)]; real[i] = Math.min(real[i], Math.sqrt(u * u + 2 * T.ds * Math.max(0, Math.min(15, 620 / u) - 0.0009 * u * u)));
    }
    L.est = real.reduce((q, v) => q + T.ds / v, 0);
    return L.plan = V;
  }

  // Drives a line from buildLine() with analog steer, throttle and brake, plus its own anti-lock,
  // traction control and tyre-slip limits. Numbers were tuned on Bahrain (braking) and the Speed Oval (flat out).
  function lapDriver(L, D) {
    const T = D.T, N = T.N, c = D.car, H = D.tc.H || 0.002, car = D.tc.raw.vehicle;
    const cl = (x, a, b) => Math.max(a, Math.min(b, x)), mod = (x) => ((x % N) + N) % N;
    const at = (a, q) => { const i = Math.floor(q), f = q - i; return a[mod(i)] * (1 - f) + a[mod(i + 1)] * f; };
    const V = L.plan || planSpeed(L, T);
    let trim = 0, lock = 1, abs = 1, tcs = 1;
    return (W) => {
      const t = car.telemetry, m = Math.abs, v = Math.max(1, c.vx), s = c.s / T.ds, u = v / T.ds;
      const slipF = (m(t.SLIP_ANGLE_LF) + m(t.SLIP_ANGLE_RF)) / 2, slipR = (m(t.SLIP_ANGLE_LR) + m(t.SLIP_ANGLE_RR)) / 2;
      const spin = Math.max(m(t.WHEEL_SR_LR), m(t.WHEEL_SR_RR)), skid = Math.max(spin, m(t.WHEEL_SR_LF), m(t.WHEEL_SR_RF));
      // steering: aim at a point ahead on the line
      const ahead = Math.max(9, 4.335 + v * 0.197), q = s + ahead / T.ds;
      let al = Math.atan2(at(L.x, q) - c.x, at(L.z, q) - c.z) - c.h; al -= 2 * Math.PI * Math.round(al / 2 / Math.PI);
      const k = 2 * Math.sin(al) / ahead, e = v * k - c.r;
      if (v > 8 && slipF < 5.624) trim = cl(trim + e * 6.073 * H, -0.4, 0.4);
      let steer = cl(-(8.18 * k + 0.615 * e + trim), -1, 1);
      lock = cl(lock + (5.624 - slipF) * 1.94 * H, 0.05, 1);
      if (m(steer) < lock * 0.7) lock = Math.min(1, lock + H * 2);
      steer = cl(steer, -lock, lock);
      // speed: match the target's speed and how fast it is changing
      const wide = Math.max(0, m(c.d - at(L.d, s)) - 1), slow = 1 - Math.min(0.15, wide * 0.014);
      const want = at(V, s + u * 0.187) * slow, acc = (at(V, s + u * 0.287) - at(V, s + u * 0.087)) / 0.2;
      const cmd = acc + 6.03 * (want - c.vx), drag = 1.5 + 0.0015 * v * v;
      let gas = 0, brake = 0;
      if (cmd < -drag) brake = cl((-cmd - drag) / (17.66 + 0.012 * v * v), 0, 1) * cl(1 - (slipF - 4.407) * 0.029, 0.15, 1);
      else gas = cl((cmd + drag) / Math.min(11, 600 / v), 0, 1);
      if (want - c.vx > 1 && v > 60) gas = 1;
      gas *= cl(1 - (slipR - 4.652) * 0.25, 0, 1) * cl(1 - (slipF - 5.624) * 0.2, 0, 1);
      if (brake > 0) { abs = skid > 0.1 ? Math.max(0.05, abs - (skid - 0.1) * 180 * H) : Math.min(1, abs + 7.09 * (1 - skid / 0.1) * H); brake *= abs; }
      else abs = Math.min(1, abs + H * 8);
      if (gas > 0) { tcs = spin > 0.141 ? Math.max(0.1, tcs - (spin - 0.141) * 120 * H) : Math.min(1, tcs + 4.25 * H); gas *= tcs; }
      return { assists: W.assists, help: null, stop: false, left: false, right: false, accel: false, brake: false,
        steer: steer || 1e-6, accelAxis: gas, brakeAxis: brake };
    };
  }

  // Fills in positions, directions, bends and accelerations of a path from its sideways offsets and speeds.
  function shapePath(L, T) {
    const N = T.N, mod = (q) => ((q % N) + N) % N;
    for (let i = 0; i < N; i++) { L.x[i] = T.x[i] + T.nx[i] * L.d[i]; L.z[i] = T.z[i] + T.nz[i] * L.d[i]; }
    for (let i = 0; i < N; i++) {
      const a = mod(i - 2), b = mod(i + 2), len = Math.hypot(L.x[b] - L.x[a], L.z[b] - L.z[a]);
      let q = Math.atan2(L.x[b] - L.x[i], L.z[b] - L.z[i]) - Math.atan2(L.x[i] - L.x[a], L.z[i] - L.z[a]); q -= 2 * Math.PI * Math.round(q / 2 / Math.PI);
      L.psi[i] = Math.atan2(L.x[b] - L.x[a], L.z[b] - L.z[a]); L.kap[i] = 2 * q / len; L.acc[i] = L.v[i] * (L.v[b] - L.v[a]) / len;
      L.sg[i] = Math.sign(Math.cos(L.psi[i]) * T.nx[i] - Math.sin(L.psi[i]) * T.nz[i]);
    }
    return L;
  }

  // ---- Exact copy: follow a recording's real path, including where it runs past the road edge ----
  // Needs the recording's speed and pedals as well as its positions. Returns null if the recording is damaged.
  function exactLine(rec, T) {
    if (!rec.v || rec.v.length !== rec.x.length || !buildLine(rec, T)) return null;
    const N = T.N, n = rec.x.length, X = rec.x.map((v) => v / 100), Z = rec.z.map((v) => v / 100), dt = rec.time / (n - 1);
    const mod = (q) => ((q % N) + N) % N, P = [], arr = () => new Float32Array(N);
    let g = -1;
    for (let k = 0; k < n; k++) {
      let best = -1, bd = Infinity;
      for (let q = g < 0 ? 0 : g - 5, hi = g < 0 ? N : g + 40; q < hi; q++) {
        const i = mod(q), e = (X[k] - T.x[i]) ** 2 + (Z[k] - T.z[i]) ** 2;
        if (e < bd) { bd = e; best = q; }
      }
      g = best;
      const i = mod(g), dx = X[k] - T.x[i], dz = Z[k] - T.z[i];
      P.push([g * T.ds + dx * T.tx[i] + dz * T.tz[i], dx * T.nx[i] + dz * T.nz[i]]);
    }
    const L = { d: arr(), v: arr(), tm: arr(), x: arr(), z: arr(), psi: arr(), kap: arr(), acc: arr(), sg: arr(), thr: arr(), brk: arr(), steer: arr() };
    const curve = (a, b, c, e, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - e + f * (3 * (b - c) + e - a)));
    const j0 = Math.ceil(P[0][0] / T.ds);
    for (let m = 0, k = 0; m < N; m++) {
      const i = mod(j0 + m), s = (j0 + m) * T.ds;
      while (k < n - 2 && P[k + 1][0] < s) k++;
      const f = Math.min(1, Math.max(0, (s - P[k][0]) / ((P[k + 1][0] - P[k][0]) || 1))), mix = (q, by) => (q[k] * (1 - f) + q[k + 1] * f) / by;
      L.d[i] = curve(P[Math.max(0, k - 1)][1], P[k][1], P[k + 1][1], P[Math.min(n - 1, k + 2)][1], f);
      L.v[i] = mix(rec.v, 20); L.steer[i] = mix(rec.steer, 1000); L.thr[i] = mix(rec.thr, 20); L.brk[i] = mix(rec.brk, 2); L.tm[i] = (k + f) * dt;
    }
    return shapePath(L, T);
  }

  // The same kind of path from a learned line: sideways offsets d and target speeds V, held to what the engine can reach.
  function paceLine(d, V, T) {
    const N = T.N, mod = (q) => ((q % N) + N) % N, arr = () => new Float32Array(N);
    const L = { d: Float32Array.from(d), v: Float32Array.from(V), tm: arr(), x: arr(), z: arr(), psi: arr(), kap: arr(), acc: arr(), sg: arr(), thr: arr(), brk: arr(), steer: arr() };
    for (let i = 0; i < N; i++) { L.x[i] = T.x[i] + T.nx[i] * L.d[i]; L.z[i] = T.z[i] + T.nz[i] * L.d[i]; }
    for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) {
      const a = mod(i - 1), u = L.v[a], c = Math.sqrt(u * u + 2 * Math.hypot(L.x[i] - L.x[a], L.z[i] - L.z[a]) * Math.max(0, Math.min(15, 620 / u) - 0.0009 * u * u));
      if (c < L.v[i]) { L.v[i] = c; L.thr[i] = 1; } else if (r) L.thr[i] = 0;
    }
    return shapePath(L, T);
  }

  // Tuned offline on one Silverstone recording, over three-lap runs with and without ABS and traction control.
  // The braking look-ahead (values 15 and 26, in seconds) was then shortened on Spa, where the bot braked too early.
  const EX = [3.7475402969107123, 0.317469892582927, 0.057971, 2.55214698572963, 0.75457, 10.552, 0.39786959160586594, 6.540196845871821, 1.285, 2.6735, 0.01952893501409418, 5.932046942930728, 0.62308, 4.5801654857778, 0.027174346069372173, 0.06, 0.009566296202317127, 0.1394, 0.09532777929907953, 14.755382408430675, 0.5585847985309722, 0.10985599114145597, 2.6935059940510784, 0.013826, 0, 0.0039133, 0.04, 0, 0.37313];
  function exactDriver(L, D, K = EX, tune = null) { // tune: speed and timing changes from learning, per track point
    const T = D.T, N = T.N, c = D.car, H = D.tc.H || 0.002, raw = D.tc.raw, car = raw.vehicle, m = Math.abs;
    const cl = (x, a, b) => Math.max(a, Math.min(b, x)), mod = (x) => ((x % N) + N) % N, wr = (a) => a - 2 * Math.PI * Math.round(a / 2 / Math.PI);
    const at = (a, q) => { const i = Math.floor(q), f = q - i; return a[mod(i)] * (1 - f) + a[mod(i + 1)] * f; };
    // Tyres lose grip over a run. Corners where the last lap ran more than 0.9 m wide are taken a little slower from then on.
    const ease = new Float32Array(N).fill(1), miss = new Float32Array(N);
    const relax = () => {
      const old = ease.slice();
      for (let i = 0; i < N; i++) { const w = m(miss[i]) - 0.875493148877181; if (w > 0) for (let j = -70; j <= 10; j++) { const q = mod(i + j); ease[q] = Math.min(ease[q], Math.max(0.88, old[q] * (1 - 0.03059309674376248 * Math.min(2, w)))); } }
    };
    let trim = 0, lock = 1, abs = 1, tcs = 1, t = -1, ps = null, px = c.x, pz = c.z, li = -1, seen = 0;
    return (W) => {
      const q = car.telemetry, v = Math.max(1, c.vx), s = c.s / T.ds, u = v / T.ds, here = mod(Math.floor(s));
      if (ps !== null && ps > T.len * 0.75 && c.s < T.len * 0.25) { t = 0; if (seen > N * 0.9) relax(); seen = 0; } else if (t >= 0) t += H;
      ps = c.s;
      if (here !== li) { li = here; seen++; miss[here] = c.d - L.d[here]; }
      const slipF = (m(q.SLIP_ANGLE_LF) + m(q.SLIP_ANGLE_RF)) / 2, slipR = (m(q.SLIP_ANGLE_LR) + m(q.SLIP_ANGLE_RR)) / 2;
      const spin = Math.max(m(q.WHEEL_SR_LR), m(q.WHEEL_SR_RR)), skid = Math.max(spin, m(q.WHEEL_SR_LF), m(q.WHEEL_SR_RF));
      // steering: the recorded bend, plus corrections for being off the path or pointing away from it
      const mv = Math.hypot(c.x - px, c.z - pz), course = mv > 0.004 && mv < 1 ? Math.atan2(c.x - px, c.z - pz) : c.h; px = c.x; pz = c.z;
      const psi = L.psi[here] + wr(L.psi[mod(here + 1)] - L.psi[here]) * (s - Math.floor(s)), off = (c.d - at(L.d, s)) * L.sg[here], turn = wr(course - psi), la = K[0] + K[1] * v;
      const kr = at(L.kap, s + u * K[2]), k = kr - off / la / la - 2 * K[20] * turn / la, e = v * k - c.r;
      if (v > 8 && slipF < K[7]) trim = cl(trim + e * K[5] * H, -K[6], K[6]);
      let steer = cl(-((1 - K[24]) * K[3] * k + K[24] * (at(L.steer, s + u * K[2] * 0.5) / raw.maxSteerAngleRad + K[3] * (k - kr)) + K[4] * e + trim), -1, 1);
      lock = cl(lock + (K[7] - slipF) * K[8] * H, 0.05, 1);
      if (m(steer) < lock * 0.7) lock = Math.min(1, lock + H * 2);
      steer = cl(steer, -lock, lock);
      // speed: the recorded speed, nudged to stay level with the recorded lap
      const gap = t >= 0 && c.s > 20 && c.s < T.len - 40 && !tune ? cl(t - at(L.tm, s), -1, 1) : 0, ld = tune ? tune.lead[here] : 0, z = s + u * (K[26] + ld);
      const want = at(L.v, z) * at(ease, z) * (tune ? at(tune.sp, z) : 1) * (1 + cl(gap * K[16], -0.03, 0.03)), cmd = at(L.acc, s + u * (K[15] + ld)) + K[13] * (want - c.vx), drag = 1.5 + 0.0015 * v * v;
      const front = cl(1 - (slipF - K[9]) * K[10], 0.15, 1);
      let gas = 0, brake = 0;
      if (cmd < -drag) brake = cl((-cmd - drag) / (K[19] + K[25] * v * v), 0, 1) * front; else gas = cl((cmd + drag) / Math.min(11, 600 / v), 0, 1);
      if ((want - c.vx > 0.5 && v > 60) || (at(L.thr, s + u * (0.03 + ld)) > 0.93 && want - c.vx > -(tune && v > 60 ? 6 : K[21]))) gas = 1;
      if (at(L.brk, s + u * (0.02 + ld)) > 0.6 && c.vx > want - K[22]) { brake = Math.max(brake, K[23] * front); gas = 0; }
      gas *= cl(1 - (slipR - K[11]) * K[12], 0, 1);
      if (brake > 0) { abs = skid > K[17] ? Math.max(0.05, abs - (skid - K[17]) * 180 * H) : Math.min(1, abs + 7.09 * (1 - skid / K[17]) * H); brake *= abs; }
      else abs = Math.min(1, abs + H * 8);
      if (gas > 0) { tcs = spin > K[18] ? Math.max(0.1, tcs - (spin - K[18]) * 120 * H) : Math.min(1, tcs + 4.25 * H); gas *= tcs; }
      return { assists: W.assists, help: null, stop: false, left: false, right: false, accel: false, brake: false,
        steer: steer || 1e-6, accelAxis: gas, brakeAxis: brake };
    };
  }

  // A learned lap at full pace is only for the first flying lap after a rolling start, on fresh tyres and without the
  // game's ABS or traction control. The rest of the time a steadier version drives: a little slower, further from the walls.
  function tunedDriver(L, D) {
    const c = D.car, full = D.T.len, make = (k, v) => exactDriver(paceLine(L.d.map((x) => x * k), L.plan.map((x) => x * v), D.T), D, L.gains);
    const steady = make(0.88, 0.9); let fast = make(1, 1), laps = 0, ps = c.s;
    return (W) => {
      if (st.cp && st.cp.run) { st.cp.run = false; fast = make(1, 1); laps = 0; ps = c.s; }
      const x = W.assists || {};
      if (ps > full * 0.75 && c.s < full * 0.25) laps++;
      ps = c.s;
      if (x.abs || x.tc || Math.abs(c.vx) < 5 || laps > 1) fast = null;
      return (fast || steady)(W);
    };
  }

  // ---- Learn: the bot practises, changes how it takes each corner, and keeps whatever is quicker ----
  // Every corner has six things to learn: [brake timing (s, minus = later), corner speed (share), exit timing (s, plus = earlier gas),
  // and how far to move the line (m) at the slowest point, on the way in and on the way out].
  // Each run changes one of them per corner, mostly the ones that have been paying off there. Every so often a run drives
  // the best lap so far unchanged, to check it still holds.
  // A run always ends 150 m before the finish line, so practice never sets a lap time.
  const LKEY = "lapLab.learn", STOP = 150;
  const learned = () => { try { return JSON.parse(localStorage.getItem(LKEY)) || {}; } catch { return {}; } };
  const keepLearned = (key, e) => { const all = learned(); all[key] = e; try { localStorage.setItem(LKEY, JSON.stringify(all)); return true; } catch { return false; } };
  const learnKey = (D) => D.c.id + " " + setupCode(D.lapSetup); // each setup learns on its own
  const GENE = { step: [0.025, 0.015, 0.04, 0.35, 0.35, 0.35], lo: [-0.22, -0.15, -0.16, -1.8, -1.8, -1.8], hi: [0.25, 0.15, 0.36, 1.8, 1.8, 1.8] };
  const GN = GENE.step.length;
  const widen = (genes) => genes.map((g) => g.concat(new Array(Math.max(0, GN - g.length)).fill(0))); // from before there were six

  // Splits a line into corners: each slow point, from just before the braking to the end of the next straight.
  function findCorners(v, T) {
    const end = T.N - Math.round(STOP / T.ds), back = Math.round(40 / T.ds), out = [];
    let up = true, hi = 0, lo = 0, from = 0;
    for (let i = 1; i < end; i++) {
      if (up) { if (v[i] > v[hi]) hi = i; else if (v[i] < v[hi] * 0.96) { up = false; lo = i; const b = Math.max(0, hi - back); if (out.length) out[out.length - 1].b = b; from = out.length ? b : 0; } }
      else if (v[i] < v[lo]) lo = i;
      else if (v[i] > v[lo] * 1.04) { up = true; hi = i; out.push({ a: from, m: lo, b: end }); }
    }
    return out;
  }

  // A driver for a base line with one set of corner changes applied.
  function learnedDriver(line, corners, genes, D) {
    const T = D.T, N = T.N, arr = () => new Float32Array(N), L = {};
    for (const k of ["d", "v", "thr", "brk"]) L[k] = Float32Array.from(line[k]);
    for (const k of ["tm", "x", "z", "psi", "kap", "acc", "sg", "steer"]) L[k] = arr();
    const sp = arr().fill(1), lead = arr(), half = 80 / T.ds;
    corners.forEach((c, n) => {
      const [brk, pace, exit, shift, into = 0, out = 0] = genes[n];
      let top = 0; for (let i = c.a; i < c.b; i++) top = Math.max(top, line.v[i]);
      for (let i = c.a; i < c.b; i++) {
        const f = Math.max(0, Math.min(1, (i - c.m + 5) / 10));
        lead[i] = brk * (1 - f) + exit * f;
        sp[i] = 1 + pace * Math.max(0, Math.min(1, (top - line.v[i]) / Math.max(1, top - line.v[c.m])));
      }
      for (const [by, mid] of [[shift, 0], [into, -60], [out, 60]]) if (by) for (let j = -Math.floor(half); j <= half; j++) {
        const i = (c.m + Math.round(mid / T.ds) + j + N) % N, room = Math.max(Math.abs(line.d[i]), T.halfW - 0.3);
        L.d[i] = Math.max(-room, Math.min(room, L.d[i] + by * Math.cos(j / half * Math.PI / 2) ** 2));
      }
    });
    return exactDriver(shapePath(L, T), D, EX, { sp, lead });
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function rollingStart(a) {
    const press = (k) => { for (const t of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, bubbles: true })); };
    for (let i = 0; i < 25 && a.state !== "pause"; i++) { if (a.state === "drive" || a.state === "grid") press("Escape"); await wait(300); }
    if (!st.learn || a.state !== "pause") return false;
    const b = [...document.querySelectorAll("button")].find((x) => x.offsetParent && /^rolling start/i.test(x.textContent.trim()));
    if (b) b.click();
    return !!b;
  }

  function makeLearner(D, e) {
    const T = D.T, c = D.car, H = D.tc.H || 0.002, cid = D.c.id, key = learnKey(D), end = T.len - STOP;
    const corners = findCorners(e.line.v, T), n = corners.length;
    if (!n) return null;
    if (!e.genes || e.genes.length !== n) { e.genes = corners.map(() => new Array(GN).fill(0)); e.base = corners.map(() => null); e.best = null; e.runs = 0; }
    e.genes = widen(e.genes); if (e.best) e.best.genes = widen(e.best.genes);
    const first = (i) => GENE.step.map((x, g) => g === 0 || (g > 2 && i % 2) ? -x : x); // the sign is the direction to try next
    e.step = corners.map((_, i) => { const q = e.step && e.step.length === n ? e.step[i] : []; return q.concat(first(i).slice(q.length)); });
    // how much each change has been winning lately, in seconds: what to try next is drawn from this
    if (!e.pay || e.pay.length !== n || e.pay[0].length !== GN) e.pay = corners.map(() => new Array(GN).fill(0.03));
    e.since = e.since || 0; e.won = e.won || 0;
    e.fail = e.fail || [];
    let run = null, drive = null, over = true;
    const copy = (x) => JSON.parse(JSON.stringify(x));
    function begin() {
      const check = e.since >= 9 || e.won >= Math.max(4, n * 0.6) || e.base.some((t) => t == null), genes = copy(e.genes), pick = [];
      if (!check) genes.forEach((g, i) => {
        const w = e.pay[i].map((x) => x + 0.005);
        let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0; while (k < GN - 1 && (r -= w[k]) > 0) k++;
        const go = () => Math.max(Math.min(GENE.lo[k], g[k]), Math.min(Math.max(GENE.hi[k], g[k]), g[k] + e.step[i][k]));
        if (Math.abs(go() - g[k]) < Math.abs(e.step[i][k]) * 0.3) e.step[i][k] *= -1; // already at the limit: try the other way
        pick[i] = k; g[k] = go();
      });
      run = { check, genes, pick, t: 0, on: false, at: 0, from: 0, time: [], bad: corners.map(() => false), off: 0, slow: 0, ps: c.s };
      drive = learnedDriver(e.line, corners, genes, D); over = false;
    }
    function finish(done) {
      over = true; e.runs++;
      const r = run;
      if (r.check) {
        const clean = done && !r.bad.includes(true);
        const same = (i) => e.best && e.genes[i].every((g, q) => g === e.best.genes[i][q]), proven = e.best && corners.every((_, i) => same(i));
        e.won = 0; e.since = clean || proven ? 0 : 9; // something new went wrong: fix it and check again right away, so the rest gets confirmed
        const back = (i) => { if (i < 0 || !e.best || same(i)) return false; e.genes[i] = copy(e.best.genes[i]); e.step[i] = e.step[i].map((x) => x * 0.6); return true; };
        const total = clean ? r.time.reduce((a, b) => a + b, 0) : null;
        if (clean && e.first == null) e.first = total;
        if (clean && (!e.best || total < e.best.total)) e.best = { total, genes: copy(e.genes), base: r.time.slice() };
        else if (clean && !proven) corners.forEach((_, i) => { if (r.time[i] > e.best.base[i] + 0.01) back(i); }); // undo only the corners that got slower
        else if (!clean && proven) e.best = { total: 1e9, genes: copy(e.genes), base: copy(e.best.base) }; // the best lap wasn't repeatable: it has to prove itself again
        corners.forEach((_, i) => {
          if (r.bad[i]) { // undo what was new in this corner, or else in the one before it; if nothing was, make it safer
            const k = e.fail[i] = Math.min(3, (e.fail[i] || 0) + 1);
            if (!(e.best && e.best.total < 1e9 && (back(i) | (k > 1 && back(i - 1))))) {
              const g = e.genes[i];
              g[0] = Math.min(GENE.hi[0], g[0] + 0.02 * k); g[1] = Math.max(-0.35, g[1] - 0.02 * k); for (let q = 2; q < GN; q++) g[q] *= 0.5;
            }
          } else if (r.time[i] != null) e.fail[i] = 0;
          // a corner that was put back, or spoiled by a mistake just before it, is compared with its time on the best lap
          const known = e.best && e.best.total < 1e9 ? e.best.base[i] : null;
          e.base[i] = r.time[i] == null || r.bad[i] || r.bad[i - 1] || (known != null && same(i)) ? known : r.time[i];
        });
      } else {
        e.since++;
        r.pick.forEach((k, i) => {
          if (r.time[i] == null && !r.bad[i] || r.bad[i - 1]) return; // never got there, or arrived off line: says nothing about this change
          const s = e.step[i], won = r.bad[i] ? 0 : Math.max(0, e.base[i] - r.time[i]);
          e.pay[i][k] = +(e.pay[i][k] * 0.65 + Math.min(0.15, won) * 0.35).toFixed(5);
          if (won > 0.003) { e.won++; e.genes[i][k] = r.genes[i][k]; e.base[i] = r.time[i]; s[k] = Math.sign(s[k]) * Math.min(GENE.step[k] * 2, Math.abs(s[k]) * 1.4); }
          else { s[k] *= -0.6; if (Math.abs(s[k]) < GENE.step[k] * 0.15) s[k] = Math.sign(s[k]) * GENE.step[k] * 0.6; }
        });
      }
      const saved = keepLearned(key, e);
      st.note = "Learning " + cid + ": " + e.runs + " runs. " + (e.best && e.best.total < 1e9 ? "Quickest checked run is " + (e.first - e.best.total).toFixed(2) + " s better than the first clean one." : "Still looking for a clean run.") + (saved ? "" : " (Couldn't save: browser storage is full.)");
      const a = api();
      setTimeout(async () => { if (st.learn && !(await rollingStart(a)) && st.learn) { st.learn = st.copy = false; st.note = "Learning stopped: it needs a solo session with Rolling start in the pause menu."; } }, 0);
    }
    const hold = (W) => ({ assists: W.assists, help: null, stop: false, left: false, right: false, accel: false, brake: false, steer: 1e-6, accelAxis: 0, brakeAxis: c.vx > 2 ? 0.8 : 0 });
    return (W) => {
      if (st.cp && st.cp.run) { st.cp.run = false; begin(); }
      if (over) return hold(W);
      const r = run, o = drive(W);
      if (!r.on) { if (r.ps > T.len * 0.75 && c.s < T.len * 0.25) r.on = true; r.ps = c.s; return o; }
      r.t += H;
      const k = corners[r.at];
      if (c.grassWheels === 4) { r.off += H; if (r.off > 0.02) r.bad[r.at] = true; }
      r.slow = c.vx < 4 ? r.slow + H : 0;
      if (r.slow > 1 || Math.abs(c.d) > T.halfW + 8 || r.t > 400) { r.bad[r.at] = true; finish(false); return hold(W); }
      if (c.s >= Math.min(end, k.b * T.ds)) {
        r.time[r.at] = r.t - r.from; r.from = r.t; r.off = 0;
        if (++r.at >= n) { finish(true); return hold(W); }
      }
      return o;
    };
  }

  // What was learned for this circuit, if it was with the setup that's on the car now.
  function learnedFor(D) {
    const e = learned()[learnKey(D)];
    return e && e.line && e.line.v.length === D.T.N && sameSetup(e.setup, D.lapSetup) ? e : null;
  }
  const round = (a, k) => Array.from(a, (x) => Math.round(x * k) / k);
  async function prepareLearning(D, cp) {
    let e = learnedFor(D);
    if (!e) { // new setup: start from what was learned here with another one, if there is any
      const all = learned(), old = Object.keys(all).filter((k) => k.startsWith(D.c.id + " ") && all[k].best && all[k].line.v.length === D.T.N).map((k) => all[k]).sort((x, y) => x.best.total - y.best.total)[0];
      if (old) e = { setup: Array.from(D.lapSetup), line: old.line, genes: old.best.genes, base: old.best.base.map(() => null), best: null, runs: 0 };
    }
    if (!e) {
      st.note = "Getting ready to learn. Loading a lap to start from...";
      let L = null;
      for (const lap of await findLaps(D)) { try { L = lap.handle && exactLine(lap, D.T); } catch {} if (L) break; }
      if (!L) { let g = null; try { g = fastLine(D); } catch {} g = g || gripLine(D); if (!g.plan) planSpeed(g, D.T); L = paceLine(g.d, g.plan, D.T); }
      e = { setup: Array.from(D.lapSetup), line: { d: round(L.d, 1000), v: round(L.v, 100), thr: round(L.thr, 100), brk: round(L.brk, 100) } };
    }
    if (st.cp !== cp || !st.learn) return;
    const go = makeLearner(D, e);
    if (!go) { st.learn = st.copy = false; st.note = "There are no corners to learn on this circuit."; return; }
    cp.drive = go; cp.run = false;
    st.note = "Learning " + D.c.id + (e.runs ? ": carrying on from run " + e.runs + "." : ".");
    if (!(await rollingStart(api())) && st.learn) { st.learn = st.copy = false; st.note = "Learning needs a solo session with Rolling start in the pause menu. Start one, then press Learn again."; }
  }

  // A new plan only takes over when the car is slow or at the start line, never in the middle of a corner.
  function nextPlan(cp) { if (cp && cp.next) { cp.drive = cp.next; cp.next = null; } }

  async function prepareCopy(D) {
    const cp = st.cp = { D, drive: null };
    if (st.learn) { if (D.line && D.line.d) { const g = gripLine(D); planSpeed(g, D.T); cp.drive = lapDriver(g, D); } return prepareLearning(D, cp); }
    // Recorded laps can be faster than any normal driving (some bounce off the walls), so each one is
    // planned within the tyres' limits, and the quickest plan wins: a recording or the game's racing line.
    let L = null, rec = null, top = null;
    const consider = (l, from) => { planSpeed(l, D.T); if (!L || l.est < L.est) { L = l; rec = from; } };
    try { if (D.line && D.line.d) consider(gripLine(D), null); } catch (e) { st.err = String((e && e.message) || e); }
    let fast = null; try { fast = L && fastLine(D); } catch (e) { st.err = String((e && e.message) || e); }
    if (fast) { cp.safe = lapDriver(L, D); L = fast; if (!L.plan) planSpeed(L, D.T); cp.fast = true; }
    if (L) cp.drive = L.gains ? tunedDriver(L, D) : lapDriver(L, D); // start on the racing line right away, and look for laps meanwhile
    const e = L && learnedFor(D), cs = e && e.best ? findCorners(e.line.v, D.T) : [];
    const smart = cs.length > 0 && cs.length === e.best.genes.length;
    if (smart) { cp.safe = cp.safe || cp.drive; cp.drive = learnedDriver(e.line, cs, e.best.genes, D); cp.fast = cp.exact = true; }
    st.note = L ? "Driving the fastest racing line. Looking for laps to compare..." : "Copy lap is on. Loading a lap to copy...";
    const laps = await findLaps(D);
    if (st.cp !== cp || !st.copy) return;
    for (const lap of laps) {
      let l = null; try { l = buildLine(lap, D.T); } catch (e) { st.err = String((e && e.message) || e); }
      if (l) { top = top || lap; if (!fast) consider(l, lap); continue; }
      const kept = recs(); // damaged: forget it if it was saved, then try the next one
      if (lap.handle && kept[D.c.id]) { delete kept[D.c.id]; try { localStorage.setItem(RKEY, JSON.stringify(kept)); } catch {} }
    }
    // An exact copy of a recorded lap beats every other plan. The calm plan stays ready in case it goes wrong.
    // (Not where a learned lap has its own tuned driver: that one is tested, a copy there is not.)
    for (const lap of smart || (L && L.gains) ? [] : laps) {
      let l = null; try { l = lap.handle && exactLine(lap, D.T); } catch (e) { st.err = String((e && e.message) || e); }
      if (!l) continue;
      if (!cp.safe && L) cp.safe = lapDriver(L, D);
      if (!cp.safe) break;
      cp.fast = cp.exact = true; cp.next = exactDriver(l, D);
      if (!cp.drive || !live(api()) || api().state === "grid" || Math.abs(D.car.vx) < 5) nextPlan(cp);
      const q = buildLine(lap, D.T); cp.ref = { ts: q.ts, tt: q.tt, time: lap.time, who: lap.handle + "'s" };
      cp.src = lap;
      st.note = "Copying " + lap.handle + "'s exact line (" + fmt(lap.time) + "). Use Rolling start in the pause menu for a full battery.";
      await setupTip(cp, lap, D);
      return;
    }
    if (!L) {
      st.copy = false;
      st.note = st.netFail ? "Couldn't load today's laps from the server, and there's no other lap for this circuit. Try again in a moment."
        : laps.length ? "The recording for this circuit is damaged, so it can't be copied."
        : "No lap to copy on this circuit yet. Set a clean lap yourself, or try today's track.";
      return;
    }
    if (rec && !smart) { cp.next = lapDriver(L, D); if (!cp.drive || !live(api()) || api().state === "grid" || Math.abs(D.car.vx) < 5) nextPlan(cp); }
    const name = (q) => q.handle ? q.handle + "'s" : "your own best";
    if (top) { const q = top === rec ? L : buildLine(top, D.T); cp.ref = { ts: q.ts, tt: q.tt, time: top.time, who: name(top) }; }
    if (smart) { st.note = "Driving what it learned here in " + e.runs + " practice runs. Use Rolling start in the pause menu for a full battery."; return; }
    if (fast) {
      if (cp.fast) st.note = "Driving the " + (fast.learned ? "learned lap" : "fast plan") + " for this circuit and setup. Use Rolling start in the pause menu for a full battery.";
      return;
    }
    const tip = FAST[D.c.id] ? " For the fast plan, use setup " + setupCode(FAST[D.c.id][0]) + "." : "";
    if (!rec) {
      st.note = "Driving the fastest racing line" + (top ? ": quicker for the bot than copying " + name(top) + " lap (" + fmt(top.time) + ")." : ".") + " Use Rolling start in the pause menu for a full battery." + tip;
      return;
    }
    const who = name(rec);
    cp.src = rec;
    st.note = "Copying " + who + " lap (" + fmt(rec.time) + "). Use Rolling start in the pause menu for a full battery.";
    if (!rec.handle) return;
    await setupTip(cp, rec, D);
  }

  async function setupTip(cp, rec, D) {
    try { // does that driver share a setup, and are you using it?
      const b = await (await get("/api/board?" + new URLSearchParams({ circuit: D.c.id, handle: account() }))).json();
      const l = b.laps.find((x) => x.handle === rec.handle), su = l && l.info && l.info.setup;
      if (st.cp === cp && su && !su.every((x, i) => x === D.lapSetup[i])) st.note += " For their setup: Leaderboards, open " + rec.handle + "'s setup, Copy to my setups.";
    } catch {}
  }

  // The game bends stick steering by your "Stick sensitivity" setting, which would also bend the bot's.
  // While Copy lap drives, the game's default is used; this works out your own setting to put back after.
  function myStick() {
    const read = (k) => { try { return JSON.parse(localStorage.getItem("apex.set." + k)); } catch { return null; } };
    const X = [30, 40, 50, 75, 100], Y = [2, 1.6, 1.25, 1, 0.8]; // the game's own table
    let v = read("stickSteer"); if (typeof v !== "number") v = X[read("stickSens")] ?? 50;
    let i = 1; while (i < 4 && v > X[i]) i++;
    return [v <= 30 ? 2 : Y[i - 1] * (Y[i] / Y[i - 1]) ** ((v - X[i - 1]) / (X[i] - X[i - 1])), Math.max(0, (30 - v) / 30)];
  }

  // Counted auto: feed the game's racing-line driver through the car's normal controls,
  // so the game records the lap like a hand-driven one (best lap, ghost, saved time).
  function patch(D) {
    const tc = D.tc;
    if (!tc || tc.__ll) return;
    tc.__ll = true;
    const step = tc.step, setSens = tc.setSens;
    const orig = function (W, Y) { const q = step.call(this, W, Y); if (!Y) trace(tc.car); return q; };
    let mine = null, fixed = false;
    if (setSens) tc.setSens = function (keys, stick, ease, calm) {
      mine = [stick, calm];
      return setSens.call(this, keys, fixed ? 1.25 : stick, ease, fixed ? 0 : calm);
    };
    const fixStick = (on) => {
      if (on === fixed || !setSens) return;
      fixed = on;
      const [stick, calm] = on ? [1.25, 0] : mine || myStick();
      setSens.call(tc, 0, stick, undefined, calm); // 0 and undefined leave the other settings alone
    };
    tc.step = function (W, Y) {
      const a = api();
      try {
        const G = a && a.S;
        const copying = !!(st.copy && !Y && st.cp && st.cp.D === G && st.cp.drive && a.state === "drive" && allowed(a) && !autoOn());
        // Rolling start: the game's own driver settles the car for the first 3 seconds, so leave it alone until then.
        const runUp = copying && !!(W && W.auto);
        // The bot steers and brakes for itself, so it drives without your steering and braking assists.
        // Only its own input changes: your settings stay as they are, and apply again as soon as you drive.
        const X = W && W.assists;
        const input = copying && X && (X.steer || X.brake) ? { ...W, assists: { ...X, steer: 0, brake: 0 } } : W;
        fixStick(copying && !runUp);
        if (runUp) { st.hits = (st.hits || 0) + 1; st.cp.run = true; }
        else if (copying) {
          st.hits = (st.hits || 0) + 1;
          return orig.call(this, traffic(a, G, st.cp.drive(input)), Y);
        }
        if (st.pilot && !Y && G && G.line && a.state === "drive" && allowed(a) && !autoOn()) {
          if (G.rivals && !G.rivals.guest) G.rivals.guest = { car: G.car, off: 0, want: 0, cap: Infinity };
          const o = st.inp = { assists: null, left: false, right: false, accel: false, brake: false, stop: false, help: null };
          // The game now returns a driver object to use as the input; older versions filled in "o".
          const d = tc.autoInput(G.line.v, o, 1, G.line, G.rivals ? G.rivals.guest : null);
          st.hits = (st.hits || 0) + 1;
          return orig.call(this, d || o, Y);
        }
      } catch (e) { st.err = String((e && e.message) || e); }
      return orig.call(this, W, Y);
    };
  }

  // The recorded lap knows nothing about other cars: slow down rather than drive into the back of one.
  function traffic(a, G, o) {
    if (!inRoom(a) || !a.mp.remotes) return o;
    const c = G.car, L = G.T.len;
    for (const r of a.mp.remotes.values()) {
      const q = r && r.car; if (!q || r.out || !r.last || !Number.isFinite(q.s + q.d)) continue;
      const gap = (((q.s - c.s) % L) + L) % L - 5.6, shut = c.vx - (q.vx || 0); // 5.6 m: one car length
      if (gap > 120 || Math.abs(q.d - c.d) > 2.4 || shut < 0.5 && gap > 3) continue;
      if (gap < 8 + shut * 0.4 + (shut > 0 ? shut * shut / 24 : 0)) { o.accelAxis = 0; o.brakeAxis = Math.max(o.brakeAxis || 0, shut > 0.5 ? 0.8 : 0.1); o.accel = false; }
    }
    return o;
  }

  // Your best lap and the best auto lap on each circuit are kept with their timing around the track,
  // so there is something to compare with straight after a refresh.
  const TKEY = "lapLab.traces";
  const traces = () => { try { return JSON.parse(localStorage.getItem(TKEY)) || {}; } catch { return {}; } };
  function keepTrace(cid, slot, rec, len) {
    const all = traces(), e = all[cid] = all[cid] || {};
    if (e[slot] && e[slot].len === Math.round(len) && e[slot].time <= rec.time) return;
    const ts = [], tt = [], n = rec.ts.length;
    for (let i = 0; i < n; i++) if (!i || i === n - 1 || rec.tt[i] - tt[tt.length - 1] >= 0.25) { ts.push(+rec.ts[i].toFixed(1)); tt.push(+rec.tt[i].toFixed(3)); }
    e[slot] = { time: rec.time, sec: rec.sec, ts, tt, brakes: rec.brakes, len: Math.round(len) };
    try { localStorage.setItem(TKEY, JSON.stringify(all)); } catch {} // storage full: it still works until you refresh
  }
  function keptTrace(cid, slot, len) { // a lap from before the track itself was changed is no use
    const r = (traces()[cid] || {})[slot];
    return r && r.time > 0 && r.len === Math.round(len) && Array.isArray(r.ts) && Array.isArray(r.tt) && r.ts.length > 10 && r.ts.length === r.tt.length ? r : null;
  }

  // Chase: the quickest recorded lap of this circuit, to drive against by hand. Only shows things: it never touches the controls.
  async function loadChase(D, cid) {
    const c = st.chase = { cid, len: D.T.len, ref: null, busy: true };
    for (const lap of (await findLaps(D)).filter((l) => l.handle)) {
      let l = null; try { l = buildLine(lap, D.T); } catch {}
      if (l) { c.ref = { ...brakeZones(l.ts, l.tt), ts: l.ts, tt: l.tt, time: lap.time, who: lap.handle }; break; }
    }
    c.busy = false;
  }
  const chasing = () => db.chase && st.chase && st.chase.cid === st.cid ? st.chase.ref : null;
  // Where a recorded lap braked, and the slowest it went after each one. Slowing harder than air drag alone is braking.
  // A zone lasts until the car picks up speed again, and starts where it first came off full pace. Small lifts are left out.
  function brakeZones(ts, tt) {
    const n = ts.length, v = [], acc = [], zones = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4); v.push((ts[b] - ts[a]) / ((tt[b] - tt[a]) || 1)); }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); acc.push((v[b] - v[a]) / ((tt[b] - tt[a]) || 1)); }
    let q = null;
    for (let i = 0; i < n; i++) {
      if (q && v[i] > q.low * 1.03) q = null;
      if (!q && acc[i] < -5.5 - 0.0016 * v[i] * v[i]) {
        let k = i; while (k > 0 && acc[k - 1] < -3 && ts[i] - ts[k - 1] < 150) k--;
        zones.push(q = { s: Math.round(ts[k]), from: v[k], low: v[i] });
      }
      if (q) q.low = Math.min(q.low, v[i]);
    }
    const keep = zones.filter((z) => z.low < z.from * 0.93);
    return { brakes: keep.map((z) => z.s), slow: keep.map((z) => Math.round(z.low * 3.6)) };
  }

  // Brake coach: counts you down to each braking point while you drive by hand, in solo sessions only.
  let sound = null;
  function beep(hz, len) {
    try {
      sound = sound || new AudioContext();
      if (sound.state === "suspended") sound.resume();
      const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime;
      o.frequency.value = hz; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(sound.destination); o.start(t); o.stop(t + len);
    } catch {}
  }
  // Braking points of the lap to follow. Dabs within 60 m of each other are one braking zone.
  function brakePoints() {
    const r = [chasing(), st.bestAuto, st.bestMan].find((x) => x && x.brakes && x.brakes.length);
    if (!r) return null;
    if (st.zones && st.zones.r === r) return st.zones;
    const at = [];
    for (const b of r.brakes.slice().sort((x, y) => x - y)) if (!at.length || b - at[at.length - 1].last > 60) at.push({ s: b, last: b }); else at[at.length - 1].last = b;
    return st.zones = { r, at: at.map((x) => x.s) };
  }
  function coach(car, L, now) {
    const z = brakePoints(); if (!z) { st.cue = null; return; }
    const was = st.cue, s = car.s;
    // stay with a point until just past it, then look for the next one
    if (was && was.z === z && was.hit) { if (now < was.hit + 500) return; }
    let at = null, gap = 1e9;
    for (const p of z.at) { const g = (((p - s) % L) + L) % L; if (g < gap) { gap = g; at = p; } }
    const same = was && was.z === z && !was.hit;
    // it was just ahead, and now it's just behind: brake
    if (same && was.gap < 40 && (((s - was.at) % L) + L) % L < 40) { was.hit = now; was.gap = 0; beep(1320, 0.16); return; }
    const c = st.cue = same && was.at === at ? was : { z, at, step: 0, hit: 0 };
    c.gap = gap;
    const t = gap / Math.max(1, car.vx), step = car.vx < 15 ? 0 : t < 0.5 ? 2 : t < 1 ? 1 : 0;
    if (step > c.step) { c.step = step; beep(660, 0.07); }
  }

  const esc = (t) => String(t).replace(/[&<>"]/g, (x) => "&#" + x.charCodeAt(0) + ";");
  // Every circuit you have a time on.
  function trackTable() {
    const el = box.querySelector(".trk"), key = st.tracks ? st.n + " " + st.cid : "";
    el.style.display = st.tracks ? "table" : ""; box.querySelector(".laps").style.display = st.tracks ? "none" : "";
    if (!st.tracks || st.trkKey === key) return;
    st.trkKey = key;
    const laps = {}; for (const r of db.log) laps[r.circuit] = (laps[r.circuit] || 0) + 1;
    const rows = Object.keys(db.best).sort().map((id) => {
      const m = db.best[id].man, a = db.best[id].auto;
      return `<tr><td>${esc(id)}</td><td>${fmt(m && m.time)}</td><td>${fmt(a && a.time)}</td><td>${m && a ? sg(m.time - a.time) : "–"}</td><td>${laps[id] || 0}</td></tr>`;
    }).join("");
    el.innerHTML = "<tr><th>Track</th><th>You</th><th>Auto</th><th>Gap</th><th>Laps</th></tr>" + (rows || '<tr><td colspan="5">No saved times yet</td></tr>');
  }

  // The slowest lap on the public board that still beats your best hand-driven one.
  function nextRival(cid, mine) {
    const all = wr[cid] && wr[cid].all; if (!all || !mine) return null;
    const me = account();
    return all.filter((l) => l.time < mine - 0.0005 && l.handle !== me).sort((x, y) => y.time - x.time)[0] || null;
  }

  // Your clean hand-driven laps here: the best sectors added up, and how even the last ten were.
  function lapStats(cid) {
    if (st.stats && st.stats.cid === cid && st.stats.n === st.n) return st.stats;
    const mine = db.log.filter((r) => r.circuit === cid && r.kind === "manual" && r.clean && r.time > 0);
    const split = mine.filter((r) => Array.isArray(r.sec) && r.sec.length === 3 && r.sec.every((t) => t > 0));
    const q = { cid, n: st.n, laps: mine.length, ideal: null, avg: null, spread: null };
    if (mine.length > 1) q.gain = mine[0].time - Math.min(...mine.map((r) => r.time));
    if (split.length > 1) q.ideal = [0, 1, 2].reduce((t, i) => t + Math.min(...split.map((r) => r.sec[i])), 0);
    const last = mine.slice(-10).map((r) => r.time);
    if (last.length > 2) {
      q.of = last.length; q.avg = last.reduce((x, y) => x + y, 0) / last.length;
      q.spread = Math.sqrt(last.reduce((x, t) => x + (t - q.avg) ** 2, 0) / last.length);
    }
    return st.stats = q;
  }

  // Where your braking points differ most from the auto lap's. Only points that are each other's nearest count.
  function brakeGaps(mine, auto) {
    if (!mine || !auto) return [];
    const near = (x, list) => list.reduce((b, y) => b == null || Math.abs(y - x) < Math.abs(b - x) ? y : b, null), out = [];
    for (const s of auto) {
      const m = near(s, mine);
      if (m == null || near(m, auto) !== s || Math.abs(m - s) > 80 || Math.abs(m - s) < 8) continue;
      out.push({ km: s / 1000, by: m - s });
    }
    return out.sort((x, y) => Math.abs(y.by) - Math.abs(x.by)).slice(0, 3);
  }

  // What the car did during a lap, so bot laps and hand-driven laps can be compared afterwards.
  const newTrace = () => ({ time: 0, move: 0, turns: 0, dir: 0, last: null, full: 0, braking: false, brakes: [], off: 0 });
  function trace(c) {
    const q = st.tr; if (!q) return;
    const H = 0.002, d = c.delta || 0, step = q.last == null ? 0 : d - q.last;
    q.time += H; q.last = d; q.move += Math.abs(step);
    if (Math.abs(step) > 2e-5) { const g = Math.sign(step); if (q.dir && g !== q.dir) q.turns++; q.dir = g; }
    if (c.thr > 0.98) q.full += H;
    if (!q.braking && c.brk > 0.1) { q.braking = true; if (q.brakes.length < 60) q.brakes.push(Math.round(c.s)); }
    else if (q.braking && c.brk < 0.02) q.braking = false;
    if (c.grassWheels === 4) q.off += H;
  }
  function traceRow(q, mode, cid) {
    if (!q || q.time < 5) return {};
    const old = st.brk && st.brk.mode === mode && st.brk.cid === cid ? st.brk.at : null, gaps = [];
    if (old) for (const s of q.brakes) { const g = Math.min(...old.map((o) => Math.abs(o - s)), 1e9); if (g < 60) gaps.push(g); }
    st.brk = { mode, cid, at: q.brakes };
    const per = (x) => +(x / q.time).toFixed(3);
    return { steer: per(q.move), turns: per(q.turns), full: per(q.full), brakes: q.brakes.length, off: +q.off.toFixed(2),
      repeat: gaps.length ? +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1) : null };
  }

  function startLap(now) {
    st.tr = newTrace(); st.modes = {};
    st.ghostLine = st.gaps; st.gaps = [];
    st.lapStart = now; st.ts = []; st.tt = [];
    st.sawAuto = st.sawManual = st.invalid = false;
  }

  function finishLap(a, D, now) {
    const time = a.last;
    if (!time) return;
    let sec = null;
    try { const v = D.sectors.view().last; if (v && v.sectors) sec = v.sectors.slice(); } catch {}
    const kind = st.sawAuto && !st.sawManual ? "auto" : st.sawManual && !st.sawAuto ? "manual" : "mixed";
    const clean = kind === "manual" && !st.invalid;
    const dur = (now - st.lapStart) / 1000, k = dur > 0 && Math.abs(time / dur - 1) < 0.05 ? time / dur : 1;
    const rec = { n: ++st.n, kind, clean, time, sec, ts: st.ts, tt: st.tt.map((t) => t * k), brakes: st.tr ? st.tr.brakes : [] };
    let cid = "?"; try { cid = D.c.id; } catch {}
    let counted = null; try { const v = D.sectors.view().last; if (v && typeof v.counted === "boolean") counted = v.counted; } catch {}
    const mode = Object.keys(st.modes || {}).join("+") || "hand";
    db.log.push({ at: Date.now(), circuit: cid, kind, clean, time, sec, mode, setup: setupCode(D.lapSetup), counted, ...traceRow(st.tr, mode, cid) });
    if (db.log.length > 500) db.log.splice(0, db.log.length - 500);
    const slot = kind === "auto" ? "auto" : clean ? "man" : null;
    if (st.note.startsWith("New best")) st.note = "";
    if (slot === "man") {
      const p = db.best[cid] && db.best[cid].man;
      if (p && time < p.time) st.note = "New best: " + fmt(time) + ", " + (p.time - time).toFixed(3) + " s quicker than before!";
    }
    if (slot) {
      const b = db.best[cid] = db.best[cid] || {};
      if (!b[slot] || time < b[slot].time) b[slot] = { time, sec, at: Date.now() };
    }
    save(db);
    st.laps.unshift(rec); st.laps.length = Math.min(st.laps.length, 8);
    if (kind === "auto") { if (!st.bestAuto || time < st.bestAuto.time) { st.bestAuto = rec; keepTrace(cid, "auto", rec, D.T.len); } }
    else if (clean) { st.lastMan = rec; if (!st.bestMan || time < st.bestMan.time) { st.bestMan = rec; keepTrace(cid, "man", rec, D.T.len); } }
    const foe = chasing() || st.bestAuto;
    st.foe = foe ? foe.who || "auto" : "";
    st.loss = st.lastMan && foe ? losses(st.lastMan, foe, D.T.len) : [];
    st.brakeGap = st.lastMan && foe ? brakeGaps(st.lastMan.brakes, foe.brakes) : [];
    const c = st.copy && kind === "auto" && st.cp && st.cp.ref;
    if (c) st.note = "Copied lap: " + fmt(time) + ", " + sg(time - c.time) + " s against " + c.who + " lap (" + fmt(c.time) + ").";
  }

  // The three 200 m pieces of track where lap "a" lost the most time to lap "b".
  function losses(a, b, len) {
    const n = Math.max(1, Math.round(len / 200)), out = [];
    for (let i = 0; i < n; i++) {
      const s0 = i * len / n, s1 = (i + 1) * len / n, t = [refAt(a, s0), refAt(a, s1), refAt(b, s0), refAt(b, s1)];
      if (t.includes(null)) continue; // the very start and end of a lap may not be covered
      const lost = (t[1] - t[0]) - (t[3] - t[2]);
      if (lost >= 0.03) out.push({ km: s0 / 1000, lost });
    }
    return out.sort((x, y) => y.lost - x.lost).slice(0, 3);
  }

  const IDLE = "The bot is on but isn't driving";
  const STUCK = "The bot is on but the car isn't moving. The game may have changed again.";
  function tick(now) {
    requestAnimationFrame(tick);
    const a = api(); let D = null;
    try { D = a && a.S; } catch {}
    if (!D || !D.car || !D.T) return;
    patch(D);
    if ((autoOn() || st.want || st.pilot) && !allowed(a)) {
      if (autoOn() || st.want) setAuto(a, false);
      st.pilot = false;
      st.note = "Turned off: not a private room you approved.";
    }
    syncAuto(a);
    if (st.learn && inRoom(a)) { st.learn = st.copy = false; st.note = "Learning only works in solo sessions."; }
    if (st.copy && !allowed(a)) { st.copy = false; st.note = "Copy lap turned off: not a private room you approved."; }
    if (st.copy && live(a) && (!st.cp || st.cp.D !== D)) prepareCopy(D);
    if (live(a) && st.note.startsWith("Auto drive is ready")) st.note = "";
    if (a.state === "grid") { st.prevS = null; st.lapStart = null; return; }
    if (a.state !== "drive") return;
    const car = D.car, s = car.s, L = D.T.len, bot = st.copy ? !!(st.cp && st.cp.drive) : st.pilot && allowed(a), auto = autoOn() || bot;
    let cid = st.cid; try { cid = D.c.id; } catch {}
    if (cid !== st.cid) { // new circuit: don't compare with laps from the last one
      st.cid = cid; st.bestAuto = st.bestMan = st.lastMan = st.delta = null; st.laps = []; st.loss = [];
      st.prevS = st.lapStart = null; st.pred = null; st.gaps = []; st.ghostLine = []; st.brakeGap = []; st.cue = null;
      st.bestAuto = keptTrace(cid, "auto", L); st.bestMan = keptTrace(cid, "man", L);
    }
    if (bot && !autoOn() && !a.after) {
      if (st.lastHit !== st.hits) { st.lastHit = st.hits; st.lastHitAt = now; if (st.note.startsWith(IDLE)) st.note = ""; }
      else if (now - (st.lastHitAt || (st.lastHitAt = now)) > 2000) st.note = IDLE + (st.err ? " (" + st.err + ")" : "") + ". Tell me this message.";
      if (Math.abs(car.vx) > 1) { st.movedAt = now; if (st.note === STUCK) st.note = ""; }
      else if (now - (st.movedAt || (st.movedAt = now)) > 5000) st.note = STUCK;
    } else st.lastHitAt = st.movedAt = 0;
    // The exact copy may run off the road for a moment, like the lap it follows. The fast plan may not.
    st.offAt = car.grassWheels === 4 ? st.offAt || now : 0;
    const wideTooLong = !!st.offAt && (!(st.cp && st.cp.exact) || now - st.offAt > 1000);
    if (bot && st.copy && !st.learn && !autoOn() && st.cp.fast && (wideTooLong || st.note === STUCK)) {
      st.cp.fast = false; st.cp.src = null; st.cp.next = st.cp.safe; // the fast plan went wrong: use the calm one from here
      st.note = "The " + (st.cp.exact ? "exact copy" : "fast plan") + " left the road at " + (s / 1000).toFixed(1) + " km, so the calm one takes over.";
    }
    if (st.cp && st.cp.next && st.cp.next === st.cp.safe && Math.abs(car.vx) < 20) nextPlan(st.cp);
    if (st.prevS != null && st.prevS > L * 0.75 && s < L * 0.25 && car.vx > 0) {
      if (st.lapStart != null) finishLap(a, D, now);
      nextPlan(st.cp);
      startLap(now);
    }
    st.prevS = s;
    if (db.chase && !auto && (!st.chase || st.chase.cid !== cid || st.chase.len !== L)) loadChase(D, cid);
    if (db.coach && !auto && !inRoom(a) && !a.after) { st.cueAt = now; coach(car, L, now); } else st.cue = null;
    if (st.lapStart == null) return;
    if (auto) st.sawAuto = true; else st.sawManual = true;
    if (st.modes) st.modes[!auto ? "hand" : autoOn() ? "auto drive" : st.pilot ? "counted auto" : st.cp.fast ? st.cp.exact ? "copy exact" : "copy fast" : "copy calm"] = 1;
    if (!auto) { try { if (a.lapClock.valid === false) st.invalid = true; } catch {} }
    const t = (now - st.lapStart) / 1000;
    if (!st.ts.length || s > st.ts[st.ts.length - 1]) { st.ts.push(s); st.tt.push(t); }
    const cpRef = st.copy && bot && st.cp.ref, chase = auto ? null : chasing(), ref = cpRef || chase || (auto ? st.bestMan : st.bestAuto);
    const r = ref ? refAt(ref, s) : null;
    st.delta = r == null ? null : t - r;
    st.pred = r == null ? null : ref.time + t - r; st.len = L;
    const g = st.gaps = st.gaps || [];
    if (r != null && (!g.length || s - g[g.length - 1][0] >= L / 300)) g.push([s, t - r]);
    st.deltaLabel = cpRef ? "copy vs " + cpRef.who + " lap" : auto ? "auto vs your best" : chase ? "you vs " + chase.who + " (" + fmt(chase.time) + ")" : "you vs best auto lap";
  }
  requestAnimationFrame(tick);

  const who = (r) => r.kind === "auto" ? "Auto" : r.kind === "mixed" ? "Mixed" : r.clean ? "You" : "You*";
  // The time gap around the lap: this lap in colour, the one before it faint.
  function drawGaps() {
    const cv = box.querySelector(".g"), now = st.gaps || [], old = st.ghostLine || [], show = now.length > 1 || old.length > 1;
    cv.style.display = show ? "" : "none";
    const key = now.length + " " + old.length + " " + st.n + " " + st.cid;
    if (!show || st.min || st.drawn === key) return;
    st.drawn = key;
    const c = cv.getContext("2d"), W = cv.width, H = cv.height;
    const top = Math.max(0.2, ...now.map((p) => Math.abs(p[1])), ...old.map((p) => Math.abs(p[1])));
    const X = (s) => s / st.len * W, Y = (v) => H / 2 - v / top * (H / 2 - 4);
    c.clearRect(0, 0, W, H);
    c.lineWidth = 1; c.strokeStyle = "#4a5266"; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
    const line = (pts, colour) => {
      for (let i = 1; i < pts.length; i++) {
        c.strokeStyle = colour || (pts[i][1] > 0 ? "#ff7a6e" : "#74e08f");
        c.beginPath(); c.moveTo(X(pts[i - 1][0]), Y(pts[i - 1][1])); c.lineTo(X(pts[i][0]), Y(pts[i][1])); c.stroke();
      }
    };
    c.lineWidth = 2; line(old, "#566078"); c.lineWidth = 4; line(now);
    c.fillStyle = "#9aa3b5"; c.font = "18px system-ui,sans-serif"; c.fillText("±" + top.toFixed(1) + " s", 2, 18);
  }
  const aim = (c) => { const r = c.z.r, i = r.slow ? r.brakes.indexOf(c.at) : -1; return i < 0 ? "" : " to " + r.slow[i] + " km/h"; };
  function showCue() {
    const hb = box.querySelector('[data-a="chase"]'), ref = chasing(); hb.textContent = "Chase: " + (db.chase ? ref ? ref.who : "on" : "off"); hb.classList.toggle("on", !!db.chase);
    const el = box.querySelector(".bk"), a = api(), c = a && a.state === "drive" && performance.now() - (st.cueAt || 0) < 500 ? st.cue : null;
    const cb = box.querySelector('[data-a="coach"]'); cb.textContent = "Brake coach: " + (db.coach ? "on" : "off"); cb.classList.toggle("on", !!db.coach);
    box.querySelector('[data-a="tracks"]').classList.toggle("on", !!st.tracks);
    el.style.display = db.coach ? "block" : "";
    el.className = "bk" + (c ? c.hit ? " now" : c.step ? " near" : "" : "");
    el.textContent = c ? c.hit ? "BRAKE" + aim(c) : "Brake in " + Math.round(c.gap / 5) * 5 + " m" + aim(c) : db.coach && !brakePoints() ? "Do a lap on auto to get braking points" : "";
  }
  function render() {
    const on = autoShown(api());
    const btn = box.querySelector('[data-a="auto"]');
    btn.textContent = "Auto drive: " + (on ? "on" : "off"); btn.classList.toggle("on", on);
    const pb = box.querySelector('[data-a="pilot"]'); pb.textContent = "Counted auto: " + (st.pilot ? "on" : "off"); pb.classList.toggle("on", st.pilot);
    const cb = box.querySelector('[data-a="copy"]'); cb.textContent = "Copy lap: " + (st.copy && !st.learn ? "on" : "off"); cb.classList.toggle("on", !!st.copy && !st.learn);
    const lb = box.querySelector('[data-a="learn"]'); lb.textContent = "Learn: " + (st.learn ? "on" : "off"); lb.classList.toggle("on", !!st.learn);
    box.querySelector('[data-a="tag"]').textContent = "Hide tag: " + (st.hideTag ? "on" : "off");
    const d = box.querySelector(".d");
    d.textContent = st.delta == null ? "" : sg(st.delta);
    if (st.pred != null) { const p = document.createElement("small"); p.textContent = "on course for " + fmt(st.pred); d.append(p); }
    drawGaps(); trackTable(); showCue();
    d.className = "d " + (st.delta == null ? "" : st.delta > 0 ? "up" : "down");
    box.querySelector(".dl").textContent = st.delta == null ? (st.bestAuto || st.bestMan ? "Drive a full lap of each to compare live" : "Do one lap on auto and one by hand") : st.deltaLabel;
    const A = st.bestAuto, M = st.bestMan;
    let sum = "Your best " + fmt(M && M.time) + " · Auto best " + fmt(A && A.time);
    if (A && M) {
      sum += " · gap " + sg(M.time - A.time);
      if (A.sec && M.sec) sum += "<br>Sector gaps (you − auto): " + [0, 1, 2].map((i) => "S" + (i + 1) + " " + sg(M.sec[i] - A.sec[i])).join("  ");
    }
    if (st.loss && st.loss.length) sum += "<br>Your last lap lost most to " + esc(st.foe) + " at: " + st.loss.map((x) => x.km.toFixed(1) + " km (" + sg(x.lost) + ")").join(" · ");
    const sb = db.best[st.cid] || {};
    const mine = Math.min(M ? M.time : Infinity, sb.man ? sb.man.time : Infinity), rival = mine < Infinity && nextRival(st.cid, mine);
    if (rival) sum += "<br>Next to beat: " + esc(rival.handle) + " " + fmt(rival.time) + " (" + (mine - rival.time).toFixed(3) + " s away)";
    const more = (x, y) => x && (!y || x.time < y.time - 0.0005); // older bests, from before whole laps were kept
    if (st.brakeGap && st.brakeGap.length) sum += "<br>Braking against " + esc(st.foe) + ": " + st.brakeGap.map((x) => x.km.toFixed(1) + " km, " + Math.abs(x.by) + " m " + (x.by < 0 ? "early" : "late")).join(" · ");
    if (db.chase) {
      const r = chasing(), all = wr[st.cid] && wr[st.cid].all, e = r && all && all.find((x) => x.handle === r.who && x.setup);
      let own = ""; try { own = setupCode(api().S.lapSetup); } catch {}
      if (r) sum += "<br>Chasing " + esc(r.who) + " " + fmt(r.time) + (e ? e.setup === own ? ", and you have their setup on" : ". Their setup: " + esc(e.setup) + (own ? ", yours: " + esc(own) : "") : "");
      else if (st.chase && st.chase.cid === st.cid && !st.chase.busy) sum += "<br>Nobody's lap is recorded for this track yet. Recordings come from the daily track's top 10.";
    }
    const q = lapStats(st.cid);
    if (q.ideal) sum += "<br>Your best sectors add up to " + fmt(q.ideal);
    if (q.avg) sum += "<br>Last " + q.of + " clean laps: average " + fmt(q.avg) + ", ±" + q.spread.toFixed(2) + " s";
    if (q.gain > 0.0005) sum += "<br>" + q.laps + " clean laps here, " + q.gain.toFixed(2) + " s quicker than the first one logged";
    if (more(sb.man, M) || more(sb.auto, A)) sum += "<br>Saved for this circuit: you " + fmt(sb.man && sb.man.time) + " · auto " + fmt(sb.auto && sb.auto.time);
    box.querySelector(".sum").innerHTML = sum;
    let cid = ""; try { cid = api().S.c.id; } catch {}
    if (cid) loadRecord(cid);
    const rt = cid ? recordText(cid) : "", re = box.querySelector(".rec");
    if (re.textContent !== rt) re.textContent = rt; // left alone while unchanged, so the setup code can be selected
    const rows = st.laps.map((r) => `<tr><td>${r.n}</td><td>${who(r)}</td><td>${fmt(r.time)}</td>${[0, 1, 2].map((i) => `<td>${r.sec ? fmt(r.sec[i]) : "–"}</td>`).join("")}</tr>`).join("");
    box.querySelector(".laps").innerHTML = `<tr><th>Lap</th><th></th><th>Time</th><th>S1</th><th>S2</th><th>S3</th></tr>` + rows;
    box.querySelector(".note").textContent = st.note || (st.laps.some((r) => r.kind === "manual" && !r.clean) ? "You* = lap with a reset or off-track, not used for comparing" : "");
  }
  setInterval(render, 120);
  setInterval(() => {
    let t = "";
    const a = api();
    if (!a) t = "game hook not found (window.__apx is missing)";
    else try { t = "state " + a.state + " · " + Math.round(a.car.vx * 3.6) + " km/h · bot steps " + (st.hits || 0) + (st.err ? " · error: " + st.err : ""); } catch (e) { t = "hook error: " + ((e && e.message) || e); }
    const el = box.querySelector(".dbg"); if (el) el.textContent = t;
  }, 300);
  render();
})();
