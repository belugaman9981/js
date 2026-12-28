// Browser GP Lap Lab: reads the game's own window.__apx hooks.
// Copy lap also downloads the public top-10 lap recordings from browsergp.com. Nothing is sent anywhere else.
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
  #lapLab .h b{flex:1;font-size:13px}
  #lapLab button{background:#232836;color:#eee;border:1px solid #3b4254;border-radius:5px;padding:3px 8px;font:inherit;cursor:pointer}
  #lapLab button.on{background:#1f6f3d;border-color:#2f9d58}
  #lapLab .d{font-size:20px;font-variant-numeric:tabular-nums;height:26px}
  #lapLab .dl{color:#9aa3b5;font-size:11px;margin-bottom:4px}
  #lapLab .up{color:#ff7a6e}#lapLab .down{color:#74e08f}
  #lapLab table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  #lapLab th{font-weight:400;color:#9aa3b5;text-align:right}#lapLab td{text-align:right;padding:1px 0}
  #lapLab th:first-child,#lapLab td:first-child,#lapLab th:nth-child(2),#lapLab td:nth-child(2){text-align:left}
  #lapLab .sum{margin:6px 0 4px;color:#cfd5e3}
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
  box.innerHTML = `<div class="h"><b>Lap Lab v1.5.0</b><button data-a="exp">Export</button><button data-a="min">–</button></div><div class="h"><button data-a="auto">Auto drive: off</button><button data-a="pilot">Counted auto: off</button><button data-a="copy">Copy lap: off</button><button data-a="tag">Hide tag: on</button></div>
  <div class="b"><div class="d"></div><div class="dl"></div><div class="sum"></div><table></table><div class="note"></div><div class="dbg"></div></div>`;
  document.body.append(box);
  box.addEventListener("keydown", (e) => e.stopPropagation());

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
    if (b.dataset.a === "min") { st.min = !st.min; box.classList.toggle("min", st.min); b.textContent = st.min ? "+" : "–"; }
    if (b.dataset.a === "pilot" && a) {
      if (st.pilot) { st.pilot = false; st.note = ""; }
      else if (account() !== COUNTED_ACCOUNT) st.note = "Counted auto only works on the account \"" + COUNTED_ACCOUNT + "\".";
      else if (permit(a)) {
        st.pilot = true; st.copy = false;
        if (autoOn() || st.want) setAuto(a, false);
        st.note = "Counted auto is on: laps are recorded like your own.";
        announce(a);
      }
    }
    if (b.dataset.a === "copy") {
      if (st.copy) { st.copy = false; st.note = ""; }
      else if (!a) st.note = "The game hasn't loaded yet. Try again in a moment.";
      else if (account() !== COUNTED_ACCOUNT) st.note = "Copy lap only works on the account \"" + COUNTED_ACCOUNT + "\".";
      else if (inRoom(a)) st.note = "Copy lap is for solo driving only.";
      else {
        st.copy = true; st.pilot = false; st.cp = null; st.note = "Copy lap is on. It takes over when you're on track.";
        if (autoOn() || st.want) setAuto(a, false);
      }
    }
    if (b.dataset.a === "tag") { st.hideTag = !st.hideTag; db.hideTag = st.hideTag; save(db); applyTag(); }
    if (b.dataset.a === "exp") {
      const head = "date,circuit,who,clean,time,s1,s2,s3";
      const rows = db.log.map((r) => [new Date(r.at).toISOString(), r.circuit, r.kind, r.clean ? 1 : 0, r.time.toFixed(3), ...(r.sec || [null, null, null]).map((x) => x == null ? "" : x.toFixed(3))].join(","));
      const url = URL.createObjectURL(new Blob([[head, ...rows].join("\n")], { type: "text/csv" }));
      const l = document.createElement("a"); l.href = url; l.download = "browsergp-laps.csv"; document.body.append(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    if (b.dataset.a === "auto") {
      if (!a) st.note = "The game hasn't loaded yet. Try again in a moment.";
      else if (autoShown(a)) { setAuto(a, false); st.note = ""; }
      else if (permit(a)) { st.pilot = st.copy = false; setAuto(a, true); st.note = live(a) ? "" : "Auto drive is ready: it takes over on the grid."; announce(a); }
    }
    b.blur();
  });

  // Multiplayer rule: only in a private, invite-only room, after you confirm that
  // everyone in it knows and agrees. Never in public rooms, Quick Match or spectating.
  // Counted auto is only for the account the game's creator agreed to (laps on it are meant not to count).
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

  // Laps available for this circuit, quickest first: today's public top 10, one kept from an earlier day, or your own best.
  async function findLaps(D) {
    st.netFail = false;
    const cid = D.c.id, kept = recs(), found = [];
    if (kept[cid]) found.push(kept[cid]);
    try {
      const day = await (await get("/api/daily")).json();
      const top = day.circuit === cid && day.laps.filter((l) => l.replay).sort((x, y) => x.time - y.time)[0];
      if (top && !(kept[cid] && kept[cid].time <= top.time)) {
        const q = new URLSearchParams({ day: day.day, handle: top.handle, time: top.time });
        const res = await get("/api/daily/recording?" + q);
        if (!res.ok) st.netFail = true;
        const cols = res.ok && (await res.json()).cols;
        if (cols && cols[0].length > 50 && cols[0].length === cols[2].length) {
          const rec = { handle: top.handle, time: top.time, x: cols[0], z: cols[2] }; // centimetres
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
    const N = T.N, mod = (x) => ((x % N) + N) % N;
    // Target speed: the recording, with braking the bot can manage.
    // Never faster than the tyres can hold: sideways grip grows with speed because of the wings.
    const V = L.v.map((v, i) => { const k = Math.abs(L.kap[i]); return k > G1 ? Math.min(v, Math.sqrt(G0 / (k - G1))) : v; });
    for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) {
      const n = V[mod(i + 1)], side = n * n * Math.abs(L.kap[i]) / (G0 + G1 * n * n); // less braking while turning
      V[i] = Math.min(V[i], Math.sqrt(n * n + 2 * T.ds * BR * (0.35 + n * n / 4200) * Math.sqrt(Math.max(0.1, 1 - side * side))));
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

  // A new plan only takes over when the car is slow or at the start line, never in the middle of a corner.
  function nextPlan(cp) { if (cp && cp.next) { cp.drive = cp.next; cp.next = null; } }

  async function prepareCopy(D) {
    const cp = st.cp = { D, drive: null };
    // Recorded laps can be faster than any normal driving (some bounce off the walls), so each one is
    // planned within the tyres' limits, and the quickest plan wins: a recording or the game's racing line.
    let L = null, rec = null, top = null;
    const consider = (l, from) => { planSpeed(l, D.T); if (!L || l.est < L.est) { L = l; rec = from; } };
    try { if (D.line && D.line.d) consider(gripLine(D), null); } catch (e) { st.err = String((e && e.message) || e); }
    if (L) cp.drive = lapDriver(L, D); // start on the racing line right away, and look for laps meanwhile
    st.note = L ? "Driving the fastest racing line. Looking for laps to compare..." : "Copy lap is on. Loading a lap to copy...";
    const laps = await findLaps(D);
    if (st.cp !== cp || !st.copy) return;
    for (const lap of laps) {
      let l = null; try { l = buildLine(lap, D.T); } catch (e) { st.err = String((e && e.message) || e); }
      if (l) { top = top || lap; consider(l, lap); continue; }
      const kept = recs(); // damaged: forget it if it was saved, then try the next one
      if (lap.handle && kept[D.c.id]) { delete kept[D.c.id]; try { localStorage.setItem(RKEY, JSON.stringify(kept)); } catch {} }
    }
    if (!L) {
      st.copy = false;
      st.note = st.netFail ? "Couldn't load today's laps from the server, and there's no other lap for this circuit. Try again in a moment."
        : laps.length ? "The recording for this circuit is damaged, so it can't be copied."
        : "No lap to copy on this circuit yet. Set a clean lap yourself, or try today's track.";
      return;
    }
    if (rec) { cp.next = lapDriver(L, D); if (!cp.drive || !live(api()) || api().state === "grid" || Math.abs(D.car.vx) < 5) nextPlan(cp); }
    const name = (q) => q.handle ? q.handle + "'s" : "your own best";
    if (top) { const q = top === rec ? L : buildLine(top, D.T); cp.ref = { ts: q.ts, tt: q.tt, time: top.time, who: name(top) }; }
    if (!rec) {
      st.note = "Driving the fastest racing line" + (top ? ": quicker for the bot than copying " + name(top) + " lap (" + fmt(top.time) + ")." : ".") + " Use Rolling start in the pause menu for a full battery.";
      return;
    }
    const who = name(rec);
    st.note = "Copying " + who + " lap (" + fmt(rec.time) + "). Use Rolling start in the pause menu for a full battery.";
    if (!rec.handle) return;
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
    const orig = tc.step, setSens = tc.setSens;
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
        const copying = !!(st.copy && !Y && st.cp && st.cp.D === G && st.cp.drive && a.state === "drive" && !inRoom(a) && !autoOn());
        // Rolling start: the game's own driver settles the car for the first 3 seconds, so leave it alone until then.
        const runUp = copying && !!(W && W.auto);
        fixStick(copying && !runUp);
        if (runUp) st.hits = (st.hits || 0) + 1;
        else if (copying) {
          st.hits = (st.hits || 0) + 1;
          return orig.call(this, st.cp.drive(W), Y);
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

  function startLap(now) {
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
    const rec = { n: ++st.n, kind, clean, time, sec, ts: st.ts, tt: st.tt.map((t) => t * k) };
    let cid = "?"; try { cid = D.c.id; } catch {}
    db.log.push({ at: Date.now(), circuit: cid, kind, clean, time, sec });
    if (db.log.length > 500) db.log.splice(0, db.log.length - 500);
    const slot = kind === "auto" ? "auto" : clean ? "man" : null;
    if (slot) {
      const b = db.best[cid] = db.best[cid] || {};
      if (!b[slot] || time < b[slot].time) b[slot] = { time, sec, at: Date.now() };
    }
    save(db);
    st.laps.unshift(rec); st.laps.length = Math.min(st.laps.length, 8);
    if (kind === "auto") { if (!st.bestAuto || time < st.bestAuto.time) st.bestAuto = rec; }
    else if (clean) { st.lastMan = rec; if (!st.bestMan || time < st.bestMan.time) st.bestMan = rec; }
    st.loss = st.lastMan && st.bestAuto ? losses(st.lastMan, st.bestAuto, D.T.len) : [];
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
    if (st.copy && inRoom(a)) { st.copy = false; st.note = "Copy lap turned off: it's for solo driving only."; }
    if (st.copy && live(a) && (!st.cp || st.cp.D !== D)) prepareCopy(D);
    if (live(a) && st.note.startsWith("Auto drive is ready")) st.note = "";
    if (a.state === "grid") { st.prevS = null; st.lapStart = null; return; }
    if (a.state !== "drive") return;
    const car = D.car, s = car.s, L = D.T.len, bot = st.copy ? !!(st.cp && st.cp.drive) : st.pilot && allowed(a), auto = autoOn() || bot;
    let cid = st.cid; try { cid = D.c.id; } catch {}
    if (cid !== st.cid) { // new circuit: don't compare with laps from the last one
      st.cid = cid; st.bestAuto = st.bestMan = st.lastMan = st.delta = null; st.laps = []; st.loss = [];
      st.prevS = st.lapStart = null;
    }
    if (bot && !autoOn() && !a.after) {
      if (st.lastHit !== st.hits) { st.lastHit = st.hits; st.lastHitAt = now; if (st.note.startsWith(IDLE)) st.note = ""; }
      else if (now - (st.lastHitAt || (st.lastHitAt = now)) > 2000) st.note = IDLE + (st.err ? " (" + st.err + ")" : "") + ". Tell me this message.";
      if (Math.abs(car.vx) > 1) { st.movedAt = now; if (st.note === STUCK) st.note = ""; }
      else if (now - (st.movedAt || (st.movedAt = now)) > 5000) st.note = STUCK;
    } else st.lastHitAt = st.movedAt = 0;
    if (st.prevS != null && st.prevS > L * 0.75 && s < L * 0.25 && car.vx > 0) {
      if (st.lapStart != null) finishLap(a, D, now);
      nextPlan(st.cp);
      startLap(now);
    }
    st.prevS = s;
    if (st.lapStart == null) return;
    if (auto) st.sawAuto = true; else st.sawManual = true;
    if (!auto) { try { if (a.lapClock.valid === false) st.invalid = true; } catch {} }
    const t = (now - st.lapStart) / 1000;
    if (!st.ts.length || s > st.ts[st.ts.length - 1]) { st.ts.push(s); st.tt.push(t); }
    const cpRef = st.copy && bot && st.cp.ref, ref = cpRef || (auto ? st.bestMan : st.bestAuto);
    const r = ref ? refAt(ref, s) : null;
    st.delta = r == null ? null : t - r;
    st.deltaLabel = cpRef ? "copy vs " + cpRef.who + " lap" : auto ? "auto vs your best" : "you vs best auto lap";
  }
  requestAnimationFrame(tick);

  const who = (r) => r.kind === "auto" ? "Auto" : r.kind === "mixed" ? "Mixed" : r.clean ? "You" : "You*";
  function render() {
    const on = autoShown(api());
    const btn = box.querySelector('[data-a="auto"]');
    btn.textContent = "Auto drive: " + (on ? "on" : "off"); btn.classList.toggle("on", on);
    const pb = box.querySelector('[data-a="pilot"]'); pb.textContent = "Counted auto: " + (st.pilot ? "on" : "off"); pb.classList.toggle("on", st.pilot);
    const cb = box.querySelector('[data-a="copy"]'); cb.textContent = "Copy lap: " + (st.copy ? "on" : "off"); cb.classList.toggle("on", !!st.copy);
    box.querySelector('[data-a="tag"]').textContent = "Hide tag: " + (st.hideTag ? "on" : "off");
    const d = box.querySelector(".d");
    d.textContent = st.delta == null ? "" : sg(st.delta);
    d.className = "d " + (st.delta == null ? "" : st.delta > 0 ? "up" : "down");
    box.querySelector(".dl").textContent = st.delta == null ? (st.bestAuto || st.bestMan ? "Drive a full lap of each to compare live" : "Do one lap on auto and one by hand") : st.deltaLabel;
    const A = st.bestAuto, M = st.bestMan;
    let sum = "Your best " + fmt(M && M.time) + " · Auto best " + fmt(A && A.time);
    if (A && M) {
      sum += " · gap " + sg(M.time - A.time);
      if (A.sec && M.sec) sum += "<br>Sector gaps (you − auto): " + [0, 1, 2].map((i) => "S" + (i + 1) + " " + sg(M.sec[i] - A.sec[i])).join("  ");
    }
    if (st.loss && st.loss.length) sum += "<br>Your last lap lost most at: " + st.loss.map((x) => x.km.toFixed(1) + " km (" + sg(x.lost) + ")").join(" · ");
    const sb = db.best[st.cid] || {};
    if (sb.man || sb.auto) sum += "<br>Saved for this circuit: you " + fmt(sb.man && sb.man.time) + " · auto " + fmt(sb.auto && sb.auto.time);
    box.querySelector(".sum").innerHTML = sum;
    const rows = st.laps.map((r) => `<tr><td>${r.n}</td><td>${who(r)}</td><td>${fmt(r.time)}</td>${[0, 1, 2].map((i) => `<td>${r.sec ? fmt(r.sec[i]) : "–"}</td>`).join("")}</tr>`).join("");
    box.querySelector("table").innerHTML = `<tr><th>Lap</th><th></th><th>Time</th><th>S1</th><th>S2</th><th>S3</th></tr>` + rows;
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
