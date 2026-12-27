// Browser GP Lap Lab: reads the game's own window.__apx hooks. No network requests.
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
  box.innerHTML = `<div class="h"><b>Lap Lab v1.2.6</b><button data-a="exp">Export</button><button data-a="min">–</button></div><div class="h"><button data-a="auto">Auto drive: off</button><button data-a="pilot">Counted auto: off</button><button data-a="tag">Hide tag: on</button></div>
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
        st.pilot = true;
        if (autoOn() || st.want) setAuto(a, false);
        st.note = "Counted auto is on: laps are recorded like your own.";
        announce(a);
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
      else if (permit(a)) { st.pilot = false; setAuto(a, true); st.note = live(a) ? "" : "Auto drive is ready: it takes over on the grid."; announce(a); }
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

  // Counted auto: feed the game's racing-line driver through the car's normal controls,
  // so the game records the lap like a hand-driven one (best lap, ghost, saved time).
  function patch(D) {
    const tc = D.tc;
    if (!tc || tc.__ll) return;
    tc.__ll = true;
    const orig = tc.step;
    tc.step = function (W, Y) {
      const a = api();
      try {
        const G = a && a.S;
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
    else if (clean) { if (!st.bestMan || time < st.bestMan.time) st.bestMan = rec; }
  }

  const STUCK = "Counted auto is on but the car isn't moving. The game may have changed again.";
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
    if (live(a) && st.note.startsWith("Auto drive is ready")) st.note = "";
    if (a.state === "grid") { st.prevS = null; st.lapStart = null; return; }
    if (a.state !== "drive") return;
    const car = D.car, s = car.s, L = D.T.len, auto = autoOn() || (st.pilot && allowed(a));
    try { st.cid = D.c.id; } catch {}
    if (st.pilot && allowed(a) && !autoOn() && !a.after) {
      if (st.lastHit !== st.hits) { st.lastHit = st.hits; st.lastHitAt = now; }
      else if (now - (st.lastHitAt || (st.lastHitAt = now)) > 2000) st.note = "Counted auto is on but isn't driving" + (st.err ? " (" + st.err + ")" : "") + ". Tell me this message.";
      if (Math.abs(car.vx) > 1) { st.movedAt = now; if (st.note === STUCK) st.note = ""; }
      else if (now - (st.movedAt || (st.movedAt = now)) > 5000) st.note = STUCK;
    } else st.lastHitAt = st.movedAt = 0;
    if (st.prevS != null && st.prevS > L * 0.75 && s < L * 0.25 && car.vx > 0) {
      if (st.lapStart != null) finishLap(a, D, now);
      startLap(now);
    }
    st.prevS = s;
    if (st.lapStart == null) return;
    if (auto) st.sawAuto = true; else st.sawManual = true;
    if (!auto) { try { if (a.lapClock.valid === false) st.invalid = true; } catch {} }
    const t = (now - st.lapStart) / 1000;
    if (!st.ts.length || s > st.ts[st.ts.length - 1]) { st.ts.push(s); st.tt.push(t); }
    const ref = auto ? st.bestMan : st.bestAuto;
    const r = ref ? refAt(ref, s) : null;
    st.delta = r == null ? null : t - r;
    st.deltaLabel = auto ? "auto vs your best" : "you vs best auto lap";
  }
  requestAnimationFrame(tick);

  const who = (r) => r.kind === "auto" ? "Auto" : r.kind === "mixed" ? "Mixed" : r.clean ? "You" : "You*";
  function render() {
    const on = autoShown(api());
    const btn = box.querySelector('[data-a="auto"]');
    btn.textContent = "Auto drive: " + (on ? "on" : "off"); btn.classList.toggle("on", on);
    const pb = box.querySelector('[data-a="pilot"]'); pb.textContent = "Counted auto: " + (st.pilot ? "on" : "off"); pb.classList.toggle("on", st.pilot);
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
