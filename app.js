/* app.js — 호흡기 기말 학습노트 · 문제은행 (해시 라우팅, 데이터는 window.RESP 계약으로만 접근) */
(function () {
  'use strict';

  /* ================= 도구 ================= */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function imgName(pid, n) { return pid + '-' + pad2(n); }
  function cut(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function cssq(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }
  function fxOn() { return !!(window.FX && FX.enabled()); }
  var isTouch = !!(window.matchMedia && matchMedia('(hover: none)').matches);

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); if (v == null) return d; var p = JSON.parse(v); return p == null ? d : p; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var KEY = { wrong: 'resp-final-wrong', plan: 'resp-final-plan', read: 'resp-final-read', fx: 'resp-final-fx', stats: 'resp-final-stats', sess: 'resp-final-sessions', last: 'resp-final-last' };
  function obj(k) { var v = store.get(k, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

  var ORDER = ['tb', 'pe', 'pn', 'ed'];
  var SHORT = { tb: '결핵', pe: '폐색전증', pn: '폐렴', ed: '폐부종' };
  var CIRC = ['①', '②', '③', '④', '⑤', '⑥'];
  var LEVEL = { 1: '기본', 2: '응용', 3: '함정' };
  var KIND = { exam: '시험 언급', star: '별표', emphasis: '강조', skip: '출제 안 함', warn: '주의' };
  var KIND_ORDER = ['exam', 'star', 'emphasis', 'warn', 'skip'];
  var CALL = { exam: ['🎯', '시험'], star: ['⭐', '별표'], tip: ['💡', '암기'], warn: ['⚠️', '주의'], note: ['📝', '보충'] };
  var TABS = [['note', '노트', '노트'], ['cram', '10분 압축', '10분 압축'], ['intel', '시험 신호', '시험 신호'], ['slides', '슬라이드 전체', '슬라이드'], ['quiz', '문제 풀기', '문제']];
  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---- 허용 태그만 남기는 정리기 (b i mark br sub sup span.num) ---- */
  var OK_TAGS = { B: 1, I: 1, MARK: 1, BR: 1, SUB: 1, SUP: 1, SPAN: 1 };
  var richCache = new Map();
  function cleanNode(node) {
    var kids = Array.prototype.slice.call(node.childNodes);
    for (var i = 0; i < kids.length; i++) {
      var c = kids[i];
      if (c.nodeType === 1) {
        cleanNode(c);
        if (!OK_TAGS[c.tagName]) { while (c.firstChild) node.insertBefore(c.firstChild, c); node.removeChild(c); continue; }
        var num = c.tagName === 'SPAN' && c.getAttribute('class') === 'num';
        while (c.attributes.length) c.removeAttribute(c.attributes[0].name);
        if (num) c.className = 'num';
      } else if (c.nodeType !== 3) node.removeChild(c);
    }
  }
  function rich(html) {
    if (html == null) return '';
    html = String(html);
    var hit = richCache.get(html);
    if (hit !== undefined) return hit;
    var t = document.createElement('template'); t.innerHTML = html; cleanNode(t.content);
    var d = document.createElement('div'); d.appendChild(t.content);
    var out = d.innerHTML; richCache.set(html, out); return out;
  }
  function plain(html) { var t = document.createElement('template'); t.innerHTML = String(html == null ? '' : html); return (t.content.textContent || '').replace(/\s+/g, ' ').trim(); }
  function stripCirc(s) { return String(s == null ? '' : s).replace(/^\s*[①-⑩]\s*/, ''); }

  /* ---- 단답형 채점: 공백·대소문자·문장부호·하이픈 무시, NFC ---- */
  var PUNCT;
  try { PUNCT = new RegExp('[\\p{P}]', 'gu'); } catch (e) { PUNCT = /[!-\/:-@\[-`{-~\u00b7\u2010-\u2027\u3000-\u303f\uff01-\uff0f]/g; }
  function normAns(x, form) {
    return String(x == null ? '' : x).normalize(form || 'NFC').toLowerCase()
      .replace(/<[^>]*>/g, '').replace(/[\s\u00a0\u200b]+/g, '').replace(PUNCT, '');
  }
  // 후보 = 전체 + 괄호 안 + 괄호 뺀 나머지 + '/ , · ; 또는 or'로 나눈 조각 (예: '피리독신(pyridoxine)' → 피리독신, pyridoxine)
  function ansPieces(x) {
    var s = String(x == null ? '' : x).replace(/<[^>]*>/g, '');
    var out = [s];
    (s.match(/[(\[（{][^)\]）}]*[)\]）}]/g) || []).forEach(function (m) { out.push(m.slice(1, -1)); });
    out.push(s.replace(/[(\[（{][^)\]）}]*[)\]）}]/g, ' '));
    s.split(/[\/,，·;]|\s또는\s|\sor\s/i).forEach(function (t) { out.push(t); });
    return out.map(function (c) { return [normAns(c), normAns(c, 'NFKC')]; }).filter(function (c) { return !!c[0]; });
  }
  function shortOk(q, given) {
    var g = ansPieces(given);
    if (!g.length) return false;
    var acc = [];
    [q.answer].concat(q.accept || []).forEach(function (a) { acc = acc.concat(ansPieces(a)); });
    // 입력 전체나 입력의 조각이 인정 답(또는 인정 답의 괄호 조각)과 같으면 정답
    return g.some(function (x) { return acc.some(function (a) { return a[0] === x[0] || a[1] === x[1]; }); });
  }

  /* ================= 데이터 ================= */
  var DB = null;
  function prepare(b) {
    var meta = b && b.meta ? b.meta : {};
    var parts = {};
    (b.parts || []).forEach(function (p) { if (p && ORDER.indexOf(p.id) >= 0) parts[p.id] = p; });
    var qById = {}, qByPart = { tb: [], pe: [], pn: [], ed: [] }, qs = [], qOrd = {};
    (b.questions || []).forEach(function (q) {
      if (!q || !q.id || !qByPart[q.part] || qById[q.id]) return;
      if (q.type === 'mc' && !(Array.isArray(q.choices) && q.choices.length)) return;
      if (!Array.isArray(q.slides)) q.slides = [];
      qById[q.id] = q; qByPart[q.part].push(q); qs.push(q);
    });
    qs.sort(function (a, b) { return ORDER.indexOf(a.part) - ORDER.indexOf(b.part); });
    qs.forEach(function (q, i) { qOrd[q.id] = i; });
    var counts = meta.slide_counts || { tb: 74, pe: 53, pn: 72, ed: 64 };
    var caps = {}, marks = {};
    ORDER.forEach(function (pid) {
      var p = parts[pid]; if (!p) return;
      (p.sections || []).forEach(function (s) {
        (s.blocks || []).forEach(function (bk) {
          if (bk && bk.type === 'slide' && bk.caption && !caps[imgName(pid, bk.n)]) caps[imgName(pid, bk.n)] = plain(bk.caption);
        });
      });
      (p.exam_intel || []).forEach(function (e) {
        (e.slides || []).forEach(function (n) { var k = imgName(pid, n); (marks[k] = marks[k] || {})[e.kind] = 1; });
      });
    });
    DB = { meta: meta, parts: parts, qs: qs, qById: qById, qByPart: qByPart, qOrd: qOrd, counts: counts, caps: caps, marks: marks };
    DB.index = buildIndex();
  }
  function partName(pid) { return DB && DB.parts[pid] ? DB.parts[pid].title : (SHORT[pid] || pid); }
  function noRec(pid) { var p = DB.parts[pid]; return pid === 'pn' || !!(p && /녹화\s*없|녹취\s*없|슬라이드만/.test(p.source_note || '')); }
  function aspect(pid) { return pid === 'pe' ? '4 / 3' : '16 / 9'; }

  function getWrong() { return obj(KEY.wrong); }
  function setWrong(w) { store.set(KEY.wrong, w); updBadge(); }
  function wrongIds() {
    if (!DB) return [];
    var w = getWrong();
    return Object.keys(w).filter(function (id) { return DB.qById[id]; }).sort(function (a, b) { return DB.qOrd[a] - DB.qOrd[b]; });
  }
  function getSess() { return obj(KEY.sess); }
  function saveSess(key, s) { var all = getSess(); if (s) all[key] = s; else delete all[key]; store.set(KEY.sess, all); }

  function readPct(pid) {
    var p = DB.parts[pid], secs = p ? p.sections || [] : [], rd = obj(KEY.read);
    var n = secs.filter(function (s) { return rd[s.id]; }).length;
    return { read: n, total: secs.length, pct: secs.length ? Math.round(n / secs.length * 100) : 0 };
  }
  function quizAcc(pid) {
    var qs = DB.qByPart[pid] || [], st = obj(KEY.stats), tried = 0, ok = 0;
    qs.forEach(function (q) { var e = st[q.id]; if (e && e.a) { tried++; if (e.l) ok++; } });
    return { tried: tried, ok: ok, total: qs.length, pct: tried ? Math.round(ok / tried * 100) : 0 };
  }
  function secForSlide(pid, n) {
    var p = DB.parts[pid]; if (!p) return null;
    var secs = p.sections || [], i, s;
    for (i = 0; i < secs.length; i++) { s = secs[i]; if (s.slides && s.slides.length === 2 && n >= s.slides[0] && n <= s.slides[1]) return s; }
    for (i = 0; i < secs.length; i++) { s = secs[i]; if ((s.blocks || []).some(function (b) { return b && b.type === 'slide' && b.n === n; })) return s; }
    var best = null;
    secs.forEach(function (x) { if (x.slides && x.slides.length && x.slides[0] <= n && (!best || x.slides[0] > best.slides[0])) best = x; });
    return best || secs[0] || null;
  }
  function noteHref(pid, n) {
    var s = n ? secForSlide(pid, n) : null;
    return '#/part/' + pid + '?tab=note' + (s ? '&sec=' + encodeURIComponent(s.id) : '') + (n ? '&slide=' + n : '');
  }

  /* ---- 검색 색인 ---- */
  function blockText(b) {
    if (!b) return '';
    switch (b.type) {
      case 'p': case 'callout': return plain(b.html);
      case 'list': return (b.items || []).map(plain).join(' · ');
      case 'table': return [plain(b.caption)].concat((b.head || []).map(plain), [].concat.apply([], (b.rows || []).map(function (r) { return (r || []).map(plain); }))).join(' ');
      case 'kv': return (b.items || []).map(function (x) { return plain(x[0]) + ': ' + plain(x[1]); }).join(' · ');
      case 'slide': return b.caption ? '슬라이드 ' + b.n + ' ' + plain(b.caption) : '';
      case 'flow': return (b.steps || []).map(plain).join(' → ');
    }
    return '';
  }
  function buildIndex() {
    var idx = [];
    ORDER.forEach(function (pid) {
      var p = DB.parts[pid]; if (!p) return;
      (p.sections || []).forEach(function (s, si) {
        idx.push({ k: 'note', pid: pid, title: s.title, text: s.title, href: '#/part/' + pid + '?tab=note&sec=' + encodeURIComponent(s.id) });
        (s.blocks || []).forEach(function (b, bi) {
          var t = blockText(b); if (!t) return;
          idx.push({ k: 'note', pid: pid, title: s.title, text: t, href: '#/part/' + pid + '?tab=note&sec=' + encodeURIComponent(s.id) + '&b=' + si + '-' + bi });
        });
      });
      (p.cram || []).forEach(function (c) { idx.push({ k: 'note', pid: pid, title: '10분 압축', text: plain(c), href: '#/part/' + pid + '?tab=cram' }); });
      (p.exam_intel || []).forEach(function (e) { idx.push({ k: 'note', pid: pid, title: '시험 신호 · ' + (KIND[e.kind] || ''), text: plain(e.text) + (e.quote ? ' — ' + plain(e.quote) : ''), href: '#/part/' + pid + '?tab=intel' }); });
    });
    DB.qs.forEach(function (q) {
      idx.push({ k: 'q', pid: q.part, title: '문제 ' + q.id, text: plain(q.stem) + (q.type === 'mc' ? ' ' + q.choices.map(plain).join(' / ') : ''), href: '#/quiz/q:' + q.id });
    });
    idx.forEach(function (e) { e.text = e.text.normalize('NFC'); e.low = e.text.toLowerCase(); });
    return idx;
  }

  /* ================= 공용 UI ================= */
  var toastT = 0;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2300);
  }
  function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); setTimeout(function () { el.classList.remove('shake'); }, 520); }
  function flash(el) { if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 2000); }
  function confirmBox(title, body, okLabel) {
    return new Promise(function (resolve) {
      var m = $('#modal'), prev = document.activeElement;
      m.innerHTML = '<div class="mbox" role="alertdialog" aria-modal="true" aria-labelledby="m-t"><h2 id="m-t">' + esc(title) + '</h2><p>' + esc(body) +
        '</p><div class="acts"><button type="button" class="btn ghost" data-m="0">취소</button><button type="button" class="btn primary" data-m="1">' + esc(okLabel || '확인') + '</button></div></div>';
      m.hidden = false;
      function done(v) {
        m.hidden = true; m.innerHTML = ''; m.onclick = null;
        document.removeEventListener('keydown', onKey, true);
        try { if (prev && prev.focus) prev.focus({ preventScroll: true }); } catch (e) {}
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } }
      m.onclick = function (e) { var b = e.target.closest('[data-m]'); if (b) done(b.getAttribute('data-m') === '1'); else if (e.target === m) done(false); };
      document.addEventListener('keydown', onKey, true);
      $('[data-m="1"]', m).focus();
    });
  }
  function animateBars(root) {
    var els = $$('[data-v]', root);
    if (!els.length) return;
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      els.forEach(function (el) { el.style.setProperty('--v', clamp(+el.getAttribute('data-v') || 0, 0, 100) + '%'); });
    }); });
  }
  function stickyOffset() {
    var off = $('.top') ? $('.top').offsetHeight : 56, tabs = $('.tabs'), tocm = $('.toc-m');
    if (tabs && getComputedStyle(tabs).position === 'sticky') off += tabs.offsetHeight;
    if (tocm && getComputedStyle(tocm).display !== 'none') off += tocm.offsetHeight;
    return off + 12;
  }
  function scrollToEl(el, smooth) {
    var y = el.getBoundingClientRect().top + window.scrollY - stickyOffset();
    window.scrollTo({ top: Math.max(0, y), behavior: smooth && fxOn() ? 'smooth' : 'auto' });
  }

  /* ---- 레이어(라이트박스·검색): 뒤로가기로 닫힘 ---- */
  var layers = [];
  function pushLayer(name, close) { layers.push({ name: name, close: close }); try { history.pushState({ layer: name }, ''); } catch (e) {} }
  function topLayer(name) { return layers.length && layers[layers.length - 1].name === name; }
  function dropLayers() { while (layers.length) layers.pop().close(); }
  window.addEventListener('popstate', function () { if (layers.length) layers.pop().close(); });

  /* ---- 그림 지연 로딩 ---- */
  var lazyIO = null, tq = [], tActive = 0;
  function makeIO() {
    lazyIO = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
      ents.forEach(function (e) { if (e.isIntersecting) { lazyIO.unobserve(e.target); loadInto(e.target); } });
    }, { rootMargin: '500px 0px' }) : null;
  }
  function resetLazy() { if (lazyIO) lazyIO.disconnect(); makeIO(); tq.length = 0; }
  function lazyAll(root) { $$('[data-img]', root).forEach(function (el) { if (el.getAttribute('data-done')) return; if (lazyIO) lazyIO.observe(el); else loadInto(el); }); }
  function loadInto(el) {
    var name = el.getAttribute('data-img'); if (!name || el.getAttribute('data-done')) return;
    el.setAttribute('data-done', '1');
    if (el.tagName === 'CANVAS') { tq.push([el, name]); pump(); return; }
    window.RESP.img(name).then(function (url) {
      el.onload = function () {
        el.classList.add('ok');
        var ph = el.parentNode;
        if (ph && ph.classList) { ph.classList.add('loaded'); if (el.naturalWidth) ph.style.aspectRatio = el.naturalWidth + ' / ' + el.naturalHeight; }
      };
      el.src = url;
    }).catch(function () { el.classList.add('err'); });
  }
  function pump() {
    while (tActive < 3 && tq.length) {
      var it = tq.shift();
      if (!it[0].isConnected) continue;
      tActive++;
      drawThumb(it[0], it[1]).catch(function () {}).then(function () { tActive--; pump(); });
    }
  }
  function drawThumb(cv, name) {
    return window.RESP.img(name).then(function (url) {
      return new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () {
          if (!cv.isConnected) { res(); return; }
          var w = 360, h = Math.round(w * im.naturalHeight / im.naturalWidth) || 203;
          cv.width = w; cv.height = h;
          var g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);
          cv.style.setProperty('--ar', w + ' / ' + h);
          cv.classList.add('ok'); im.src = ''; res();
        };
        im.onerror = rej;
        im.src = url;
      });
    });
  }

  /* ---- '슬라이드 N' 글자를 누르면 라이트박스 ---- */
  var SL_TEST = /슬라이드\s*\d/;
  var SL_RE = /슬라이드\s*(\d{1,3}(?:\s*[·,、~–\-]\s*\d{1,3})*)/g;
  function linkSlides(root, pid) {
    if (!root || !DB || !DB.counts[pid]) return;
    var max = DB.counts[pid];
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!SL_TEST.test(n.nodeValue)) return NodeFilter.FILTER_SKIP;
        return n.parentNode && n.parentNode.closest('button, a, .chip-n, select, option, input, textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    nodes.forEach(function (node) {
      var text = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m, any = false;
      SL_RE.lastIndex = 0;
      while ((m = SL_RE.exec(text))) {
        var raw = m[1].split(/\s*[·,、~–\-]\s*/), seps = m[1].match(/[·,、~–\-]/g) || [];
        if (!raw.some(function (x) { var v = +x; return v >= 1 && v <= max; })) continue;
        any = true;
        frag.appendChild(document.createTextNode(text.slice(last, m.index) + '슬라이드 '));
        raw.forEach(function (x, i) {
          if (i) frag.appendChild(document.createTextNode(seps[i - 1] || '·'));
          var v = +x;
          if (v >= 1 && v <= max) {
            var b = document.createElement('button'); b.type = 'button'; b.className = 'slink';
            b.setAttribute('data-lb', pid + ':' + v); b.setAttribute('aria-label', '슬라이드 ' + v + ' 크게 보기'); b.textContent = v;
            frag.appendChild(b);
          } else frag.appendChild(document.createTextNode(x));
        });
        last = m.index + m[0].length;
      }
      if (!any) return;
      frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  function linkAll(root) { $$('[data-pid]', root).forEach(function (c) { linkSlides(c, c.getAttribute('data-pid')); }); }

  /* ================= 라이트박스 ================= */
  var LB = { el: null, img: null, stage: null, pid: 'tb', n: 1, total: 1, s: 1, x: 0, y: 0, open: false, tok: 0, lastFocus: null };
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function toStage(cx, cy) { var r = LB.stage.getBoundingClientRect(); return { x: cx - (r.left + r.width / 2), y: cy - (r.top + r.height / 2) }; }
  function lbApply(free) {
    var img = LB.img;
    if (!free) {
      var mx = Math.max(0, (img.offsetWidth * LB.s - LB.stage.clientWidth) / 2), my = Math.max(0, (img.offsetHeight * LB.s - LB.stage.clientHeight) / 2);
      LB.x = clamp(LB.x, -mx, mx); LB.y = clamp(LB.y, -my, my);
    }
    img.style.transform = 'translate(' + LB.x + 'px,' + LB.y + 'px) scale(' + LB.s + ')';
  }
  function lbReset(anim) { LB.s = 1; LB.x = 0; LB.y = 0; LB.img.classList.toggle('anim', !!anim); lbApply(true); }
  function lbZoomAt(ns, cx, cy) {
    ns = clamp(ns, 1, 5);
    var c = toStage(cx, cy);
    LB.x = c.x - (c.x - LB.x) * (ns / LB.s); LB.y = c.y - (c.y - LB.y) * (ns / LB.s); LB.s = ns;
    if (ns <= 1.01) lbReset(LB.img.classList.contains('anim')); else lbApply();
  }
  function lbZoomBy(f) { LB.img.classList.add('anim'); var r = LB.stage.getBoundingClientRect(); lbZoomAt(LB.s * f, r.left + r.width / 2, r.top + r.height / 2); }
  function lbInit() {
    var el = LB.el = $('#lightbox'); LB.img = $('.lb-img', el); LB.stage = $('.lb-stage', el);
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-lb-act]'); if (!b) return;
      var a = b.getAttribute('data-lb-act');
      if (a === 'close') lbClose(); else if (a === 'prev') lbGo(-1); else if (a === 'next') lbGo(1);
      else if (a === 'in') lbZoomBy(1.6); else if (a === 'out') lbZoomBy(1 / 1.6);
    });
    var pts = new Map(), st = null, lastTap = 0, moved = false, stage = LB.stage;
    stage.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      LB.img.classList.remove('anim');
      if (pts.size === 1) { st = { x: e.clientX, y: e.clientY, tx: LB.x, ty: LB.y, t: Date.now() }; moved = false; }
      else if (pts.size === 2) {
        var a = Array.from(pts.values());
        st = { pinch: true, d: dist(a[0], a[1]) || 1, s: LB.s, tx: LB.x, ty: LB.y, cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 }; moved = true;
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pts.has(e.pointerId) || !st) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (st.pinch) {
        if (pts.size < 2) return;
        var a = Array.from(pts.values()), ns = clamp(st.s * dist(a[0], a[1]) / st.d, 1, 5), c = toStage(st.cx, st.cy);
        LB.x = c.x - (c.x - st.tx) * (ns / st.s); LB.y = c.y - (c.y - st.ty) * (ns / st.s); LB.s = ns; lbApply();
        return;
      }
      var dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      if (LB.s > 1.01) { LB.x = st.tx + dx; LB.y = st.ty + dy; lbApply(); }
      else if (!st.after) { LB.x = dx * 0.35; LB.y = 0; lbApply(true); }
    });
    function end(e) {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (st && st.pinch) {
        if (pts.size === 1) { var p = Array.from(pts.values())[0]; st = { x: p.x, y: p.y, tx: LB.x, ty: LB.y, t: Date.now(), after: true }; }
        else if (!pts.size) { st = null; if (LB.s <= 1.02) lbReset(true); }
        return;
      }
      if (!st) return;
      var dx = e.clientX - st.x, dy = e.clientY - st.y, dt = Date.now() - st.t;
      if (LB.s <= 1.01 && !st.after) {
        if (e.type === 'pointerup' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.2) { st = null; lbGo(dx < 0 ? 1 : -1); return; }
        lbReset(true);
      }
      if (!moved && dt < 320 && e.type === 'pointerup') {
        var now = Date.now();
        if (now - lastTap < 330) { lastTap = 0; LB.img.classList.add('anim'); if (LB.s > 1.05) lbReset(true); else lbZoomAt(2.5, e.clientX, e.clientY); }
        else lastTap = now;
      }
      st = null;
    }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('wheel', function (e) { e.preventDefault(); LB.img.classList.remove('anim'); lbZoomAt(LB.s * Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); }, { passive: false });
  }
  function lbShow() {
    lbReset(false);
    var el = LB.el, pid = LB.pid, n = LB.n, name = imgName(pid, n), mk = DB.marks[name] || {};
    $('.lb-title', el).textContent = partName(pid);
    $('.lb-count', el).textContent = '슬라이드 ' + n + ' / ' + LB.total;
    $('.lb-cap', el).innerHTML = KIND_ORDER.filter(function (k) { return mk[k]; }).map(function (k) { return '<span class="kb k-' + k + '">' + KIND[k] + '</span>'; }).join('') + esc(DB.caps[name] || '');
    $('.lb-prev', el).disabled = n <= 1; $('.lb-next', el).disabled = n >= LB.total;
    var img = LB.img, tok = ++LB.tok;
    img.classList.remove('ok'); img.removeAttribute('src'); img.alt = partName(pid) + ' 슬라이드 ' + n;
    window.RESP.img(name).then(function (url) {
      if (tok !== LB.tok) return;
      img.onload = function () { if (tok === LB.tok) img.classList.add('ok'); };
      img.src = url;
    }).catch(function () {});
    [n - 1, n + 1].forEach(function (k) {
      if (k >= 1 && k <= LB.total) window.RESP.img(imgName(pid, k)).then(function (u) { var i = new Image(); i.src = u; }).catch(function () {});
    });
  }
  function lbOpen(pid, n) {
    if (!DB || !DB.counts[pid]) return;
    LB.pid = pid; LB.total = DB.counts[pid]; LB.n = clamp(n | 0, 1, LB.total);
    var el = LB.el;
    if (!LB.open) LB.lastFocus = document.activeElement;
    el.hidden = false; void el.offsetWidth; el.classList.add('on');
    document.body.classList.add('noscroll');
    lbShow();
    if (!LB.open) { LB.open = true; pushLayer('lb', lbCloseNow); }
    try { $('.lb-x', el).focus({ preventScroll: true }); } catch (e) {}
  }
  function lbGo(d) { var n = LB.n + d; if (n < 1 || n > LB.total) return; LB.n = n; lbShow(); }
  function lbClose() { if (topLayer('lb')) history.back(); else lbCloseNow(); }
  function lbCloseNow() {
    if (!LB.open) return;
    LB.open = false; LB.tok++;
    var el = LB.el; el.classList.remove('on');
    setTimeout(function () { if (!LB.open) { el.hidden = true; LB.img.removeAttribute('src'); LB.img.classList.remove('ok'); } }, 230);
    if (!searchOpen) document.body.classList.remove('noscroll');
    try { if (LB.lastFocus && LB.lastFocus.isConnected) LB.lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  function lbKey(e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); lbGo(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); lbGo(1); }
    else if (e.key === 'Escape') { e.preventDefault(); lbClose(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); lbZoomBy(1.6); }
    else if (e.key === '-') { e.preventDefault(); lbZoomBy(1 / 1.6); }
  }

  /* ================= 검색 ================= */
  var searchOpen = false, searchT = 0;
  function searchInit() {
    var inp = $('#search-in'), box = $('#search');
    inp.addEventListener('input', function () { clearTimeout(searchT); searchT = setTimeout(function () { renderSearch(inp.value); }, 110); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var f = $('.sr-i', box); if (f) searchGo(f.getAttribute('href')); }
      else if (e.key === 'ArrowDown') { var g = $('.sr-i', box); if (g) { e.preventDefault(); g.focus(); } }
    });
    box.addEventListener('click', function (e) {
      var a = e.target.closest('.sr-i');
      if (a) { e.preventDefault(); searchGo(a.getAttribute('href')); return; }
      if (e.target === box) searchClose();
    });
  }
  function searchOpenUI() {
    if (!DB || searchOpen) return;
    var s = $('#search'); s.hidden = false; void s.offsetWidth; s.classList.add('on'); searchOpen = true;
    document.body.classList.add('noscroll');
    pushLayer('search', searchCloseNow);
    var inp = $('#search-in'); inp.focus(); inp.select(); renderSearch(inp.value);
  }
  function searchClose() { if (topLayer('search')) history.back(); else searchCloseNow(); }
  function searchCloseNow() {
    if (!searchOpen) return;
    searchOpen = false;
    var s = $('#search'); s.classList.remove('on');
    setTimeout(function () { if (!searchOpen) s.hidden = true; }, 200);
    if (!LB.open) document.body.classList.remove('noscroll');
  }
  function searchGo(href) {
    for (var i = layers.length - 1; i >= 0; i--) if (layers[i].name === 'search') { layers.splice(i, 1); break; }
    searchCloseNow();
    if (location.hash === href) { history.back(); setTimeout(onHash, 60); return; }
    location.replace(href);
  }
  function hl(s, terms) {
    var low = s.toLowerCase(), marks = [];
    terms.forEach(function (t) { var i = 0; while (t && (i = low.indexOf(t, i)) >= 0) { marks.push([i, i + t.length]); i += t.length; } });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', pos = 0;
    marks.forEach(function (m) {
      if (m[1] <= pos) return;
      var a = Math.max(m[0], pos);
      out += esc(s.slice(pos, a)) + '<mark>' + esc(s.slice(a, m[1])) + '</mark>'; pos = m[1];
    });
    return out + esc(s.slice(pos));
  }
  function snippet(text, terms) {
    var i = text.toLowerCase().indexOf(terms[0]); if (i < 0) i = 0;
    var a = Math.max(0, i - 34), b = Math.min(text.length, i + terms[0].length + 80);
    return (a > 0 ? '…' : '') + hl(text.slice(a, b), terms) + (b < text.length ? '…' : '');
  }
  function renderSearch(raw) {
    var box = $('#search-res'), q = String(raw || '').normalize('NFC').toLowerCase().trim();
    if (!q) { box.innerHTML = '<p class="sr-none">단어를 입력하면 노트 본문과 문제에서 찾아요.</p>'; return; }
    var terms = q.split(/\s+/).filter(Boolean), note = [], qs = [], seen = {};
    DB.index.forEach(function (e) {
      if (!terms.every(function (t) { return e.low.indexOf(t) >= 0; })) return;
      var k = e.href + '|' + e.text.slice(0, 40); if (seen[k]) return; seen[k] = 1;
      (e.k === 'q' ? qs : note).push(e);
    });
    function item(e) {
      return '<a class="sr-i p-' + e.pid + '" href="' + esc(e.href) + '"><div class="sr-t"><span class="pchip">' + esc(partName(e.pid)) + '</span>' + esc(e.title) + '</div><div class="sr-x">' + snippet(e.text, terms) + '</div></a>';
    }
    var html = '';
    if (note.length) html += '<p class="sr-h">노트 ' + note.length + '</p>' + note.slice(0, 40).map(item).join('');
    if (qs.length) html += '<p class="sr-h">문제 ' + qs.length + '</p>' + qs.slice(0, 40).map(item).join('');
    box.innerHTML = html || '<p class="sr-none">“' + esc(raw) + '”에 맞는 결과가 없어요.</p>';
  }

  /* ================= 라우터 ================= */
  var view = null;
  var cur = { hash: null, cleanups: [], onAct: null, onSubmit: null, onKey: null };
  var navStack = [], scrollMem = {};
  function addCleanup(f) { cur.cleanups.push(f); }
  function cleanupView() {
    cur.cleanups.forEach(function (f) { try { f(); } catch (e) {} });
    cur.cleanups = []; cur.onAct = cur.onSubmit = cur.onKey = null;
    Q.key = null; Q.s = null;
    resetLazy();
  }
  function parseHash(h) {
    h = String(h || '').replace(/^#\/?/, '');
    var qi = h.indexOf('?'), path = qi >= 0 ? h.slice(0, qi) : h, query = {};
    if (qi >= 0) h.slice(qi + 1).split('&').forEach(function (kv) {
      if (!kv) return; var p = kv.split('=');
      try { query[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || '').replace(/\+/g, ' ')); } catch (e) {}
    });
    return { segs: path.split('/').filter(Boolean).map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } }), q: query };
  }
  function onHash() {
    if (!DB) return;
    dropLayers();
    var h = location.hash || '#/';
    if (cur.hash) scrollMem[cur.hash] = window.scrollY;
    var back = navStack.length >= 2 && navStack[navStack.length - 2] === h;
    if (back) navStack.pop(); else if (navStack[navStack.length - 1] !== h) navStack.push(h);
    if (navStack.length > 80) navStack.splice(0, navStack.length - 80);
    render(back ? scrollMem[h] : null);
  }
  function render(restoreY) {
    cleanupView();
    var h = location.hash || '#/'; cur.hash = h;
    var r = parseHash(h), seg = r.segs, q = r.q, anchored = false;
    document.body.classList.remove('has-qbar');
    try {
      switch (seg[0]) {
        case undefined: viewHome(); break;
        case 'signals': viewSignals(q); break;
        case 'cram': viewCram(); break;
        case 'part': anchored = viewPart(seg[1], q); break;
        case 'quiz': viewQuiz(seg[1] || 'all', q); break;
        case 'wrong': viewWrong(); break;
        default: viewHome();
      }
    } catch (err) {
      console.error(err);
      view.innerHTML = '<div class="wrap empty"><h2>화면을 그리지 못했어요</h2><p>' + esc(err && err.message) + '</p><div class="acts"><a class="btn" href="#/">홈으로</a></div></div>';
    }
    var pid = seg[0] === 'part' ? seg[1] : (seg[0] === 'quiz' && SHORT[seg[1]] ? seg[1] : null);
    $$('#top-parts a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-pid') === pid); });
    document.title = (pid ? partName(pid) + ' · ' : '') + '호흡기 기말 정리';
    if (!anchored) {
      if (restoreY != null) { var y = restoreY; requestAnimationFrame(function () { window.scrollTo(0, y); }); }
      else window.scrollTo(0, 0);
    }
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }

  /* ================= 홈 ================= */
  function dday(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return '';
    var today;
    try {
      var t = /^(\d{4})-(\d{2})-(\d{2})/.exec(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
      today = Date.UTC(+t[1], +t[2] - 1, +t[3]);
    } catch (e) { var d = new Date(); today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
    var diff = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - today) / 864e5);
    return diff > 0 ? 'D-' + diff : diff === 0 ? 'D-DAY' : '시험 끝';
  }
  function fmtMin(m) { var h = Math.floor(m / 60), r = m % 60; return h ? h + '시간' + (r ? ' ' + r + '분' : '') : r + '분'; }
  function planKey(p, i) { return i + ':' + (p.title || ''); }
  function safeRoute(r) { return typeof r === 'string' && /^#\//.test(r) ? r : '#/'; }
  function sigPart(s) { return /결핵/.test(s) ? 'p-tb' : /폐색전/.test(s) ? 'p-pe' : /폐렴/.test(s) ? 'p-pn' : /폐부종|edema/i.test(s) ? 'p-ed' : ''; }
  function resumeInfo() {
    var key = store.get(KEY.last, null), s = typeof key === 'string' ? getSess()[key] : null;
    if (!s || s.done || !validSess(s)) return null;
    var n = Object.keys(s.res).length;
    if (!n && !s.idx) return null;
    return { key: key, label: modeTitle(key), pos: n + '/' + s.ids.length };
  }
  function partCard(pid) {
    var p = DB.parts[pid], qs = DB.qByPart[pid] || [];
    if (!p && !qs.length) return '<div class="pcard p-' + pid + ' off"><span class="pcard-wk">준비 중</span><h3>' + esc(SHORT[pid]) + '</h3><p class="pcard-full">내용을 만드는 중이에요</p></div>';
    var rp = p ? readPct(pid) : { pct: 0 }, qa = quizAcc(pid);
    return '<a class="pcard p-' + pid + '" href="#/part/' + pid + '">' +
      '<span class="pcard-wk">' + (p ? esc(p.week) + '주 · ' + esc(p.date) : '') + '</span>' +
      '<h3>' + esc(partName(pid)) + '</h3>' +
      (p ? '<p class="pcard-full">' + esc(p.full_title) + '</p>' : '') +
      '<p class="pcard-prof">' + (p ? esc(p.prof) + ' 교수' : '') + (noRec(pid) ? '<span class="tag">녹화 없음</span>' : '') + '</p>' +
      '<div class="meter"><div class="meter-row"><span>노트 읽음</span><b>' + rp.pct + '%</b></div><div class="bar"><i data-v="' + rp.pct + '"></i></div></div>' +
      '<div class="meter"><div class="meter-row"><span>문제 정답률</span><small>' + qa.tried + '/' + qa.total + ' 풀이</small><b>' + (qa.tried ? qa.pct + '%' : '–') + '</b></div><div class="bar"><i data-v="' + qa.pct + '"></i></div></div>' +
      '</a>';
  }
  function planSummary(plan, pd) {
    var tot = 0, dm = 0, dn = 0;
    plan.forEach(function (p, i) { var m = +p.min || 0; tot += m; if (pd[planKey(p, i)]) { dm += m; dn++; } });
    return { tot: tot, dm: dm, dn: dn, pct: tot ? Math.round(dm / tot * 100) : 0 };
  }
  function viewHome() {
    var m = DB.meta, w = wrongIds().length, res = resumeInfo();
    var plan = Array.isArray(m.plan) ? m.plan : [], pd = obj(KEY.plan), ps = planSummary(plan, pd);
    var sigs = Array.isArray(m.known_signals) ? m.known_signals : [];
    view.innerHTML =
      '<section class="hero">' +
        '<canvas class="hero-cv" aria-hidden="true"></canvas>' +
        '<div class="wrap hero-in">' +
          (m.course ? '<p class="eyebrow">' + esc(m.course) + '</p>' : '') +
          '<h1 class="hero-title">' + esc(m.title || '기말 정리') + '</h1>' +
          (m.subtitle ? '<p class="hero-sub">' + esc(m.subtitle) + '</p>' : '') +
          '<div class="dday"><span class="dday-n">' + esc(dday(m.exam_date)) + '</span><span class="dday-t"><b>' + esc(m.exam_label || '') + '</b><br>' + esc(m.exam_format || '') + '</span></div>' +
          (m.exam_scope_note ? '<p class="hero-note">' + esc(m.exam_scope_note) + '</p>' : '') +
          '<div class="quick">' +
            '<a class="qbtn main" href="#/quiz/mock">모의고사 20<small>파트당 5문항</small></a>' +
            '<a class="qbtn" href="#/wrong">오답노트<small>' + w + '문항</small></a>' +
            (res ? '<a class="qbtn" href="#/quiz/' + esc(res.key) + '">이어서 풀기<small>' + esc(res.label) + ' ' + res.pos + '</small></a>'
                 : '<span class="qbtn dis" aria-disabled="true">이어서 풀기<small>진행 중 없음</small></span>') +
          '</div>' +
          '<p class="hero-links"><a href="#/quiz/all">전체 ' + DB.qs.length + '문항</a><a href="#/quiz/signal">시험 신호 문항만</a><a href="#/cram">10분 압축 모아보기</a></p>' +
        '</div>' +
      '</section>' +
      '<div class="wrap home">' +
        '<section aria-label="파트"><div class="parts">' + ORDER.map(partCard).join('') + '</div></section>' +
        '<div class="home-cols">' +
          (plan.length ?
          '<section class="card plan" aria-labelledby="plan-h">' +
            '<div class="plan-head"><h2 class="sec-title" id="plan-h">당일치기 플랜 <small>총 ' + fmtMin(ps.tot) + '</small></h2><span class="plan-sum" id="plan-sum">' + ps.dn + '/' + plan.length + ' · ' + fmtMin(ps.dm) + ' 완료</span></div>' +
            '<div class="bar"><i id="plan-bar" data-v="' + ps.pct + '"></i></div>' +
            '<ol class="plan-list">' + plan.map(function (p, i) {
              var done = !!pd[planKey(p, i)], r = safeRoute(p.route);
              return '<li class="plan-row' + (done ? ' done' : '') + '">' +
                '<button type="button" class="chk" data-act="plan" data-i="' + i + '" aria-pressed="' + done + '" aria-label="' + esc(p.title) + ' 끝냄 표시">' + ICON_CHECK + '</button>' +
                '<a class="plan-main" href="' + esc(r) + '"><span class="plan-min">' + esc(p.min) + '분</span><span class="plan-t">' + esc(p.title) + '</span>' + (p.detail ? '<span class="plan-d">' + esc(p.detail) + '</span>' : '') + '</a>' +
                '<a class="plan-go" href="' + esc(r) + '" tabindex="-1" aria-hidden="true">→</a></li>';
            }).join('') + '</ol>' +
          '</section>' : '') +
          '<section class="card sig-card" aria-labelledby="sig-h">' +
            '<h2 class="sec-title" id="sig-h">교수별 출제 신호</h2>' +
            '<ul class="sig-list">' + sigs.map(function (s) { return '<li class="' + sigPart(s) + '">' + esc(s) + '</li>'; }).join('') + '</ul>' +
            '<a class="btn small" href="#/signals">시험 신호 모아보기 →</a>' +
          '</section>' +
        '</div>' +
      '</div>';
    animateBars(view);
    if (window.FX) { var f = FX.field($('.hero-cv', view), { kind: 'hero' }); addCleanup(function () { f.destroy(); }); }
    cur.onAct = function (act, el) {
      if (act !== 'plan') return;
      var i = +el.getAttribute('data-i'), p = plan[i]; if (!p) return;
      var pd2 = obj(KEY.plan), k = planKey(p, i), on = !pd2[k];
      if (on) pd2[k] = 1; else delete pd2[k];
      store.set(KEY.plan, pd2);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      el.closest('.plan-row').classList.toggle('done', on);
      var s2 = planSummary(plan, pd2);
      $('#plan-sum').textContent = s2.dn + '/' + plan.length + ' · ' + fmtMin(s2.dm) + ' 완료';
      $('#plan-bar').style.setProperty('--v', s2.pct + '%');
      if (on && s2.dn === plan.length) toast('플랜을 모두 끝냈어요');
    };
  }

  /* ================= 시험 신호 ================= */
  function intelItem(pid, e) {
    var max = DB.counts[pid] || 0;
    var sl = (e.slides || []).filter(function (n) { return n >= 1 && n <= max; });
    var quote = e.quote ? '<blockquote class="quote">“' + rich(e.quote) + '”' + (e.time ? '<time>' + esc(e.time) + '</time>' : '') + '</blockquote>'
      : (e.time ? ' <span class="chip-n">' + esc(e.time) + '</span>' : '');
    return '<li><div class="it"><span class="kb k-' + esc(e.kind) + '">' + esc(KIND[e.kind] || e.kind) + '</span><div class="it-text">' + rich(e.text) + quote +
      (sl.length ? '<div class="sl">슬라이드 ' + sl.map(function (n) { return '<button type="button" class="sl-btn" data-lb="' + pid + ':' + n + '">' + n + '</button>'; }).join('') +
        '<a class="linkbtn" href="' + noteHref(pid, sl[0]) + '">노트에서 보기</a></div>' : '') +
      '</div></div></li>';
  }
  function viewSignals(q) {
    var k = KIND[q.k] ? q.k : '', all = [], counts = {};
    ORDER.forEach(function (pid) { var p = DB.parts[pid]; if (p) (p.exam_intel || []).forEach(function (e) { all.push(e); counts[e.kind] = (counts[e.kind] || 0) + 1; }); });
    var chips = '<a class="fchip' + (k ? '' : ' on') + '" href="#/signals">전체<b>' + all.length + '</b></a>' +
      KIND_ORDER.filter(function (x) { return counts[x]; }).map(function (x) { return '<a class="fchip' + (k === x ? ' on' : '') + '" href="#/signals?k=' + x + '">' + KIND[x] + '<b>' + counts[x] + '</b></a>'; }).join('');
    var groups = ORDER.map(function (pid) {
      var p = DB.parts[pid]; if (!p) return '';
      var items = (p.exam_intel || []).filter(function (e) { return !k || e.kind === k; });
      if (!items.length) return '';
      return '<section class="intel-group p-' + pid + '" data-pid="' + pid + '"><header><span class="pchip">' + esc(p.title) + '</span><span class="pcard-wk">' + esc(p.prof) + ' 교수</span><a href="#/part/' + pid + '?tab=intel">파트에서 보기 →</a></header><ul class="intel">' +
        items.map(function (e) { return intelItem(pid, e); }).join('') + '</ul></section>';
    }).join('');
    view.innerHTML = '<div class="wrap" style="padding-bottom:44px"><header class="pagehead"><nav class="crumbs"><a href="#/">홈</a><span>›</span><span>시험 신호</span></nav><h1>시험 신호 모아보기</h1><p>교수별 시험 언급 · 별표 · 강조 · 출제 안 함 · 주의를 한곳에.</p></header>' +
      '<div class="filters">' + chips + '</div>' + (groups || '<p class="empty">해당하는 신호가 없어요.</p>') +
      '<p style="margin-top:28px"><a class="btn" href="#/quiz/signal">시험 신호 문항만 풀기 →</a></p></div>';
    linkAll(view);
  }

  /* ================= 10분 압축 모아보기 ================= */
  function cramList(p) { return '<ol class="cram">' + (p.cram || []).map(function (c) { return '<li>' + rich(c) + '</li>'; }).join('') + '</ol>'; }
  function viewCram() {
    view.innerHTML = '<div class="wrap" style="padding-bottom:44px"><header class="pagehead"><nav class="crumbs"><a href="#/">홈</a><span>›</span><span>10분 압축</span></nav><h1>10분 압축 모아보기</h1><p>시험 직전에 숫자·기준·약 이름만 다시.</p></header>' +
      ORDER.map(function (pid) {
        var p = DB.parts[pid]; if (!p || !(p.cram || []).length) return '';
        return '<section class="card cram-card p-' + pid + '" data-pid="' + pid + '"><header><span class="pchip">' + esc(p.title) + '</span><span class="pcard-wk">' + esc(p.prof) + ' 교수</span><a href="#/part/' + pid + '?tab=cram">파트에서 보기 →</a></header>' + cramList(p) + '</section>';
      }).join('') + '</div>';
    linkAll(view);
  }

  /* ================= 파트 노트 ================= */
  function figHtml(pid, n, caption, bid) {
    return '<figure class="b b-slide"' + (bid ? ' data-b="' + bid + '"' : '') + ' data-slide="' + n + '">' +
      '<button type="button" class="ph" data-lb="' + pid + ':' + n + '" style="aspect-ratio:' + aspect(pid) + '" aria-label="슬라이드 ' + n + ' 크게 보기"><img data-img="' + imgName(pid, n) + '" alt="' + esc(partName(pid)) + ' 슬라이드 ' + n + '"></button>' +
      '<figcaption><span class="chip-n">슬라이드 ' + n + '</span>' + (caption ? '<span>' + rich(caption) + '</span>' : '') + '</figcaption></figure>';
  }
  function thumbHtml(pid, n) {
    return '<button type="button" class="thumb" data-lb="' + pid + ':' + n + '" aria-label="슬라이드 ' + n + ' 크게 보기"><canvas data-img="' + imgName(pid, n) + '" width="16" height="9" style="--ar:' + aspect(pid) + '"></canvas><span>슬라이드 ' + n + '</span></button>';
  }
  function blockHtml(pid, b, bid) {
    if (!b) return '';
    var d = ' data-b="' + bid + '"';
    switch (b.type) {
      case 'p': return '<p class="b b-p"' + d + '>' + rich(b.html) + '</p>';
      case 'list': return '<ul class="b b-list"' + d + '>' + (b.items || []).map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul>';
      case 'table':
        var head = b.head || [];
        return '<div class="b b-table"' + d + '>' + (b.caption ? '<p class="tcap">' + rich(b.caption) + '</p>' : '') + '<div class="tscroll"><table>' +
          (head.length ? '<thead><tr>' + head.map(function (h) { return '<th>' + rich(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
          '<tbody>' + (b.rows || []).map(function (r) { return '<tr>' + (r || []).map(function (c) { return '<td>' + rich(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>';
      case 'kv': return '<dl class="b b-kv"' + d + '>' + (b.items || []).map(function (x) { return '<div class="kv-row"><dt>' + rich(x && x[0]) + '</dt><dd>' + rich(x && x[1]) + '</dd></div>'; }).join('') + '</dl>';
      case 'callout':
        var c = CALL[b.kind] || CALL.note;
        return '<div class="b callout c-' + (CALL[b.kind] ? b.kind : 'note') + '"' + d + '><span class="c-ic" aria-hidden="true">' + c[0] + '</span><div class="c-body"><span class="c-lbl">' + c[1] + '</span>' + rich(b.html) + '</div></div>';
      case 'slide': return figHtml(pid, b.n, b.caption, bid);
      case 'flow':
        var steps = b.steps || [], maxLen = steps.reduce(function (a, s) { return Math.max(a, plain(s).length); }, 0);
        var horiz = steps.length >= 2 && steps.length <= 5 && maxLen <= 26;
        return '<ol class="b flow' + (horiz ? ' flow-h' : '') + '"' + d + '>' + steps.map(function (s, i) { return '<li style="--i:' + i + '"><span class="fl-n">' + (i + 1) + '</span><span class="fl-t">' + rich(s) + '</span></li>'; }).join('') + '</ol>';
    }
    return '';
  }
  function readBtn(id, on, long) {
    return '<button type="button" class="readchk" data-act="read" data-sec="' + esc(id) + '" aria-pressed="' + on + '"><i aria-hidden="true"></i>' + (long ? (on ? '읽음' : '읽음 표시') : '읽음') + '</button>';
  }
  function secHtml(p, s, si, rd) {
    var on = !!rd[s.id], sl = s.slides || [];
    var range = sl.length === 2 ? (sl[0] === sl[1] ? '슬라이드 ' + sl[0] : '슬라이드 ' + sl[0] + '–' + sl[1]) : '';
    return '<section class="sec" id="sec-' + esc(s.id) + '" data-sec="' + esc(s.id) + '">' +
      '<header class="sec-h"><span class="sec-n">' + (si + 1) + '</span><div class="sec-hm"><h2>' + esc(s.title) + '</h2>' +
      (range ? '<button type="button" class="chip-n sec-sl" data-lb="' + p.id + ':' + sl[0] + '">' + range + '</button>' : '') + '</div>' + readBtn(s.id, on) + '</header>' +
      (s.blocks || []).map(function (b, bi) { return blockHtml(p.id, b, si + '-' + bi); }).join('') +
      '<footer class="sec-f">' + readBtn(s.id, on, true) + '</footer></section>';
  }
  function noteHtml(p) {
    var rd = obj(KEY.read), secs = p.sections || [];
    if (!secs.length) return '<div class="empty"><h2>노트가 아직 없어요</h2></div>';
    var rp = readPct(p.id);
    return '<div class="note-layout">' +
      '<aside class="toc" aria-label="목차"><p class="toc-h">목차</p><ol>' + secs.map(function (s, i) {
        return '<li><button type="button" class="ti' + (rd[s.id] ? ' read' : '') + '" data-act="toc" data-sec="' + esc(s.id) + '"><span class="tn">' + (i + 1) + '</span><span>' + esc(s.title) + '</span><span class="tr" aria-hidden="true"></span></button></li>';
      }).join('') + '</ol><div class="toc-prog meter"><div class="meter-row"><span>읽음</span><b class="rp-t">' + rp.read + '/' + rp.total + '</b></div><div class="bar"><i class="rp-b" data-v="' + rp.pct + '"></i></div></div></aside>' +
      '<div class="note-main"><div class="toc-m"><label class="sr-only" for="toc-sel">목차</label><select id="toc-sel">' + secs.map(function (s, i) {
        return '<option value="' + esc(s.id) + '">' + (i + 1) + '. ' + esc(s.title) + (rd[s.id] ? ' ✓' : '') + '</option>';
      }).join('') + '</select></div>' +
      '<article class="note" data-pid="' + p.id + '">' + secs.map(function (s, si) { return secHtml(p, s, si, rd); }).join('') + '</article></div></div>';
  }
  function slidesHtml(p) {
    var n = DB.counts[p.id] || 0, out = [];
    for (var i = 1; i <= n; i++) {
      var mk = DB.marks[imgName(p.id, i)] || {};
      out.push('<button type="button" class="tile" data-lb="' + p.id + ':' + i + '" aria-label="슬라이드 ' + i + ' 크게 보기"><canvas data-img="' + imgName(p.id, i) + '" width="16" height="9" style="--ar:' + aspect(p.id) + '"></canvas><span class="tl">' + i +
        KIND_ORDER.filter(function (k) { return mk[k]; }).map(function (k) { return '<span class="kb k-' + k + '">' + KIND[k] + '</span>'; }).join('') + '</span></button>');
    }
    return '<p class="hint">슬라이드 ' + n + '장 — 누르면 크게 보고 좌우로 넘길 수 있어요.</p><div class="sgrid">' + out.join('') + '</div>';
  }
  function quizEntryHtml(p) {
    var qs = DB.qByPart[p.id] || [];
    if (!qs.length) return '<div class="empty"><h2>문제가 아직 없어요</h2></div>';
    var mc = qs.filter(function (q) { return q.type === 'mc'; }).length, acc = quizAcc(p.id), s = getSess()[p.id];
    var inprog = s && !s.done && validSess(s) && (Object.keys(s.res).length || s.idx);
    var wn = wrongIds().filter(function (id) { return DB.qById[id].part === p.id; }).length, sig = qs.filter(function (q) { return q.signal; }).length;
    return '<section class="card qentry"><h2 class="sec-title">' + esc(p.title) + ' 문제 ' + qs.length + ' <small>객관식 ' + mc + ' · 단답형 ' + (qs.length - mc) + '</small></h2>' +
      '<div class="stats"><div class="stat"><b>' + acc.tried + '</b><span>푼 문항</span></div><div class="stat"><b>' + (acc.tried ? acc.pct + '%' : '–') + '</b><span>정답률</span></div><div class="stat"><b>' + wn + '</b><span>오답노트</span></div></div>' +
      '<div class="acts">' +
        (inprog ? '<a class="btn primary" href="#/quiz/' + p.id + '">이어서 풀기 · ' + Object.keys(s.res).length + '/' + s.ids.length + '</a><a class="btn" href="#/quiz/' + p.id + '?new=1">처음부터 새로</a>'
                : '<a class="btn primary" href="#/quiz/' + p.id + '?new=1">순서대로 풀기</a>') +
        '<a class="btn" href="#/quiz/' + p.id + '?new=1&shuffle=1">섞어서 풀기</a>' +
        (sig ? '<a class="btn" href="#/quiz/signal?part=' + p.id + '&new=1">시험 신호 문항만 · ' + sig + '</a>' : '') +
        (wn ? '<a class="btn" href="#/quiz/wrong?part=' + p.id + '&new=1">이 파트 오답만 · ' + wn + '</a>' : '') +
      '</div></section>';
  }
  function updReadUI(pid) {
    var rp = readPct(pid);
    $$('.rp-t').forEach(function (e) { e.textContent = rp.read + '/' + rp.total; });
    $$('.rp-b').forEach(function (e) { e.style.setProperty('--v', rp.pct + '%'); });
    return rp;
  }
  function toggleRead(pid, id) {
    var rd = obj(KEY.read), on = !rd[id];
    if (on) rd[id] = 1; else delete rd[id];
    store.set(KEY.read, rd);
    $$('[data-act="read"][data-sec="' + cssq(id) + '"]').forEach(function (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (b.closest('.sec-f')) b.lastChild.textContent = on ? '읽음' : '읽음 표시';
    });
    $$('.toc .ti[data-sec="' + cssq(id) + '"]').forEach(function (a) { a.classList.toggle('read', on); });
    var opt = $('#toc-sel option[value="' + cssq(id) + '"]');
    if (opt) opt.textContent = opt.textContent.replace(/ ✓$/, '') + (on ? ' ✓' : '');
    var rp = updReadUI(pid);
    if (on && rp.read === rp.total && rp.total) toast(partName(pid) + ' 노트를 다 읽었어요');
  }
  function viewPart(pid, q) {
    if (ORDER.indexOf(pid) < 0) { location.replace('#/'); return true; }
    var p = DB.parts[pid];
    if (!p) {
      view.innerHTML = '<div class="wrap empty"><h2>' + esc(SHORT[pid]) + ' 노트는 준비 중이에요</h2>' + ((DB.qByPart[pid] || []).length ? '<div class="acts"><a class="btn primary" href="#/quiz/' + pid + '">문제 풀기</a></div>' : '') + '<div class="acts"><a class="btn" href="#/">홈으로</a></div></div>';
      return false;
    }
    var tab = TABS.some(function (t) { return t[0] === q.tab; }) ? q.tab : 'note';
    var rp = readPct(pid);
    var head = '<header class="phead"><div class="wrap">' +
      '<nav class="crumbs"><a href="#/">홈</a><span>›</span><span>' + esc(p.week) + '주 · ' + esc(p.date) + '</span></nav>' +
      '<h1>' + esc(p.title) + ' <small>' + esc(p.full_title) + '</small></h1>' +
      '<p class="phead-meta">' + esc(p.prof) + ' 교수 · ' + esc(p.source_note) + '</p>' +
      (noRec(pid) ? '<div class="banner"><span><b>수업 녹화 없음</b> — 강의자료(슬라이드)만으로 정리했어요. 녹취를 구하면 교수님 강조 내용을 보강합니다.</span></div>' : '') +
      '<div class="phead-prog meter"><div class="meter-row"><span>노트 읽음</span><b class="rp-t">' + rp.read + '/' + rp.total + '</b></div><div class="bar"><i class="rp-b" data-v="' + rp.pct + '"></i></div></div>' +
      '<nav class="part-switch" aria-label="다른 파트">' + ORDER.map(function (id) {
        return DB.parts[id] ? '<a class="p-' + id + (id === pid ? ' on' : '') + '" href="#/part/' + id + (tab !== 'note' ? '?tab=' + tab : '') + '">' + esc(DB.parts[id].title) + '</a>' : '';
      }).join('') + '</nav></div></header>';
    var tabs = '<nav class="tabs" aria-label="보기"><div class="wrap tabs-in">' + TABS.map(function (t) {
      return '<a class="tab' + (t[0] === tab ? ' on' : '') + '" href="#/part/' + pid + '?tab=' + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : '') + '><span class="l">' + t[1] + '</span><span class="s">' + t[2] + '</span></a>';
    }).join('') + '</div></nav>';
    var body = tab === 'note' ? noteHtml(p)
      : tab === 'cram' ? '<section class="card cram-card" style="margin-top:0" data-pid="' + pid + '"><header><h2 class="sec-title">10분 압축 <small>숫자·기준·약 이름 위주</small></h2></header>' + cramList(p) + '</section>'
      : tab === 'intel' ? ((p.exam_intel || []).length ? '<ul class="intel" data-pid="' + pid + '">' + p.exam_intel.map(function (e) { return intelItem(pid, e); }).join('') + '</ul>' : '<p class="empty">이 파트에는 정리된 시험 신호가 없어요.</p>')
      : tab === 'slides' ? slidesHtml(p)
      : quizEntryHtml(p);
    view.innerHTML = '<div class="p-' + pid + '">' + head + tabs + '<div class="wrap part-body">' + body + '</div></div>';
    lazyAll(view); linkAll(view); animateBars(view);
    cur.onAct = function (act, el) {
      if (act === 'read') toggleRead(pid, el.getAttribute('data-sec'));
      else if (act === 'toc') { var t = document.getElementById('sec-' + el.getAttribute('data-sec')); if (t) scrollToEl(t, true); }
    };
    if (tab !== 'note') return false;
    // 흐름도 등장, 목차 따라가기
    var flows = $$('.flow', view);
    if (fxOn() && 'IntersectionObserver' in window) {
      var fio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); fio.unobserve(e.target); } }); }, { threshold: 0.15 });
      flows.forEach(function (f) { fio.observe(f); }); addCleanup(function () { fio.disconnect(); });
    } else flows.forEach(function (f) { f.classList.add('in'); });
    var sel = $('#toc-sel');
    if (sel) sel.addEventListener('change', function () { var t = document.getElementById('sec-' + sel.value); if (t) scrollToEl(t, true); });
    var secs = $$('.sec', view);
    if ('IntersectionObserver' in window && secs.length) {
      var sio = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          var id = e.target.getAttribute('data-sec');
          $$('.toc .ti', view).forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-sec') === id); });
          if (sel && sel.value !== id) sel.value = id;
        });
      }, { rootMargin: '-30% 0px -60% 0px' });
      secs.forEach(function (s) { sio.observe(s); }); addCleanup(function () { sio.disconnect(); });
    }
    var target = null;
    if (q.b) target = $('[data-b="' + cssq(q.b) + '"]', view);
    if (!target && q.slide) { var sec = q.sec ? document.getElementById('sec-' + q.sec) : null; target = $('.b-slide[data-slide="' + (+q.slide) + '"]', sec || view) || sec; }
    if (!target && q.sec) target = document.getElementById('sec-' + q.sec);
    if (target) {
      var tgt = target;
      requestAnimationFrame(function () { scrollToEl(tgt, false); flash(tgt); var fl = tgt.closest('.flow') || (tgt.classList.contains('flow') ? tgt : null); if (fl) fl.classList.add('in'); });
      return true;
    }
    return false;
  }

  /* ================= 퀴즈 ================= */
  var Q = { key: null, s: null };
  function validSess(s) {
    return !!(s && Array.isArray(s.ids) && s.ids.length && s.ids.every(function (id) { return DB.qById[id]; }) && typeof s.idx === 'number' && s.res && typeof s.res === 'object');
  }
  function newSess(ids, shuf) { return { ids: ids, idx: 0, res: {}, streak: 0, best: 0, done: false, shuf: !!shuf, t: Date.now() }; }
  function modeKey(mode, q) { return (mode === 'wrong' || mode === 'signal') && q.part && SHORT[q.part] ? mode + ':' + q.part : mode; }
  function modeTitle(key) {
    var base = key.split(':')[0], part = key.split(':')[1];
    if (SHORT[key]) return partName(key) + ' 문제';
    if (key === 'all') return '전체 문제';
    if (key === 'mock') return '모의고사 20';
    if (key === 'retry') return '틀린 문제 다시';
    if (base === 'wrong') return '오답 다시 풀기' + (part && SHORT[part] ? ' · ' + partName(part) : '');
    if (base === 'signal') return '시험 신호 문항' + (part && SHORT[part] ? ' · ' + partName(part) : '');
    if (base === 'q') return '문제 다시 보기';
    return '문제';
  }
  function quizBack(key) {
    var base = key.split(':')[0];
    if (SHORT[key]) return '#/part/' + key + '?tab=quiz';
    if (base === 'wrong') return '#/wrong';
    if (base === 'signal') return '#/signals';
    return '#/';
  }
  function mockIds() {
    var out = [];
    ORDER.forEach(function (pid) {
      var qs = DB.qByPart[pid] || [];
      var mc = shuffle(qs.filter(function (x) { return x.type === 'mc'; })).slice(0, 3), sh = shuffle(qs.filter(function (x) { return x.type === 'short'; })).slice(0, 2);
      out = out.concat(shuffle(mc.concat(sh)).map(function (x) { return x.id; }));
    });
    return out;
  }
  function buildIds(key, shuf) {
    var base = key.split(':')[0], part = key.split(':')[1], ids;
    if (SHORT[key]) { ids = (DB.qByPart[key] || []).map(function (x) { return x.id; }); return shuf ? shuffle(ids) : ids; }
    if (key === 'all') { ids = DB.qs.map(function (x) { return x.id; }); return shuf ? shuffle(ids) : ids; }
    if (key === 'mock') return mockIds();
    if (base === 'wrong') return wrongIds().filter(function (id) { return !part || DB.qById[id].part === part; });
    if (base === 'signal') return DB.qs.filter(function (x) { return x.signal && (!part || x.part === part); }).map(function (x) { return x.id; });
    if (base === 'q') { var id = key.slice(2); return DB.qById[id] ? [id] : []; }
    return [];
  }
  function isWrongMode(key) { return key.indexOf('wrong') === 0 || key === 'retry'; }
  function saveQ() { if (Q.key && Q.s) saveSess(Q.key, Q.s); }

  function viewQuiz(mode, q) {
    var key = modeKey(mode, q), s = getSess()[key];
    if (q.new === '1' || !validSess(s)) {
      var ids = buildIds(key, q.shuffle === '1');
      if (!ids.length) { quizEmpty(key); return; }
      s = newSess(ids, q.shuffle === '1'); saveSess(key, s);
    }
    if (q.new || q.shuffle || q.part) {
      try { history.replaceState(history.state, '', '#/quiz/' + key); } catch (e) {}
      cur.hash = location.hash; navStack[navStack.length - 1] = location.hash;
    }
    if (key.indexOf('q:') !== 0) store.set(KEY.last, key);
    Q.key = key; Q.s = s;
    cur.onAct = quizAct; cur.onSubmit = quizSubmit; cur.onKey = quizKey;
    if (s.done) renderResult(); else renderQ(false);
  }
  function quizEmpty(key) {
    var base = key.split(':')[0];
    var msg = base === 'wrong' || key === 'retry' ? ['오답이 없어요', '문제를 풀다 틀리면 오답노트에 자동으로 모입니다.']
      : base === 'signal' ? ['시험 신호가 붙은 문항이 없어요', '']
      : ['풀 문제가 없어요', '문제 파일이 아직 준비되지 않았을 수 있어요.'];
    view.innerHTML = '<div class="wrap empty"><h2>' + msg[0] + '</h2><p>' + msg[1] + '</p><div class="acts"><a class="btn primary" href="#/quiz/mock">모의고사 20</a><a class="btn" href="#/">홈으로</a></div></div>';
  }
  function choicesHtml(q, r) {
    return '<ol class="choices">' + q.choices.map(function (c, i) {
      var cls = r ? (i === q.answer ? 'right' : i === r.g ? 'wrong' : 'dim') : '';
      var why = r && q.why_wrong && q.why_wrong[i] ? '<span class="why">' + rich(q.why_wrong[i]) + '</span>' : '';
      return '<li><button type="button" class="choice ' + cls + '" data-act="pick" data-i="' + i + '"' + (r ? ' disabled' : '') + '><span class="cn">' + (CIRC[i] || i + 1) + '</span><span class="ct">' + rich(stripCirc(c)) + '</span>' +
        (r && i === q.answer ? '<span class="ck">정답</span>' : '') + (r && i === r.g && i !== q.answer ? '<span class="ck x">내 답</span>' : '') + '</button>' + why + '</li>';
    }).join('') + '</ol>';
  }
  function shortHtml(q, r) {
    return '<form class="short" autocomplete="off"><label class="sr-only" for="short-in">답</label><input id="short-in" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="답을 입력하고 Enter" value="' +
      (r ? esc(r.g || '') : '') + '"' + (r ? ' readonly' : '') + '><button type="submit" class="btn primary"' + (r ? ' disabled' : '') + '>확인</button></form>';
  }
  function ansHtml(q) { return q.type === 'mc' ? (CIRC[q.answer] || '') + ' ' + rich(stripCirc(q.choices[q.answer])) : rich(q.answer); }
  function resHtml(q, r) {
    var mine = '';
    if (!r.ok) {
      if (q.type === 'short') mine = r.g ? '<span class="mine">내 답: ' + esc(r.g) + '</span>' : '<span class="mine">모르겠음</span>';
      else if (!(r.g >= 0)) mine = '<span class="mine">모르겠음</span>';
    }
    var inW = !!getWrong()[q.id], sl = (q.slides || []).filter(function (n) { return n >= 1 && n <= (DB.counts[q.part] || 0); });
    var self = q.type === 'short' ? (!r.ok && r.g ? '<div class="selfrow"><button type="button" class="btn small" data-act="selfok">내 답도 맞음(자기채점)</button><span>표기만 다르면 눌러서 정답 처리</span></div>' : (r.self ? '<div class="selfrow"><span>자기채점으로 정답 처리함</span></div>' : '')) : '';
    var acc = q.type === 'short' && (q.accept || []).length ? '<p class="acc">인정 답안: ' + q.accept.map(esc).join(' · ') + '</p>' : '';
    return '<div class="verdict ' + (r.ok ? 'ok' : 'bad') + '"><b>' + (r.ok ? '정답' : '오답') + '</b><span>' + (r.ok ? '' : '정답은 ') + ansHtml(q) + '</span>' + mine + '</div>' +
      self + acc + (!r.ok && inW ? '<p class="acc">오답노트에 담았어요.</p>' : '') +
      '<section class="expl" data-pid="' + q.part + '"><h3>해설</h3><p>' + rich(q.explanation) + '</p></section>' +
      (q.concept ? '<section class="concept" data-pid="' + q.part + '"><h3>개념 다시 짚기</h3><p>' + rich(q.concept) + '</p></section>' : '') +
      (sl.length ? '<section class="evid"><h3>근거 슬라이드</h3><div class="thumbs">' + sl.map(function (n) { return thumbHtml(q.part, n); }).join('') + '</div></section>' : '') +
      '<div class="res-acts">' + (sl.length ? '<a class="btn small" href="' + noteHref(q.part, sl[0]) + '">노트에서 보기 →</a>' : '') +
      (inW ? '<button type="button" class="btn small ghost" data-act="unwrong" data-id="' + esc(q.id) + '">오답에서 빼기</button>' : '') + '</div>';
  }
  function renderQ(just, burstAt) {
    resetLazy();
    var s = Q.s, key = Q.key, total = s.ids.length;
    s.idx = clamp(s.idx, 0, total - 1);
    var id = s.ids[s.idx], q = DB.qById[id], r = s.res[id], last = s.idx === total - 1, single = key.indexOf('q:') === 0;
    var answered = Object.keys(s.res).length;
    var prog = single ? '' : total <= 40
      ? '<div class="segs">' + s.ids.map(function (x, i) { var rr = s.res[x]; return '<button type="button" class="' + (i === s.idx ? 'cur ' : '') + (rr ? (rr.ok ? 'ok' : 'bad') : '') + '" data-act="qjump" data-i="' + i + '" aria-label="' + (i + 1) + '번' + (rr ? (rr.ok ? ' 정답' : ' 오답') : '') + '"></button>'; }).join('') + '</div>'
      : '<div class="pbar"><i style="width:' + Math.round(answered / total * 100) + '%"></i></div>';
    var bar = single
      ? '<button type="button" class="btn" data-act="qexit">← 돌아가기</button>' + (r ? '' : '<button type="button" class="btn ghost" data-act="qdunno">모르겠음</button>')
      : r ? '<button type="button" class="btn ghost" data-act="qprev"' + (s.idx ? '' : ' disabled') + '>← 이전</button><button type="button" class="btn primary" data-act="qnext">' + (last ? '결과 보기' : '다음 문제 →') + '</button>'
        : '<button type="button" class="btn ghost" data-act="qprev"' + (s.idx ? '' : ' disabled') + '>← 이전</button><button type="button" class="btn ghost" data-act="qdunno">모르겠음</button><button type="button" class="btn" data-act="qskip">' + (last ? '끝내기' : '건너뛰기 →') + '</button>';
    view.innerHTML = '<div class="quiz p-' + q.part + '">' +
      '<div class="wrap qz-top">' + (single ? '<button type="button" class="qz-back btn ghost" data-act="qexit" aria-label="돌아가기">←</button>' : '<a class="qz-back" href="' + quizBack(key) + '" aria-label="나가기">←</a>') +
        '<div class="qz-title">' + esc(modeTitle(key)) + '</div>' +
        (single ? '' : '<div class="qz-streak' + (s.streak >= 3 ? ' hot' : '') + (just && r && r.ok ? ' bump' : '') + '" title="연속 정답">연속 <b>' + s.streak + '</b></div>') + '</div>' +
      '<div class="wrap">' + prog + '</div>' +
      '<div class="wrap qz-wrap"><article class="qcard' + (r ? (r.ok ? ' is-ok' : ' is-bad') : '') + (just ? ' fresh' : '') + '">' +
        '<div class="q-meta"><span class="pchip">' + esc(partName(q.part)) + '</span><span>' + (q.type === 'mc' ? '객관식' : '단답형') + '</span><span class="lv lv-' + esc(q.level) + '">' + (LEVEL[q.level] || '') + '</span>' +
          // 출제 신호(교수 발언)는 답을 드러낼 수 있어 채점 뒤에만 펼쳐 보임
          (q.signal ? (r ? '<span class="q-sig">' + esc(q.signal) + '</span>' : '<span class="q-sig q-sig-min">출제 신호</span>') : '') + (single ? '' : '<span class="q-no">' + (s.idx + 1) + ' / ' + total + '</span>') + '</div>' +
        '<h2 class="q-stem">' + rich(q.stem) + '</h2>' +
        (q.image ? figHtml(q.part, q.image, '', '') : '') +
        (q.type === 'mc' ? choicesHtml(q, r) : shortHtml(q, r)) +
        '<div class="q-res" aria-live="polite">' + (r ? resHtml(q, r) : '') + '</div>' +
      '</article>' +
      (single ? '' : '<p class="qz-foot"><button type="button" class="linkbtn" data-act="qreset">' + (key === 'mock' ? '새 모의고사 뽑기' : '처음부터 다시') + '</button></p>') + '</div>' +
      '<div class="qz-bar"><div class="wrap qz-bar-in">' + bar + '</div></div>' +
    '</div>';
    document.body.classList.add('has-qbar');
    lazyAll(view); linkAll(view);
    if (r) {
      var nb = $('[data-act="qnext"]', view);
      if (nb && !isTouch) try { nb.focus({ preventScroll: true }); } catch (e) {}
      if (just) {
        if (r.ok && burstAt && window.FX) {
          var pc = getComputedStyle($('.quiz', view)).getPropertyValue('--pc2').trim() || '#5b8ff0';
          FX.burst(burstAt.x, burstAt.y, ['#34c38f', '#a6f0cc', pc, '#ffffff']);
        }
        // 터뜨림이 보이도록 잠깐 뒤에 해설 쪽으로 내림
        var sid = id;
        setTimeout(function () {
          if (!Q.s || Q.s.ids[Q.s.idx] !== sid) return;
          var v = $('.verdict', view); if (!v) return;
          var top = v.getBoundingClientRect().top;
          if (top > window.innerHeight * 0.62) window.scrollBy({ top: top - window.innerHeight * 0.42, behavior: fxOn() ? 'smooth' : 'auto' });
        }, fxOn() && r.ok ? 420 : 60);
        if (r.ok && [3, 5, 10, 15, 20, 30].indexOf(s.streak) >= 0) toast('연속 ' + s.streak + '문제 정답');
      }
    } else if (q.type === 'short' && !isTouch) {
      var inp = $('#short-in', view); if (inp) try { inp.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  function applyWrong(wm, id, ok, given, wrongMode) {
    if (!ok) { var o = wm[id]; wm[id] = { n: (o && o.n ? o.n : 0) + 1, ok: 0, t: Date.now(), g: given }; return false; }
    if (wrongMode && wm[id]) { wm[id].ok = (wm[id].ok || 0) + 1; if (wm[id].ok >= 2) { delete wm[id]; return true; } }
    return false;
  }
  function grade(q, given, at, dunno) {
    var s = Q.s, id = q.id;
    var ok = !dunno && (q.type === 'mc' ? given === q.answer : shortOk(q, given));
    var wm = getWrong(), prevW = wm[id] ? JSON.parse(JSON.stringify(wm[id])) : null;
    var st = obj(KEY.stats), prevS = st[id] ? JSON.parse(JSON.stringify(st[id])) : null;
    var e = st[id] ? { a: st[id].a || 0, c: st[id].c || 0, l: 0 } : { a: 0, c: 0, l: 0 };
    e.a++; if (ok) e.c++; e.l = ok ? 1 : 0; st[id] = e; store.set(KEY.stats, st);
    var removed = applyWrong(wm, id, ok, given, isWrongMode(Q.key));
    setWrong(wm);
    s.res[id] = { ok: ok, g: given, pw: prevW, ps: prevS, pk: s.streak };
    s.streak = ok ? s.streak + 1 : 0; s.best = Math.max(s.best || 0, s.streak); s.lastId = id;
    saveQ();
    renderQ(true, ok ? at : null);
    if (removed) toast('2번 연속 맞혀서 오답노트에서 뺐어요');
  }
  function selfOk(q) {
    var s = Q.s, r = s.res[q.id]; if (!r || r.ok) return;
    var wm = getWrong();
    if (r.pw) wm[q.id] = r.pw; else delete wm[q.id];
    var removed = applyWrong(wm, q.id, true, r.g, isWrongMode(Q.key)); setWrong(wm);
    var st = obj(KEY.stats), e = r.ps ? { a: r.ps.a || 0, c: r.ps.c || 0 } : { a: 0, c: 0 };
    st[q.id] = { a: e.a + 1, c: e.c + 1, l: 1 }; store.set(KEY.stats, st);
    r.ok = true; r.self = true;
    if (s.lastId === q.id) { s.streak = (r.pk || 0) + 1; s.best = Math.max(s.best || 0, s.streak); }
    saveQ();
    var inp = $('#short-in', view), rc = inp ? inp.getBoundingClientRect() : null;
    renderQ(true, rc ? { x: rc.left + Math.min(rc.width / 2, 80), y: rc.top + rc.height / 2 } : null);
    toast(removed ? '2번 연속 맞혀서 오답노트에서 뺐어요' : '정답으로 바꿨어요');
  }
  function move(d) {
    var s = Q.s, n = s.idx + d;
    if (n < 0) return;
    if (n >= s.ids.length) { s.done = true; saveQ(); renderResult(); window.scrollTo(0, 0); return; }
    s.idx = n; saveQ(); renderQ(false); window.scrollTo(0, 0);
  }
  function restartQuiz() {
    var s = Q.s, key = Q.key, ids = key === 'retry' ? s.ids.slice() : buildIds(key, s.shuf);
    if (!ids.length) ids = s.ids.slice();
    Q.s = newSess(ids, s.shuf); saveQ(); renderQ(false); window.scrollTo(0, 0);
  }
  function quizAct(act, el) {
    var s = Q.s; if (!s) return;
    var id = s.ids[s.idx], q = DB.qById[id];
    switch (act) {
      case 'pick':
        if (s.done || s.res[id]) return;
        var rc = el.getBoundingClientRect();
        grade(q, +el.getAttribute('data-i'), { x: rc.left + Math.min(rc.width / 2, 70), y: rc.top + rc.height / 2 });
        break;
      case 'qdunno': if (!s.res[id]) grade(q, q.type === 'mc' ? -1 : '', null, true); break;
      case 'qskip': case 'qnext': move(1); break;
      case 'qprev': move(-1); break;
      case 'qjump': s.idx = clamp(+el.getAttribute('data-i') || 0, 0, s.ids.length - 1); saveQ(); renderQ(false); window.scrollTo(0, 0); break;
      case 'selfok': selfOk(q); break;
      case 'unwrong':
        var wm = getWrong(); delete wm[el.getAttribute('data-id')]; setWrong(wm);
        toast('오답노트에서 뺐어요'); if (!s.done) renderQ(false);
        break;
      case 'qexit': if (navStack.length > 1) history.back(); else go('#/'); break;
      case 'qreset':
        if (Object.keys(s.res).length && !s.done) {
          confirmBox(Q.key === 'mock' ? '새 모의고사를 뽑을까요?' : '처음부터 다시 풀까요?', '이번 풀이 기록만 지워져요. 오답노트와 정답률은 그대로예요.', '다시 시작').then(function (y) { if (y && Q.s === s) restartQuiz(); });
        } else restartQuiz();
        break;
      case 'retry':
        var bad = s.ids.filter(function (x) { return s.res[x] && !s.res[x].ok; });
        if (!bad.length) return;
        saveSess('retry', newSess(bad)); go('#/quiz/retry');
        break;
      case 'restart': restartQuiz(); break;
    }
  }
  function quizSubmit(form) {
    var s = Q.s; if (!s || !form.classList.contains('short')) return;
    var id = s.ids[s.idx], q = DB.qById[id];
    if (s.res[id] || s.done) return;
    var inp = $('#short-in', view), val = inp ? inp.value.trim() : '';
    if (!val) { shake(form); toast('답을 쓰거나 ‘모르겠음’을 누르세요'); if (inp) inp.focus(); return; }
    var rc = inp.getBoundingClientRect();
    grade(q, val, { x: rc.left + Math.min(rc.width / 2, 80), y: rc.top + rc.height / 2 });
  }
  function quizKey(e, typing) {
    var s = Q.s; if (!s || s.done || typing || e.ctrlKey || e.metaKey || e.altKey) return;
    var id = s.ids[s.idx], q = DB.qById[id], r = s.res[id];
    if (!r && q.type === 'mc' && /^[1-6]$/.test(e.key)) {
      var b = $('.choice[data-i="' + (+e.key - 1) + '"]', view);
      if (b) { e.preventDefault(); b.click(); }
    } else if (e.key === 'ArrowRight' && Q.key.indexOf('q:') !== 0) { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft' && Q.key.indexOf('q:') !== 0) { e.preventDefault(); move(-1); }
  }
  function renderResult() {
    resetLazy();
    document.body.classList.remove('has-qbar');
    var s = Q.s, key = Q.key, ids = s.ids;
    var ok = ids.filter(function (x) { return s.res[x] && s.res[x].ok; }), bad = ids.filter(function (x) { return s.res[x] && !s.res[x].ok; });
    var skip = ids.length - ok.length - bad.length, pct = ids.length ? Math.round(ok.length / ids.length * 100) : 0, C = 2 * Math.PI * 50;
    var per = ORDER.map(function (pid) {
      var mine = ids.filter(function (x) { return DB.qById[x].part === pid; }); if (!mine.length) return '';
      var o = mine.filter(function (x) { return s.res[x] && s.res[x].ok; }).length;
      return '<div class="meter p-' + pid + '"><div class="meter-row"><span>' + esc(partName(pid)) + '</span><b>' + o + ' / ' + mine.length + '</b></div><div class="bar"><i data-v="' + Math.round(o / mine.length * 100) + '"></i></div></div>';
    }).join('');
    view.innerHTML = '<div class="wrap result">' +
      '<div class="qz-top" style="padding-left:0;padding-right:0"><a class="qz-back" href="' + quizBack(key) + '" aria-label="나가기">←</a><div class="qz-title">' + esc(modeTitle(key)) + ' · 결과</div></div>' +
      '<section class="card score"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rbg" cx="60" cy="60" r="50"/><circle class="rfg" cx="60" cy="60" r="50" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"/></svg><span class="rv">' + (fxOn() ? 0 : pct) + '%</span></div>' +
        '<div class="score-t"><b>' + ok.length + ' / ' + ids.length + ' 정답</b><span>오답 ' + bad.length + (skip ? ' · 건너뜀 ' + skip : '') + ' · 최고 연속 ' + (s.best || 0) + '</span></div></section>' +
      (per ? '<section class="card pbreak"><h2 class="sec-title">파트별</h2>' + per + '</section>' : '') +
      (bad.length ? '<section style="margin-top:20px"><h2 class="sec-title">틀린 문항 <small>' + bad.length + '</small></h2><ul class="wlist">' + bad.map(function (x) {
        var qq = DB.qById[x];
        return '<li class="p-' + qq.part + '"><a href="#/quiz/q:' + esc(x) + '"><span class="pchip">' + esc(partName(qq.part)) + '</span><span class="wt">' + esc(cut(plain(qq.stem), 90)) + '</span></a></li>';
      }).join('') + '</ul></section>' : '') +
      '<div class="result-acts">' + (bad.length ? '<button type="button" class="btn primary" data-act="retry">틀린 것만 다시 · ' + bad.length + '</button>' : '') +
        '<button type="button" class="btn' + (bad.length ? '' : ' primary') + '" data-act="restart">' + (key === 'mock' ? '새 모의고사' : '처음부터 다시') + '</button>' +
        '<a class="btn" href="#/wrong">오답노트</a></div>' +
    '</div>';
    animateBars(view);
    var fg = $('.rfg', view), rv = $('.rv', view);
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (fg) fg.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(2); }); });
    if (fxOn() && rv) {
      var t0 = performance.now();
      (function step(t) {
        if (!rv.isConnected) return;
        var k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 3);
        rv.textContent = Math.round(pct * e) + '%';
        if (k < 1) requestAnimationFrame(step);
        else if (pct >= 80 && window.FX) { var rr = $('.ring', view).getBoundingClientRect(); FX.burst(rr.left + rr.width / 2, rr.top + rr.height / 2, ['#34c38f', '#a6f0cc', '#ffd37a', '#ffffff']); }
      })(t0);
    }
  }

  /* ================= 오답노트 ================= */
  function wItem(q, w) {
    var g = w ? w.g : null, mine;
    if (q.type === 'mc') mine = typeof g === 'number' && g >= 0 && q.choices[g] != null ? (CIRC[g] || '') + ' ' + rich(stripCirc(q.choices[g])) : '모르겠음';
    else mine = g ? esc(g) : '모르겠음';
    var sl = (q.slides || []).filter(function (n) { return n >= 1 && n <= (DB.counts[q.part] || 0); });
    return '<details class="witem" data-id="' + esc(q.id) + '"><summary><span class="wn">' + (w && w.n > 1 ? w.n + '번 틀림' : '틀림') + '</span><span class="ws">' + rich(q.stem) + '</span></summary>' +
      '<div class="wbody" data-pid="' + q.part + '">' +
        (q.type === 'mc' ? '<div style="margin-top:12px">' + choicesHtml(q, { ok: false, g: typeof g === 'number' ? g : -1 }) + '</div>' : '') +
        '<div class="verdict bad"><span>정답 <b>' + ansHtml(q) + '</b></span><span class="mine">내 답: ' + mine + '</span></div>' +
        '<section class="expl"><h3>해설</h3><p>' + rich(q.explanation) + '</p></section>' +
        (q.concept ? '<section class="concept"><h3>개념 다시 짚기</h3><p>' + rich(q.concept) + '</p></section>' : '') +
        (sl.length ? '<section class="evid"><h3>근거 슬라이드</h3><div class="thumbs">' + sl.map(function (n) { return thumbHtml(q.part, n); }).join('') + '</div></section>' : '') +
        '<div class="res-acts"><a class="btn small" href="#/quiz/q:' + esc(q.id) + '">이 문제 다시 풀기</a>' + (sl.length ? '<a class="btn small ghost" href="' + noteHref(q.part, sl[0]) + '">노트에서 보기</a>' : '') +
        '<button type="button" class="btn small ghost" data-act="unwrong" data-id="' + esc(q.id) + '">오답에서 빼기</button></div>' +
      '</div></details>';
  }
  function viewWrong() {
    var wm = getWrong(), ids = wrongIds();
    var head = '<header class="pagehead"><nav class="crumbs"><a href="#/">홈</a><span>›</span><span>오답노트</span></nav><h1>오답노트' + (ids.length ? ' <small style="font-size:.6em;color:var(--mute)">' + ids.length + '</small>' : '') + '</h1>' +
      '<p>틀린 문제가 자동으로 모여요. ‘오답 다시 풀기’에서 2번 연속 맞히면 빠집니다.</p>';
    if (!ids.length) {
      view.innerHTML = '<div class="wrap">' + head + '</header><div class="empty"><h2>오답이 없어요</h2><p>문제를 풀다 틀리면 여기에 자동으로 모입니다.</p><div class="acts"><a class="btn primary" href="#/quiz/mock">모의고사 20</a><a class="btn" href="#/">홈으로</a></div></div></div>';
      return;
    }
    view.innerHTML = '<div class="wrap" style="padding-bottom:44px">' + head +
      '<div class="wtop"><a class="btn primary" href="#/quiz/wrong?new=1">오답만 다시 풀기 · ' + ids.length + '</a><button type="button" class="btn danger" data-act="wclear">비우기</button></div></header>' +
      ORDER.map(function (pid) {
        var mine = ids.filter(function (x) { return DB.qById[x].part === pid; }); if (!mine.length) return '';
        return '<section class="wgroup p-' + pid + '"><header><span class="pchip">' + esc(partName(pid)) + '</span><span class="cnt">' + mine.length + '문항</span><a class="btn small" href="#/quiz/wrong?part=' + pid + '&new=1">이 파트만 다시</a></header>' +
          mine.map(function (x) { return wItem(DB.qById[x], wm[x]); }).join('') + '</section>';
      }).join('') + '</div>';
    // 펼칠 때 그림 불러오기
    $$('.witem', view).forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) { lazyAll(d); linkAll(d); } }); });
    cur.onAct = function (act, el) {
      if (act === 'unwrong') {
        var w2 = getWrong(); delete w2[el.getAttribute('data-id')]; setWrong(w2);
        toast('오답노트에서 뺐어요'); render(window.scrollY);
      } else if (act === 'wclear') {
        confirmBox('오답노트를 비울까요?', ids.length + '문항이 모두 지워져요. 정답률 기록은 그대로예요.', '비우기').then(function (y) {
          if (!y) return; setWrong({}); render(); toast('오답노트를 비웠어요');
        });
      }
    };
  }

  /* ================= 효과 토글 · 배지 ================= */
  function setFx(on, save) {
    document.documentElement.classList.toggle('fx-off', !on);
    var b = $('.fx-btn');
    if (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); $('.fx-lbl', b).textContent = on ? '효과 켬' : '효과 끔'; b.title = on ? '움직임 효과 끄기' : '움직임 효과 켜기'; }
    if (window.FX) FX.setEnabled(on);
    if (!on) $$('.flow').forEach(function (f) { f.classList.add('in'); });
    if (save) { store.set(KEY.fx, on ? 1 : 0); toast(on ? '움직임 효과를 켰어요' : '움직임 효과를 껐어요'); }
  }
  function updBadge() {
    var b = $('#wrong-count'); if (!b) return;
    var n = wrongIds().length; b.textContent = n; b.hidden = !n;
  }

  /* ================= 게이트 ================= */
  var gateField = null;
  function gateMsg(t, info) { var m = $('#gate-msg'); m.textContent = t || ''; m.classList.toggle('info', !!info); }
  function gateBusy(on) { $('#gate').classList.toggle('busy', on); $('#gate-pw').readOnly = on; }
  function onGateSubmit(e) {
    e.preventDefault();
    if ($('#gate').classList.contains('busy')) return;
    var inp = $('#gate-pw'), pw = inp.value;
    if (!pw) { gateMsg('비밀번호를 입력하세요'); shake($('.gate-card')); inp.focus(); return; }
    gateMsg('여는 중…', true); gateBusy(true);
    if (gateField) gateField.setFocus(0.58);
    window.RESP.unlock(pw, $('#gate-remember').checked).then(enter).catch(function (err) {
      gateBusy(false);
      if (gateField) gateField.setFocus(1);
      var bad = err && err.message === 'bad-password';
      gateMsg(bad ? '비밀번호가 맞지 않아요' : '열지 못했어요. 연결을 확인하고 다시 시도하세요.');
      if (!bad) console.warn(err);
      shake($('.gate-card'));
      try { inp.focus(); inp.select(); } catch (x) {}
    });
  }
  function enter() {
    return window.RESP.data().then(function (b) {
      prepare(b);
      $('#foot-disc').textContent = DB.meta.disclaimer || '';
      $('#foot-built').textContent = DB.meta.built ? '빌드 ' + DB.meta.built : '';
      $('#top-parts').innerHTML = ORDER.map(function (pid) { return DB.parts[pid] ? '<a class="p-' + pid + '" data-pid="' + pid + '" href="#/part/' + pid + '">' + esc(DB.parts[pid].title) + '</a>' : ''; }).join('');
      updBadge();
      var gate = $('#gate');
      $('#app').hidden = false;
      document.body.classList.remove('is-locked');
      navStack = [location.hash || '#/']; scrollMem = {};
      render();
      gate.classList.add('out');
      gateMsg('');
      if (gateField) gateField.explode();
      setTimeout(function () { gate.hidden = true; gateBusy(false); }, 850);
      try { view.focus({ preventScroll: true }); } catch (e) {}
    });
  }
  function doLock() {
    try { window.RESP.lock(); } catch (e) {}
    dropLayers(); cleanupView();
    DB = null; view.innerHTML = '';
    $('#app').hidden = true;
    document.body.classList.add('is-locked'); document.body.classList.remove('has-qbar', 'noscroll');
    var gate = $('#gate'); gate.hidden = false; void gate.offsetWidth; gate.classList.remove('out', 'busy');
    $('#gate-pw').value = ''; $('#gate-pw').readOnly = false; gateMsg('잠갔어요', true);
    if (gateField) gateField.reset();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    cur.hash = null;
  }

  /* ================= 이벤트 연결 · 시작 ================= */
  document.addEventListener('click', function (e) {
    var lb = e.target.closest('[data-lb]');
    if (lb && !lb.closest('#lightbox')) { e.preventDefault(); var p = lb.getAttribute('data-lb').split(':'); lbOpen(p[0], parseInt(p[1], 10)); return; }
    var a = e.target.closest('[data-act]'); if (!a) return;
    var act = a.getAttribute('data-act');
    if (act === 'search') searchOpenUI();
    else if (act === 'search-close') searchClose();
    else if (act === 'fx') setFx(!fxOn(), true);
    else if (act === 'lock') doLock();
    else if (cur.onAct) cur.onAct(act, a, e);
  });
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'gate-form') return;
    e.preventDefault();
    if (cur.onSubmit) cur.onSubmit(e.target);
  });
  document.addEventListener('keydown', function (e) {
    if (LB.open) { lbKey(e); return; }
    if (!$('#modal').hidden) return;
    if (searchOpen) { if (e.key === 'Escape') { e.preventDefault(); searchClose(); } return; }
    if (!DB) return;
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || !!(e.target && e.target.isContentEditable);
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); searchOpenUI(); return; }
    if (cur.onKey) cur.onKey(e, typing);
  });
  window.addEventListener('hashchange', onHash);

  function boot() {
    view = $('#view');
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    makeIO();
    var saved = store.get(KEY.fx, null);
    setFx(saved === null ? !(window.FX && FX.reducedByOS()) : !!saved, false);
    lbInit(); searchInit();
    if (window.FX) gateField = FX.field($('#gate-canvas'), { kind: 'gate' });
    $('#gate-form').addEventListener('submit', onGateSubmit);
    if (!window.RESP) { gateMsg('불러오기 파일(loader.js)이 없어요. 새로고침해 보세요.'); return; }
    if (window.RESP.hasSavedKey()) {
      gateBusy(true); gateMsg('여는 중…', true);
      if (gateField) gateField.setFocus(0.58);
      window.RESP.tryAuto().catch(function () { return false; }).then(function (ok) {
        if (ok) return enter().then(function () { return true; }, function (e) { console.warn(e); return false; });
        return false;
      }).then(function (ok) {
        if (ok) return;
        gateBusy(false); gateMsg('');
        if (gateField) gateField.setFocus(1);
        if (!isTouch) $('#gate-pw').focus();
      });
    } else if (!isTouch) $('#gate-pw').focus();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
