import { useState, useRef, useCallback, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import { Upload, X, Download, AlertCircle, Eye, EyeOff, Maximize2, Check, Copy, Code2, ChevronLeft, ChevronRight, Sparkles, ImagePlus, FastForward } from 'lucide-react';
import { resizeImage, readImageFullRes, imageToDataUrl, downloadImage } from '../lib/imageUtils';
import { ASPECT_RATIOS, ASPECT_RATIOS_EXTENDED } from '../lib/constants';
import PayloadViewer from './PayloadViewer';
import { BananaIcon, KeyIcon } from './FerroIcons';

// ─── Reusable Image Lightbox ────────────────────────────────────
export function ImageLightbox({ src, name, onClose, imageId, hasPayload, onPrev, onNext }) {
  const [activePanel, setActivePanel] = useState(null); // null | 'prompt' | 'payload'
  const [payload, setPayload] = useState(null);
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [copied, setCopied] = useState(false);

  // Reset fetched payload & copy state when navigating between images
  useEffect(() => {
    setPayload(null);
    setCopied(false);
    setActivePanel((prev) => (prev === 'payload' ? null : prev));
  }, [imageId, src]);

  const handleTogglePrompt = () => {
    setCopied(false);
    setActivePanel((prev) => (prev === 'prompt' ? null : 'prompt'));
  };

  const handleTogglePayload = async () => {
    setCopied(false);
    if (activePanel === 'payload') {
      setActivePanel(null);
      return;
    }
    if (payload) {
      setActivePanel('payload');
      return;
    }
    setLoadingPayload(true);
    try {
      const res = await fetch(`/api/images/${imageId}/payload`, { credentials: 'same-origin' });
      if (res.ok) {
        const data = await res.json();
        setPayload(data.apiPayload);
        setActivePanel('payload');
      }
    } catch (e) {
      console.warn('Failed to load payload:', e);
    } finally {
      setLoadingPayload(false);
    }
  };

  const handleCopyPanel = async () => {
    const text = activePanel === 'prompt' ? name : payload ? JSON.stringify(payload, null, 2) : '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  // Keyboard navigation
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'ArrowLeft' && onPrev) { e.preventDefault(); onPrev(); }
    else if (e.key === 'ArrowRight' && onNext) { e.preventDefault(); onNext(); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  }, [onPrev, onNext, onClose]);

  if (!src) return null;
  const showPrompt = activePanel === 'prompt' && !!name;
  const showPayload = activePanel === 'payload' && !!payload;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-6 bg-black/82 backdrop-blur-2xl animate-fade-in"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      ref={(el) => el?.focus()}
      style={{ outline: 'none' }}
    >
      <div
        className="relative max-w-[92vw] max-h-[90vh] flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={src}
          alt=""
          className="max-w-[92vw] max-h-[86vh] object-contain rounded-[22px] shadow-2xl block"
          style={{ border: '1px solid var(--edge-strong)' }}
        />

        {/* Inline Top-Right Ferrofluid Close Droplet */}
        <div
          data-ff-pool="mercury"
          className="absolute top-3.5 right-3.5 p-1 rounded-full backdrop-blur-2xl z-20"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--edge-strong)',
            boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
          }}
        >
          <button
            type="button"
            data-ff-drop
            onClick={onClose}
            aria-label="Close preview"
            className="ff-btn ff-btn-secondary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center"
          >
            <X size={14} />
          </button>
        </div>

        {/* Inline Left Ferrofluid Previous Droplet */}
        {onPrev && (
          <div
            data-ff-pool="mercury"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full backdrop-blur-2xl z-20"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--edge-strong)',
              boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
            }}
          >
            <button
              type="button"
              data-ff-drop
              onClick={onPrev}
              aria-label="Previous image"
              className="ff-btn ff-btn-secondary !w-9 !h-9 !p-0 rounded-full flex items-center justify-center"
            >
              <ChevronLeft size={17} />
            </button>
          </div>
        )}

        {/* Inline Right Ferrofluid Next Droplet */}
        {onNext && (
          <div
            data-ff-pool="mercury"
            className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full backdrop-blur-2xl z-20"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--edge-strong)',
              boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
            }}
          >
            <button
              type="button"
              data-ff-drop
              onClick={onNext}
              aria-label="Next image"
              className="ff-btn ff-btn-secondary !w-9 !h-9 !p-0 rounded-full flex items-center justify-center"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}

        {/* Unified Floating Prompt / Payload Glass Card */}
        {(showPrompt || showPayload) && (
          <div
            className="absolute bottom-20 left-4 right-4 max-w-2xl mx-auto rounded-[20px] px-5 py-4 backdrop-blur-2xl z-20 animate-fade-in"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--edge-strong)',
              boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
            }}
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <span
                className="text-[10.5px] font-semibold uppercase tracking-[0.12em]"
                style={{ color: 'var(--fg-faint)' }}
              >
                {showPrompt ? 'Prompt' : 'API Payload'}
              </span>
              <div data-ff-pool="tight">
                <button
                  type="button"
                  data-ff-drop
                  onClick={handleCopyPanel}
                  className="ff-btn ff-btn-secondary !h-6 !px-2.5 !text-[10.5px]"
                >
                  {copied ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy</>}
                </button>
              </div>
            </div>
            {showPrompt ? (
              <p
                className="text-[13px] leading-[1.55] max-h-36 overflow-y-auto"
                style={{ color: 'var(--fg)' }}
              >
                {name}
              </p>
            ) : (
              <pre
                className="text-[11.5px] leading-relaxed max-h-52 overflow-y-auto whitespace-pre-wrap break-words"
                style={{ color: 'var(--fg-muted)' }}
              >
                {JSON.stringify(payload, null, 2)}
              </pre>
            )}
          </div>
        )}

        {/* Bottom Action Dock (Ferrofluid Mercury Pool) */}
        <div
          data-ff-pool="mercury"
          className="absolute bottom-4 flex items-center gap-2 p-1.5 rounded-full backdrop-blur-2xl z-20"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--edge-strong)',
            boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
          }}
        >
          {name && (
            <button
              type="button"
              data-ff-drop
              onClick={handleTogglePrompt}
              className={`ff-btn ff-btn-sm ${showPrompt ? 'ff-btn-primary is-active' : 'ff-btn-secondary'}`}
            >
              {showPrompt ? <EyeOff size={13} /> : <Eye size={13} />}
              <span>{showPrompt ? 'Hide Prompt' : 'Prompt'}</span>
            </button>
          )}
          {imageId && hasPayload && (
            <button
              type="button"
              data-ff-drop
              onClick={handleTogglePayload}
              className={`ff-btn ff-btn-sm ${showPayload ? 'ff-btn-primary is-active' : 'ff-btn-secondary'}`}
            >
              <Code2 size={13} />
              <span>{loadingPayload ? 'Loading...' : showPayload ? 'Hide Payload' : 'Payload'}</span>
            </button>
          )}
          <a
            href={src}
            download={`image_${Date.now()}.png`}
            data-ff-drop
            className="ff-btn ff-btn-primary ff-btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <Download size={13} />
            <span>Download</span>
          </a>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Modern API Key Input ───────────────────────────────────────
export function ApiKeyInput({ apiKey, setApiKey, compact = false }) {
  const [visible, setVisible] = useState(false);

  const handleChange = (e) => {
    const rawVal = e.target.value;
    const cleaned = rawVal.trim().replace(/['"\s]/g, '');
    setApiKey(cleaned);
  };

  const isKeyPresent = apiKey && apiKey.length > 0;
  const startsWithAIza = apiKey && apiKey.startsWith('AIzaSy');
  const hasCorrectLength = apiKey && apiKey.length === 39;
  const isValidFormat = startsWithAIza && hasCorrectLength;

  return (
    <div className={compact ? 'mb-1' : 'mb-3'}>
      <label className="flex items-center justify-between mb-1.5 select-none">
        <span
          className="text-[9.5px] font-semibold uppercase tracking-[0.11em]"
          style={{ fontFamily: 'var(--font-mono)', color: 'var(--fg-faint)' }}
        >
          Gemini API Key
        </span>
        {isKeyPresent && (
          <span
            className="text-[9.5px] font-mono font-semibold uppercase tracking-wide"
            style={{ color: isValidFormat ? 'var(--fg-muted)' : 'var(--danger)' }}
          >
            {isValidFormat ? 'Ready' : 'Invalid'}
          </span>
        )}
      </label>
      <div className="relative flex items-center">
        <span
          className="absolute left-3 pointer-events-none flex items-center"
          style={{ color: 'var(--fg-faint)' }}
        >
          <KeyIcon size={13} />
        </span>
        <input
          type={visible ? 'text' : 'password'}
          value={apiKey}
          onChange={handleChange}
          placeholder="AIzaSy..."
          className="ff-input w-full !h-9 !pl-8 !pr-8 text-[11.5px] font-mono"
          style={
            isKeyPresent && !isValidFormat
              ? { borderColor: 'var(--danger-edge)' }
              : undefined
          }
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          className="absolute right-2 transition-colors p-1 rounded-full"
          style={{ color: 'var(--fg-faint)' }}
          title={visible ? 'Hide Key' : 'Reveal Key'}
        >
          {visible ? <EyeOff size={12} /> : <Eye size={12} />}
        </button>
      </div>
      {isKeyPresent && !isValidFormat && (
        <div
          className="mt-1.5 flex items-start gap-1.5 text-[10.5px] font-medium leading-snug select-none"
          style={{ color: 'var(--danger)' }}
        >
          <AlertCircle size={12} className="shrink-0 mt-0.5" />
          <span>
            {!startsWithAIza && 'Must start with "AIzaSy". '}
            {!hasCorrectLength && `Requires 39 characters (currently ${apiKey.length}).`}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Clean Image Upload Dropzone ────────────────────────────────
export function ImageUpload({ label, image, onImageChange, onClear, compact = false, multiple = false, fullRes = false }) {
  const inputRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const processImage = useCallback(async (file) => {
    return fullRes ? readImageFullRes(file) : resizeImage(file);
  }, [fullRes]);

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    setLoading(true);
    try {
      const result = await processImage(file);
      onImageChange(result);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [onImageChange, processImage]);

  const handleFiles = useCallback(async (files) => {
    if (!files || files.length === 0) return;
    setLoading(true);
    try {
      const results = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        results.push(await processImage(file));
      }
      for (const result of results) {
        onImageChange(result);
      }
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [onImageChange, processImage]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    if (multiple || !image) {
      handleFiles(e.dataTransfer.files);
    } else {
      handleFile(e.dataTransfer.files[0]);
    }
  }, [handleFile, handleFiles, multiple, image]);

  const handleInputChange = useCallback((e) => {
    if (multiple || !image) {
      handleFiles(e.target.files);
    } else {
      handleFile(e.target.files[0]);
    }
    e.target.value = '';
  }, [handleFile, handleFiles, multiple, image]);

  if (image && !multiple) {
    return (
      <div className="relative group">
        {label && <label className="section-label">{label}</label>}
        <div className="relative overflow-hidden rounded-md border border-white/10 bg-[#121418]">
          <img 
            src={imageToDataUrl(image.base64, image.mimeType)} 
            alt="Uploaded" 
            className={`w-full object-cover ${compact ? 'max-h-28' : 'max-h-44'}`} 
          />
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <button 
              type="button"
              onClick={onClear} 
              className="ff-btn ff-btn-standalone ff-btn-danger ff-btn-sm inline-flex items-center justify-center gap-1.5"
            >
              <X size={12} />
              <span>Remove</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {label && <label className="section-label">{label}</label>}
      <div
        onClick={() => inputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        className={`rounded-xl flex flex-col items-center justify-center cursor-pointer transition-all select-none ${
          compact ? 'py-4 px-3' : 'py-6 px-4'
        }`}
        style={{
          background: dragOver ? 'var(--mercury-hi)' : 'var(--ground)',
          border: `1px dashed ${dragOver ? 'var(--fg)' : 'var(--edge-strong)'}`,
        }}
      >
        {loading ? (
          <div className="spinner mb-1.5" />
        ) : (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center mb-2"
            style={{
              background: 'var(--surface-alt)',
              border: '1px solid var(--edge)',
              color: 'var(--fg-muted)',
            }}
          >
            <Upload size={14} />
          </div>
        )}
        <span className="text-[12px] font-medium" style={{ color: 'var(--fg)' }}>
          {loading ? 'Processing...' : (multiple ? 'Drop reference images' : 'Drop reference image')}
        </span>
        <span className="text-[10px] mt-0.5" style={{ color: 'var(--fg-faint)' }}>PNG, JPG, WEBP · Auto-resized if large</span>
        <input ref={inputRef} type="file" accept="image/*" multiple={multiple} className="hidden" onChange={handleInputChange} />
      </div>
    </div>
  );
}

// ─── Generated Image Result ─────────────────────────────────────
export function ImageResult({ image, text, filename = 'generated.png', onAddToPrompt, onContinueScene }) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  if (!image) return null;
  const imgSrc = imageToDataUrl(image.base64, image.mimeType);
  return (
    <div className="animate-slide-up">
      {lightboxOpen && <ImageLightbox src={imgSrc} name={text || ''} onClose={() => setLightboxOpen(false)} />}
      <div className="studio-card ff-surface rounded-[24px] p-2.5 flex flex-col gap-2.5 group overflow-hidden">
        <div
          className="relative rounded-[16px] cursor-pointer overflow-hidden"
          style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
          onClick={() => setLightboxOpen(true)}
        >
          <img
            src={imgSrc}
            alt="Generated"
            className="w-full block object-cover group-hover:scale-[1.015] transition-transform duration-300"
          />
          <div className="pointer-events-none absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md"
              style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
            >
              <Maximize2 size={12} />
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-between gap-2 px-1"
          data-ff-pool="mercury"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {onAddToPrompt && (
              <button
                type="button"
                data-ff-drop
                onClick={() => onAddToPrompt(image)}
                className="ff-btn ff-btn-secondary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center shrink-0"
                title="Add to reference images"
                aria-label="Add to reference images"
              >
                <ImagePlus size={13} />
              </button>
            )}
            {onContinueScene && (
              <button
                type="button"
                data-ff-drop
                onClick={() => onContinueScene(image)}
                className="ff-btn ff-btn-secondary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center shrink-0"
                title="Send to Continue Scene"
                aria-label="Send to Continue Scene"
              >
                <FastForward size={13} />
              </button>
            )}
            {text && (
              <p className="text-[11.5px] truncate ml-1" style={{ color: 'var(--fg-muted)' }} title={text}>
                {text}
              </p>
            )}
          </div>

          <button
            type="button"
            data-ff-drop
            onClick={() => downloadImage(image.base64, image.mimeType, filename)}
            className="ff-btn ff-btn-primary ff-btn-sm !h-8 !px-4 shrink-0"
            title="Download image"
          >
            <Download size={13} />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Error Banner ───────────────────────────────────────────────
export function ErrorBanner({ error, onDismiss }) {
  if (!error) return null;
  return (
    <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-md text-[12px] mb-3 bg-rose-950/40 border border-rose-800/40 text-rose-200">
      <AlertCircle size={14} className="shrink-0 text-rose-400" />
      <span className="flex-1 font-medium leading-normal">{error}</span>
      <button 
        onClick={onDismiss} 
        className="text-[11px] text-rose-300 hover:text-white px-1.5 py-0.5 rounded hover:bg-rose-800/30 transition-colors"
      >
        Dismiss
      </button>
    </div>
  );
}

// ─── Loading Button ─────────────────────────────────────────────
export function LoadingButton({ onClick, disabled, loading, icon: Icon, label, loadingLabel, className = 'btn-primary' }) {
  return (
    <button 
      onClick={onClick} 
      disabled={disabled || loading} 
      className={`${className} px-4 py-2 text-[12.5px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer`}
    >
      {loading ? (
        <>
          <div className="spinner" /> 
          <span>{loadingLabel || 'Generating...'}</span>
        </>
      ) : (
        <>
          {Icon && <Icon size={14} />} 
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

// ─── Proportional Aspect Ratio Visual Box ───────────────────────
const RATIO_BOX_DIMS = {
  '16:9': { width: 20, height: 11 },
  '3:2': { width: 18, height: 12 },
  '4:3': { width: 17, height: 13 },
  '5:4': { width: 16, height: 13 },
  '1:1': { width: 14, height: 14 },
  '4:5': { width: 13, height: 16 },
  '3:4': { width: 13, height: 17 },
  '2:3': { width: 12, height: 18 },
  '9:16': { width: 11, height: 20 },
  '21:9': { width: 22, height: 10 },
  '4:1': { width: 24, height: 6 },
  '8:1': { width: 24, height: 4 },
  '1:4': { width: 6, height: 24 },
  '1:8': { width: 4, height: 24 },
};

export function AspectRatioVisualBox({ ratioKey, active = false, inverted = false }) {
  const dims = RATIO_BOX_DIMS[ratioKey] || { width: 14, height: 14 };
  const color = inverted
    ? 'var(--inv-fg)'
    : active
      ? 'var(--inv-fg)'
      : 'var(--fg-muted)';

  // Scale proportionally into a crisp 22x22 viewBox
  const maxSide = 18;
  const scale = Math.min(maxSide / dims.width, maxSide / dims.height);
  const w = Math.max(6, Math.round(dims.width * scale * 10) / 10);
  const h = Math.max(6, Math.round(dims.height * scale * 10) / 10);
  const x = (22 - w) / 2;
  const y = (22 - h) / 2;

  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 22 22"
      fill="none"
      className="shrink-0 transition-transform duration-150 group-hover:scale-105"
      aria-hidden="true"
    >
      {/* Sensor frame body */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="2.6"
        fill={color}
        fillOpacity={active ? 0.22 : 0.08}
        stroke={color}
        strokeWidth={active ? 1.7 : 1.35}
      />
      {/* Optical center dot */}
      <circle
        cx="11"
        cy="11"
        r={active ? 1.45 : 1.0}
        fill={color}
        fillOpacity={active ? 0.95 : 0.45}
      />
    </svg>
  );
}

// ─── Unified Aspect Ratio Picker (Ferrofluid Metaball Pool) ─────
export function StudioAspectRatioPicker({
  value,
  onChange,
  options = ASPECT_RATIOS,
  gridCols = 3,
  className = '',
  sourceRatioKey = null,
}) {
  return (
    <div
      data-ff-pool="tight"
      className={`grid gap-2 ${className}`}
      style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
    >
      {options.map((ar) => {
        const isActive = value === ar.key;
        const isSource = sourceRatioKey && ar.key === sourceRatioKey;
        return (
          <button
            key={ar.key}
            type="button"
            data-ff-drop
            onClick={() => onChange(ar.key)}
            className={`group relative h-10 px-2.5 rounded-xl flex items-center justify-between transition-colors duration-150 text-left select-none cursor-pointer ${
              isActive ? 'is-active' : ''
            }`}
            style={{
              background: 'transparent',
              color: isActive ? 'var(--inv-fg)' : 'var(--fg)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AspectRatioVisualBox ratioKey={ar.key} active={isActive} />
              <div className="flex flex-col min-w-0 leading-none">
                <span className="text-[11px] font-mono font-semibold tracking-tight" style={{ color: isActive ? 'var(--inv-fg)' : 'var(--fg)' }}>
                  {ar.label}
                </span>
                <span className="text-[9px] truncate mt-0.5" style={{ color: isActive ? 'var(--inv-fg)' : 'var(--fg-faint)', opacity: isActive ? 0.72 : 1 }}>
                  {ar.sub}
                </span>
              </div>
            </div>
            {isSource && (
              <span className="ff-badge" style={{ fontSize: 8, padding: '1px 5px' }}>
                SRC
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Unified Studio Model Selector (Ferrofluid Pool) ────────────
export function StudioModelSelector({
  value,
  onChange,
  models = ['standard', 'banana2lite', 'banana21', 'pro', 'banana3'],
  className = '',
}) {
  const MODEL_META = {
    standard: { short: 'Fast', full: 'Banana Fast (1K)' },
    banana2lite: { short: 'Lite', full: 'Banana Lite (1K)' },
    banana21: { short: '2.1', full: 'Nano Banana 2.1 (1K–4K, Thinking)' },
    banana2: { short: '2.1', full: 'Nano Banana 2.1 (1K–4K, Thinking)' },
    pro: { short: 'Pro', full: 'Banana Pro (1K–4K)' },
    banana3: { short: '3', full: 'Nano Banana 3 (1K–8K, Thinking, Layers)' },
  };

  const activeKey = value === 'banana2' ? 'banana21' : value;

  return (
    <div
      data-ff-pool="tight"
      className={`gem-seg-pool !flex items-center gap-1 ${className}`}
    >
      {models.map((k) => {
        const meta = MODEL_META[k] || { short: k, full: k };
        const isActive = activeKey === k;
        return (
          <button
            key={k}
            type="button"
            data-ff-drop
            title={meta.full}
            onClick={() => onChange(k)}
            className={`gem-seg-btn flex-auto ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
            style={{ fontSize: 11, padding: '0 6px', gap: 4 }}
          >
            <BananaIcon size={11.5} />
            <span>{meta.short}</span>
          </button>
        );
      })}
    </div>
  );
}

// ─── Unified Studio Resolution Picker (Ferrofluid Pool) ─────────
export function StudioResolutionPicker({
  value,
  onChange,
  resolutions = [
    { key: 'auto', label: 'Auto' },
    { key: '1K', label: '1K' },
    { key: '2K', label: '2K' },
    { key: '4K', label: '4K' },
  ],
  allow8K = false,
  disabled = false,
  className = '',
}) {
  const effectiveResolutions = allow8K && !resolutions.some((r) => r.key === '8K')
    ? [...resolutions, { key: '8K', label: '8K' }]
    : resolutions;

  useEffect(() => {
    if (!allow8K && value === '8K') {
      onChange?.('4K');
    }
  }, [allow8K, value, onChange]);

  return (
    <div
      key={allow8K ? 'res-8k' : 'res-std'}
      data-ff-pool="tight"
      className={`gem-seg-pool ${disabled ? 'opacity-45 pointer-events-none' : ''} ${className}`}
      style={{ gridTemplateColumns: `repeat(${effectiveResolutions.length}, minmax(0, 1fr))` }}
    >
      {effectiveResolutions.map((r) => {
        const isActive = value === r.key;
        return (
          <button
            key={r.key}
            type="button"
            data-ff-drop
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled}
            onClick={() => !disabled && onChange(r.key)}
            className={`gem-seg-btn ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, padding: '0 2px' }}
          >
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── Unified Studio Style Guide Picker (Ferrofluid Pool) ────────
export function StudioStyleGuidePicker({ value, onChange, className = '' }) {
  const options = [
    { key: 'none', label: 'None' },
    { key: 'photorealistic', label: 'Photoreal' },
    { key: 'flatVector', label: 'Flat Vector' },
    { key: 'custom', label: 'Custom' },
  ];
  return (
    <div
      data-ff-pool="tight"
      className={`gem-seg-pool !flex items-center gap-1 ${className}`}
    >
      {options.map((opt) => {
        const isActive = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            data-ff-drop
            onClick={() => onChange(opt.key)}
            className={`gem-seg-btn flex-auto ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
            style={{ fontSize: 10.5, padding: '0 10px' }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── Thinking Level Helper & Picker (Nano Banana 2.1 & 3) ──────
const THINKING_LEVELS = [
  { key: 'minimal', label: 'Minimal', hint: 'Quick & efficient' },
  { key: 'medium', label: 'Medium', hint: 'Balanced reasoning' },
  { key: 'high', label: 'High', hint: 'Deep spatial reasoning' },
];

export function normalizeThinkingLevel(level = 'minimal') {
  const raw = String(level || 'minimal').toLowerCase();
  if (raw === 'low' || raw === 'minimal') return 'minimal';
  if (raw === 'medium') return 'medium';
  if (raw === 'high') return 'high';
  return 'minimal';
}

export function getThinkingConfig(modelKey, thinkingLevel = 'minimal') {
  if ((modelKey !== 'banana21' && modelKey !== 'banana3') || !thinkingLevel) return {};
  return {
    thinkingConfig: {
      thinkingLevel: normalizeThinkingLevel(thinkingLevel).toUpperCase(),
    },
  };
}

export function StudioThinkingPicker({ modelKey, value = 'minimal', onChange, className = '' }) {
  if (modelKey !== 'banana21' && modelKey !== 'banana3') return null;
  const normalized = normalizeThinkingLevel(value);
  const activeOpt = THINKING_LEVELS.find((o) => o.key === normalized) || THINKING_LEVELS[0];

  return (
    <div className={`animate-fade-in ${className}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span
          className="text-[10.5px] uppercase font-semibold tracking-wider"
          style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}
        >
          Thinking Level
        </span>
        <span className="text-[10px]" style={{ color: 'var(--fg-faint)' }}>
          {activeOpt.hint}
        </span>
      </div>
      <div
        data-ff-pool="tight"
        className="gem-seg-pool"
        style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
      >
        {THINKING_LEVELS.map((opt) => {
          const isActive = normalized === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              data-ff-drop
              onClick={() => onChange(opt.key)}
              className={`gem-seg-btn ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
              style={{ fontSize: 11 }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Output Mode Picker (Nano Banana 3 exclusive: Transparent PNG, Layered SVG, Split Layers) ──
const NB3_OUTPUT_MODES = [
  { key: 'standard', label: 'Standard', hint: 'Flat raster image' },
  { key: 'transparent', label: 'Transparent', hint: 'Native RGBA PNG cutout' },
  { key: 'svg', label: 'SVG', hint: 'Layered editable vector' },
  { key: 'layers', label: 'Layers', hint: '3-6 split RGBA layers' },
];

export function StudioOutputModePicker({ modelKey, value = 'standard', onChange, className = '' }) {
  if (modelKey !== 'banana3') return null;
  const activeOpt = NB3_OUTPUT_MODES.find((o) => o.key === value) || NB3_OUTPUT_MODES[0];

  return (
    <div className={`animate-fade-in ${className}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span
          className="text-[10.5px] uppercase font-semibold tracking-wider"
          style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}
        >
          Output Mode
        </span>
        <span className="text-[10px]" style={{ color: 'var(--fg-faint)' }}>
          {activeOpt.hint}
        </span>
      </div>
      <div
        data-ff-pool="tight"
        className="gem-seg-pool"
        style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}
      >
        {NB3_OUTPUT_MODES.map((opt) => {
          const isActive = value === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              data-ff-drop
              onClick={() => onChange(opt.key)}
              className={`gem-seg-btn ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
              style={{ fontSize: 10.5 }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Unified Studio Primary Action Button (Ferrofluid Mercury CTA) ──
export function StudioPrimaryButton({
  onClick,
  disabled = false,
  loading = false,
  label = 'Generate',
  icon: Icon = null,
  className = '',
}) {
  const isDisabled = disabled || loading;
  return (
    <div
      data-ff-pool="mercury"
      data-ff-disabled={isDisabled ? 'true' : undefined}
      className={`gem-cta-pool ${isDisabled ? 'opacity-55 pointer-events-none' : ''} ${className}`}
    >
      <button
        type="button"
        data-ff-drop
        onClick={onClick}
        disabled={isDisabled}
        className={`ff-btn ff-btn-primary w-full h-11 justify-center text-[13px] tracking-tight ${
          isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {loading ? (
          <div className="spinner" />
        ) : (
          Icon && <Icon size={15} className="shrink-0" />
        )}
        <span>{loading ? 'Synthesizing...' : label}</span>
      </button>
    </div>
  );
}

// ─── Skeleton Loaders ───────────────────────────────────────────
export function SkeletonLoader({ lines = 1, className = '' }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-3 bg-white/[0.06] rounded animate-pulse" style={{ width: `${88 - i * 14}%` }} />
      ))}
    </div>
  );
}

export function SkeletonImage({ aspectRatio = '16/9', className = '' }) {
  return (
    <div className={`rounded-md bg-white/[0.04] border border-white/[0.08] animate-pulse ${className}`} style={{ aspectRatio }} />
  );
}

// ─── Toast Notification ─────────────────────────────────────────
export function Toast({ message, visible, onHide }) {
  if (!visible) return null;
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[900] text-white text-[12px] font-medium px-4 py-2 rounded-md bg-[#16181e] border border-white/10 shadow-2xl flex items-center gap-2">
      <Check size={12} className="text-emerald-400" />
      <span>{message}</span>
      <button onClick={onHide} aria-label="Dismiss notification" className="text-surface-400 hover:text-white transition-colors ml-2">
        <X size={12} />
      </button>
    </div>
  );
}

// ─── Debounced & Auto-Resizing Textarea ───────────────────────────
export const DebouncedTextarea = memo(function DebouncedTextarea({
  value,
  onChange,
  delay = 150,
  minHeight = 48,
  maxHeight = 360,
  className = '',
  style = {},
  onKeyDown,
  ...props
}) {
  const [local, setLocal] = useState(value || '');
  const timerRef = useRef(null);
  const isLocal = useRef(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (isLocal.current) {
      isLocal.current = false;
      return;
    }
    if (timerRef.current !== null) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocal(value || '');
  }, [value]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleChange = useCallback((e) => {
    const v = e.target.value;
    setLocal(v);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      isLocal.current = true;
      onChange?.(v);
    }, delay);
  }, [onChange, delay]);

  const handleBlur = useCallback((e) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      isLocal.current = true;
      onChange?.(local);
    }
    props.onBlur?.(e);
  }, [onChange, local, props]);

  const handleKeyDown = useCallback((e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
        isLocal.current = true;
        onChange?.(local);
      }
    }
    onKeyDown?.(e);
  }, [onChange, local, onKeyDown]);

  return (
    <textarea
      ref={textareaRef}
      {...props}
      value={local}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={`input-field auto-resize-prompt-cell ${className}`}
      style={{
        fieldSizing: 'content',
        minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight,
        maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
        ...style,
      }}
    />
  );
});

// ─── Dedicated Prompt Cell ───────────────────────────────────────
export const PromptCell = DebouncedTextarea;

// ─── Debounced Input ─────────────────────────────────────────────
export const DebouncedInput = memo(function DebouncedInput({ value, onChange, delay = 150, ...props }) {
  const [local, setLocal] = useState(value || '');
  const timerRef = useRef(null);
  const isLocal = useRef(false);
  useEffect(() => {
    if (isLocal.current) {
      isLocal.current = false;
      return;
    }
    if (timerRef.current !== null) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocal(value || '');
  }, [value]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleChange = useCallback((e) => {
    const v = e.target.value;
    setLocal(v);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      isLocal.current = true;
      onChange?.(v);
    }, delay);
  }, [onChange, delay]);

  const handleBlur = useCallback((e) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      isLocal.current = true;
      onChange?.(local);
    }
    props.onBlur?.(e);
  }, [onChange, local, props]);

  return (
    <input
      {...props}
      value={local}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
});
