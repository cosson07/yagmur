/* =========================================================
   Anonim Sır Odası — script.js
   Vanilla JS: parçacıklar, ışık, parallax, hak sistemi, EmailJS
   ========================================================= */

(() => {
  'use strict';

  /* -------------------------------------------------------
     1) AYARLAR
        Bunlar PUBLIC değerlerdir; özel anahtar (private key)
        ASLA buraya yazılmaz. Alıcı e-posta adresi de burada
        yer ALMAZ: EmailJS şablonunda tanımlanır.
     ------------------------------------------------------- */
  const CONFIG = {
    EMAILJS_PUBLIC_KEY:  'yBfvc7YTZ_8JGDqmU',
    EMAILJS_SERVICE_ID:  'service_2hvv9bk',
    EMAILJS_TEMPLATE_ID: 'template_dkv0fc8',

    MAX_ATTEMPTS: 3,          // başarılı gönderim hakkı
    MIN_LENGTH: 3,            // boşlukları saymadan en az karakter
    REQUEST_TIMEOUT_MS: 30000,
    STORAGE_KEY: 'sro_used_v1'
  };

  /* -------------------------------------------------------
     2) METİNLER
     ------------------------------------------------------- */
  const TXT = {
    empty:    'Önce bir sır yazmalısın.',
    short:    'Biraz daha uzun yaz.',
    sending:  'Mesajın gönderiliyor...',
    success:  'Mesajın iletildi. Sır artık yolda.',
    left:     (n) => ` Kalan hakkın: ${n}.`,
    generic:  'Mesaj gönderilemedi. Hakkın düşmedi, birazdan tekrar dene.',
    timeout:  'Bağlantı çok uzun sürdü. Mesaj iletilmemiş olabilir; hakkın düşmedi, tekrar dene.',
    rate:     'Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.',
    config:   'Bu site henüz yapılandırılmadı. Mesaj gönderilemedi.',
    sdk:      'Gönderim servisi yüklenemedi. Bağlantını kontrol edip sayfayı yenile.',
    offline:  'İnternet bağlantın yok. Bağlanınca tekrar dene.'
  };

  /* -------------------------------------------------------
     3) YARDIMCILAR
     ------------------------------------------------------- */
  const $ = (sel) => document.querySelector(sel);

  const els = {
    intro:    $('#intro'),
    title:    $('#title'),
    form:     $('#secretForm'),
    secret:   $('#secret'),
    name:     $('#senderName'),
    hp:       $('#hp'),
    count:    $('#count'),
    hint:     $('#hint'),
    attempts: $('#attempts'),
    orbs:     Array.from(document.querySelectorAll('#attempts .orb')),
    btn:      $('#submitBtn'),
    status:   $('#status'),
    limit:    $('#limit'),
    glow:     $('#cursorGlow'),
    canvas:   $('#particles')
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Fare / dokunma konumu (parçacıklar da okur)
  const pointer = { x: -9999, y: -9999, active: false };

  /* -------------------------------------------------------
     4) HAK DEPOSU (localStorage + çerez yedeği)
        NOT: Bu istemci tarafı bir sayaçtır; tarayıcı verisi
        silinirse sıfırlanır.
     ------------------------------------------------------- */
  const Store = (() => {
    const KEY = CONFIG.STORAGE_KEY;
    let memory = 0;

    const fromLocal = () => {
      try {
        const v = parseInt(localStorage.getItem(KEY), 10);
        return Number.isFinite(v) ? v : 0;
      } catch (_) { return 0; }
    };
    const fromCookie = () => {
      try {
        const m = document.cookie.match(new RegExp('(?:^|; )' + KEY + '=(\\d+)'));
        return m ? parseInt(m[1], 10) : 0;
      } catch (_) { return 0; }
    };

    return {
      get() {
        return Math.min(CONFIG.MAX_ATTEMPTS, Math.max(memory, fromLocal(), fromCookie()));
      },
      set(n) {
        memory = n;
        try { localStorage.setItem(KEY, String(n)); } catch (_) { /* yoksay */ }
        try { document.cookie = `${KEY}=${n}; max-age=${60 * 60 * 24 * 365}; path=/; SameSite=Lax`; } catch (_) { /* yoksay */ }
      }
    };
  })();

  /* -------------------------------------------------------
     5) BAŞLIK — harf harf giriş animasyonu
     ------------------------------------------------------- */
  function splitTitle() {
    const text = els.title.textContent.trim();
    els.title.setAttribute('aria-label', text);
    els.title.textContent = '';

    let i = 0;
    const words = text.split(' ');
    words.forEach((word, wi) => {
      const w = document.createElement('span');
      w.className = 'word';
      w.setAttribute('aria-hidden', 'true');
      Array.from(word).forEach((ch) => {
        const c = document.createElement('span');
        c.className = 'char';
        c.style.setProperty('--i', String(i++));
        c.textContent = ch;
        w.appendChild(c);
      });
      els.title.appendChild(w);
      if (wi < words.length - 1) els.title.appendChild(document.createTextNode(' '));
    });
  }

  /* -------------------------------------------------------
     6) PARÇACIKLAR
     ------------------------------------------------------- */
  const Particles = (() => {
    const ctx = els.canvas.getContext('2d');
    const COLORS = [
      [168, 85, 247], [139, 92, 246], [99, 102, 241], [56, 189, 248], [196, 181, 253]
    ];
    const LINK_DIST = 115;

    // Önceden çizilmiş ışıltılı noktalar (hızlı çizim için)
    const sprites = COLORS.map(([r, g, b]) => {
      const s = document.createElement('canvas');
      s.width = s.height = 64;
      const c = s.getContext('2d');
      const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0,   `rgba(${r},${g},${b},1)`);
      grad.addColorStop(0.25, `rgba(${r},${g},${b},.55)`);
      grad.addColorStop(1,   `rgba(${r},${g},${b},0)`);
      c.fillStyle = grad;
      c.fillRect(0, 0, 64, 64);
      return s;
    });

    let w = 0, h = 0, dpr = 1;
    let list = [];
    let last = performance.now();
    let t = 0;
    let running = false;

    const rand = (a, b) => a + Math.random() * (b - a);

    function make(initial) {
      return {
        x: rand(0, w),
        y: initial ? rand(0, h) : h + rand(10, 80),
        size: rand(5, 19),
        vx: rand(-0.12, 0.12),
        vy: -rand(0.08, 0.36),
        ix: 0, iy: 0,
        a: rand(0.3, 0.95),
        tw: rand(0, 6.28),
        ts: rand(0.4, 1.4),
        c: (Math.random() * sprites.length) | 0,
        depth: rand(0.5, 1.4)
      };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      els.canvas.width = Math.round(w * dpr);
      els.canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const target = Math.round(Math.min(130, Math.max(36, (w * h) / 15000)));
      while (list.length < target) list.push(make(true));
      if (list.length > target) list.length = target;

      if (reduceMotion) draw(0);
    }

    function draw(dt) {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      for (const p of list) {
        if (dt) {
          p.x += (p.vx * p.depth + p.ix + Math.sin(t * p.ts + p.tw) * 0.06) * dt;
          p.y += (p.vy * p.depth + p.iy) * dt;
          const damp = Math.pow(0.95, dt);
          p.ix *= damp; p.iy *= damp;

          // Fareden hafifçe kaçış
          if (pointer.active) {
            const dx = p.x - pointer.x, dy = p.y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 22500 && d2 > 1) {
              const d = Math.sqrt(d2);
              const f = (1 - d / 150) * 0.08;
              p.ix += (dx / d) * f;
              p.iy += (dy / d) * f;
            }
          }

          if (p.y < -40) Object.assign(p, make(false));
          if (p.x < -40) p.x = w + 40;
          if (p.x > w + 40) p.x = -40;
        }

        const twinkle = 0.55 + 0.45 * Math.sin(t * p.ts * 3 + p.tw);
        ctx.globalAlpha = p.a * twinkle;
        ctx.drawImage(sprites[p.c], p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      }

      // İnce bağlantı çizgileri
      ctx.lineWidth = 1;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < LINK_DIST * LINK_DIST) {
            const alpha = (1 - Math.sqrt(d2) / LINK_DIST) * 0.14;
            ctx.globalAlpha = 1;
            ctx.strokeStyle = `rgba(168,130,255,${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    function frame(now) {
      if (!running) return;
      const dt = Math.min(50, now - last) / 16.667;
      last = now;
      t += dt * 0.016;
      draw(dt);
      requestAnimationFrame(frame);
    }

    // Başarılı gönderimde kartın merkezinden dışarı doğru dalga
    function burst() {
      if (reduceMotion) return;
      const r = els.form.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      for (const p of list) {
        const dx = p.x - cx, dy = p.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        const f = Math.max(1.2, Math.min(5, 520 / d));
        p.ix += (dx / d) * f;
        p.iy += (dy / d) * f;
      }
    }

    function start() {
      resize();
      window.addEventListener('resize', resize, { passive: true });
      if (reduceMotion) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }

    return { start, burst };
  })();

  /* -------------------------------------------------------
     7) IŞIK + PARALLAX
     ------------------------------------------------------- */
  const Pointer = (() => {
    const layers = Array.from(document.querySelectorAll('[data-depth]'))
      .map((el) => ({ el, depth: parseFloat(el.dataset.depth) || 0 }));

    let tx = window.innerWidth / 2, ty = window.innerHeight / 2; // hedef
    let gx = tx, gy = ty;                                         // ışık (yumuşatılmış)
    let nx = 0, ny = 0, px = 0, py = 0;                           // -1..1
    let seen = false;

    function move(x, y) {
      tx = x; ty = y;
      nx = (x / window.innerWidth - 0.5) * 2;
      ny = (y / window.innerHeight - 0.5) * 2;
      pointer.x = x; pointer.y = y; pointer.active = true;
      if (!seen) {
        seen = true;
        gx = x; gy = y;
        els.glow.classList.add('is-on');
      }
    }

    function loop() {
      gx += (tx - gx) * 0.12;
      gy += (ty - gy) * 0.12;
      px += (nx - px) * 0.06;
      py += (ny - py) * 0.06;

      els.glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0)`;
      if (!reduceMotion) {
        for (const l of layers) {
          l.el.style.transform =
            `translate3d(${(-px * l.depth).toFixed(2)}px, ${(-py * l.depth).toFixed(2)}px, 0)`;
        }
      }
      requestAnimationFrame(loop);
    }

    function start() {
      window.addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
      window.addEventListener('pointerdown', (e) => move(e.clientX, e.clientY), { passive: true });
      document.addEventListener('mouseleave', () => {
        pointer.active = false;
        els.glow.classList.remove('is-on');
        seen = false;
      });
      requestAnimationFrame(loop);
    }

    return { start };
  })();

  /* -------------------------------------------------------
     8) FORM DURUMU
     ------------------------------------------------------- */
  let sending = false;
  let statusTimer = null;

  function setStatus(message, type) {
    clearTimeout(statusTimer);
    els.status.classList.remove('is-success', 'is-error', 'is-visible');
    if (!message) { els.status.textContent = ''; return; }
    els.status.textContent = message;
    if (type) els.status.classList.add('is-' + type);
    // küçük bir gecikme geçiş animasyonunu tetikler
    requestAnimationFrame(() => els.status.classList.add('is-visible'));
  }

  function shake() {
    els.form.classList.remove('is-shaking');
    void els.form.offsetWidth; // animasyonu yeniden başlat
    els.form.classList.add('is-shaking');
  }

  function renderAttempts() {
    const used = Store.get();
    const remaining = Math.max(0, CONFIG.MAX_ATTEMPTS - used);
    const locked = remaining === 0;

    els.orbs.forEach((orb, i) => orb.classList.toggle('is-spent', i >= remaining));
    els.attempts.setAttribute('aria-label', `Kalan hak: ${remaining} / ${CONFIG.MAX_ATTEMPTS}`);

    els.form.classList.toggle('is-locked', locked);
    els.secret.disabled = locked;
    els.name.disabled = locked;
    els.hint.hidden = locked;
    els.limit.hidden = !locked;
    els.btn.disabled = locked || sending;

    return remaining;
  }

  function setSending(on) {
    sending = on;
    els.btn.classList.toggle('is-loading', on);
    els.btn.setAttribute('aria-busy', on ? 'true' : 'false');
    els.btn.disabled = on || Store.get() >= CONFIG.MAX_ATTEMPTS;
    if (on) setStatus(TXT.sending);
  }

  function autosize() {
    els.secret.style.height = 'auto';
    els.secret.style.height = Math.min(els.secret.scrollHeight, 220) + 'px';
  }

  function updateCount() {
    els.count.textContent = `${els.secret.value.length} / ${els.secret.maxLength}`;
  }

  /* -------------------------------------------------------
     9) EMAILJS GÖNDERİMİ
     ------------------------------------------------------- */
  const isConfigured = () =>
    [CONFIG.EMAILJS_PUBLIC_KEY, CONFIG.EMAILJS_SERVICE_ID, CONFIG.EMAILJS_TEMPLATE_ID]
      .every((v) => typeof v === 'string' && v && !v.startsWith('YOUR_'));

  async function deliver(params) {
    if (!isConfigured()) throw Object.assign(new Error('config'), { code: 'config' });
    if (typeof window.emailjs === 'undefined') throw Object.assign(new Error('sdk'), { code: 'sdk' });

    const request = window.emailjs.send(
      CONFIG.EMAILJS_SERVICE_ID,
      CONFIG.EMAILJS_TEMPLATE_ID,
      params,
      { publicKey: CONFIG.EMAILJS_PUBLIC_KEY }
    );

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })),
        CONFIG.REQUEST_TIMEOUT_MS);
    });

    try {
      const res = await Promise.race([request, timeout]);
      // Başarı SADECE EmailJS 200 dönerse kabul edilir.
      if (!res || res.status !== 200) throw Object.assign(new Error('bad-status'), { code: 'status', status: res && res.status });
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  function errorMessage(err) {
    if (err && err.code === 'config')  return TXT.config;
    if (err && err.code === 'sdk')     return TXT.sdk;
    if (err && err.code === 'timeout') return TXT.timeout;
    if (err && err.status === 429)     return TXT.rate;
    return TXT.generic;
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (sending) return;                       // çift gönderimi engelle

    if (Store.get() >= CONFIG.MAX_ATTEMPTS) {  // limit dolmuşsa asla gönderme
      renderAttempts();
      return;
    }

    // Bot tuzağı
    if (els.hp.value) { setStatus(TXT.generic, 'error'); return; }

    const raw = els.secret.value;              // Metin AYNEN korunur: trim/değiştirme yok
    const len = raw.trim().length;

    if (!len)                         { setStatus(TXT.empty, 'error'); shake(); els.secret.focus(); return; }
    if (len < CONFIG.MIN_LENGTH)      { setStatus(TXT.short, 'error'); shake(); els.secret.focus(); return; }
    if (navigator.onLine === false)   { setStatus(TXT.offline, 'error'); shake(); return; }

    const used = Store.get();
    const params = {
      message:    raw,
      from_name:  els.name.value.trim() || 'Anonim',
      sent_at:    new Date().toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }),
      attempt_no: used + 1
    };

    setSending(true);
    try {
      await deliver(params);

      // Sadece EmailJS onayladıktan sonra hak düşer.
      const newUsed = Math.min(CONFIG.MAX_ATTEMPTS, Store.get() + 1);
      Store.set(newUsed);

      els.secret.value = '';
      autosize();
      updateCount();
      els.secret.blur();

      els.form.classList.remove('is-sent');
      void els.form.offsetWidth;
      els.form.classList.add('is-sent');
      Particles.burst();

      const left = CONFIG.MAX_ATTEMPTS - newUsed;
      setSending(false);
      renderAttempts();
      setStatus(TXT.success + (left > 0 ? TXT.left(left) : ''), 'success');
    } catch (err) {
      setSending(false);
      renderAttempts();
      setStatus(errorMessage(err), 'error');
      shake();
      if (err && err.code !== 'config') console.error('[EmailJS]', err);
      else console.warn('[Kurulum] script.js içindeki EmailJS ayarlarını doldur.');
    }
  }

  /* -------------------------------------------------------
     10) BAŞLAT
     ------------------------------------------------------- */
  function init() {
    splitTitle();
    renderAttempts();
    autosize();
    updateCount();

    els.form.addEventListener('submit', onSubmit);
    els.secret.addEventListener('input', () => {
      autosize();
      updateCount();
      if (els.status.classList.contains('is-error')) setStatus('');
    });
    els.secret.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        els.form.requestSubmit();
      }
    });
    window.addEventListener('storage', (e) => { if (e.key === CONFIG.STORAGE_KEY) renderAttempts(); });
    window.addEventListener('resize', autosize, { passive: true });

    Particles.start();
    Pointer.start();

    // Sinematik açılış
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      document.body.classList.add('is-ready');
      els.intro.classList.add('is-gone');
      setTimeout(() => els.intro.remove(), 2200);
    };
    const delay = reduceMotion ? 0 : 1500;
    if (document.readyState === 'complete') setTimeout(reveal, delay);
    else window.addEventListener('load', () => setTimeout(reveal, delay), { once: true });
    setTimeout(reveal, 4500); // güvenlik ağı
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();