(() => {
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
    const box = document.createElement("div");
    box.style.cssText =
      "position:fixed;left:12px;top:60px;z-index:999999;font:600 13px/1.5 system-ui,sans-serif;" +
      "color:#fff;background:rgba(10,12,20,.8);padding:10px 12px;border-radius:8px;" +
      "min-width:220px;pointer-events:none;display:none";
    document.documentElement.append(box);

    const bar = (v, col) =>
      `<div style="height:6px;background:#333;border-radius:3px;margin:2px 0 6px">` +
      `<div style="height:6px;width:${Math.round(Math.min(1, Math.max(0, v)) * 100)}%;background:${col};border-radius:3px"></div></div>`;

    (function frame() {
      requestAnimationFrame(frame);
      const a = window.__apx, S = a.S, c = a.car;
      badge.textContent = "Lap Coach: connected · screen = " + a.state;
      const driving = a.state === "drive" || a.state === "grid";
      if (!driving || !S || !S.line || !c || c.idx < 0) { box.style.display = "none"; return; }
      box.style.display = "";

      const v = S.line.v, N = S.T.N, ds = S.T.ds, i = c.idx;
      const kmh = Math.abs(c.vx) * 3.6, ideal = v[i] * 3.6;
      let zone = -1;
      for (let k = 1; k * ds < 450; k++) {
        const j = (i + k) % N;
        if (v[j] < v[(j - 1 + N) % N] - 0.12) { zone = k * ds; break; }
      }
      const diff = kmh - ideal;
      const col = diff > 8 ? "#ff4a4a" : diff < -15 ? "#ffd21a" : "#4aff7a";
      box.innerHTML =
        `Speed <b>${Math.round(kmh)}</b> / ideal <b style="color:${col}">${Math.round(ideal)}</b> km/h` +
        bar(kmh / 360, col) +
        `Throttle` + bar(c.thr || 0, "#4aff7a") +
        `Brake` + bar(c.brk || 0, "#ff4a4a") +
        (zone >= 0 ? `Next brake zone: <b>${Math.round(zone)} m</b>` : "Flat out ahead") +
        `<div style="opacity:.7;font-size:11px;margin-top:4px">Press P for auto-drive</div>`;
    })();
  }
})();