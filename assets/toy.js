// 体験版：盤をドラッグで傾けて、水銀（粒子の流体）をゴールへ運ぶ。
// 物理は Clavet らの double density relaxation（粒子どうしが引き合い、液体らしくまとまる）。
// 描画は粒子を場（field）に足し合わせ、しきい値と疑似法線で銀色の液面を作る。
(function (root) {
  'use strict';

  var W = 300, H = 380;          // 盤の論理サイズ（px）
  var PR = 3.2;                  // 壁との当たり半径
  var LEVEL = {
    walls: [
      { x: 0,   y: 118, w: 205, h: 12 },
      { x: 95,  y: 246, w: 205, h: 12 },
      { x: 238, y: 30,  w: 10,  h: 60 }
    ],
    trap: { x: 150, y: 188, r: 15 },
    goal: { x: 250, y: 342, r: 22 },
    spawn: { x: 22, y: 22, w: 120, h: 80 }
  };

  function Sim(n) {
    this.n = n;
    this.x = new Float32Array(n); this.y = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.px = new Float32Array(n); this.py = new Float32Array(n);
    this.alive = new Uint8Array(n);
    this.h = 11; this.rho0 = 3.2; this.k = 0.32; this.kn = 0.9;
    this.cell = this.h;
    this.gw = Math.ceil(W / this.cell) + 1; this.gh = Math.ceil(H / this.cell) + 1;
    this.head = new Int32Array(this.gw * this.gh); this.next = new Int32Array(n);
    this.reset();
  }

  Sim.prototype.reset = function () {
    var s = LEVEL.spawn, cols = Math.ceil(Math.sqrt(this.n * s.w / s.h)), sp = s.w / cols;
    for (var i = 0; i < this.n; i++) {
      this.x[i] = s.x + (i % cols) * sp + Math.random() * 0.5;
      this.y[i] = s.y + Math.floor(i / cols) * sp + Math.random() * 0.5;
      this.vx[i] = this.vy[i] = 0; this.alive[i] = 1;
    }
    this.delivered = 0; this.lost = 0; this.sinking = [];
  };

  Sim.prototype.step = function (gx, gy) {
    var n = this.n, x = this.x, y = this.y, vx = this.vx, vy = this.vy, px = this.px, py = this.py, al = this.alive;
    var i, j;
    for (i = 0; i < n; i++) {
      if (!al[i]) continue;
      vx[i] = (vx[i] + gx) * 0.985; vy[i] = (vy[i] + gy) * 0.985;
      var sp = vx[i] * vx[i] + vy[i] * vy[i];
      if (sp > 9) { var f = 3 / Math.sqrt(sp); vx[i] *= f; vy[i] *= f; }
      px[i] = x[i]; py[i] = y[i];
      x[i] += vx[i]; y[i] += vy[i];
    }
    // 空間ハッシュ
    var head = this.head, nxt = this.next, c = this.cell, gw = this.gw, gh = this.gh;
    head.fill(-1);
    for (i = 0; i < n; i++) {
      if (!al[i]) continue;
      var cx = Math.min(gw - 1, Math.max(0, (x[i] / c) | 0)), cy = Math.min(gh - 1, Math.max(0, (y[i] / c) | 0));
      var k0 = cy * gw + cx; nxt[i] = head[k0]; head[k0] = i;
    }
    // 密度の緩和
    var h = this.h, h2 = h * h;
    for (i = 0; i < n; i++) {
      if (!al[i]) continue;
      var xi = x[i], yi = y[i], rho = 0, rhoN = 0;
      var ci = (xi / c) | 0, cj = (yi / c) | 0, a, b;
      for (b = cj - 1; b <= cj + 1; b++) { if (b < 0 || b >= gh) continue;
        for (a = ci - 1; a <= ci + 1; a++) { if (a < 0 || a >= gw) continue;
          for (j = head[b * gw + a]; j !== -1; j = nxt[j]) {
            if (j === i) continue;
            var dx = x[j] - xi, dy = y[j] - yi, d2 = dx * dx + dy * dy;
            if (d2 < h2) { var q = 1 - Math.sqrt(d2) / h; rho += q * q; rhoN += q * q * q; }
          }
        }
      }
      var P = this.k * (rho - this.rho0), Pn = this.kn * rhoN, ddx = 0, ddy = 0;
      for (b = cj - 1; b <= cj + 1; b++) { if (b < 0 || b >= gh) continue;
        for (a = ci - 1; a <= ci + 1; a++) { if (a < 0 || a >= gw) continue;
          for (j = head[b * gw + a]; j !== -1; j = nxt[j]) {
            if (j === i) continue;
            var ex = x[j] - xi, ey = y[j] - yi, e2 = ex * ex + ey * ey;
            if (e2 < h2 && e2 > 1e-6) {
              var d = Math.sqrt(e2), q2 = 1 - d / h, D = 0.5 * (P * q2 + Pn * q2 * q2);
              var ux = ex / d * D, uy = ey / d * D;
              x[j] += ux; y[j] += uy; ddx -= ux; ddy -= uy;
            }
          }
        }
      }
      x[i] += ddx; y[i] += ddy;
    }
    // 壁・穴
    var walls = LEVEL.walls, tr = LEVEL.trap, go = LEVEL.goal;
    for (i = 0; i < n; i++) {
      if (!al[i]) continue;
      if (x[i] < PR) x[i] = PR; else if (x[i] > W - PR) x[i] = W - PR;
      if (y[i] < PR) y[i] = PR; else if (y[i] > H - PR) y[i] = H - PR;
      for (var w = 0; w < walls.length; w++) {
        var r = walls[w], l = r.x - PR, t = r.y - PR, rr = r.x + r.w + PR, bb = r.y + r.h + PR;
        if (x[i] > l && x[i] < rr && y[i] > t && y[i] < bb) {
          // 直前の位置がどちら側にあったかで押し戻す（すり抜け防止）
          if (py[i] <= t) y[i] = t; else if (py[i] >= bb) y[i] = bb;
          else if (px[i] <= l) x[i] = l; else if (px[i] >= rr) x[i] = rr;
          else {
            var dl = x[i] - l, dr = rr - x[i], dt = y[i] - t, db = bb - y[i], m = Math.min(dl, dr, dt, db);
            if (m === dl) x[i] = l; else if (m === dr) x[i] = rr; else if (m === dt) y[i] = t; else y[i] = bb;
          }
        }
      }
      vx[i] = x[i] - px[i]; vy[i] = y[i] - py[i];
      var gdx = x[i] - go.x, gdy = y[i] - go.y, tdx = x[i] - tr.x, tdy = y[i] - tr.y;
      if (gdx * gdx + gdy * gdy < (go.r - 4) * (go.r - 4)) { al[i] = 0; this.delivered++; this.sinking.push({ x: x[i], y: y[i], t: 1, good: 1 }); }
      else if (tdx * tdx + tdy * tdy < (tr.r - 4) * (tr.r - 4)) { al[i] = 0; this.lost++; this.sinking.push({ x: x[i], y: y[i], t: 1, good: 0 }); }
    }
  };

  root.MercurySim = { Sim: Sim, LEVEL: LEVEL, W: W, H: H };

  if (typeof document === 'undefined') return;

  // ---------- 画面側 ----------
  var board = document.getElementById('toy-board');
  if (!board) return;
  var canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  var tilt = board.querySelector('.toy-tilt');
  var elPct = document.getElementById('toy-pct'), elLost = document.getElementById('toy-lost'), elStars = document.getElementById('toy-stars');
  var elBar = document.getElementById('toy-bar'), elMsg = document.getElementById('toy-msg');
  var sim = new Sim(300);

  var CELL = 2, FW = W / CELL, FH = H / CELL;
  var field = new Float32Array(FW * FH);
  var off = document.createElement('canvas'); off.width = FW; off.height = FH;
  var octx = off.getContext('2d'), img = octx.createImageData(FW, FH), px = img.data;
  var KR = 5, kern = [];
  for (var ky = -KR; ky <= KR; ky++) for (var kx = -KR; kx <= KR; kx++) {
    var dd = (kx * kx + ky * ky) / (KR * KR); if (dd < 1) kern.push(kx, ky, Math.pow(1 - dd, 2) * 0.34);
  }
  var tint = [1, 1, 1], tintTarget = [1, 1, 1];

  function renderFluid() {
    field.fill(0);
    var i, k;
    for (i = 0; i < sim.n; i++) {
      if (!sim.alive[i]) continue;
      var cx = (sim.x[i] / CELL) | 0, cy = (sim.y[i] / CELL) | 0;
      for (k = 0; k < kern.length; k += 3) {
        var fx = cx + kern[k], fy = cy + kern[k + 1];
        if (fx >= 0 && fx < FW && fy >= 0 && fy < FH) field[fy * FW + fx] += kern[k + 2];
      }
    }
    for (i = 0; i < 3; i++) tint[i] += (tintTarget[i] - tint[i]) * 0.08;
    var T = 0.5, Lx = -0.45, Ly = -0.6, Lz = 0.66;
    for (var y = 0; y < FH; y++) for (var x = 0; x < FW; x++) {
      var idx = y * FW + x, f = field[idx], o = idx * 4;
      if (f < T - 0.12) { px[o + 3] = 0; continue; }
      var gx = (x > 0 && x < FW - 1) ? field[idx + 1] - field[idx - 1] : 0;
      var gy = (y > 0 && y < FH - 1) ? field[idx + FW] - field[idx - FW] : 0;
      var nx = -gx * 1.6, ny = -gy * 1.6, nz = 0.35 + Math.min(f, 1.4) * 0.25;
      var inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= inv; ny *= inv; nz *= inv;
      var sky = 0.5 - ny * 0.5;                                   // 上を向く面ほど明るい
      var spec = Math.max(0, nx * Lx + ny * Ly + nz * Lz); spec = Math.pow(spec, 28);
      var base = 26 + 210 * Math.pow(nz, 2.2) * (0.45 + 0.55 * sky) + 40 * (1 - nz) * (nx > 0 ? 0.4 : 1);
      var v = base + 255 * spec;
      var a = (f - (T - 0.12)) / 0.14; a = a > 1 ? 1 : a;
      px[o] = Math.min(255, v * tint[0] + spec * 60); px[o + 1] = Math.min(255, v * tint[1] + spec * 60); px[o + 2] = Math.min(255, v * tint[2] + spec * 70);
      px[o + 3] = a * 255;
    }
    octx.putImageData(img, 0, 0);
  }

  var scale = 1, dpr = 1;
  function resize() {
    var r = board.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    scale = r.width / W;
    canvas.width = Math.round(W * scale * dpr); canvas.height = Math.round(H * scale * dpr);
  }

  function drawHole(h, ring, glow) {
    var g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r);
    g.addColorStop(0, '#000'); g.addColorStop(0.7, '#03070a'); g.addColorStop(1, glow);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = ring; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 1, 0, 6.2832); ctx.stroke();
  }

  function draw(t) {
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // 盤のマス目
    ctx.strokeStyle = 'rgba(143,195,216,0.06)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 20; gx < W; gx += 20) { ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
    for (var gy = 20; gy < H; gy += 20) { ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
    ctx.stroke();
    var L = LEVEL, pulse = 0.5 + 0.5 * Math.sin(t / 400);
    drawHole(L.trap, 'rgba(229,72,77,0.55)', 'rgba(229,72,77,0.25)');
    drawHole(L.goal, 'rgba(143,195,216,' + (0.5 + 0.4 * pulse) + ')', 'rgba(143,195,216,0.35)');
    ctx.fillStyle = 'rgba(143,195,216,0.9)'; ctx.font = '600 9px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('GOAL', L.goal.x, L.goal.y - L.goal.r - 7);
    // 壁
    for (var i = 0; i < L.walls.length; i++) {
      var w = L.walls[i];
      ctx.fillStyle = '#1E2A33'; ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(w.x, w.y, w.w, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(w.x, w.y + w.h, w.w, 3);
    }
    // 穴へ吸い込まれる粒
    for (var s = sim.sinking.length - 1; s >= 0; s--) {
      var d = sim.sinking[s]; d.t -= 0.06;
      if (d.t <= 0) { sim.sinking.splice(s, 1); continue; }
      var tg = d.good ? L.goal : L.trap;
      d.x += (tg.x - d.x) * 0.15; d.y += (tg.y - d.y) * 0.15;
      ctx.fillStyle = 'rgba(220,230,236,' + d.t + ')';
      ctx.beginPath(); ctx.arc(d.x, d.y, 2.6 * d.t, 0, 6.2832); ctx.fill();
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, W, H);
  }

  // 傾きの入力：盤をドラッグ（実機と同じ）・矢印キー
  var tx = 0, ty = 0, ttx = 0, tty = 0, dragging = false, sx = 0, sy = 0, keys = {};
  board.addEventListener('pointerdown', function (e) {
    dragging = true; sx = e.clientX; sy = e.clientY; board.setPointerCapture(e.pointerId); board.classList.add('is-drag');
    if (elMsg) elMsg.classList.add('is-hidden');
  });
  board.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    ttx = Math.max(-1, Math.min(1, (e.clientX - sx) / 70));
    tty = Math.max(-1, Math.min(1, (e.clientY - sy) / 70));
  });
  function end() { dragging = false; ttx = tty = 0; board.classList.remove('is-drag'); }
  board.addEventListener('pointerup', end); board.addEventListener('pointercancel', end);
  board.addEventListener('keydown', function (e) {
    if (e.key.indexOf('Arrow') === 0) { keys[e.key] = 1; e.preventDefault(); if (elMsg) elMsg.classList.add('is-hidden'); }
  });
  board.addEventListener('keyup', function (e) { keys[e.key] = 0; });

  var reset = document.getElementById('toy-reset');
  if (reset) reset.addEventListener('click', function () { sim.reset(); done = false; board.classList.remove('is-done'); });
  document.querySelectorAll('[data-dye]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-dye]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      tintTarget = b.dataset.dye.split(',').map(Number);
    });
  });

  var done = false, visible = false, last = 0, acc = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (!visible) { last = t; return; }
    var dt = Math.min(50, t - last || 16); last = t;
    if (!dragging) {
      ttx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
      tty = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
    }
    tx += (ttx - tx) * 0.18; ty += (tty - ty) * 0.18;
    tilt.style.transform = 'rotateX(' + (-ty * 9) + 'deg) rotateY(' + (tx * 9) + 'deg)';
    acc += dt;
    var steps = 0;
    while (acc >= 16 && steps < 3) { sim.step(tx * 0.32, ty * 0.32); acc -= 16; steps++; }
    if (steps === 3) acc = 0;
    renderFluid(); draw(t);
    var total = sim.n, pct = Math.round(sim.delivered / total * 100), lost = Math.round(sim.lost / total * 100);
    elPct.textContent = pct; elLost.textContent = lost;
    var stars = pct >= 63 ? 3 : pct >= 53 ? 2 : pct >= 45 ? 1 : 0;
    elStars.textContent = '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars);
    elBar.style.width = pct + '%';
    if (!done && sim.delivered + sim.lost >= total * 0.97) { done = true; board.classList.add('is-done'); }
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(board);
  } else visible = true;
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(loop);
})(typeof window !== 'undefined' ? window : globalThis);
