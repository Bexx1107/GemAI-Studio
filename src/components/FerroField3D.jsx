import { useEffect, useRef } from 'react';

const TWO_PI = Math.PI * 2;
const N = 720;
const RING_SEGS = 96;
const DOT_BUCKETS = 8;

// Precompute immutable Fibonacci sphere & orbital ring geometry once at module load
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const PTS_X = new Float32Array(N);
const PTS_Y = new Float32Array(N);
const PTS_Z = new Float32Array(N);
const PTS_PHI4 = new Float32Array(N);
const PTS_PHI6 = new Float32Array(N);
const PTS_THETA3 = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = GOLDEN * i;
  PTS_X[i] = Math.cos(theta) * r;
  PTS_Y[i] = y;
  PTS_Z[i] = Math.sin(theta) * r;
  const phi = Math.acos(y);
  PTS_PHI4[i] = phi * 4;
  PTS_PHI6[i] = phi * 6;
  PTS_THETA3[i] = theta * 3;
}

const RING_B_X = new Float32Array(RING_SEGS);
const RING_B_Y = new Float32Array(RING_SEGS);
const RING_B_Z = new Float32Array(RING_SEGS);
const RING_C_X = new Float32Array(RING_SEGS);
const RING_C_Y = new Float32Array(RING_SEGS);
const RING_C_Z = new Float32Array(RING_SEGS);
for (let i = 0; i < RING_SEGS; i++) {
  const a = (i / RING_SEGS) * TWO_PI;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  RING_B_X[i] = ca * 1.16;
  RING_B_Y[i] = sa * 0.82 * 1.16;
  RING_B_Z[i] = sa * 0.57 * 1.16;
  RING_C_X[i] = ca * 0.55 * 1.07;
  RING_C_Y[i] = sa * 1.07;
  RING_C_Z[i] = ca * 0.83 * 1.07;
}

/**
 * High-precision minimal 3D Ferrofluid Mercury point-cloud sculpture.
 * Zero per-frame heap allocations, alpha-bucketed batch rendering (8 draw calls instead of 720),
 * cached layout metrics, and automatic pause when tab is hidden.
 */
export default function FerroField3D({ theme = 'dark' }) {
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let w = 0;
    let h = 0;
    let rectLeft = 0;
    let rectTop = 0;
    let rectW = 1;
    let rectH = 1;

    const measureTarget = () => {
      const previews = document.querySelectorAll('.studio-preview');
      for (let i = 0; i < previews.length; i++) {
        const r = previews[i].getBoundingClientRect();
        if (r.width > 120 && r.height > 120) {
          return {
            cx: r.left + r.width * 0.5,
            cy: r.top + r.height * 0.5,
            radius: Math.min(r.width * 0.34, r.height * 0.36, 265),
          };
        }
      }
      const main = document.querySelector('.gem-main');
      if (main) {
        const r = main.getBoundingClientRect();
        if (r.width > 120 && r.height > 120) {
          return {
            cx: r.left + r.width * 0.5,
            cy: r.top + r.height * 0.5,
            radius: Math.min(r.width * 0.28, r.height * 0.34, 260),
          };
        }
      }
      return {
        cx: w * 0.5,
        cy: h * 0.5,
        radius: Math.min(w * 0.24, h * 0.34, 260),
      };
    };

    let targetLayout = { cx: 600, cy: 400, radius: 220 };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      rectLeft = rect.left;
      rectTop = rect.top;
      rectW = Math.max(1, rect.width);
      rectH = Math.max(1, rect.height);
      w = Math.max(1, Math.floor(rectW));
      h = Math.max(1, Math.floor(rectH));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targetLayout = measureTarget();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let curCX = targetLayout.cx;
    let curCY = targetLayout.cy;
    let curR = targetLayout.radius;

    // Gentle cursor parallax using cached rect (zero getBoundingClientRect on pointermove!)
    let targetMX = 0;
    let targetMY = 0;
    let mx = 0;
    let my = 0;
    const onPointerMove = (e) => {
      targetMX = ((e.clientX - rectLeft) / rectW - 0.5) * 2;
      targetMY = ((e.clientY - rectTop) / rectH - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Pre-allocated bucket buffers for zero-GC batched dot rendering
    const bucketX = Array.from({ length: DOT_BUCKETS }, () => new Float32Array(N));
    const bucketY = Array.from({ length: DOT_BUCKETS }, () => new Float32Array(N));
    const bucketR = Array.from({ length: DOT_BUCKETS }, () => new Float32Array(N));
    const bucketLen = new Int32Array(DOT_BUCKETS);

    // Pre-allocated ring projection buffers
    const ringSX = new Float32Array(RING_SEGS + 1);
    const ringSY = new Float32Array(RING_SEGS + 1);
    const ringZ = new Float32Array(RING_SEGS + 1);

    const drawRing = (rxArr, ryArr, rzArr, rotX, rotY, cx, cy, baseRadius, fov, inkRGB, maxAlpha) => {
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      for (let i = 0; i < RING_SEGS; i++) {
        const px = rxArr[i];
        const py = ryArr[i];
        const pz = rzArr[i];
        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;
        const depth = fov / (fov + z2);
        ringSX[i] = cx + x1 * baseRadius * depth;
        ringSY[i] = cy + y2 * baseRadius * depth;
        ringZ[i] = z2;
      }
      ringSX[RING_SEGS] = ringSX[0];
      ringSY[RING_SEGS] = ringSY[0];
      ringZ[RING_SEGS] = ringZ[0];

      // Batch ring into 2 depth passes (back half & front half) = 2 draw calls instead of 96!
      ctx.lineWidth = 0.65;
      ctx.strokeStyle = `rgba(${inkRGB}, ${(maxAlpha * 0.42).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i < RING_SEGS; i++) {
        if (ringZ[i] >= 0) {
          ctx.moveTo(ringSX[i], ringSY[i]);
          ctx.lineTo(ringSX[i + 1], ringSY[i + 1]);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(${inkRGB}, ${maxAlpha.toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i < RING_SEGS; i++) {
        if (ringZ[i] < 0) {
          ctx.moveTo(ringSX[i], ringSY[i]);
          ctx.lineTo(ringSX[i + 1], ringSY[i + 1]);
        }
      }
      ctx.stroke();
    };

    const t0 = performance.now();
    let rafId = 0;
    let frameCount = 0;
    let paused = document.hidden;

    const draw = (now) => {
      if (paused) {
        rafId = 0;
        return;
      }
      frameCount++;
      // Re-measure active preview layout every 24 frames (~2.5Hz) to track sidebar/tab transitions
      if (frameCount % 24 === 0) {
        targetLayout = measureTarget();
      }

      const lerp = reducedMotion ? 1 : 0.1;
      curCX += (targetLayout.cx - curCX) * lerp;
      curCY += (targetLayout.cy - curCY) * lerp;
      curR += (targetLayout.radius - curR) * lerp;

      const t = reducedMotion ? 2.4 : (now - t0) * 0.00048;
      mx += (targetMX - mx) * 0.04;
      my += (targetMY - my) * 0.04;

      const isLight = themeRef.current === 'light';
      const inkRGB = isLight ? '18, 18, 22' : '244, 244, 248';

      ctx.clearRect(0, 0, w, h);

      const cx = curCX;
      const cy = curCY;
      const baseRadius = Math.max(90, curR);
      const fov = 3.6;

      const rotY = t * 0.85 + mx * 0.36;
      const rotX = 0.26 + Math.sin(t * 0.55) * 0.12 - my * 0.28;

      // Whisper-soft radial atmospheric sheen
      const halo = ctx.createRadialGradient(cx, cy, baseRadius * 0.05, cx, cy, baseRadius * 1.45);
      halo.addColorStop(0, `rgba(${inkRGB}, ${isLight ? 0.04 : 0.042})`);
      halo.addColorStop(0.55, `rgba(${inkRGB}, ${isLight ? 0.012 : 0.014})`);
      halo.addColorStop(1, `rgba(${inkRGB}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.45, 0, TWO_PI);
      ctx.fill();

      // Depth-faded ultra-fine orbital rings (4 total stroke calls)
      drawRing(RING_B_X, RING_B_Y, RING_B_Z, rotX - 0.52, rotY + t * 0.24, cx, cy, baseRadius, fov, inkRGB, isLight ? 0.06 : 0.075);
      drawRing(RING_C_X, RING_C_Y, RING_C_Z, rotX + 0.72, rotY - t * 0.18, cx, cy, baseRadius, fov, inkRGB, isLight ? 0.045 : 0.055);

      // Project points into 8 depth/alpha buckets (back-to-front order automatically!)
      bucketLen.fill(0);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const t2 = t * 2.0;
      const t14 = t * 1.4;
      const t16 = t * 1.6;

      for (let i = 0; i < N; i++) {
        const ripple =
          1 +
          0.085 * Math.sin(PTS_PHI4[i] + t2) * Math.cos(PTS_THETA3[i] - t14) +
          0.045 * Math.cos(PTS_PHI6[i] - t16);

        const px = PTS_X[i] * ripple;
        const py = PTS_Y[i] * ripple;
        const pz = PTS_Z[i] * ripple;

        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;

        const depth = fov / (fov + z2);
        const frontness = Math.max(0, Math.min(0.9999, (1.12 - z2) / 2.24));
        const bIdx = (frontness * DOT_BUCKETS) | 0;
        const pos = bucketLen[bIdx]++;
        bucketX[bIdx][pos] = cx + x1 * baseRadius * depth;
        bucketY[bIdx][pos] = cy + y2 * baseRadius * depth;
        bucketR[bIdx][pos] = 0.42 + frontness * 1.05;
      }

      // Render each depth bucket in a single batched path (8 fill calls instead of 720!)
      const baseAlpha = isLight ? 0.032 : 0.035;
      const peakAlpha = isLight ? 0.26 : 0.32;
      for (let b = 0; b < DOT_BUCKETS; b++) {
        const len = bucketLen[b];
        if (len === 0) continue;
        const f = (b + 0.5) / DOT_BUCKETS;
        const alpha = baseAlpha + f * f * peakAlpha;
        ctx.fillStyle = `rgba(${inkRGB}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        const bx = bucketX[b];
        const by = bucketY[b];
        const br = bucketR[b];
        for (let i = 0; i < len; i++) {
          const x = bx[i];
          const y = by[i];
          const r = br[i];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TWO_PI);
        }
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && !reducedMotion && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    rafId = requestAnimationFrame(draw);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  );
}
