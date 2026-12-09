import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Eye, EyeOff, RotateCcw, ArrowUp, ArrowDown, FlipHorizontal2, Trash2,
  Download, FolderArchive, Upload, Plus, Sparkles
} from 'lucide-react';
import {
  ImageUpload, ErrorBanner, StudioPrimaryButton, StudioResolutionPicker, StudioThinkingPicker, getThinkingConfig
} from '../Shared';
import FerroLoader from '../FerroLoader';
import { generateImage } from '../../lib/gemini';
import { detectAspectRatio, downloadLayersZip, imageToDataUrl, resizeImage } from '../../lib/imageUtils';
import { usePersistedImage, usePersistedLargeState, usePersistedState } from '../../lib/usePersistedState';

const DECOMPOSE_PROMPT_BASE = `Decompose the attached image into 3 to 6 separate, full-canvas, pixel-aligned RGBA PNG layers strictly keeping every element at its EXACT original pixel coordinates, perspective, and scale (never crop, zoom, or re-center any layer):
- Layer 0 (Background): The clean, fully inpainted background environment with all movable foreground subjects, people, vehicles, and props cleanly removed and seamlessly filled in behind them.
- Layers 1..N (Foreground Objects): Each distinct logical subject, person, prop, or foreground element isolated onto its own full-canvas transparent RGBA PNG layer with crisp silhouette edges and clean alpha transparency.`;

// ─── Offscreen Alpha Analysis (Tight Bounding Box + Fast Hit-Test Mask) ───
function loadImageEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function analyzeLayerImage(base64, mimeType = 'image/png', isBackground = false) {
  const img = await loadImageEl(imageToDataUrl(base64, mimeType));
  const natW = img.naturalWidth || 1280;
  const natH = img.naturalHeight || 720;

  if (isBackground) {
    return {
      natW,
      natH,
      bounds: { x: 0, y: 0, w: 1, h: 1 },
      mask: null,
      mw: 0,
      mh: 0,
      imgEl: img,
    };
  }

  const mw = 256;
  const mh = Math.max(1, Math.round((natH / natW) * mw));
  const c = document.createElement('canvas');
  c.width = mw;
  c.height = mh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, mw, mh);
  const data = ctx.getImageData(0, 0, mw, mh).data;
  const mask = new Uint8Array(mw * mh);

  let minX = mw, minY = mh, maxX = -1, maxY = -1;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const a = data[(y * mw + x) * 4 + 3];
      if (a > 24) {
        mask[y * mw + x] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bounds = maxX >= minX && maxY >= minY
    ? {
        x: minX / mw,
        y: minY / mh,
        w: Math.max(0.03, (maxX - minX + 1) / mw),
        h: Math.max(0.03, (maxY - minY + 1) / mh),
      }
    : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };

  return { natW, natH, bounds, mask, mw, mh, imgEl: img };
}

// ─── Flatten Visible Stage Layers into a Full-Resolution Composite PNG ───
async function compositeStageToBase64(layers, metaMap, canvasW, canvasH) {
  const c = document.createElement('canvas');
  c.width = canvasW;
  c.height = canvasH;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, canvasW, canvasH);

  for (const layer of layers) {
    if (!layer.visible) continue;
    const meta = metaMap[layer.id];
    const img = meta?.imgEl || await loadImageEl(imageToDataUrl(layer.base64, layer.mimeType));
    const b = meta?.bounds || { x: 0, y: 0, w: 1, h: 1 };
    const pivotX = (b.x + b.w * 0.5) * canvasW;
    const pivotY = (b.y + b.h * 0.5) * canvasH;

    ctx.save();
    ctx.translate(pivotX + layer.dx * canvasW, pivotY + layer.dy * canvasH);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.scale(layer.scale * (layer.flipX ? -1 : 1), layer.scale);
    ctx.translate(-pivotX, -pivotY);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);
    ctx.restore();
  }

  const dataUrl = c.toDataURL('image/png');
  return { base64: dataUrl.split(',')[1], mimeType: 'image/png', dataUrl };
}

// ─── Interactive Direct-Manipulation Stage Viewport ──────────────────────
function StageViewport({
  layers,
  metaMap,
  canvasDims,
  selectedId,
  setSelectedId,
  updateLayer,
}) {
  const stageRef = useRef(null);
  const dragStateRef = useRef(null);

  // Convert normalized stage pointer (0..1) into layer's un-transformed pixel space & test alpha mask
  const hitTestLayer = useCallback((nx, ny, layer) => {
    if (!layer.visible || layer.locked) return false;
    const meta = metaMap[layer.id];
    if (!meta) return false;
    const b = meta.bounds;
    const px = b.x + b.w * 0.5;
    const py = b.y + b.h * 0.5;

    // Invert translate
    let lx = nx - (px + layer.dx);
    let ly = ny - (py + layer.dy);

    // Account for aspect ratio during rotation inversion
    const aspect = canvasDims.w / Math.max(1, canvasDims.h);
    const rad = (-layer.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rx = (lx * aspect * cos - ly * sin) / aspect;
    const ry = lx * aspect * sin + ly * cos;

    // Invert scale & flip
    const sx = layer.scale * (layer.flipX ? -1 : 1);
    const sy = layer.scale;
    const ux = rx / (sx || 1) + px;
    const uy = ry / (sy || 1) + py;

    if (ux < 0 || ux > 1 || uy < 0 || uy > 1) return false;
    if (!meta.mask) return true; // background layer

    const mx = Math.min(meta.mw - 1, Math.max(0, Math.floor(ux * meta.mw)));
    const my = Math.min(meta.mh - 1, Math.max(0, Math.floor(uy * meta.mh)));
    return meta.mask[my * meta.mw + mx] === 1;
  }, [metaMap, canvasDims]);

  const onStagePointerDown = (e) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    // Top-down alpha hit test (skip background unless nothing else hit)
    let hit = null;
    for (let i = layers.length - 1; i >= 0; i--) {
      if (hitTestLayer(nx, ny, layers[i])) {
        hit = layers[i];
        break;
      }
    }

    if (!hit) {
      setSelectedId(null);
      return;
    }

    setSelectedId(hit.id);
    if (hit.locked) return;

    dragStateRef.current = {
      mode: 'move',
      layerId: hit.id,
      startX: e.clientX,
      startY: e.clientY,
      origDx: hit.dx,
      origDy: hit.dy,
      rect,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const startHandleDrag = (e, mode, layer) => {
    e.stopPropagation();
    const el = stageRef.current;
    if (!el || layer.locked) return;
    const rect = el.getBoundingClientRect();
    const meta = metaMap[layer.id];
    const b = meta?.bounds || { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    const cx = rect.left + (b.x + b.w * 0.5 + layer.dx) * rect.width;
    const cy = rect.top + (b.y + b.h * 0.5 + layer.dy) * rect.height;

    dragStateRef.current = {
      mode,
      layerId: layer.id,
      cx,
      cy,
      startDist: Math.max(12, Math.hypot(e.clientX - cx, e.clientY - cy)),
      startAngle: Math.atan2(e.clientY - cy, e.clientX - cx),
      origScale: layer.scale,
      origRot: layer.rotation,
      rect,
    };
    stageRef.current?.setPointerCapture?.(e.pointerId);
  };

  const onStagePointerMove = (e) => {
    const st = dragStateRef.current;
    if (!st) return;
    if (st.mode === 'move') {
      const dx = st.origDx + (e.clientX - st.startX) / st.rect.width;
      const dy = st.origDy + (e.clientY - st.startY) / st.rect.height;
      updateLayer(st.layerId, { dx, dy });
    } else if (st.mode === 'scale') {
      const curDist = Math.max(8, Math.hypot(e.clientX - st.cx, e.clientY - st.cy));
      const nextScale = Math.max(0.15, Math.min(3.5, st.origScale * (curDist / st.startDist)));
      updateLayer(st.layerId, { scale: nextScale });
    } else if (st.mode === 'rotate') {
      const curAngle = Math.atan2(e.clientY - st.cy, e.clientX - st.cx);
      const deg = st.origRot + ((curAngle - st.startAngle) * 180) / Math.PI;
      updateLayer(st.layerId, { rotation: deg });
    }
  };

  const onStagePointerUp = () => {
    dragStateRef.current = null;
  };

  const selectedLayer = layers.find((l) => l.id === selectedId) || null;
  const selectedMeta = selectedLayer ? metaMap[selectedLayer.id] : null;

  return (
    <div
      ref={stageRef}
      className="relative w-full rounded-[20px] overflow-hidden select-none gem-checkerboard mx-auto"
      style={{
        aspectRatio: `${canvasDims.w} / ${canvasDims.h}`,
        maxHeight: '72vh',
        border: '1px solid var(--edge-strong)',
        cursor: dragStateRef.current?.mode === 'move' ? 'grabbing' : 'default',
      }}
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerUp}
    >
      {/* Render all visible layers with per-object pivot transforms */}
      {layers.map((layer) => {
        if (!layer.visible) return null;
        const meta = metaMap[layer.id];
        const b = meta?.bounds || { x: 0, y: 0, w: 1, h: 1 };
        const ox = (b.x + b.w * 0.5) * 100;
        const oy = (b.y + b.h * 0.5) * 100;
        const transform = `translate(${(layer.dx * 100).toFixed(3)}%, ${(layer.dy * 100).toFixed(3)}%) rotate(${layer.rotation.toFixed(2)}deg) scale(${(layer.scale * (layer.flipX ? -1 : 1)).toFixed(4)}, ${layer.scale.toFixed(4)})`;

        return (
          <img
            key={layer.id}
            src={imageToDataUrl(layer.base64, layer.mimeType)}
            alt={layer.label}
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            style={{
              transformOrigin: `${ox}% ${oy}%`,
              transform,
              willChange: selectedId === layer.id ? 'transform' : undefined,
            }}
          />
        );
      })}

      {/* Tight Selection Box + Corner Scale & Top Rotate Handles */}
      {selectedLayer && selectedLayer.visible && !selectedLayer.locked && selectedMeta && (() => {
        const b = selectedMeta.bounds;
        const leftPct = (b.x + selectedLayer.dx) * 100;
        const topPct = (b.y + selectedLayer.dy) * 100;
        const wPct = b.w * 100;
        const hPct = b.h * 100;
        return (
          <div
            className="pointer-events-none absolute"
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${wPct}%`,
              height: `${hPct}%`,
              transformOrigin: '50% 50%',
              transform: `rotate(${selectedLayer.rotation.toFixed(2)}deg) scale(${selectedLayer.scale.toFixed(4)})`,
              border: '1.5px solid rgba(255,255,255,0.9)',
              boxShadow: '0 0 0 1px rgba(0,0,0,0.45)',
              borderRadius: 4,
            }}
          >
            {/* Top Rotate Handle */}
            <div
              className="pointer-events-auto absolute left-1/2 -top-7 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center cursor-grab shadow"
              style={{ background: '#f4f4f8', border: '1.5px solid #09090b' }}
              title="Drag to rotate"
              onPointerDown={(e) => startHandleDrag(e, 'rotate', selectedLayer)}
            >
              <div className="w-1.5 h-1.5 rounded-full bg-black" />
            </div>
            <div className="absolute left-1/2 -top-2.5 -translate-x-1/2 w-px h-2.5 bg-white/80" />

            {/* 4 Corner Scale Handles */}
            {[
              '-top-1.5 -left-1.5 cursor-nwse-resize',
              '-top-1.5 -right-1.5 cursor-nesw-resize',
              '-bottom-1.5 -left-1.5 cursor-nesw-resize',
              '-bottom-1.5 -right-1.5 cursor-nwse-resize',
            ].map((posCls, idx) => (
              <div
                key={idx}
                className={`pointer-events-auto absolute w-3 h-3 rounded-full shadow ${posCls}`}
                style={{ background: '#f4f4f8', border: '1.5px solid #09090b' }}
                title="Drag to scale"
                onPointerDown={(e) => startHandleDrag(e, 'scale', selectedLayer)}
              />
            ))}
          </div>
        );
      })()}

      {/* Subtle Bottom Hint */}
      <div
        className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono backdrop-blur-md"
        style={{ background: 'rgba(10,10,14,0.68)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.82)' }}
      >
        Click any object to drag, scale, or rotate
      </div>
    </div>
  );
}

// ─── Stage Tab Main Component ────────────────────────────────────────────
export default function StageSubTab({ apiKey, onHistoryAdd }) {
  const [sourceImage, setSourceImage] = usePersistedImage('stage_source');
  const [layers, setLayers] = usePersistedLargeState('stage_layers', []);
  const [harmonized, setHarmonized] = usePersistedImage('stage_harmonized');
  const [splitHint, setSplitHint] = usePersistedState('stage_splitHint', '');
  const [harmonizeNote, setHarmonizeNote] = usePersistedState('stage_harmNote', '');
  const [fidelity, setFidelity] = usePersistedState('stage_fidelity', 'strict'); // 'strict' | 'natural'
  const [resolutionRaw, setResolution] = usePersistedState('stage_res', '2K');
  const resolution = resolutionRaw === '8K' ? '4K' : resolutionRaw;
  const [thinkingLevel, setThinkingLevel] = usePersistedState('stage_thinking', 'high');

  const [selectedId, setSelectedId] = useState(null);
  const [viewMode, setViewMode] = useState('stage'); // 'stage' | 'harmonized' | 'original'
  const [loadingPhase, setLoadingPhase] = useState(''); // '' | 'splitting' | 'harmonizing'
  const [error, setError] = useState('');

  const [metaMap, setMetaMap] = useState({});
  const [canvasDims, setCanvasDims] = useState({ w: 1280, h: 720 });
  const zipInputRef = useRef(null);
  const cutoutInputRef = useRef(null);

  // Analyze tight alpha bounds + build fast hit-test masks whenever layers change
  useEffect(() => {
    if (!Array.isArray(layers) || layers.length === 0) return;
    let cancelled = false;
    (async () => {
      const updates = {};
      let firstDims = null;
      for (const layer of layers) {
        if (metaMap[layer.id]?.imgEl) continue;
        try {
          const info = await analyzeLayerImage(layer.base64, layer.mimeType, Boolean(layer.isBackground));
          if (cancelled) return;
          updates[layer.id] = info;
          if (!firstDims) firstDims = { w: info.natW, h: info.natH };
        } catch (err) {
          console.warn('Layer analyze failed:', err);
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setMetaMap((prev) => ({ ...prev, ...updates }));
        if (firstDims) setCanvasDims(firstDims);
      }
    })();
    return () => { cancelled = true; };
  }, [layers, metaMap]);

  const updateLayer = useCallback((id, patch) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }, [setLayers]);

  const moveLayerOrder = (id, dir) => {
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  // Step 1: Split source image into 3-6 logical RGBA layers via NB3
  const handleDecompose = async () => {
    if (!sourceImage?.base64 || !apiKey) return;
    setLoadingPhase('splitting');
    setError('');
    try {
      const aspectRatio = sourceImage.width && sourceImage.height
        ? detectAspectRatio(sourceImage.width, sourceImage.height)
        : '16:9';

      const prompt = splitHint.trim()
        ? `${DECOMPOSE_PROMPT_BASE}\n\nFocus specifically on separating these elements: ${splitHint.trim()}`
        : DECOMPOSE_PROMPT_BASE;

      const res = await generateImage(apiKey, {
        modelId: 'gemini-nano-banana-3',
        prompt,
        generalRefs: [{ base64: sourceImage.base64, mimeType: sourceImage.mimeType || 'image/png' }],
        aspectRatio,
        resolution,
        outputMode: 'layers',
        advancedConfig: getThinkingConfig('banana3', thinkingLevel),
      });

      const rawLayers = Array.isArray(res.layers) && res.layers.length > 0
        ? res.layers
        : res.image?.base64 ? [res.image] : [];

      if (rawLayers.length < 2) {
        throw new Error('Nano Banana 3 returned only 1 image instead of separated layers. Try Thinking: High or add a short split hint.');
      }

      const stageLayers = rawLayers.map((l, idx) => ({
        id: `lyr_${Date.now()}_${idx}`,
        label: idx === 0 ? 'Background' : `Object ${idx}`,
        base64: l.base64,
        mimeType: l.mimeType || 'image/png',
        isBackground: idx === 0,
        locked: idx === 0,
        visible: true,
        dx: 0,
        dy: 0,
        scale: 1,
        rotation: 0,
        flipX: false,
      }));

      setMetaMap({});
      setLayers(stageLayers);
      setHarmonized(null);
      setSelectedId(stageLayers[1]?.id || null);
      setViewMode('stage');
    } catch (e) {
      setError(e?.message || 'Failed to split image into layers');
    } finally {
      setLoadingPhase('');
    }
  };

  // Import existing layers ZIP (zero-cost instant stage!)
  const handleImportZip = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(file);
      const imgFiles = Object.values(zip.files)
        .filter((f) => !f.dir && /\.(png|jpe?g|webp)$/i.test(f.name))
        .sort((a, b) => a.name.localeCompare(b.name));
      if (imgFiles.length === 0) throw new Error('No images found inside ZIP');

      const imported = [];
      for (let i = 0; i < imgFiles.length; i++) {
        const b64 = await imgFiles[i].async('base64');
        const ext = imgFiles[i].name.split('.').pop().toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
        imported.push({
          id: `lyr_${Date.now()}_${i}`,
          label: i === 0 ? 'Background' : `Object ${i}`,
          base64: b64,
          mimeType: mime,
          isBackground: i === 0,
          locked: i === 0,
          visible: true,
          dx: 0,
          dy: 0,
          scale: 1,
          rotation: 0,
          flipX: false,
        });
      }
      setMetaMap({});
      setLayers(imported);
      setHarmonized(null);
      setSelectedId(imported[1]?.id || null);
      setViewMode('stage');
    } catch (err) {
      setError(err?.message || 'Failed to import ZIP');
    } finally {
      e.target.value = '';
    }
  };

  // Add an external PNG cutout onto the stage
  const handleAddCutout = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImage(file, 2048);
      const newLayer = {
        id: `cut_${Date.now()}`,
        label: file.name.replace(/\.[^.]+$/, '').slice(0, 18) || 'Cutout',
        base64: resized.base64,
        mimeType: resized.mimeType || 'image/png',
        isBackground: false,
        locked: false,
        visible: true,
        dx: 0,
        dy: 0,
        scale: 0.65,
        rotation: 0,
        flipX: false,
      };
      setLayers((prev) => [...prev, newLayer]);
      setSelectedId(newLayer.id);
    } catch (err) {
      setError(err?.message || 'Failed to add cutout');
    } finally {
      e.target.value = '';
    }
  };

  // Step 3: Flatten user's rearranged stage & Re-Harmonize with NB3
  const handleHarmonize = async () => {
    if (!apiKey || layers.length === 0) return;
    setLoadingPhase('harmonizing');
    setError('');
    try {
      const composite = await compositeStageToBase64(layers, metaMap, canvasDims.w, canvasDims.h);
      const aspectRatio = detectAspectRatio(canvasDims.w, canvasDims.h);

      const refs = [];
      if (sourceImage?.base64) {
        refs.push({ base64: sourceImage.base64, mimeType: sourceImage.mimeType || 'image/png' });
      }
      refs.push({ base64: composite.base64, mimeType: 'image/png' });

      const fidelityInstruction = fidelity === 'strict'
        ? 'STRICT HARMONIZATION: Lock every single object to its EXACT new position, scale, rotation, and visibility shown in the rearranged composite image. Do NOT move objects back to their original positions. Only seamlessly blend edges and re-render physically accurate contact shadows, cast shadows, surface reflections, ambient occlusion, color bleed, and lighting direction matching the original photograph.'
        : 'NATURAL RE-COMPOSITION: Keep every object at its new position, scale, and layout shown in the rearranged composite image (never move objects back), while naturally adapting perspective, ground contact, subtle pose/interaction, depth-of-field blur, atmospheric haze, contact shadows, reflections, and scene lighting so the entire frame looks 100% natively photographed.';

      const fullPrompt = `${sourceImage?.base64 ? 'Image 1 is the original photograph (visual style, lighting, lens, and identity lock). Image 2 is the user-rearranged spatial placement composite.' : 'Image 1 is the user-arranged spatial placement composite.'}

${fidelityInstruction}${harmonizeNote.trim() ? `\n\nAdditional direction: ${harmonizeNote.trim()}` : ''}`;

      const res = await generateImage(apiKey, {
        modelId: 'gemini-nano-banana-3',
        prompt: fullPrompt,
        generalRefs: refs,
        aspectRatio,
        resolution,
        outputMode: 'standard',
        advancedConfig: getThinkingConfig('banana3', thinkingLevel),
      });

      if (!res?.image?.base64) throw new Error('No harmonized image returned');
      setHarmonized(res.image);
      setViewMode('harmonized');
      onHistoryAdd?.({
        subTab: 'stage',
        model: 'Nano Banana 3 · Stage',
        prompt: harmonizeNote.trim() || 'Stage Reposition & Harmonize',
        result: res,
      });
    } catch (e) {
      setError(e?.message || 'Failed to harmonize scene');
    } finally {
      setLoadingPhase('');
    }
  };

  const handleExportCurrent = async () => {
    if (viewMode === 'harmonized' && harmonized?.base64) {
      const link = document.createElement('a');
      link.href = imageToDataUrl(harmonized.base64, harmonized.mimeType);
      link.download = `stage_harmonized_${Date.now()}.png`;
      link.click();
      return;
    }
    if (layers.length > 0) {
      const comp = await compositeStageToBase64(layers, metaMap, canvasDims.w, canvasDims.h);
      const link = document.createElement('a');
      link.href = comp.dataUrl;
      link.download = `stage_composite_${Date.now()}.png`;
      link.click();
    }
  };

  const hasLayers = Array.isArray(layers) && layers.length > 0;
  const selectedLayer = layers.find((l) => l.id === selectedId) || null;

  return (
    <div className="studio-split">
      {/* ── Left Controls Column ─────────────────────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        {/* Card 1: Source & Split */}
        <div className="studio-card p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              1 · Source & Split
            </span>
            <input ref={zipInputRef} type="file" accept=".zip" className="hidden" onChange={handleImportZip} />
            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px] whitespace-nowrap"
            >
              <Upload size={11} />
              <span>Import ZIP</span>
            </button>
          </div>

          <ImageUpload
            image={sourceImage}
            onImageChange={setSourceImage}
            onClear={() => setSourceImage(null)}
            label="Drop any scene to split into movable layers"
          />

          <input
            type="text"
            value={splitHint}
            onChange={(e) => setSplitHint(e.target.value)}
            placeholder="Optional: what to separate (e.g. person, car, lamp)"
            className="input-field !py-2 !text-[12px]"
          />

          <StudioThinkingPicker modelKey="banana3" value={thinkingLevel} onChange={setThinkingLevel} />

          <div>
            <span className="block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>
              Resolution (NB3)
            </span>
            <StudioResolutionPicker value={resolution} onChange={setResolution} />
          </div>

          <StudioPrimaryButton
            onClick={handleDecompose}
            disabled={!sourceImage?.base64 || !apiKey || Boolean(loadingPhase)}
            loading={loadingPhase === 'splitting'}
            label={hasLayers ? 'Re-Split Scene Layers' : 'Split into Layers'}
          />
        </div>

        {/* Card 2: Layers & Transforms */}
        {hasLayers && (
          <div className="studio-card p-4 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                2 · Scene Layers ({layers.length})
              </span>
              <input ref={cutoutInputRef} type="file" accept="image/*" className="hidden" onChange={handleAddCutout} />
              <button
                type="button"
                onClick={() => cutoutInputRef.current?.click()}
                className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px] whitespace-nowrap"
                title="Add external PNG cutout onto stage"
              >
                <Plus size={11} />
                <span>Add Cutout</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
              {[...layers].reverse().map((layer, revIdx) => {
                const realIdx = layers.length - 1 - revIdx;
                const isSel = selectedId === layer.id;
                return (
                  <div
                    key={layer.id}
                    onClick={() => setSelectedId(layer.id)}
                    className="flex items-center gap-2 p-1.5 rounded-xl cursor-pointer transition-all"
                    style={{
                      background: isSel ? 'var(--surface-hover)' : 'var(--ground)',
                      border: isSel ? '1px solid var(--fg)' : '1px solid var(--edge)',
                      opacity: layer.visible ? 1 : 0.45,
                    }}
                  >
                    <div className="w-9 h-9 rounded-lg overflow-hidden gem-checkerboard shrink-0" style={{ border: '1px solid var(--edge)' }}>
                      <img src={imageToDataUrl(layer.base64, layer.mimeType)} alt="" className="w-full h-full object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[11.5px] font-medium truncate" style={{ color: 'var(--fg)' }}>{layer.label}</div>
                      <div className="text-[9.5px] font-mono" style={{ color: 'var(--fg-faint)' }}>
                        {layer.locked ? 'Locked BG' : `${Math.round(layer.scale * 100)}% · ${Math.round(layer.rotation)}°`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                        className="ff-btn ff-btn-standalone ff-btn-secondary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center"
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                      >
                        {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      {!layer.locked && (
                        <>
                          <button
                            type="button"
                            onClick={() => moveLayerOrder(layer.id, 1)}
                            disabled={realIdx === layers.length - 1}
                            className="ff-btn ff-btn-standalone ff-btn-secondary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center disabled:opacity-30"
                            title="Bring forward"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLayerOrder(layer.id, -1)}
                            disabled={realIdx <= 1}
                            className="ff-btn ff-btn-standalone ff-btn-secondary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center disabled:opacity-30"
                            title="Send backward"
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateLayer(layer.id, { flipX: !layer.flipX })}
                            className="ff-btn ff-btn-standalone ff-btn-secondary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center"
                            title="Flip horizontal"
                          >
                            <FlipHorizontal2 size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateLayer(layer.id, { dx: 0, dy: 0, scale: 1, rotation: 0, flipX: false })}
                            className="ff-btn ff-btn-standalone ff-btn-secondary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center"
                            title="Reset transform"
                          >
                            <RotateCcw size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedLayer && !selectedLayer.locked && (
              <div className="pt-1 flex items-center justify-between text-[10.5px]" style={{ color: 'var(--fg-faint)' }}>
                <span>Selected: <strong style={{ color: 'var(--fg)' }}>{selectedLayer.label}</strong></span>
                <button
                  type="button"
                  onClick={() => {
                    setLayers((prev) => prev.filter((l) => l.id !== selectedLayer.id));
                    setSelectedId(null);
                  }}
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--danger)' }}
                >
                  <Trash2 size={11} /> Remove object
                </button>
              </div>
            )}
          </div>
        )}

        {/* Card 3: Re-Harmonize Scene */}
        {hasLayers && (
          <div className="studio-card p-4 space-y-3 animate-fade-in">
            <span className="block text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              3 · Re-Harmonize Scene
            </span>

            <div
              data-ff-pool="tight"
              className="gem-seg-pool"
              style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
            >
              {[
                { key: 'strict', label: 'Strict Shadows' },
                { key: 'natural', label: 'Natural 3D Fit' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  data-ff-drop
                  onClick={() => setFidelity(opt.key)}
                  className={`gem-seg-btn ${fidelity === opt.key ? 'is-active' : 'ff-btn-ghost'}`}
                  style={{ fontSize: 11 }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={harmonizeNote}
              onChange={(e) => setHarmonizeNote(e.target.value)}
              placeholder="Optional note (e.g. add puddle reflection under moved subject)"
              className="input-field !py-2 !text-[12px]"
            />

            <StudioPrimaryButton
              onClick={handleHarmonize}
              disabled={!apiKey || Boolean(loadingPhase)}
              loading={loadingPhase === 'harmonizing'}
              icon={Sparkles}
              label="Harmonize & Re-Render"
            />
          </div>
        )}
      </div>

      {/* ── Right Interactive Stage / Result Viewport ────────────────── */}
      <div className="studio-preview flex-1 flex flex-col min-h-0">
        {loadingPhase ? (
          <div className="w-full max-w-2xl mx-auto my-auto">
            <FerroLoader
              aspectRatio="16/9"
              label={loadingPhase === 'splitting' ? 'Splitting Layers' : 'Harmonizing Scene'}
              className="rounded-2xl"
            />
          </div>
        ) : hasLayers ? (
          <div className="w-full flex flex-col gap-3.5 animate-fade-in">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--edge)' }}>
              <div className="flex items-center gap-1.5">
                {[
                  { key: 'stage', label: 'Stage (Editable)' },
                  ...(harmonized?.base64 ? [{ key: 'harmonized', label: 'Harmonized' }] : []),
                  ...(sourceImage?.base64 ? [{ key: 'original', label: 'Original' }] : []),
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setViewMode(tab.key)}
                    className={`ff-btn ff-btn-standalone ff-btn-sm !h-7 !px-3 text-[11px] whitespace-nowrap ${viewMode === tab.key ? 'ff-btn-primary' : 'ff-btn-secondary'}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadLayersZip(layers, `stage_layers_${Date.now()}`)}
                  className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm whitespace-nowrap"
                >
                  <FolderArchive size={13} />
                  <span>Layers ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCurrent}
                  className="ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm whitespace-nowrap"
                >
                  <Download size={13} />
                  <span>Export PNG</span>
                </button>
              </div>
            </div>

            {viewMode === 'stage' ? (
              <StageViewport
                layers={layers}
                metaMap={metaMap}
                canvasDims={canvasDims}
                selectedId={selectedId}
                setSelectedId={setSelectedId}
                updateLayer={updateLayer}
              />
            ) : (
              <div className="relative w-full rounded-[20px] overflow-hidden" style={{ border: '1px solid var(--edge-strong)', background: '#09090b' }}>
                <img
                  src={
                    viewMode === 'harmonized' && harmonized?.base64
                      ? imageToDataUrl(harmonized.base64, harmonized.mimeType)
                      : imageToDataUrl(sourceImage?.base64, sourceImage?.mimeType)
                  }
                  alt={viewMode}
                  className="w-full h-auto block max-h-[72vh] object-contain mx-auto"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state flex-1 select-none">
            <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>
              Stage
            </h3>
            <p className="text-[13px] max-w-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              Upload an image on the left to split it into movable layers, reposition objects on the canvas, then harmonize shadows and lighting.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
