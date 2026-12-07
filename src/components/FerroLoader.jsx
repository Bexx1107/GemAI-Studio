import { useEffect, useRef, useState } from 'react';

/**
 * Ferrofluid Dot-Matrix Magnetic Field Skeleton Loader
 * Renders a crisp high-DPI dot-matrix grid whose dots coalesce, swell,
 * and ripple around orbiting magnetic attractors in Obsidian Dark or Silver Mercury Light.
 */
export default function FerroLoader({
  aspectClass = 'aspect-video',
  aspectRatio,
  label = 'Synthesizing',
  prompt = '',
  className = '',
  compact = false,
}) {
  const canvasRef = useRef(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => {
      setElapsed((performance.now() - start) / 1000);
    }, 100);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pitch = compact ? 12 : 15;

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

    const t0 = performance.now();

    const draw = (now) => {
      const t = reducedMotion ? 1.2 : (now - t0) * 0.001;
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';

      ctx.clearRect(0, 0, w, h);

      // Subtle radial field vignette
      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      if (isLight) {
        bgGrad.addColorStop(0, 'rgba(244, 244, 240, 0.95)');
        bgGrad.addColorStop(1, 'rgba(224, 224, 217, 0.98)');
      } else {
        bgGrad.addColorStop(0, 'rgba(20, 20, 25, 0.96)');
        bgGrad.addColorStop(1, 'rgba(8, 8, 11, 0.98)');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Three orbiting magnetic poles (Lissajous ferrofluid attractors)
      const poles = [
        {
          x: w * (0.5 + 0.27 * Math.cos(t * 0.75)),
          y: h * (0.5 + 0.24 * Math.sin(t * 0.95)),
          r: Math.min(w, h) * 0.42,
        },
        {
          x: w * (0.5 + 0.3 * Math.cos(t * 0.52 + 2.1)),
          y: h * (0.5 + 0.28 * Math.sin(t * 0.68 + 1.3)),
          r: Math.min(w, h) * 0.36,
        },
        {
          x: w * (0.5 + 0.2 * Math.sin(t * 1.15 + 4.0)),
          y: h * (0.5 + 0.22 * Math.cos(t * 0.82 + 0.7)),
          r: Math.min(w, h) * 0.3,
        },
      ];

      const cols = Math.ceil(w / pitch) + 1;
      const rows = Math.ceil(h / pitch) + 1;
      const offsetX = (w - (cols - 1) * pitch) * 0.5;
      const offsetY = (h - (rows - 1) * pitch) * 0.5;
      const dotRGB = isLight ? '17, 17, 20' : '240, 240, 244';

      for (let row = 0; row < rows; row++) {
        const gy = offsetY + row * pitch;
        for (let col = 0; col < cols; col++) {
          const gx = offsetX + col * pitch;

          let field = 0;
          let pullX = 0;
          let pullY = 0;

          for (let p = 0; p < poles.length; p++) {
            const pole = poles[p];
            const dx = pole.x - gx;
            const dy = pole.y - gy;
            const distSq = dx * dx + dy * dy;
            const radSq = pole.r * pole.r;
            if (distSq < radSq) {
              const norm = 1 - Math.sqrt(distSq) / pole.r;
              const influence = norm * norm;
              field += influence;
              const pull = influence * 4.2;
              const dist = Math.sqrt(distSq) + 0.001;
              pullX += (dx / dist) * pull;
              pullY += (dy / dist) * pull;
            }
          }

          // Subtle travelling wave so even outer dots feel alive
          const wave = (Math.sin(gx * 0.025 + gy * 0.02 - t * 2.1) + 1) * 0.5;
          const intensity = Math.min(1, field * 0.85 + wave * 0.14);

          const radius = 0.85 + intensity * (compact ? 2.1 : 2.8);
          const alpha = 0.12 + intensity * (isLight ? 0.76 : 0.82);

          ctx.fillStyle = `rgba(${dotRGB}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(gx + pullX, gy + pullY, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [compact]);

  return (
    <div
      className={`relative overflow-hidden select-none ${aspectRatio ? '' : aspectClass} ${className}`}
      style={{
        ...(aspectRatio ? { aspectRatio } : {}),
        border: '1px solid var(--edge)',
        background: 'var(--ground)',
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" aria-hidden="true" />

      {/* Minimal Ferrofluid Telemetry HUD */}
      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 pointer-events-none">
        <div
          className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full backdrop-blur-md"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--edge-strong)',
            boxShadow: 'inset 0 1px 0 var(--spec-top)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full animate-pulse"
            style={{ background: 'var(--fg)' }}
          />
          <span
            className="text-[10px] font-semibold uppercase tracking-widest"
            style={{ fontFamily: 'var(--font-mono)', color: 'var(--fg)' }}
          >
            {label}
          </span>
          <span
            className="text-[10px] tabular-nums"
            style={{ fontFamily: 'var(--font-mono)', color: 'var(--fg-muted)' }}
          >
            {elapsed.toFixed(1)}s
          </span>
        </div>

        {prompt && !compact && (
          <div
            className="hidden sm:block max-w-[55%] truncate px-2.5 py-1 rounded-full text-[10.5px] backdrop-blur-md"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--edge)',
              color: 'var(--fg-muted)',
            }}
          >
            {prompt}
          </div>
        )}
      </div>
    </div>
  );
}
