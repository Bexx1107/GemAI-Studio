// Pack 09 — Ferrofluid & Liquid Mercury Physics Engine
// 1. Live SVG-filtered metaball pools across all 12 sections (probe bridging + click splashes)
// 2. Subtle magnetic attraction (controls lean 2-3px toward cursor on hover)
// 3. Cursor-tracked liquid mercury specular sheen across cards, dialogs, tables, forms & pricing
// 4. Velocity-stretching mercury slider thumb
// 5. Sticky 100vh magnetic field canvas

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initFerroPools(root) {
  const pools = [];

  root.querySelectorAll('[data-ff-pool]').forEach((pool) => {
    const layer = document.createElement('div');
    layer.className = 'ff-liquid-layer';
    layer.setAttribute('aria-hidden', 'true');

    const probe = document.createElement('span');
    probe.className = 'ff-probe';
    layer.appendChild(probe);

    const hoverPill = document.createElement('span');
    hoverPill.className = 'ff-hover-pill';
    layer.appendChild(hoverPill);

    const isMenuPool = pool.classList.contains('ff-menu');
    const nodes = [...pool.querySelectorAll(':scope [data-ff-drop]')].filter(
      (n) => n.closest('[data-ff-pool]') === pool
    );

    const blobs = nodes.map((node) => {
      const b = document.createElement('span');
      b.className = 'ff-blob';
      if (node.dataset.ffTone === 'surface') {
        b.classList.add('is-surface');
      }
      layer.appendChild(b);
      return { node, b };
    });

    pool.prepend(layer);

    const state = {
      pool,
      layer,
      probe,
      hoverPill,
      isMenuPool,
      blobs,
      tx: -100,
      ty: -100,
      cx: -100,
      cy: -100,
      scale: 0,
      tScale: 0,
      hx: 0,
      hy: 0,
      hw: 0,
      hh: 0,
      thx: 0,
      thy: 0,
      thw: 0,
      thh: 0,
      hRadius: '10px',
      hActive: false,
      hInit: false,
      splashes: [],
    };

    const syncBlobs = () => {
      const pr = pool.getBoundingClientRect();
      for (const item of state.blobs) {
        const r = item.node.getBoundingClientRect();
        item.b.style.left = `${r.left - pr.left}px`;
        item.b.style.top = `${r.top - pr.top}px`;
        item.b.style.width = `${r.width}px`;
        item.b.style.height = `${r.height}px`;
        item.b.style.borderRadius = getComputedStyle(item.node).borderRadius || '999px';

        const isSolid =
          item.node.classList.contains('is-active') ||
          item.node.classList.contains('ff-btn-primary') ||
          item.node.classList.contains('ff-solid');
        const isDanger =
          item.node.classList.contains('is-danger') ||
          item.node.classList.contains('ff-btn-danger');
        const isGhost =
          (item.node.classList.contains('ff-menu-item') || item.node.classList.contains('ff-btn-ghost')) &&
          !isDanger;

        item.b.classList.toggle('is-solid', isSolid);
        item.b.classList.toggle('is-danger', isDanger);
        item.b.classList.toggle('is-ghost', isGhost);
        item.b.classList.toggle('is-disabled', Boolean(item.node.disabled));
      }
    };

    syncBlobs();
    new ResizeObserver(syncBlobs).observe(pool);
    pool.addEventListener('click', () => requestAnimationFrame(syncBlobs));

    if (!reducedMotion) {
      pool.addEventListener('pointermove', (e) => {
        const pr = pool.getBoundingClientRect();
        state.tx = e.clientX - pr.left;
        state.ty = e.clientY - pr.top;
        // Menus use the gliding liquid highlight pill instead of a raw dot probe
        state.tScale = state.isMenuPool ? 0 : 1;

        const ghostTarget = e.target.closest('.ff-menu-item:not(.is-danger), .ff-btn-ghost');
        if (ghostTarget && ghostTarget.closest('[data-ff-pool]') === pool) {
          const gr = ghostTarget.getBoundingClientRect();
          state.thx = gr.left - pr.left;
          state.thy = gr.top - pr.top;
          state.thw = gr.width;
          state.thh = gr.height;
          state.hRadius = getComputedStyle(ghostTarget).borderRadius || '10px';
          if (!state.hInit) {
            state.hx = state.thx;
            state.hy = state.thy;
            state.hw = state.thw;
            state.hh = state.thh;
            state.hInit = true;
          }
          state.hActive = true;
          // Suppress raw dot probe while gliding pill is active over ghost controls
          state.tScale = 0;
        } else {
          state.hActive = false;
        }
      });

      pool.addEventListener('pointerleave', () => {
        state.tScale = 0;
        state.hActive = false;
        state.hInit = false;
      });

      pool.addEventListener('pointerdown', (e) => {
        const pr = pool.getBoundingClientRect();
        const ox = e.clientX - pr.left;
        const oy = e.clientY - pr.top;
        for (let i = 0; i < 4; i++) {
          const ang = (Math.PI * 2 * i) / 4 + Math.random() * 0.8;
          const sp = document.createElement('span');
          sp.className = 'ff-splash';
          layer.appendChild(sp);
          state.splashes.push({
            el: sp,
            x: ox,
            y: oy,
            vx: Math.cos(ang) * (2.6 + Math.random() * 1.8),
            vy: Math.sin(ang) * (2.6 + Math.random() * 1.8),
            life: 1,
          });
        }
      });
    }

    pools.push(state);
  });

  // Cursor-tracked liquid mercury specular sheen on cards, dialogs, menus, table rows, accordions, forms, banners
  if (!reducedMotion) {
    root.querySelectorAll('.ff-surface, .ff-pool-card, .ff-table tbody tr').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * 100;
        const py = ((e.clientY - r.top) / r.height) * 100;
        el.style.setProperty('--sx', `${px.toFixed(1)}%`);
        el.style.setProperty('--sy', `${py.toFixed(1)}%`);
      });
    });
  }

  if (reducedMotion || pools.length === 0) return;

  function step() {
    for (const s of pools) {
      if (s.cx < -50 && s.tx > -50) {
        s.cx = s.tx;
        s.cy = s.ty;
      }
      s.cx += (s.tx - s.cx) * 0.24;
      s.cy += (s.ty - s.cy) * 0.24;
      s.scale += (s.tScale - s.scale) * 0.2;

      if (s.scale > 0.02) {
        s.probe.style.opacity = '1';
        s.probe.style.transform = `translate3d(${(s.cx - 12).toFixed(1)}px, ${(s.cy - 12).toFixed(1)}px, 0) scale(${s.scale.toFixed(3)})`;
      } else {
        s.probe.style.opacity = '0';
      }

      if (s.hActive) {
        s.hx += (s.thx - s.hx) * 0.24;
        s.hy += (s.thy - s.hy) * 0.24;
        s.hw += (s.thw - s.hw) * 0.24;
        s.hh += (s.thh - s.hh) * 0.24;
        s.hoverPill.style.opacity = '1';
        s.hoverPill.style.width = `${s.hw.toFixed(1)}px`;
        s.hoverPill.style.height = `${s.hh.toFixed(1)}px`;
        s.hoverPill.style.borderRadius = s.hRadius;
        s.hoverPill.style.transform = `translate3d(${s.hx.toFixed(1)}px, ${s.hy.toFixed(1)}px, 0)`;
      } else {
        s.hoverPill.style.opacity = '0';
      }

      for (let i = s.splashes.length - 1; i >= 0; i--) {
        const sp = s.splashes[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.9;
        sp.vy *= 0.9;
        sp.life -= 0.045;
        if (sp.life <= 0) {
          sp.el.remove();
          s.splashes.splice(i, 1);
        } else {
          sp.el.style.transform = `translate3d(${(sp.x - 7).toFixed(1)}px, ${(sp.y - 7).toFixed(1)}px, 0) scale(${sp.life.toFixed(2)})`;
        }
      }
    }
    requestAnimationFrame(step);
  }

  requestAnimationFrame(step);
}

export function initFerroBackground() {
  document.querySelectorAll('canvas[data-ferro-canvas]').forEach((canvas) => {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const isDark = canvas.dataset.ferroCanvas === 'dark';
    const bg = isDark ? '#060608' : '#ecece7';
    const beadRGB = isDark ? '220, 224, 235' : '24, 24, 28';

    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const nodes = Array.from({ length: 46 }, (_, i) => ({
      bx: ((i * 73) % 100) / 100,
      by: ((i * 41 + 17) % 100) / 100,
      r: 1.2 + (i % 4) * 0.55,
      phase: i * 0.45,
    }));

    let mx = -999;
    let my = -999;

    if (!reducedMotion) {
      canvas.parentElement.addEventListener(
        'pointermove',
        (e) => {
          const rect = canvas.getBoundingClientRect();
          mx = e.clientX - rect.left;
          my = e.clientY - rect.top;
        },
        { passive: true }
      );
      canvas.parentElement.addEventListener('pointerleave', () => {
        mx = -999;
        my = -999;
      });
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, Math.floor(rect.width));
      h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    new ResizeObserver(resize).observe(canvas);

    function draw(now) {
      const t = now * 0.0008;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(18,18,22,0.045)';
      ctx.lineWidth = 1;
      for (let y = 80; y < h; y += 130) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const dy = Math.sin(x * 0.008 + t + y * 0.01) * 10;
          if (x === 0) ctx.moveTo(x, y + dy);
          else ctx.lineTo(x, y + dy);
        }
        ctx.stroke();
      }

      for (const n of nodes) {
        let px = n.bx * w + Math.sin(t + n.phase) * 8;
        let py = n.by * h + Math.cos(t * 0.8 + n.phase) * 8;
        if (mx > -500) {
          const dx = mx - px;
          const dy = my - py;
          const d = Math.hypot(dx, dy);
          if (d < 180 && d > 1) {
            const pull = (1 - d / 180) * 26;
            px += (dx / d) * pull;
            py += (dy / d) * pull;
          }
        }
        ctx.fillStyle = `rgba(${beadRGB}, ${isDark ? 0.14 : 0.12})`;
        ctx.beginPath();
        ctx.arc(px, py, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        requestAnimationFrame(draw);
      }
    }

    requestAnimationFrame(draw);
  });
}
