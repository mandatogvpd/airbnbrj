/*
 * Kit de interface do painel — versões em JavaScript puro de componentes de:
 *   React Bits  (https://reactbits.dev)  © David Haz — MIT + Commons Clause
 *     DotGrid, BlurText, ClickSpark, AnimatedList (curva de mola), Crosshair, FadeContent, SplitText
 *   Animate UI  (https://animate-ui.com) © Elliot Sutton — MIT + Commons Clause
 *     SlidingNumber, MotionHighlight/Tabs, Switch, Accordion, ShimmeringText, Tooltip, NavigationMenu, ScrollProgress
 *   Ícones no traço do Feather (MIT); régua deslizante do menu inspirada em referência enviada pelo gabinete
 *   GlowBorder: borda com gradiente cônico animado, a partir de referência enviada pelo gabinete
 * Adaptados ao brandbook (Comfortaa, paleta azul, sem gradientes) e sem dependência de React.
 */
window.UI = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const hex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h); const v = parseInt(m ? m[1] : 'ffffff', 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const backOut = t => { const s = 1.9, x = t - 1; return 1 + x * x * ((s + 1) * x + s); };
  /* integrador de mola semi-implícito (k rigidez, c amortecimento, m massa) */
  const springStep = (st, dt, k, c, m = 1) => { const n = 2, h = dt / n; for (let i = 0; i < n; i++) { const f = -k * (st.x - st.t) - c * st.v; st.v += f / m * h; st.x += st.v * h; } const rest = Math.abs(st.x - st.t) < 0.01 && Math.abs(st.v) < 0.05; if (rest) { st.x = st.t; st.v = 0; } return !rest; };

  /* ---------------------------------------------------------------- SlidingNumber (Animate UI) */
  class SlidingNumber {
    constructor(el, fmt) { this.el = el; this.fmt = fmt; this.units = 0; this.dec = 0; this.rollers = []; this.sig = null; this.anim = 0; el.classList.add('sn'); el.classList.remove('skel'); }
    build(str, from) {
      this.el.textContent = ''; this.rollers = [];
      const digits = str.replace(/\D/g, '').length; let idx = 0;
      for (const ch of str) {
        if (/\d/.test(ch)) {
          const place = 10 ** (digits - 1 - idx++);
          const r = document.createElement('span'); r.className = 'rl'; r.setAttribute('aria-hidden', 'true');
          const ds = []; for (let i = 0; i < 10; i++) { const s = document.createElement('span'); s.textContent = i; r.appendChild(s); ds.push(s); }
          const d0 = Math.floor(Math.abs(from) / place) % 10;
          const ro = {place, ds, x: d0, v: 0, t: d0}; this.rollers.push(ro); this.paint(ro); this.el.appendChild(r);
        } else { const s = document.createElement('span'); s.className = 'sp'; s.textContent = ch; s.setAttribute('aria-hidden', 'true'); this.el.appendChild(s); }
      }
      this.sig = str.replace(/\d/g, '0');
    }
    paint(ro) { const cur = ((ro.x % 10) + 10) % 10; for (let n = 0; n < 10; n++) { let off = (10 + n - cur) % 10; if (off > 5) off -= 10; ro.ds[n].style.transform = `translateY(${(off * 100).toFixed(2)}%)`; } }
    set(value, dec = 0) {
      const target = Math.round((value || 0) * 10 ** dec), str = this.fmt(value);
      this.el.setAttribute('role', 'img'); this.el.setAttribute('aria-label', str);
      const from = Math.round(this.units * 10 ** (dec - this.dec));
      if (str.replace(/\d/g, '0') !== this.sig) this.build(str, from);
      this.dec = dec; this.units = target; cancelAnimationFrame(this.anim);
      if (reduced) { this.rollers.forEach(r => { r.x = r.t = Math.floor(target / r.place) % 10; this.paint(r); }); return; }
      const t0 = performance.now(), dur = 1200; let last = t0;
      const step = now => {
        const p = Math.max(0, Math.min(1, (now - t0) / dur)), e = 1 - (1 - p) ** 4, u = from + (target - from) * e, dt = Math.max(0, Math.min(0.04, (now - last) / 1000)); last = now;
        let moving = p < 1;
        for (const r of this.rollers) { r.t = Math.floor(Math.abs(u) / r.place) % 10; if (springStep(r, dt, 200, 20, 0.4)) moving = true; this.paint(r); }
        if (moving) this.anim = requestAnimationFrame(step);
      };
      this.anim = requestAnimationFrame(step);
    }
  }

  /* ---------------------------------------------------------------- DotGrid (React Bits) */
  function dotGrid(host, canvas, opt = {}) {
    const o = Object.assign({gap: 24, size: 2.6, base: '#1F4E8C', active: '#08E0E9', proximity: 130, tension: 140, damping: 11, shockRadius: 300, swell: 0.9}, opt);
    const ctx = canvas.getContext('2d'); let W = 0, H = 0, N = 0, rx, ry, ox, oy, vx, vy, en, raf = 0, last = 0, t0 = performance.now(), visible = true;
    const ptr = {x: -1e4, y: -1e4, vx: 0, vy: 0, inside: false, t: 0}, shocks = [];
    let cb = hex(o.base), ca = hex(o.active);
    function resize() {
      const r = host.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = o.gap, cols = Math.max(1, Math.floor(W / g)), rows = Math.max(1, Math.floor(H / g)), sx = (W - (cols - 1) * g) / 2, sy = (H - (rows - 1) * g) / 2;
      N = cols * rows; rx = new Float32Array(N); ry = new Float32Array(N); ox = new Float32Array(N); oy = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N); en = new Float32Array(N);
      for (let i = 0; i < N; i++) { rx[i] = sx + (i % cols) * g; ry[i] = sy + Math.floor(i / cols) * g; }
      kick();
    }
    const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    function frame(now) {
      raf = 0; const dt = Math.max(0, Math.min(0.033, (now - last) / 1000)); last = now;
      const intro = reduced ? 1 : Math.max(0, Math.min(1, (now - t0) / 1400));
      let active = intro < 1 || ptr.inside || shocks.length > 0;
      const push = Math.min(1, 0.3 + Math.hypot(ptr.vx, ptr.vy) / 900);
      for (let s = shocks.length - 1; s >= 0; s--) { shocks[s].r += 820 * dt; if (shocks[s].r > o.shockRadius) shocks.splice(s, 1); }
      for (let i = 0; i < N; i++) {
        let fx = -o.tension * ox[i] - o.damping * vx[i], fy = -o.tension * oy[i] - o.damping * vy[i], e = 0;
        if (ptr.inside) { const dx = rx[i] + ox[i] - ptr.x, dy = ry[i] + oy[i] - ptr.y, d = Math.hypot(dx, dy); if (d < o.proximity && d > 0.01) { const f = (1 - d / o.proximity) ** 2; e = f; fx += dx / d * f * 2600 * push; fy += dy / d * f * 2600 * push; } }
        for (const s of shocks) { const dx = rx[i] - s.x, dy = ry[i] - s.y, d = Math.hypot(dx, dy), band = Math.abs(d - s.r); if (band < 34 && d > 0.01) { const f = (1 - band / 34) * (1 - s.r / o.shockRadius); fx += dx / d * f * 9000; fy += dy / d * f * 9000; e = Math.max(e, f); } }
        vx[i] += fx * dt; vy[i] += fy * dt; ox[i] += vx[i] * dt; oy[i] += vy[i] * dt; en[i] += (e - en[i]) * Math.min(1, dt * 10);
        if (!active && (Math.abs(ox[i]) + Math.abs(oy[i]) > 0.05 || Math.abs(vx[i]) + Math.abs(vy[i]) > 0.5 || en[i] > 0.01)) active = true;
      }
      draw(intro); ptr.vx *= 0.85; ptr.vy *= 0.85;
      if (active) raf = requestAnimationFrame(frame);
    }
    function draw(intro) {
      ctx.clearRect(0, 0, W, H); const r0 = o.size / 2, cx = W / 2, cy = H / 2, maxd = Math.hypot(cx, cy);
      ctx.fillStyle = `rgb(${cb})`; ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (en[i] > 0.04) continue; let r = r0;
        if (intro < 1) { const k = Math.min(1, Math.max(0, (intro * 1.7 - Math.hypot(rx[i] - cx, ry[i] - cy) / maxd * 0.7))); r *= Math.max(0, backOut(k)); if (r <= 0.05) continue; }
        const x = rx[i] + ox[i], y = ry[i] + oy[i]; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832);
      }
      ctx.fill();
      for (let i = 0; i < N; i++) {
        const e = en[i]; if (e <= 0.04) continue; const t = Math.min(1, e * 1.2), c = cb.map((v, j) => Math.round(v + (ca[j] - v) * t));
        ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc(rx[i] + ox[i], ry[i] + oy[i], r0 * (1 + o.swell * e), 0, 6.2832); ctx.fill();
      }
    }
    host.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now(), dt = Math.max(8, now - ptr.t); if (ptr.inside) { ptr.vx = (x - ptr.x) / dt * 1000; ptr.vy = (y - ptr.y) / dt * 1000; } ptr.x = x; ptr.y = y; ptr.t = now; ptr.inside = true; kick(); });
    host.addEventListener('pointerleave', () => { ptr.inside = false; kick(); });
    host.addEventListener('pointerdown', e => { if (reduced) return; const r = canvas.getBoundingClientRect(); shocks.push({x: e.clientX - r.left, y: e.clientY - r.top, r: 0}); kick(); });
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(host);
    new ResizeObserver(resize).observe(host);
    return {colors(base, active) { cb = hex(base); ca = hex(active); kick(); }};
  }

  /* ---------------------------------------------------------------- ClickSpark (React Bits) */
  function clickSpark(canvas) {
    const ctx = canvas.getContext('2d'), bursts = []; let raf = 0;
    function frame(now) {
      raf = 0; const rc = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      if (canvas.width !== Math.round(rc.width * dpr) || canvas.height !== Math.round(rc.height * dpr)) { canvas.width = Math.round(rc.width * dpr); canvas.height = Math.round(rc.height * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, rc.width, rc.height); ctx.lineCap = 'round';
      for (let b = bursts.length - 1; b >= 0; b--) {
        const B = bursts[b], p = Math.max(0, (now - B.t) / 560); if (p >= 1) { bursts.splice(b, 1); continue; }
        const e = 1 - (1 - p) ** 3, dist = e * B.radius, len = B.size * (1 - e);
        ctx.strokeStyle = B.color; ctx.lineWidth = 2.2; ctx.globalAlpha = 1;
        for (let i = 0; i < B.n; i++) { const a = B.rot + 6.2832 * i / B.n; ctx.beginPath(); ctx.moveTo(B.x + Math.cos(a) * dist, B.y + Math.sin(a) * dist); ctx.lineTo(B.x + Math.cos(a) * (dist + len), B.y + Math.sin(a) * (dist + len)); ctx.stroke(); }
        ctx.globalAlpha = (1 - p) * 0.55; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(B.x, B.y, e * B.radius * 0.72, 0, 6.2832); ctx.stroke();
      }
      ctx.globalAlpha = 1; if (bursts.length) raf = requestAnimationFrame(frame);
    }
    return (x, y, color, o = {}) => { if (reduced) return; bursts.push({x, y, color, t: performance.now(), n: o.n || 8, radius: o.radius || 34, size: o.size || 14, rot: Math.random() * 0.5}); if (!raf) raf = requestAnimationFrame(frame); };
  }

  /* ---------------------------------------------------------------- BlurText (React Bits) */
  function blurText(el) {
    const text = el.textContent.trim(); if (reduced) return;
    el.setAttribute('aria-label', text);
    el.innerHTML = text.split(/\s+/).map((w, i) => `<span class="bw" aria-hidden="true" style="animation-delay:${i * 85}ms">${esc(w)}</span>`).join(' ');
  }

  /* ---------------------------------------------------------------- ShimmeringText (Animate UI) */
  function shimmer(el, text) {
    el.classList.add('shim'); el.setAttribute('aria-label', text);
    el.innerHTML = [...text].map((c, i) => `<span aria-hidden="true" style="animation-delay:${(i * 0.05).toFixed(2)}s">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');
  }
  function plain(el, text) { el.classList.remove('shim'); el.removeAttribute('aria-label'); el.textContent = text; }

  /* ---------------------------------------------------------------- Tabs com MotionHighlight (Animate UI) */
  function tabs(el, items, value, onChange) {
    el.innerHTML = '<span class="hov"></span>' + items.map(([v, l]) => `<button class="tab" role="tab" type="button" data-v="${esc(v)}" aria-selected="${v === value}">${esc(l)}</button>`).join('') + '<span class="ind"></span>';
    const ind = el.querySelector('.ind'), hov = el.querySelector('.hov');
    const at = (node, b) => { node.style.width = b.offsetWidth + 'px'; node.style.transform = `translateX(${b.offsetLeft}px)`; };
    const place = () => { const b = el.querySelector('[aria-selected=true]'); if (b) at(ind, b); };
    el.onclick = e => { const b = e.target.closest('.tab'); if (!b) return; el.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-selected', x === b)); place(); b.scrollIntoView({block: 'nearest', inline: 'nearest'}); onChange(b.dataset.v); };
    el.onpointerover = e => { const b = e.target.closest('.tab'); if (!b) return; if (!hov.classList.contains('on')) { hov.style.transition = 'none'; at(hov, b); hov.offsetWidth; hov.style.transition = ''; } at(hov, b); hov.classList.add('on'); };
    el.onpointerleave = () => hov.classList.remove('on');
    el.onkeydown = e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const bs = [...el.querySelectorAll('.tab')], i = bs.indexOf(document.activeElement); if (i < 0) return; const n = bs[(i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length]; n.focus(); n.click(); e.preventDefault(); };
    requestAnimationFrame(place);
    if (!el._ro) { el._ro = new ResizeObserver(() => el._place && el._place()); el._ro.observe(el); }
    el._place = place;
  }

  /* ---------------------------------------------------------------- NavigationMenu (Animate UI) + régua deslizante + ScrollProgress */
  function navMenu(root, menus = {}) {
    const nav = root.querySelector('.nmv'), hl = nav.querySelector('.nm-hl'), mark = nav.querySelector('.nm-mark'), prog = root.querySelector('.tb-prog');
    const pop = root.querySelector('.nm-pop'), vp = pop.querySelector('.nm-vp'), host = pop.parentElement;
    const trig = [...nav.querySelectorAll('.nm-t')];
    const S = () => ({x: 0, v: 0, t: 0});
    const hx = S(), hw = S(), mx = S(), px = S(), pw = S(), ph = S();
    let raf = 0, last = 0, hov = null, foc = null, openKey = null, active = null, hlOn = false, tOpen = 0, tClose = 0, panels = [], firstSpy = true;
    const box = t => ({x: t.offsetLeft, w: t.offsetWidth, c: t.offsetLeft + t.offsetWidth / 2});
    const tOf = k => trig.find(t => t.dataset.menu === k);
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    function frame(now) {
      raf = 0; const dt = Math.max(0, Math.min(0.033, (now - last) / 1000)); last = now; let m = false;
      const all = [[hx, 500, 40], [hw, 500, 40], [mx, 320, 28], [px, 660, 52], [pw, 660, 52], [ph, 660, 52], ...panels.map(p => [p.o, 450, 43])];
      for (const [s, k, c] of all) { if (reduced) { s.x = s.t; s.v = 0; } else if (springStep(s, dt, k, c)) m = true; }
      hl.style.transform = `translateX(${hx.x}px)`; hl.style.width = hw.x + 'px';
      mark.style.transform = `translateX(${mx.x}px)`;
      pop.style.translate = `${px.x}px 0`; pop.style.width = pw.x + 'px'; pop.style.height = ph.x + 'px';
      panels.forEach(p => { p.el.style.translate = `${p.anchor - px.x + p.o.x}px 0`; });
      if (m) raf = requestAnimationFrame(frame);
    }
    /* destaque compartilhado entre os itens (aparece com fade, desliza na mola) */
    function lightUp() {
      const t = hov || foc || (openKey && tOf(openKey));
      if (!t) { if (hlOn) { hlOn = false; hl.classList.remove('on'); } }
      else { const b = box(t); hx.t = b.x; hw.t = b.w; if (!hlOn) { hx.x = hx.t; hw.x = hw.t; hx.v = hw.v = 0; hlOn = true; hl.classList.add('on'); } }
      const r = hov || (openKey && tOf(openKey)) || active; if (r) mx.t = box(r).c;
      kick();
    }
    /* conteúdo do popup */
    function build(key) {
      const items = (menus[key] || (() => []))(), el = document.createElement('div');
      el.className = 'nm-c'; el.style.setProperty('--cols', items.length > 6 ? 2 : 1);
      el.innerHTML = '<span class="nm-lhl" aria-hidden="true"></span>' + items.map((it, i) => `<a class="nm-l" href="${esc(it.href || '#')}" data-i="${i}"><b>${esc(it.t)}</b>${it.d ? `<small>${esc(it.d)}</small>` : ''}</a>`).join('');
      el.querySelectorAll('.nm-l').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const it = items[+a.dataset.i]; close(true); it.go && it.go(); }));
      const lh = el.querySelector('.nm-lhl'), ly = S(), lhh = S(); let lOn = false, lraf = 0, ll = 0;
      const lframe = now => { lraf = 0; const dt = Math.max(0, Math.min(0.033, (now - ll) / 1000)); ll = now; let mv = false; for (const s of [ly, lhh]) { if (reduced) { s.x = s.t; s.v = 0; } else if (springStep(s, dt, 500, 40)) mv = true; } lh.style.transform = `translateY(${ly.x}px)`; lh.style.height = lhh.x + 'px'; if (mv) lraf = requestAnimationFrame(lframe); };
      const lgo = a => { if (!a) { lOn = false; lh.classList.remove('on'); return; } ly.t = a.offsetTop; lhh.t = a.offsetHeight; lh.style.left = a.offsetLeft + 'px'; lh.style.width = a.offsetWidth + 'px'; if (!lOn) { ly.x = ly.t; lhh.x = lhh.t; ly.v = lhh.v = 0; lOn = true; lh.classList.add('on'); } if (!lraf) { ll = performance.now(); lraf = requestAnimationFrame(lframe); } };
      el.addEventListener('pointerover', e => lgo(e.target.closest('.nm-l')));
      el.addEventListener('pointerleave', () => lgo(null));
      el.addEventListener('focusin', e => lgo(e.target.closest('.nm-l')));
      el.addEventListener('keydown', e => {
        const ls = [...el.querySelectorAll('.nm-l')], i = ls.indexOf(document.activeElement), cols = +el.style.getPropertyValue('--cols');
        const step = {ArrowDown: cols, ArrowUp: -cols, ArrowRight: 1, ArrowLeft: -1}[e.key];
        if (step && i >= 0) { const j = i + step; if (ls[j]) ls[j].focus(); else if (e.key === 'ArrowUp' && i < cols) tOf(openKey)?.focus(); e.preventDefault(); }
      });
      return el;
    }
    function open(key, viaKeys) {
      clearTimeout(tClose); const t = tOf(key); if (!t || openKey === key) return;
      const was = openKey, el = build(key); el.style.visibility = 'hidden'; if (!was) { pop.getAnimations().forEach(a => a.cancel()); pop.hidden = false; panels.forEach(q => q.el.remove()); panels = []; } vp.appendChild(el);
      const w = el.offsetWidth, h = el.offsetHeight, c = box(t).c + nav.offsetLeft, cs = getComputedStyle(host), l0 = parseFloat(cs.paddingLeft) || 8, r0 = host.clientWidth - (parseFloat(cs.paddingRight) || 8);
      const x = Math.max(l0, Math.min(c - w / 2, r0 - w));
      el.style.visibility = ''; openKey = key; trig.forEach(b => b.setAttribute('aria-expanded', b === t)); pop.setAttribute('aria-label', t.textContent.trim());
      const p = {el, anchor: x, o: {x: 0, v: 0, t: 0}};
      if (!was) {
        px.x = px.t = x; pw.x = pw.t = w; ph.x = ph.t = h; px.v = pw.v = ph.v = 0;
        panels = [p];
        if (!reduced) {
          pop.style.transformOrigin = `${c - x}px 0`;
          pop.animate([{opacity: 0}, {opacity: 1}], {duration: 100, easing: 'linear'});
          pop.animate([{transform: 'scale(.9)'}, {transform: 'none'}], {duration: 220, easing: 'cubic-bezier(.215,.61,.355,1)'});
          const ls = [...el.querySelectorAll('.nm-l')], gap = 33 * (ls.length > 10 ? Math.sqrt(10 / ls.length) : 1);
          ls.forEach((a, i) => a.animate([{opacity: 0, transform: 'translateX(8px)', filter: 'blur(4px)'}, {opacity: 1, transform: 'none', filter: 'blur(0)'}], {duration: 300, delay: i * gap, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'backwards'}));
        }
      } else {
        const dir = box(t).c > box(tOf(was)).c ? 1 : -1;
        px.t = x; pw.t = w; ph.t = h;
        panels.forEach(q => { if (q.leaving) return; q.leaving = true; q.el.setAttribute('aria-hidden', 'true'); q.el.inert = true;
          const a = q.el.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: `translateX(${-dir * 24}px)`}], {duration: reduced ? 150 : 220, easing: 'cubic-bezier(.215,.61,.355,1)', fill: 'forwards'});
          a.finished.then(() => { q.el.remove(); panels = panels.filter(z => z !== q); }).catch(() => {}); });
        if (!reduced) { p.o.x = dir * 24; }
        el.animate([{opacity: 0}, {opacity: 1}], {duration: 260, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'backwards'});
        panels.push(p);
      }
      lightUp(); kick();
      if (viaKeys) requestAnimationFrame(() => el.querySelector('.nm-l')?.focus());
    }
    function close(now) {
      clearTimeout(tOpen); clearTimeout(tClose);
      const go = () => {
        if (!openKey) return; openKey = null; trig.forEach(b => b.setAttribute('aria-expanded', 'false'));
        const done = () => { if (!openKey) { pop.hidden = true; panels.forEach(q => q.el.remove()); panels = []; } };
        if (reduced) done(); else { pop.getAnimations().forEach(a => a.cancel()); pop.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'scale(.9)'}], {duration: 220, easing: 'cubic-bezier(.215,.61,.355,1)'}).finished.then(done).catch(() => {}); }
        lightUp();
      };
      if (now === true) go(); else tClose = setTimeout(go, 160);
    }
    const goTo = t => { const s = document.getElementById(t.dataset.s); if (s && !s.hidden) s.scrollIntoView({behavior: reduced ? 'auto' : 'smooth', block: 'start'}); };
    trig.forEach((t, i) => {
      if (t.dataset.menu) { t.setAttribute('aria-expanded', 'false'); t.setAttribute('aria-haspopup', 'true'); t.setAttribute('aria-controls', pop.id); }
      t.addEventListener('pointerenter', e => {
        if (e.pointerType !== 'mouse') return; hov = t; lightUp(); clearTimeout(tOpen); clearTimeout(tClose);
        if (t.dataset.menu) { if (openKey) open(t.dataset.menu); else tOpen = setTimeout(() => open(t.dataset.menu), 70); }
        else if (openKey) close();
      });
      t.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') return; if (hov === t) hov = null; clearTimeout(tOpen); lightUp(); });
      t.addEventListener('focus', () => { foc = t; lightUp(); });
      t.addEventListener('blur', () => { if (foc === t) foc = null; lightUp(); });
      t.addEventListener('click', e => {
        e.preventDefault(); const k = t.dataset.menu;
        if (k && (e.pointerType === 'touch' || e.pointerType === 'pen' || e.detail === 0)) { if (openKey === k) close(true); else open(k, e.detail === 0); return; }
        close(true); goTo(t);
      });
      t.addEventListener('keydown', e => {
        const vis = trig.filter(b => !b.hidden), j = vis.indexOf(t);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = vis[(j + (e.key === 'ArrowRight' ? 1 : -1) + vis.length) % vis.length]; n.focus(); if (openKey && n.dataset.menu) open(n.dataset.menu); else if (openKey) close(true); e.preventDefault(); }
        if (e.key === 'ArrowDown' && t.dataset.menu) { if (openKey === t.dataset.menu) vp.querySelector('.nm-c:not([aria-hidden]) .nm-l')?.focus(); else open(t.dataset.menu, true); e.preventDefault(); }
      });
    });
    nav.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && openKey) close(); });
    pop.addEventListener('pointerenter', () => clearTimeout(tClose));
    pop.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') close(); });
    root.addEventListener('keydown', e => { if (e.key === 'Escape' && openKey) { const t = tOf(openKey); close(true); t.focus(); } });
    document.addEventListener('pointerdown', e => { if (openKey && !root.contains(e.target)) close(true); });
    pop.addEventListener('focusout', e => { if (openKey && !root.contains(e.relatedTarget)) close(true); });
    /* scroll spy + progresso de leitura */
    function onScroll() {
      const max = document.documentElement.scrollHeight - innerHeight;
      prog.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
      let cur = trig.find(a => !a.hidden);
      for (const a of trig) { const s = document.getElementById(a.dataset.s); if (!a.hidden && s && s.getBoundingClientRect().top < innerHeight * 0.4) cur = a; }
      if (cur !== active) { active = cur; trig.forEach(a => { a.classList.toggle('on', a === cur); a.toggleAttribute('aria-current', a === cur); }); }
      if (firstSpy && active) { mx.x = mx.t = box(active).c; firstSpy = false; }
      lightUp();
    }
    addEventListener('scroll', onScroll, {passive: true}); addEventListener('resize', () => { onScroll(); if (openKey) close(true); });
    const refresh = () => { trig.forEach(a => { const s = document.getElementById(a.dataset.s); a.parentElement.hidden = a.hidden = !s || s.hidden; }); onScroll(); };
    refresh(); return {refresh};
  }

  /* ---------------------------------------------------------------- AnimatedList (React Bits) */
  const listIO = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; listIO.unobserve(e.target); reveal(e.target); }), {threshold: 0.15});
  function reveal(panel) { [...panel.querySelectorAll('.al:not(.in)')].forEach((r, i) => setTimeout(() => r.classList.add('in'), reduced ? 0 : i * 45)); }
  function animatedList(panel, animate) { if (!animate || reduced) { panel.querySelectorAll('.al').forEach(r => r.classList.add('in')); return; } listIO.observe(panel); }
  function listKeys(container, sel) {
    container.addEventListener('keydown', e => { if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return; const r = e.target.closest(sel); if (!r) return; const rows = [...r.parentElement.querySelectorAll(sel)], i = rows.indexOf(r);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1); if (rows[j]) { rows[j].focus(); e.preventDefault(); } });
  }

  /* ---------------------------------------------------------------- Accordion (Animate UI) */
  function accordion(root, openIdx) {
    [...root.children].forEach((p, i) => {
      const h = p.querySelector('h3'); if (!h) return; const title = h.innerHTML; h.remove();
      const body = document.createElement('div'); body.className = 'acc-b'; body.innerHTML = '<div><div class="acc-in"></div></div>';
      const inner = body.querySelector('.acc-in'); while (p.firstChild) inner.appendChild(p.firstChild);
      const id = 'acc' + i, btn = document.createElement('button'); btn.type = 'button'; btn.className = 'acc-h'; btn.id = id + 'h';
      btn.innerHTML = `<span>${title}</span><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      body.id = id; body.setAttribute('role', 'region'); body.setAttribute('aria-labelledby', btn.id); btn.setAttribute('aria-controls', id);
      const set = o => { p.classList.toggle('open', o); btn.setAttribute('aria-expanded', o); body.inert = !o; };
      btn.onclick = () => set(!p.classList.contains('open'));
      p.append(btn, body); set(openIdx.includes(i));
    });
  }


  /* ---------------------------------------------------------------- GlowBorder (borda com gradiente cônico girando + brilho interno) */
  function glowBorder(cards) {
    cards.forEach(c => { if (c.querySelector(':scope>.glow')) return; const g = document.createElement('span'); g.className = 'glow'; g.setAttribute('aria-hidden', 'true'); c.prepend(g); });
    const host = cards[0]?.parentElement; if (!host) return;
    new IntersectionObserver(es => es.forEach(e => host.classList.toggle('glow-off', !e.isIntersecting))).observe(host);
  }

  /* ---------------------------------------------------------------- disparo por rolagem (equivale ao ScrollTrigger "top N%") */
  const pend = [];
  let chk = 0;
  function scrollCheck() {
    chk = 0; if (!pend.length) return;
    const H = innerHeight, max = document.documentElement.scrollHeight - H;
    for (const p of [...pend]) {
      const r = p.el.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (r.top <= H * (1 - p.threshold) + p.margin || scrollY >= max - 1) { pend.splice(pend.indexOf(p), 1); p.play(); }
    }
  }
  const queueCheck = () => { if (!chk) chk = requestAnimationFrame(scrollCheck); };
  addEventListener('scroll', queueCheck, {passive: true}); addEventListener('resize', queueCheck);
  const onView = (el, threshold, margin, play) => { pend.push({el, threshold, margin, play}); queueCheck(); };

  /* ---------------------------------------------------------------- FadeContent (React Bits) */
  const EASE = {'none': t => t, 'power1.out': t => 1 - (1 - t) ** 2, 'power2.out': t => 1 - (1 - t) ** 3, 'power3.out': t => 1 - (1 - t) ** 4, 'expo.out': t => t >= 1 ? 1 : 1 - 2 ** (-10 * t), 'power2.in': t => t ** 3};
  const sec = v => typeof v === 'number' && v > 10 ? v / 1000 : (v || 0);
  const clamp01 = v => Math.min(Math.max(v, 0), 1);
  const smoothstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const LEVELS = Array.from({length: 33}, (_, i) => 1 / (1 + Math.exp(-10.8 * (i / 32 - 0.5))));
  const NOISY = ['dissolve', 'mist', 'pixel'];
  let maskN = 0;
  const noiseFor = (kind, size) => {
    if (kind === 'mist') return {frequency: Math.min(Math.max(4 / size, 0.004), 0.02), octaves: 3, edge: 0.35, blur: 10, block: 0};
    if (kind === 'pixel') { const block = 2 * Math.round(Math.min(Math.max(size / 32, 6), 24) / 2); return {frequency: 0.5 / block, octaves: 1, edge: 0.06, blur: 0, block}; }
    return {frequency: 0.6, octaves: 1, edge: 0.15, blur: 0, block: 0};
  };
  function noiseMask(target, kind, floor, extraBlur) {
    const box = target.getBoundingClientRect();
    const {frequency, octaves, edge, blur, block} = noiseFor(kind, Math.sqrt(Math.max(box.width * box.height, 1)));
    const NS = 'http://www.w3.org/2000/svg';
    const node = (name, attrs, parent) => { const c = document.createElementNS(NS, name); for (const k in attrs) c.setAttribute(k, String(attrs[k])); parent.appendChild(c); return c; };
    const svg = node('svg', {width: 0, height: 0, 'aria-hidden': 'true'}, document.body);
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    const id = 'fade-mask-' + (++maskN);
    const filter = node('filter', {id, x: '-10%', y: '-10%', width: '120%', height: '120%', 'color-interpolation-filters': 'sRGB'}, svg);
    node('feTurbulence', {type: 'fractalNoise', baseFrequency: frequency, numOctaves: octaves, seed: Math.floor(Math.random() * 1000), result: 'noise'}, filter);
    let src = 'noise';
    if (block > 0) {
      const dot = block / 2 - 1;
      node('feColorMatrix', {in: 'noise', type: 'matrix', values: '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1', result: 'gray'}, filter);
      node('feFlood', {x: dot, y: dot, width: 2, height: 2, 'flood-color': '#000', result: 'dot'}, filter);
      node('feComposite', {in: 'dot', in2: 'dot', width: block, height: block, result: 'cell'}, filter);
      node('feTile', {in: 'cell', result: 'grid'}, filter);
      node('feComposite', {in: 'gray', in2: 'grid', operator: 'in', result: 'samples'}, filter);
      node('feMorphology', {in: 'samples', operator: 'dilate', radius: dot, result: 'blocks'}, filter);
      src = 'blocks';
    }
    node('feColorMatrix', {in: src, type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.43 0 0 0 -0.21'}, filter);
    const curve = node('feFuncA', {type: 'table'}, node('feComponentTransfer', {result: 'mask'}, filter));
    node('feComposite', {in: 'SourceGraphic', in2: 'mask', operator: 'in'}, filter);
    const url = `url(#${id})`, blurFrom = blur + extraBlur;
    let drawn = -1;
    const render = progress => {
      if (progress === drawn) return; drawn = progress;
      if (progress >= 1) { target.style.filter = ''; target.style.visibility = ''; return; }
      const front = progress * (1 + 2 * edge) - edge;
      curve.setAttribute('tableValues', LEVELS.map(l => (floor + (1 - floor) * (1 - smoothstep(front - edge, front + edge, l))).toFixed(3)).join(' '));
      target.style.filter = blurFrom > 0 ? `${url} blur(${(blurFrom * (1 - progress)).toFixed(2)}px)` : url;
      target.style.visibility = progress <= 0 && floor <= 0 ? 'hidden' : 'inherit';
    };
    return {render, remove: () => { svg.remove(); target.style.filter = ''; target.style.visibility = ''; }};
  }
  const lookFor = (effect, blur) => {
    if (effect === 'focus') return (t, e, io) => { const a = e(clamp01(t / 0.6)), b = e(t); return {opacity: io + (1 - io) * a, filter: `blur(${((12 + blur) * (1 - b)).toFixed(2)}px)`, transform: `scale(${(0.97 + 0.03 * b).toFixed(4)})`}; };
    if (effect === 'develop') return (t, e, io) => { const a = e(clamp01(t / 0.5)), b = e(t); return {opacity: io + (1 - io) * a, filter: `grayscale(${1 - b}) contrast(${0.55 + 0.45 * b}) brightness(${1.3 - 0.3 * b})${blur ? ` blur(${(blur * (1 - b)).toFixed(2)}px)` : ''}`}; };
    return (t, e, io) => { const b = e(t); return {opacity: io + (1 - io) * b, filter: blur ? `blur(${(blur * (1 - b)).toFixed(2)}px)` : ''}; };
  };
  const staggerOrder = (n, from) => {
    const i = [...Array(n).keys()], c = (n - 1) / 2;
    if (from === 'end') return i.map(k => n - 1 - k);
    if (from === 'center') return i.map(k => Math.abs(k - c));
    if (from === 'edges') return i.map(k => c - Math.abs(k - c));
    if (from === 'random') { const r = i.slice().sort(() => Math.random() - 0.5); return i.map(k => r.indexOf(k)); }
    return i;
  };
  function fadeContent(el, opt = {}) {
    const o = {effect: 'fade', blur: false, duration: 1, ease: 'power2.out', delay: 0, threshold: 0.1, initialOpacity: 0, stagger: 0, staggerFrom: 'start', trigger: 'scroll', ...opt};
    if (reduced) { o.onComplete?.(); return; }
    const targets = o.stagger > 0 && el.children.length ? [...el.children] : [el];
    const io = clamp01(+o.initialOpacity || 0), blur = o.blur === true ? 10 : Math.max(+o.blur || 0, 0), noisy = NOISY.includes(o.effect);
    targets.forEach(t => { t.style.opacity = io; if (io <= 0) t.style.visibility = 'hidden'; });
    const play = () => {
      o.onStart?.();
      const dur = Math.max(sec(o.duration), 0.01) * 1000, d0 = sec(o.delay) * 1000, st = sec(o.stagger) * 1000, ord = staggerOrder(targets.length, o.staggerFrom);
      const ease = typeof o.ease === 'function' ? o.ease : EASE[o.ease] || EASE['power2.out'], look = noisy ? null : lookFor(o.effect, blur);
      const masks = noisy ? targets.map(t => { t.style.opacity = ''; return noiseMask(t, o.effect, io, blur); }) : null;
      masks?.forEach(m => m.render(0));
      const t0 = performance.now();
      const frame = now => {
        let done = true;
        targets.forEach((t, i) => {
          const raw = clamp01((now - t0 - d0 - ord[i] * st) / dur); if (raw < 1) done = false;
          if (noisy) masks[i].render(ease(raw));
          else { const s = look(raw, ease, io); t.style.opacity = s.opacity; t.style.visibility = s.opacity > 0 ? '' : 'hidden'; t.style.filter = s.filter; if (s.transform) t.style.transform = s.transform; }
        });
        if (!done) { requestAnimationFrame(frame); return; }
        masks?.forEach(m => m.remove());
        targets.forEach(t => { t.style.opacity = t.style.visibility = t.style.filter = t.style.transform = ''; });
        o.onComplete?.();
      };
      requestAnimationFrame(frame);
    };
    if (o.trigger === 'mount') play(); else onView(el, o.threshold, 0, play);
  }

  /* ---------------------------------------------------------------- SplitText (React Bits), efeito "rise" */
  function splitText(el, opt = {}) {
    const o = {splitType: 'chars', delay: 50, duration: 1.25, threshold: 0.1, rootMargin: -100, y: 40, ...opt};
    if (reduced) return;
    el.classList.add('st-pre');
    const play = () => {
      const text = el.textContent;
      el.classList.remove('st-pre');
      if (!text.trim()) return;
      el.setAttribute('aria-label', text); el.classList.add('st-run'); el.textContent = '';
      const pieces = [];
      text.split(/(\s+)/).forEach(w => {
        if (!w) return;
        if (/^\s+$/.test(w)) { el.appendChild(document.createTextNode(w)); return; }
        const ws = document.createElement('span'); ws.className = 'st-w'; ws.setAttribute('aria-hidden', 'true');
        if (o.splitType === 'words') { ws.textContent = w; pieces.push(ws); }
        else for (const ch of w) { const c = document.createElement('span'); c.className = 'st-c'; c.textContent = ch; ws.appendChild(c); pieces.push(c); }
        el.appendChild(ws);
      });
      const anims = pieces.map((p, i) => p.animate([{opacity: 0, transform: `translateY(${o.y}px)`}, {opacity: 1, transform: 'none'}],
        {duration: o.duration * 1000, delay: i * o.delay, easing: 'cubic-bezier(.165,.84,.44,1)', fill: 'backwards'}));
      anims[anims.length - 1].finished.then(() => {
        el.classList.remove('st-run'); el.removeAttribute('aria-label');
        if (pieces[0].isConnected) el.textContent = text;
        o.onComplete?.();
      }).catch(() => {});
    };
    if (o.trigger === 'load') play(); else onView(o.at || el, o.threshold, o.rootMargin, play);
  }

  return {reduced, glowBorder, fadeContent, splitText, scrollCheck: queueCheck, SlidingNumber, dotGrid, clickSpark, blurText, shimmer, plain, tabs, navMenu, animatedList, listKeys, accordion};
})();
