import { useEffect, useRef } from 'react';

/**
 * High-precision minimal 3D Ferrofluid Mercury point-cloud sculpture
 * (pure Canvas 2D perspective projection, zero Three.js overhead).
 * Dynamically tracks the visible empty canvas (.studio-preview or .gem-main)
 * and glides smoothly whenever the sidebar collapses/expands or tabs switch.
 */
export default function FerroField3D({ theme = 'dark' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Precompute 720 fine Fibonacci sphere unit vectors
    const N = 720;
    const golden = Math.PI * (3 - Math.sqrt(5));
    const pts = new Array(N);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts[i] = {
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        phi: Math.acos(y),
        theta,
      };
    }

    // Fine orbital rings (96 segments each for razor-smooth curves)
    const RING_SEGS = 96;
    const ringA = [];
    const ringB = [];
    const ringC = [];
    for (let i = 0; i < RING_SEGS; i++) {
      const a = (i / RING_SEGS) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ringA.push({ x: ca, y: 0, z: sa });
      ringB.push({ x: ca, y: sa * 0.82, z: sa * 0.57 });
      ringC.push({ x: ca * 0.55, y: sa, z: ca * 0.83 });
    }

    let w = 0;
    let h = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, Math.floor(rect.width));
      h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Measure the active visible canvas region so the 3D sculpture centers under it
    // and smoothly glides whenever the sidebar toggles or tabs change.
    const measureTarget = () => {
      const previews = document.querySelectorAll('.studio-preview');
      for (const el of previews) {
        const r = el.getBoundingClientRect();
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

    const initTarget = measureTarget();
    let curCX = initTarget.cx;
    let curCY = initTarget.cy;
    let curR = initTarget.radius;

    // Gentle cursor parallax target
    let targetMX = 0;
    let targetMY = 0;
    let mx = 0;
    let my = 0;
    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetMX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetMY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const t0 = performance.now();
    let rafId = 0;
    let frameCount = 0;
    let targetLayout = initTarget;

    const project = (x, y, z, cx, cy, scale, fov) => {
      const depth = fov / (fov + z);
      return {
        sx: cx + x * scale * depth,
        sy: cy + y * scale * depth,
        depth,
        z,
      };
    };

    const rotateXY = (x, y, z, ax, ay) => {
      const cosY = Math.cos(ay);
      const sinY = Math.sin(ay);
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const cosX = Math.cos(ax);
      const sinX = Math.sin(ax);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      return [x1, y2, z2];
    };

    const draw = (now) => {
      frameCount++;
      // Re-measure active preview layout every 6 frames (~10Hz) for zero layout thrash
      if (frameCount % 6 === 0) {
        targetLayout = measureTarget();
      }

      const lerp = reducedMotion ? 1 : 0.1;
      curCX += (targetLayout.cx - curCX) * lerp;
      curCY += (targetLayout.cy - curCY) * lerp;
      curR += (targetLayout.radius - curR) * lerp;

      const t = reducedMotion ? 2.4 : (now - t0) * 0.00048;
      mx += (targetMX - mx) * 0.04;
      my += (targetMY - my) * 0.04;

      const isLight = theme === 'light';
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
      ctx.arc(cx, cy, baseRadius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Depth-faded ultra-fine orbital rings
      const drawRing = (ring, rScale, rxOffset, ryOffset, maxAlpha, withGlint) => {
        ctx.lineWidth = 0.65;
        let prev = null;
        let glintPt = null;
        const glintIdx = Math.floor(((t * 14) % RING_SEGS + RING_SEGS) % RING_SEGS);

        for (let i = 0; i <= ring.length; i++) {
          const idx = i % ring.length;
          const p = ring[idx];
          const [rx, ry, rz] = rotateXY(p.x * rScale, p.y * rScale, p.z * rScale, rotX + rxOffset, rotY + ryOffset);
          const pr = project(rx, ry, rz, cx, cy, baseRadius, fov);
          if (withGlint && i === glintIdx) glintPt = pr;
          if (prev) {
            const zMid = (prev.z + pr.z) * 0.5;
            const front = Math.max(0, Math.min(1, (1.3 - zMid) / 2.6));
            const a = maxAlpha * (0.28 + front * 0.72);
            ctx.strokeStyle = `rgba(${inkRGB}, ${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(prev.sx, prev.sy);
            ctx.lineTo(pr.sx, pr.sy);
            ctx.stroke();
          }
          prev = pr;
        }

        if (glintPt) {
          const front = Math.max(0, Math.min(1, (1.3 - glintPt.z) / 2.6));
          ctx.fillStyle = `rgba(${inkRGB}, ${(0.18 + front * 0.42).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(glintPt.sx, glintPt.sy, 1.1 + front * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawRing(ringB, 1.16, -0.52, t * 0.24, isLight ? 0.06 : 0.075, false);
      drawRing(ringC, 1.07, 0.72, -t * 0.18, isLight ? 0.045 : 0.055, false);

      // Project & depth-sort fine ferrofluid sphere points
      const projected = new Array(N);
      for (let i = 0; i < N; i++) {
        const p = pts[i];
        // Subtle harmonic ferrofluid breathing
        const ripple =
          1 +
          0.085 * Math.sin(p.phi * 4 + t * 2.0) * Math.cos(p.theta * 3 - t * 1.4) +
          0.045 * Math.cos(p.phi * 6 - t * 1.6);

        const [rx, ry, rz] = rotateXY(p.x * ripple, p.y * ripple, p.z * ripple, rotX, rotY);
        projected[i] = project(rx, ry, rz, cx, cy, baseRadius, fov);
      }

      projected.sort((a, b) => b.z - a.z);

      // Render fine depth-cued pinpoint dots
      for (let i = 0; i < N; i++) {
        const pr = projected[i];
        const frontness = Math.max(0, Math.min(1, (1.12 - pr.z) / 2.24));
        const dotR = 0.42 + frontness * 1.05;
        const alpha = (isLight ? 0.032 : 0.035) + frontness * frontness * (isLight ? 0.26 : 0.32);

        ctx.fillStyle = `rgba(${inkRGB}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-screen h-screen pointer-events-none"
      style={{ zIndex: 1 }}
    />
  );
}
