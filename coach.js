(() => {
  // Status badge (top-left) so you can see if the script is running
  const badge = document.createElement("div");
  badge.style.cssText =
    "position:fixed;left:12px;top:12px;z-index:999999;font:600 12px system-ui;" +
    "color:#fff;background:#c1121f;padding:6px 10px;border-radius:6px;pointer-events:none";
  badge.textContent = "Lap Coach: script loaded, waiting for game...";
  document.documentElement.append(badge);

  const wait = setInterval(() => {
    if (window.__apx && window.__apx.S) {
      clearInterval(wait);
      badge.style.background = "#1b7f3b";
      badge.textContent = "Lap Coach: connected. Start a race.";
      start();
    }
  }, 500);

  function start() {
    // Coach panel
    const box = document.createElement("div");
    box.style.cssText =
      "position:fixed;left:12px;top:60px;z-index:999999;font:600 13px/1.5 system-ui,sans-serif;" +
      "color:#fff;background:rgba(10,12,20,.8);padding:10px 12px;border-radius:8px;" +
      "min-width:230px;pointer-events:none;display:none";
    document.documentElement.append(box);

    // Auto-drive toggle: press I (the game's own P key also works)
    let autoOn = false;
    addEventListener("keydown", (e) => {
      if (e.code !== "KeyI" || e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return; // typing
      const a = window.__apx;
      if (a.state !== "drive" && a.state !== "grid") return;
      if (a.mp && a.mp.racing) return; // never in multiplayer rooms
      autoOn = !autoOn;
      a.auto(autoOn);
    });

    const bar = (v, col) =>
      `<div style="height:6px;background:#333;border-radius:3px;margin:2px 0 6px">` +
      `<div style="height:6px;width:${Math.round(Math.min(1, Math.max(0, v)) * 100)}%;` +
      `background:${col};border-radius:3px"></div></div>`;

    (function frame() {
      requestAnimationFrame(frame);
      const a = window.__apx, S = a.S, c = a.car;
      badge.textContent = "Lap Coach: connected · screen = " + a.state;

      // switch auto-drive off if a multiplayer race starts
      if (a.mp && a.mp.racing && autoOn) { autoOn = false; a.auto(false); }

      const driving = a.state === "drive" || a.state === "grid";
      if (!driving || !S || !S.line || !c || c.idx < 0) {
        box.style.display = "none";
        return;
      }
      box.style.display = "";

      const v = S.line.v, N = S.T.N, ds = S.T.ds, i = c.idx;
      const kmh = Math.abs(c.vx) * 3.6;
      const ideal = v[i] * 3.6;

      // next braking zone on the reference speed profile
      let zone = -1;
      for (let k = 1; k * ds < 450; k++) {
        const j = (i + k) % N;
        if (v[j] < v[(j - 1 + N) % N] - 0.12) { zone = k * ds; break; }
      }
      const inZone = v[i] < v[(i - 1 + N) % N] - 0.12;

      let corner = "Flat out ahead";
      if (zone >= 0) {
        const startK = Math.round(zone / ds);
        let minV = 1e9;
        for (let k = 0; k * ds < 220; k++) minV = Math.min(minV, v[(i + startK + k) % N]);
        corner = `Next brake zone: <b>${Math.round(zone)} m</b><br>` +
                 `Corner speed: <b>${Math.round(minV * 3.6)} km/h</b>`;
      }

      const diff = kmh - ideal;
      const col = diff > 8 ? "#ff4a4a" : diff < -15 ? "#ffd21a" : "#4aff7a";

      box.innerHTML =
        `<div style="opacity:.7;font-size:11px">LAP COACH · I or P = auto-drive</div>` +
        `Speed <b>${Math.round(kmh)}</b> / ideal <b style="color:${col}">${Math.round(ideal)}</b> km/h` +
        bar(kmh / 360, col) +
        `Throttle` + bar(c.thr || 0, "#4aff7a") +
        `Brake` + bar(c.brk || 0, "#ff4a4a") +
        (inZone ? `<div style="color:#ff4a4a;font-size:15px">BRAKING ZONE</div>` : "") +
        corner +
        (autoOn ? `<div style="color:#ffd21a">Auto-drive ON (laps don't count)</div>` : "");
    })();
  }
})();                 