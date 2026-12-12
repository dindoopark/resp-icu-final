/* fx.js — 직접 만든 canvas 파티클: 기관지 가지·폐포 모양으로 모였다 흩어짐, 정답 버스트.
   외부 라이브러리 없음. 효과 끄기·prefers-reduced-motion·탭 숨김·화면 밖이면 멈춤. */
(function () {
  'use strict';

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var enabled = !(mq && mq.matches);
  var fields = [];
  var active = [];
  var raf = 0, lastTs = 0;

  function small() { return Math.min(window.innerWidth, window.innerHeight) < 640; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  }

  /* ---------- 모양 만들기 (정규화 좌표, 최대 반폭 1) ---------- */
  function normalize(pts, segs, circ) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, i;
    for (i = 0; i < pts.length; i += 2) {
      if (pts[i] < minX) minX = pts[i]; if (pts[i] > maxX) maxX = pts[i];
      if (pts[i + 1] < minY) minY = pts[i + 1]; if (pts[i + 1] > maxY) maxY = pts[i + 1];
    }
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var k = 1 / Math.max((maxX - minX) / 2, (maxY - minY) / 2);
    var P = new Float32Array(pts.length);
    for (i = 0; i < pts.length; i += 2) { P[i] = (pts[i] - cx) * k; P[i + 1] = (pts[i + 1] - cy) * k; }
    return {
      pts: P,
      segs: segs.map(function (s) { return [(s[0] - cx) * k, (s[1] - cy) * k, (s[2] - cx) * k, (s[3] - cy) * k, s[4] * k, s[5]]; }),
      circ: circ.map(function (c) { return [(c[0] - cx) * k, (c[1] - cy) * k, c[2] * k]; })
    };
  }

  /* 기관지 나무: 두 폐엽 모양 안에 말단(폐포 꽈리)을 고르게 뿌린 뒤,
     기관분기부에서 말단 묶음을 둘씩 나눠 가며 가지를 뻗는다(공간을 채우는 분지). */
  function genTree(seed) {
    var R = rng(seed), segs = [], pts = [], circ = [];
    function line(x1, y1, x2, y2, w, d) {
      segs.push([x1, y1, x2, y2, w, d]);
      var n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) * 60));
      for (var i = 0; i < n; i++) {
        var t = i / n;
        pts.push(x1 + (x2 - x1) * t + (R() - 0.5) * w * 0.4, y1 + (y2 - y1) * t + (R() - 0.5) * w * 0.4);
      }
    }
    function inLobe(x, y, side) {
      var ax = x * side;                       // 바깥쪽이 +
      if (y < -0.78 || y > 0.9) return false;
      var t = (y + 0.78) / 1.68;               // 0 꼭대기 → 1 바닥
      var outer = 0.2 + 0.78 * Math.pow(t, 0.55);
      var inner = 0.13 + (side > 0 ? 0.16 * Math.exp(-Math.pow((t - 0.72) / 0.16, 2)) : 0); // 오른쪽 화면 = 왼폐 심장 패임
      if (ax > outer || ax < inner) return false;
      return y < 0.9 - 0.32 * Math.pow((ax - 0.58) / 0.5, 2); // 횡격막 돔
    }
    function leaves(side) {
      var out = [], tries = 0;
      while (out.length < 46 && tries < 6000) {
        tries++;
        var x = side * (0.1 + R() * 0.9), y = -0.8 + R() * 1.72;
        if (!inLobe(x, y, side)) continue;
        if (out.some(function (p) { return Math.hypot(p[0] - x, p[1] - y) < 0.12; })) continue;
        out.push([x, y]);
      }
      return out;
    }
    function cluster(x, y, ang) {
      var k = 3 + ((R() * 2) | 0);
      for (var j = 0; j < k; j++) {
        var a = ang + (R() - 0.5) * 2.2, d = 0.028 + R() * 0.03, r = 0.022 + R() * 0.016;
        var cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d;
        circ.push([cx, cy, r]);
        for (var q = 0; q < 7; q++) { var t = (q / 7) * Math.PI * 2 + R(); pts.push(cx + Math.cos(t) * r, cy + Math.sin(t) * r); }
      }
    }
    function build(x, y, set, w, d) {
      if (set.length === 1) {
        var p = set[0];
        line(x, y, p[0], p[1], w, d);
        cluster(p[0], p[1], Math.atan2(p[1] - y, p[0] - x));
        return;
      }
      var mx = 0, my = 0; set.forEach(function (p) { mx += p[0]; my += p[1]; });
      var a0 = Math.atan2(my / set.length - y, mx / set.length - x);
      var rel = function (p) { var a = Math.atan2(p[1] - y, p[0] - x) - a0; while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; };
      set.sort(function (a, b) { return rel(a) - rel(b); });
      var h = set.length >> 1;
      [set.slice(0, h), set.slice(h)].forEach(function (s) {
        var cx = 0, cy = 0; s.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= s.length; cy /= s.length;
        var f = s.length === 1 ? 1 : 0.42 + R() * 0.12;
        if (f === 1) { build(x, y, s, w * 0.72, d + 1); return; }
        var ex = x + (cx - x) * f, ey = y + (cy - y) * f;
        line(x, y, ex, ey, w, d);
        build(ex, ey, s, w * 0.72, d + 1);
      });
    }
    line(0, -1.08, 0, -0.42, 0.075, 0);
    [-1, 1].forEach(function (side) {
      var bx = side * 0.2, by = -0.24;
      line(0, -0.42, bx, by, 0.055, 1);
      build(bx, by, leaves(side), 0.045, 2);
    });
    return normalize(pts, segs, circ);
  }

  function genAlveoli(seed) {
    var R = rng(seed), segs = [], pts = [], circ = [];
    function line(x1, y1, x2, y2, w, d) {
      segs.push([x1, y1, x2, y2, w, d]);
      var n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) * 40));
      for (var i = 0; i < n; i++) { var t = i / n; pts.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t); }
    }
    line(0, -1.2, 0, -0.78, 0.06, 0);
    line(0, -0.78, -0.38, -0.42, 0.04, 1);
    line(0, -0.78, 0.36, -0.45, 0.04, 1);
    line(0, -0.78, 0.02, -0.3, 0.04, 1);
    var r = 0.118, dx = r * 1.96, dy = r * 1.7;
    for (var row = -7; row <= 7; row++) {
      for (var col = -7; col <= 7; col++) {
        var x = col * dx + (row & 1 ? dx / 2 : 0), y = row * dy + 0.1;
        var ang = Math.atan2(y - 0.1, x);
        var lim = 0.86 * (1 + 0.1 * Math.sin(3 * ang + 1.2) + 0.07 * Math.cos(5 * ang + 0.4));
        if (Math.hypot(x, (y - 0.1) * 1.1) > lim) continue;
        var rad = r * (0.8 + R() * 0.26), ox = x + (R() - 0.5) * 0.025, oy = y + (R() - 0.5) * 0.025;
        circ.push([ox, oy, rad]);
        for (var q = 0; q < 12; q++) { var t = (q / 12) * Math.PI * 2 + R() * 0.4; pts.push(ox + Math.cos(t) * rad, oy + Math.sin(t) * rad); }
      }
    }
    return normalize(pts, segs, circ);
  }

  var MOTIFS = null;
  function motifs() { return MOTIFS || (MOTIFS = [genTree(20261214), genAlveoli(1102)]); }

  function sprite(color) {
    var s = 32, c = document.createElement('canvas'); c.width = c.height = s;
    var g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, color); gr.addColorStop(0.28, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    return c;
  }

  /* ---------- 전역 프레임 루프 ---------- */
  function tick(ts) {
    raf = 0;
    var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    var t = ts / 1000;
    var list = active.slice();
    for (var i = 0; i < list.length; i++) list[i].frame(dt, t);
    if (burst.alive) burst.frame(dt);
    if ((active.length || burst.alive) && !document.hidden) raf = requestAnimationFrame(tick);
    else lastTs = 0;
  }
  function kick() { if (!raf && !document.hidden) { lastTs = 0; raf = requestAnimationFrame(tick); } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) kick(); });

  /* ---------- Field ---------- */
  var PRESET = {
    gate: { count: [980, 430], palette: ['#eaf5ff', '#a8d4ff', '#74b8ff', '#ffffff', '#cfe6ff', '#ffd59a'], weights: [5, 4, 3, 2, 3, 1], struct: 'rgba(150,200,255,', structA: 0.2, alpha: 0.9 },
    hero: { count: [640, 300], palette: ['#f2a93b', '#e0507a', '#2cc0b5', '#5b8ff0', '#ffffff', '#dbe7ff'], weights: [3, 3, 3, 3, 2, 3], struct: 'rgba(170,200,240,', structA: 0.16, alpha: 0.85 }
  };

  function Field(canvas, opts) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.o = opts || {};
    var P = this.p = PRESET[this.o.kind] || PRESET.gate;
    this.m = motifs();
    this.mi = 0; this.phase = 'scatter'; this.pt = 1.2; this.t = 0;
    this.focus = 1; this.focusT = 1; this.alpha = 1; this.boom = false; this.boomCb = null;
    this.hold = false; this.inView = true; this.dead = false; this.running = false;
    this.px = -9999; this.py = -9999;
    this.sprites = P.palette.map(sprite);
    this.w = 0; this.h = 0; this.dpr = 1;
    this.alloc();
    var self = this;
    this.onMove = function (e) { var r = self.c.getBoundingClientRect(); self.px = e.clientX - r.left; self.py = e.clientY - r.top; };
    this.onLeave = function (e) { if (!e || e.pointerType === 'touch' || !e.relatedTarget) { self.px = self.py = -9999; } };
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onLeave, { passive: true });
    window.addEventListener('pointercancel', this.onLeave, { passive: true });
    document.addEventListener('pointerout', this.onLeave, { passive: true });
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.resize(); }); this.ro.observe(canvas); }
    else { this.onRes = function () { self.resize(); }; window.addEventListener('resize', this.onRes); }
    if (window.IntersectionObserver) {
      this.io = new IntersectionObserver(function (es) { self.inView = es[es.length - 1].isIntersecting; self.sync(); });
      this.io.observe(canvas);
    }
    this.resize();
    fields.push(this);
    this.sync();
  }

  Field.prototype.alloc = function () {
    var P = this.p, n = small() ? P.count[1] : P.count[0];
    this.n = n;
    this.x = new Float32Array(n); this.y = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.k = new Float32Array(n); this.d = new Float32Array(n);
    this.sz = new Float32Array(n); this.ph = new Float32Array(n); this.sp = new Float32Array(n);
    this.col = new Uint8Array(n);
    this.tg = [new Uint32Array(n), new Uint32Array(n)];
    var tot = 0, i, j; for (i = 0; i < P.weights.length; i++) tot += P.weights[i];
    for (i = 0; i < n; i++) {
      var r = Math.random() * tot, acc = 0;
      for (j = 0; j < P.weights.length; j++) { acc += P.weights[j]; if (r <= acc) break; }
      this.col[i] = Math.min(j, P.weights.length - 1);
      this.sz[i] = 0.9 + Math.random() * 1.7;
      this.ph[i] = Math.random() * 6.283; this.sp[i] = 0.6 + Math.random() * 1.8;
      this.k[i] = 0.7 + Math.random() * 0.6; this.d[i] = Math.random() * 0.9;
      for (j = 0; j < 2; j++) this.tg[j][i] = (Math.random() * (this.m[j].pts.length / 2)) | 0;
    }
  };

  Field.prototype.anchor = function () {
    var w = this.w, h = this.h;
    if (this.o.kind === 'hero') {
      if (w >= 760) return { x: w * 0.76, y: h * 0.52, s: Math.min(h * 0.43, w * 0.25) };
      return { x: w * 0.5, y: h * 0.48, s: Math.min(w * 0.44, h * 0.42) };
    }
    if (w < 640) return { x: w * 0.5, y: h * 0.36, s: Math.min(w * 0.42, h * 0.3) };
    return { x: w * 0.5, y: h * 0.48, s: Math.min(w * 0.36, h * 0.43) };
  };

  Field.prototype.resize = function () {
    var w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var firstSize = !this.w;
    this.w = w; this.h = h; this.dpr = dpr;
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    this.A = this.anchor();
    this.structs = this.m.map(this.bake, this);
    if (firstSize) this.scatterAll();
    if (!this.running) this.drawStatic();
  };

  Field.prototype.bake = function (m) {
    var S = this.A.s, dpr = this.dpr, size = Math.ceil(S * 2.5 * dpr);
    if (size < 4) return null;
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d');
    g.setTransform(S * dpr, 0, 0, S * dpr, size / 2, size / 2);
    g.lineCap = 'round';
    var base = this.p.struct;
    for (var i = 0; i < m.segs.length; i++) {
      var s = m.segs[i];
      g.strokeStyle = base + (0.9 - s[5] * 0.08).toFixed(2) + ')';
      g.lineWidth = Math.max(s[4] * 0.55, 0.9 / (S * dpr) * dpr);
      g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke();
    }
    g.strokeStyle = base + '0.75)';
    g.lineWidth = 1 / S;
    g.beginPath();
    for (i = 0; i < m.circ.length; i++) { var q = m.circ[i]; g.moveTo(q[0] + q[2], q[1]); g.arc(q[0], q[1], q[2], 0, 6.2832); }
    g.stroke();
    return c;
  };

  Field.prototype.scatterAll = function () {
    for (var i = 0; i < this.n; i++) {
      this.x[i] = Math.random() * this.w; this.y[i] = Math.random() * this.h;
      this.vx[i] = (Math.random() - 0.5) * 0.6; this.vy[i] = (Math.random() - 0.5) * 0.6;
    }
  };

  Field.prototype.sync = function () {
    var want = enabled && this.inView && !this.dead && !(this.boom && this.alpha <= 0);
    if (want && !this.running) {
      this.running = true;
      if (active.indexOf(this) < 0) active.push(this);
      kick();
    } else if (!want && this.running) {
      this.running = false;
      var i = active.indexOf(this); if (i >= 0) active.splice(i, 1);
      if (!this.dead) this.drawStatic();
    }
  };

  Field.prototype.setPhase = function (ph) {
    this.phase = ph; this.pt = 0;
    if (ph === 'scatter') {
      for (var i = 0; i < this.n; i++) {
        var dx = this.x[i] - this.A.x, dy = this.y[i] - this.A.y, l = Math.hypot(dx, dy) || 1, f = 0.8 + Math.random() * 2.2;
        this.vx[i] += dx / l * f + (Math.random() - 0.5) * 1.2; this.vy[i] += dy / l * f + (Math.random() - 0.5) * 1.2;
      }
    }
  };

  Field.prototype.formAmt = function () {
    if (this.phase === 'gather') return smooth((this.pt - 1.1) / 1.7);
    if (this.phase === 'hold') return 1;
    return 1 - smooth(this.pt / 0.7);
  };

  Field.prototype.frame = function (dt, t) {
    var f = dt * 60, n = this.n, A = this.A, m = this.m[this.mi], tg = this.tg[this.mi], P = this.p;
    if (!A) return;
    this.t = t; this.pt += dt;
    if (!this.boom && !this.hold) {
      if (this.phase === 'gather' && this.pt > 2.9) this.setPhase('hold');
      else if (this.phase === 'hold' && this.pt > 4.8) this.setPhase('scatter');
      else if (this.phase === 'scatter' && this.pt > 3.3) { this.mi = (this.mi + 1) % this.m.length; m = this.m[this.mi]; tg = this.tg[this.mi]; this.setPhase('gather'); }
    }
    this.focus += (this.focusT - this.focus) * Math.min(1, 0.07 * f);
    var breath = 1 + 0.024 * Math.sin(t * 6.2832 / 4.6);
    var S = A.s * this.focus * breath;
    var pts = m.pts, i, x, y, vx, vy;
    var damp = Math.pow(0.86, f), drift = Math.pow(0.975, f);
    var gathering = this.phase !== 'scatter' && !this.boom;
    var px = this.px, py = this.py, w = this.w, h = this.h;
    for (i = 0; i < n; i++) {
      x = this.x[i]; y = this.y[i]; vx = this.vx[i]; vy = this.vy[i];
      if (this.boom) {
        vx *= Math.pow(0.97, f); vy *= Math.pow(0.97, f);
      } else if (gathering) {
        var j = tg[i] * 2, tx = A.x + pts[j] * S, ty = A.y + pts[j + 1] * S;
        var kk = this.phase === 'hold' ? 0.03 : 0.03 * smooth((this.pt - this.d[i]) / 1.3);
        if (this.hold) kk = 0.045;
        kk *= this.k[i];
        vx += (tx - x) * kk * f; vy += (ty - y) * kk * f;
        vx *= damp; vy *= damp;
        vx += Math.sin(t * this.sp[i] + this.ph[i]) * 0.015 * f;
        vy += Math.cos(t * this.sp[i] * 0.8 + this.ph[i]) * 0.015 * f;
      } else {
        var a = Math.sin(x * 0.0031 + t * 0.33) * 2.2 + Math.cos(y * 0.0043 - t * 0.27) * 2.2;
        vx += Math.cos(a) * 0.03 * f; vy += Math.sin(a) * 0.03 * f;
        vx *= drift; vy *= drift;
      }
      var ddx = x - px, ddy = y - py, d2 = ddx * ddx + ddy * ddy;
      if (d2 < 8100 && d2 > 1) { var d = Math.sqrt(d2), push = (1 - d / 90) * 0.9 * f; vx += ddx / d * push; vy += ddy / d * push; }
      x += vx * f; y += vy * f;
      if (!gathering && !this.boom) {
        if (x < -20) x = w + 20; else if (x > w + 20) x = -20;
        if (y < -20) y = h + 20; else if (y > h + 20) y = -20;
      }
      this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    }
    if (this.boom) {
      this.alpha -= dt / 0.9;
      if (this.alpha <= 0) {
        this.alpha = 0; this.clear(); this.sync();
        var cb = this.boomCb; this.boomCb = null; if (cb) cb();
        return;
      }
    }
    this.draw(this.formAmt() * (this.boom ? 0 : 1), S, t);
  };

  Field.prototype.clear = function () {
    var g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height);
  };

  Field.prototype.draw = function (form, S, t) {
    var g = this.g, dpr = this.dpr, P = this.p, A = this.A;
    this.clear();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var st = this.structs && this.structs[this.mi];
    if (st && form > 0.01) {
      g.globalAlpha = form * P.structA * this.alpha;
      var half = S * 1.25;
      g.drawImage(st, A.x - half, A.y - half, half * 2, half * 2);
    }
    g.globalCompositeOperation = 'lighter';
    var base = P.alpha * this.alpha;
    for (var i = 0; i < this.n; i++) {
      var tw = 0.55 + 0.45 * Math.sin(t * this.sp[i] * 1.7 + this.ph[i]);
      g.globalAlpha = base * tw;
      var r = this.sz[i] * 2.3;
      g.drawImage(this.sprites[this.col[i]], this.x[i] - r, this.y[i] - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  };

  Field.prototype.drawStatic = function () {
    if (!this.A || this.dead) return;
    if (this.boom && this.alpha <= 0) { this.clear(); return; }
    var m = this.m[0], tg = this.tg[0], A = this.A, S = A.s * this.focus;
    for (var i = 0; i < this.n; i++) { var j = tg[i] * 2; this.x[i] = A.x + m.pts[j] * S; this.y[i] = A.y + m.pts[j + 1] * S; this.vx[i] = this.vy[i] = 0; }
    this.mi = 0; this.phase = 'hold'; this.pt = 0;
    this.draw(1, S, 0.3);
  };

  Field.prototype.setFocus = function (v) {
    this.focusT = v;
    if (v < 1) { this.hold = true; if (this.phase === 'scatter') this.setPhase('gather'); }
    else this.hold = false;
    if (!this.running) { this.focus = v; this.drawStatic(); }
  };

  Field.prototype.explode = function (cb) {
    if (!this.running) { this.alpha = 0; this.boom = true; this.clear(); if (cb) cb(); return; }
    this.boom = true; this.boomCb = cb || null; this.hold = false;
    for (var i = 0; i < this.n; i++) {
      var dx = this.x[i] - this.A.x, dy = this.y[i] - this.A.y, l = Math.hypot(dx, dy) || 1, sp = 5 + Math.random() * 13;
      this.vx[i] = dx / l * sp + (Math.random() - 0.5) * 3; this.vy[i] = dy / l * sp + (Math.random() - 0.5) * 3;
    }
  };

  Field.prototype.reset = function () {
    this.boom = false; this.alpha = 1; this.hold = false; this.focus = this.focusT = 1;
    this.scatterAll(); this.mi = 0; this.setPhase('gather'); this.pt = 0.4;
    if (this.running) return;
    this.sync();
    if (!this.running) this.drawStatic();
  };

  Field.prototype.destroy = function () {
    this.dead = true; this.sync();
    var i = fields.indexOf(this); if (i >= 0) fields.splice(i, 1);
    i = active.indexOf(this); if (i >= 0) active.splice(i, 1);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onLeave);
    window.removeEventListener('pointercancel', this.onLeave);
    document.removeEventListener('pointerout', this.onLeave);
    if (this.ro) this.ro.disconnect(); if (this.io) this.io.disconnect();
    if (this.onRes) window.removeEventListener('resize', this.onRes);
  };

  /* ---------- 정답 버스트 ---------- */
  var burst = {
    alive: false, c: null, g: null, ps: [], rings: [],
    ensure: function () {
      if (!this.c) {
        this.c = document.createElement('canvas');
        this.c.className = 'fx-burst';
        this.c.setAttribute('aria-hidden', 'true');
        document.body.appendChild(this.c);
        this.g = this.c.getContext('2d');
      }
      var dpr = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
      if (this.c.width !== Math.round(w * dpr) || this.c.height !== Math.round(h * dpr)) {
        this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
      }
      this.dpr = dpr;
    },
    fire: function (x, y, colors) {
      this.ensure();
      var n = small() ? 46 : 80;
      colors = colors && colors.length ? colors : ['#34c38f', '#9ff0c9', '#ffffff'];
      for (var i = 0; i < n; i++) {
        var a = Math.random() * 6.2832, sp = 2 + Math.random() * 7.5;
        this.ps.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2, life: 0, max: 0.7 + Math.random() * 0.6, r: 1.2 + Math.random() * 2.4, c: colors[i % colors.length] });
      }
      this.rings.push({ x: x, y: y, life: 0, c: colors[0] });
      if (!this.alive) { this.alive = true; kick(); }
    },
    frame: function (dt) {
      var g = this.g, f = dt * 60, dpr = this.dpr;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var keep = [], i;
      for (i = 0; i < this.rings.length; i++) {
        var r = this.rings[i]; r.life += dt;
        var k = r.life / 0.55; if (k >= 1) continue;
        g.globalAlpha = (1 - k) * 0.55; g.strokeStyle = r.c; g.lineWidth = 2 * (1 - k) + 0.5;
        g.beginPath(); g.arc(r.x, r.y, 12 + 70 * smooth(k), 0, 6.2832); g.stroke();
        keep.push(r);
      }
      this.rings = keep; keep = [];
      g.globalCompositeOperation = 'lighter';
      for (i = 0; i < this.ps.length; i++) {
        var p = this.ps[i]; p.life += dt;
        if (p.life >= p.max) continue;
        p.vx *= Math.pow(0.93, f); p.vy = p.vy * Math.pow(0.93, f) + 0.06 * f;
        p.x += p.vx * f; p.y += p.vy * f;
        g.globalAlpha = 1 - p.life / p.max; g.fillStyle = p.c;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill();
        keep.push(p);
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      this.ps = keep;
      if (!this.ps.length && !this.rings.length) {
        this.alive = false;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height);
      }
    },
    stop: function () {
      this.ps = []; this.rings = []; this.alive = false;
      if (this.g) { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.c.width, this.c.height); }
    }
  };

  window.FX = {
    enabled: function () { return enabled; },
    reducedByOS: function () { return !!(mq && mq.matches); },
    setEnabled: function (on) {
      enabled = !!on;
      fields.slice().forEach(function (f) { f.sync(); });
      if (!enabled) burst.stop();
    },
    field: function (canvas, opts) { return new Field(canvas, opts); },
    burst: function (x, y, colors) { if (enabled) burst.fire(x, y, colors); }
  };
})();
