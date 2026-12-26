// ==UserScript==
// @name         Browser GP tilt controls
// @match        *://browsergp.com/*
// @match        *://www.browsergp.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==
(() => {
  const LOCK = 35, DEAD = 3, PEDAL = 25, PEDAL_DEAD = 5; // degrees: change to taste
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180;
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = { id: 'Xbox 360 Controller (tilt)', index: 0, connected: false, mapping: 'standard',
                axes: [0, 0, 0, 0], buttons, timestamp: 0 };
  const set = (i, v) => Object.assign(buttons[i], { value: v, pressed: v > 0.1, touched: v > 0 });
  const curve = (d, dead, full) => Math.sign(d) * clamp((Math.abs(d) - dead) / (full - dead), 0, 1);
  let base = null, now = null;

  const real = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
  navigator.getGamepads = () => pad.connected ? [pad, null, null, null] : real();

  function tilt(e) {
    if (e.beta === null || e.gamma === null) return;
    const b = e.beta * RAD, g = e.gamma * RAD;
    const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g);
    const a = ((window.orientation ?? screen.orientation?.angle ?? 0) + 360) % 360;
    const [sx, sy] = a === 90 ? [-y, x] : a === 270 ? [y, -x] : a === 180 ? [-x, -y] : [x, y];
    now = { roll: Math.asin(clamp(-sx, -1, 1)) / RAD, pitch: Math.atan2(z, sy) / RAD };
    base ||= now;
    pad.axes[0] = curve(now.roll - base.roll, DEAD, LOCK);
    const p = curve(((now.pitch - base.pitch + 540) % 360) - 180, PEDAL_DEAD, PEDAL);
    set(7, Math.max(0, p));   // gas
    set(6, Math.max(0, -p));  // brake
    pad.timestamp = performance.now();
  }

  addEventListener('DOMContentLoaded', () => {
    const btn = document.createElement('button');
    btn.textContent = 'Start tilt';
    btn.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:12px 18px;border-radius:10px;background:#ffc53d;color:#111;border:0;font:700 16px system-ui';
    btn.onclick = async () => {
      if (pad.connected) { base = now; return; }
      const D = window.DeviceOrientationEvent;
      if (D?.requestPermission && await D.requestPermission() !== 'granted') { btn.textContent = 'Motion denied'; return; }
      addEventListener('deviceorientation', tilt);
      pad.connected = true;
      const ev = new Event('gamepadconnected'); ev.gamepad = pad; dispatchEvent(ev);
      btn.textContent = 'Recentre';
    };
    document.body.appendChild(btn);
  });
})();
