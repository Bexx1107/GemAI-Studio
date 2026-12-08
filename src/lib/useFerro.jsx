import { useEffect } from 'react';
import { initFerroPools, initFerroBackground } from '../../ui/ferrofluid-mercury/ferro.js';

/**
 * Exact SVG alpha-threshold metaball filters from Pack 09 (Ferrofluid Mercury).
 * Applied ONLY to .ff-liquid-layer (never text/icons).
 */
export function FerroSVGFilters() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
      <defs>
        <filter id="goo-mercury" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4.5" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -7"
            result="goo"
          />
          <feGaussianBlur in="goo" stdDeviation="0.45" />
        </filter>
        <filter id="goo-tight" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.4" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 15 -6.5"
            result="goo"
          />
          <feGaussianBlur in="goo" stdDeviation="0.4" />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * Automatically initializes Pack 09 Ferrofluid metaball pools on every [data-ff-pool]
 * (including lazily mounted tabs & modals) AND wires cursor-tracked mercury specular sheen
 * onto all .ff-surface / .studio-card elements.
 */
export function useFerroPools(rootRef, deps = []) {
  useEffect(() => {
    const root = document.body;
    if (!root) return;

    const syncPoolBlobs = (pool) => {
      const layer = pool.querySelector(':scope > .ff-liquid-layer');
      if (!layer) return;
      const nodes = [...pool.querySelectorAll(':scope [data-ff-drop]')].filter(
        (n) => n.closest('[data-ff-pool]') === pool
      );
      const blobs = [...layer.querySelectorAll(':scope > .ff-blob')];
      if (nodes.length !== blobs.length || nodes.length === 0) return;

      // Batch ALL layout reads before ANY style writes to prevent layout thrashing
      const pr = pool.getBoundingClientRect();
      if (pr.width === 0 && pr.height === 0) return; // hidden tab — skip completely!
      const rects = new Array(nodes.length);
      const radii = new Array(nodes.length);
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        rects[i] = node.getBoundingClientRect();
        if (!node.dataset.ffRadius) {
          node.dataset.ffRadius = getComputedStyle(node).borderRadius || '999px';
        }
        radii[i] = node.dataset.ffRadius;
      }

      // Now perform all DOM writes in a single pass
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const b = blobs[i];
        const r = rects[i];
        b.style.left = `${r.left - pr.left}px`;
        b.style.top = `${r.top - pr.top}px`;
        b.style.width = `${r.width}px`;
        b.style.height = `${r.height}px`;
        b.style.borderRadius = radii[i];

        const cl = node.classList;
        const isSolid =
          cl.contains('is-active') ||
          cl.contains('ff-btn-primary') ||
          cl.contains('ff-solid');
        const isDanger =
          cl.contains('is-danger') ||
          cl.contains('ff-btn-danger');
        const isGhost =
          (cl.contains('ff-menu-item') || cl.contains('ff-btn-ghost')) &&
          !isDanger;

        b.classList.toggle('is-solid', isSolid);
        b.classList.toggle('is-danger', isDanger);
        b.classList.toggle('is-ghost', isGhost);
        b.classList.toggle('is-disabled', Boolean(node.disabled));
      }
    };

    const initFresh = (syncExisting = true) => {
      const allPools = [...root.querySelectorAll('[data-ff-pool]')];
      const freshPools = allPools.filter((p) => !p.dataset.ffInit);
      if (freshPools.length > 0) {
        freshPools.forEach((p) => { p.dataset.ffInit = '1'; });
        const proxyRoot = {
          querySelectorAll: (sel) => {
            if (sel === '[data-ff-pool]') return freshPools;
            return [];
          },
        };
        initFerroPools(proxyRoot);
      }

      if (syncExisting) {
        for (let i = 0; i < allPools.length; i++) {
          const pool = allPools[i];
          if (pool.dataset.ffInit) syncPoolBlobs(pool);
        }
      }
    };

    initFresh(true);

    // Single delegated passive pointermove with rAF coalescing for mercury card sheen
    let sheenRaf = 0;
    let lastSheenEvent = null;
    const onPointerMoveSheen = (e) => {
      lastSheenEvent = e;
      if (sheenRaf) return;
      sheenRaf = requestAnimationFrame(() => {
        sheenRaf = 0;
        const ev = lastSheenEvent;
        lastSheenEvent = null;
        if (!ev || !(ev.target instanceof Element)) return;
        const card = ev.target.closest('.studio-card, .ff-surface, .ff-pool-card');
        if (!card) return;
        const r = card.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const px = ((ev.clientX - r.left) / r.width) * 100;
        const py = ((ev.clientY - r.top) / r.height) * 100;
        card.style.setProperty('--sx', `${px.toFixed(1)}%`);
        card.style.setProperty('--sy', `${py.toFixed(1)}%`);
      });
    };
    root.addEventListener('pointermove', onPointerMoveSheen, { passive: true });

    const nodeAffectsFerro = (node) => {
      if (!(node instanceof Element)) return false;
      if (node.matches('[data-ff-pool], [data-ff-drop]')) return true;
      if (node.closest('[data-ff-ignore]')) return false;
      return Boolean(node.querySelector('[data-ff-pool], [data-ff-drop]'));
    };

    // Watch ONLY for ferro-relevant mounts/unmounts and class/disabled changes on [data-ff-drop]
    let timer = null;
    let pendingFullSync = false;
    const dirtyPools = new Set();
    const mo = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'childList') {
          if (m.target instanceof Element && m.target.closest('[data-ff-ignore], .ff-liquid-layer')) continue;
          for (let j = 0; j < m.addedNodes.length; j++) {
            if (nodeAffectsFerro(m.addedNodes[j])) {
              pendingFullSync = true;
              break;
            }
          }
          if (!pendingFullSync) {
            for (let j = 0; j < m.removedNodes.length; j++) {
              if (nodeAffectsFerro(m.removedNodes[j])) {
                pendingFullSync = true;
                break;
              }
            }
          }
        } else if (m.type === 'attributes' && m.target instanceof Element) {
          if (m.target.closest('.ff-liquid-layer, [data-ff-ignore]')) continue;
          const pool = m.target.closest('[data-ff-pool]');
          if (pool && pool.dataset.ffInit) {
            dirtyPools.add(pool);
          }
        }
      }
      if (!pendingFullSync && dirtyPools.size === 0) return;
      if (timer) return;
      timer = requestAnimationFrame(() => {
        timer = null;
        if (pendingFullSync) {
          pendingFullSync = false;
          dirtyPools.clear();
          initFresh(true);
        } else if (dirtyPools.size > 0) {
          dirtyPools.forEach((pool) => syncPoolBlobs(pool));
          dirtyPools.clear();
        }
      });
    });
    mo.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'disabled'],
    });

    return () => {
      mo.disconnect();
      root.removeEventListener('pointermove', onPointerMoveSheen);
      if (timer) cancelAnimationFrame(timer);
      if (sheenRaf) cancelAnimationFrame(sheenRaf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Initializes the sticky magnetic field canvas for the active theme.
 */
export function useFerroCanvas(canvasRef, theme) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.dataset.ferroCanvas = theme === 'light' ? 'light' : 'dark';
    initFerroBackground(canvas, theme === 'light' ? 'light' : 'dark');
  }, [canvasRef, theme]);
}
