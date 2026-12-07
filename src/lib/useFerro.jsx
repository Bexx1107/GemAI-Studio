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
      if (nodes.length !== blobs.length) return;
      const pr = pool.getBoundingClientRect();
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const b = blobs[i];
        const r = node.getBoundingClientRect();
        b.style.left = `${r.left - pr.left}px`;
        b.style.top = `${r.top - pr.top}px`;
        b.style.width = `${r.width}px`;
        b.style.height = `${r.height}px`;
        b.style.borderRadius = getComputedStyle(node).borderRadius || '999px';

        const isSolid =
          node.classList.contains('is-active') ||
          node.classList.contains('ff-btn-primary') ||
          node.classList.contains('ff-solid');
        const isDanger =
          node.classList.contains('is-danger') ||
          node.classList.contains('ff-btn-danger');
        const isGhost =
          (node.classList.contains('ff-menu-item') || node.classList.contains('ff-btn-ghost')) &&
          !isDanger;

        b.classList.toggle('is-solid', isSolid);
        b.classList.toggle('is-danger', isDanger);
        b.classList.toggle('is-ghost', isGhost);
        b.classList.toggle('is-disabled', Boolean(node.disabled));
      }
    };

    const initFresh = () => {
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

      // Always re-sync already-initialized pools (handles programmatic state changes & React effect re-runs)
      for (const pool of allPools) {
        if (pool.dataset.ffInit) {
          syncPoolBlobs(pool);
        }
      }

      // Wire cursor-tracked liquid mercury specular sheen on any new .studio-card / .ff-surface
      const surfaces = [...root.querySelectorAll('.studio-card, .ff-surface, .ff-pool-card')].filter(
        (el) => !el.dataset.ffSheen
      );
      surfaces.forEach((el) => {
        el.dataset.ffSheen = '1';
        el.addEventListener('pointermove', (e) => {
          const r = el.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * 100;
          const py = ((e.clientY - r.top) / r.height) * 100;
          el.style.setProperty('--sx', `${px.toFixed(1)}%`);
          el.style.setProperty('--sy', `${py.toFixed(1)}%`);
        });
      });
    };

    initFresh();

    // Watch for newly mounted tabs/modals AND programmatic class/disabled state changes on [data-ff-drop]
    let timer = null;
    const dirtyPools = new Set();
    const mo = new MutationObserver((mutations) => {
      let hasChildChange = false;
      for (const m of mutations) {
        if (m.type === 'childList') {
          hasChildChange = true;
        } else if (m.type === 'attributes' && m.target instanceof Element) {
          // Ignore mutations on the liquid layer itself to avoid loops
          if (m.target.closest('.ff-liquid-layer')) continue;
          const pool = m.target.closest('[data-ff-pool]');
          if (pool && pool.dataset.ffInit) {
            dirtyPools.add(pool);
          }
        }
      }
      if (!hasChildChange && dirtyPools.size === 0) return;
      if (timer) return;
      timer = requestAnimationFrame(() => {
        timer = null;
        initFresh();
        if (dirtyPools.size > 0) {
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
      if (timer) cancelAnimationFrame(timer);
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
