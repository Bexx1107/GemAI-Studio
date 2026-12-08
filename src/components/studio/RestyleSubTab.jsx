import { useState, useCallback } from 'react';
import { usePersistedState, usePersistedImages, usePersistedImage } from '../../lib/usePersistedState';
import { Palette, FastForward, X, ImagePlus, ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { 
  ImageUpload, ImageResult, ErrorBanner, LoadingButton, DebouncedTextarea, DebouncedInput,
  StudioAspectRatioPicker, StudioModelSelector, StudioResolutionPicker, StudioPrimaryButton, StudioStyleGuidePicker,
  StudioThinkingPicker, getThinkingConfig
} from '../Shared';
import PayloadViewer from '../PayloadViewer';
import FerroLoader from '../FerroLoader';
import DraggableCardList from '../DraggableCardList';
import { restyleImage } from '../../lib/gemini';
import { resizeImage } from '../../lib/imageUtils';
import { MODELS, FREEDOM_LEVELS, STYLE_GUIDES, MODEL_DISPLAY, ASPECT_RATIOS } from '../../lib/constants';
import AdvancedSettings, { useAdvancedSettings, getAdvancedConfig } from './AdvancedSettings';

export default function RestyleSubTab({ apiKey, onHistoryAdd, onSendToContinueScene }) {
  const [modelKey, setModelKey] = usePersistedState('restyle_model', 'standard');
  const [thinkingLevel, setThinkingLevel] = usePersistedState('restyle_thinking', 'low');
  const [sourceImage, setSourceImage] = usePersistedImage('restyle_source');
  const [referenceImages, setReferenceImages] = usePersistedImages('restyle_refs');
  const [targetStyle, setTargetStyle] = usePersistedState('restyle_target', '');
  const [styleGuideKey, setStyleGuideKey] = usePersistedState('restyle_styleGuide', 'none');
  const [freedomKey, setFreedomKey] = usePersistedState('restyle_freedom', 'balanced');
  const [customStyleGuide, setCustomStyleGuide] = usePersistedState('restyle_customStyle', '');
  const [customPrompt, setCustomPrompt] = usePersistedState('restyle_customPrompt', '');
  const [aspectRatio, setAspectRatio] = usePersistedState('restyle_aspect', '16:9');
  const [resolution, setResolution] = usePersistedState('restyle_resolution', 'auto');
  const [refsOpen, setRefsOpen] = useState(false);
  const [result, setResult] = usePersistedImage('restyle_result');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Advanced settings
  const advanced = useAdvancedSettings();

  // Check if we have enough input to generate
  const hasStyleGuide = styleGuideKey !== 'none';
  const hasTargetStyle = targetStyle.trim().length > 0;
  const hasCustomPrompt = customPrompt.trim().length > 0;
  const canGenerate = sourceImage && apiKey && (hasStyleGuide || hasTargetStyle || hasCustomPrompt);

  const effectiveTargetStyle = (() => {
    const parts = [];
    if (styleGuideKey !== 'none' && styleGuideKey !== 'custom') {
      parts.push(STYLE_GUIDES[styleGuideKey]?.label || '');
    }
    if (targetStyle.trim()) parts.push(targetStyle.trim());
    return parts.join(' — ') || (hasCustomPrompt ? customPrompt.trim() : 'Apply the style guide');
  })();

  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const sg = STYLE_GUIDES[styleGuideKey];
      let styleGuideJSON = null;
      let additionalInstructions = '';
      if (styleGuideKey === 'custom' && customStyleGuide?.trim()) {
        styleGuideJSON = customStyleGuide.trim();
      } else if (styleGuideKey !== 'none' && sg?.guide) {
        styleGuideJSON = sg.guide;
        additionalInstructions = sg.additionalInstructions || '';
      }

      const r = await restyleImage(apiKey, MODELS[modelKey].id, {
        sourceImage,
        targetStyle: effectiveTargetStyle,
        freedomLabel: FREEDOM_LEVELS[freedomKey].label,
        freedomInstruction: FREEDOM_LEVELS[freedomKey].instruction,
        customPrompt,
        aspectRatio,
        resolution,
        styleGuideJSON,
        additionalInstructions,
        referenceImages,
        advancedConfig: { ...getAdvancedConfig(advanced.settings), ...getThinkingConfig(modelKey, thinkingLevel) },
      });
      setResult(r);
      onHistoryAdd?.({ subTab: 'restyle', model: MODELS[modelKey].label, prompt: `Restyle → ${effectiveTargetStyle}`, result: r });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [apiKey, modelKey, thinkingLevel, sourceImage, effectiveTargetStyle, styleGuideKey, freedomKey, customStyleGuide, customPrompt, aspectRatio, resolution, referenceImages, advanced.settings, onHistoryAdd, canGenerate]);

  return (
    <div className="studio-split">
      {/* ── Left Controls Column ────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        <DraggableCardList storageKey="restyle_v1">
        {/* ── CARD 1: SOURCE & STYLE TARGET HERO ────── */}
        <div data-card-id="source" className="studio-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-surface-400">Source Image</span>
            {sourceImage && (
              <button onClick={() => setSourceImage(null)} className="text-xs text-surface-500 hover:text-red-400">
                Clear
              </button>
            )}
          </div>
          <ImageUpload label="" image={sourceImage} onImageChange={setSourceImage} onClear={() => setSourceImage(null)} compact />

          <div className="pt-1 space-y-1.5">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-surface-400 mb-1">
                Preset Style Guide
              </span>
              <StudioStyleGuidePicker value={styleGuideKey} onChange={setStyleGuideKey} />
            </div>

            {styleGuideKey === 'custom' && (
              <div className="animate-fade-in">
                <DebouncedTextarea 
                  value={customStyleGuide} 
                  onChange={setCustomStyleGuide} 
                  rows={3}
                  placeholder="Paste JSON config or style constraints..."
                  className="input-field font-mono text-xs" 
                />
              </div>
            )}

            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-surface-400 mb-1">
                Target Style Description
              </span>
              <DebouncedInput 
                value={targetStyle} 
                onChange={setTargetStyle}
                placeholder="e.g. Studio Ghibli watercolor, Cyberpunk oil painting..."
                className="input-field py-1 text-xs" 
              />
            </div>
          </div>

          <StudioPrimaryButton 
            onClick={handleGenerate} 
            disabled={!canGenerate || loading} 
            loading={loading}
            icon={Palette} 
            label="Restyle Image" 
            hotkey="⌘↵"
            className="mt-2" 
          />
        </div>

        {/* ── CARD 2: PARAMETERS ────────────────────── */}
        <div data-card-id="parameters" className="studio-card p-5 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-surface-400">Parameters</span>

          {/* Model */}
          <div>
            <span className="block text-xs uppercase font-bold text-surface-400 mb-1.5 tracking-wider">Model & Engine</span>
            <StudioModelSelector 
              value={modelKey} 
              onChange={setModelKey} 
            />
          </div>

          <StudioThinkingPicker
            modelKey={modelKey}
            value={thinkingLevel}
            onChange={setThinkingLevel}
          />

          {/* Freedom Level */}
          <div>
            <span className="block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>Freedom Level</span>
            <div
              data-ff-pool="tight"
              className="gem-seg-pool"
              style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
            >
              {Object.entries(FREEDOM_LEVELS).map(([k, f]) => {
                const isActive = freedomKey === k;
                return (
                  <button
                    key={k}
                    type="button"
                    data-ff-drop
                    onClick={() => setFreedomKey(k)}
                    className={`gem-seg-btn ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] mt-1.5" style={{ color: 'var(--fg-faint)' }}>{FREEDOM_LEVELS[freedomKey].desc}</p>
          </div>

          {/* Aspect Ratio */}
          <div>
            <span className="block text-xs uppercase font-bold text-surface-400 mb-1.5 tracking-wider">Aspect Ratio</span>
            <StudioAspectRatioPicker 
              value={aspectRatio} 
              onChange={setAspectRatio} 
            />
          </div>

          {/* Resolution */}
          <div>
            <span className="block text-xs uppercase font-bold text-surface-400 mb-1.5 tracking-wider">Resolution</span>
            <StudioResolutionPicker 
              value={resolution} 
              onChange={setResolution} 
              allow8K={modelKey === 'banana3'}
              disabled={modelKey === 'standard' || modelKey === 'banana2lite'} 
            />
          </div>

          <div>
            <span className="block text-xs uppercase font-bold text-surface-500 mb-1 tracking-wider">Additional Notes</span>
            <DebouncedTextarea 
              value={customPrompt} 
              onChange={setCustomPrompt} 
              rows={2} 
              placeholder="Optional extra instructions..."
              className="input-field text-xs" 
            />
          </div>
        </div>

        {/* ── CARD 3: REFERENCE IMAGES DRAWER ───────── */}
        <div data-card-id="references" className="studio-card p-4">
          <button 
            onClick={() => setRefsOpen(!refsOpen)}
            className="w-full flex items-center justify-between text-left select-none group"
          >
            <div className="flex items-center gap-2">
              <Layers size={13} className="text-surface-400 group-hover:text-white transition-colors" />
              <span className="text-xs font-bold uppercase tracking-wider text-surface-400 group-hover:text-surface-200 transition-colors">
                Style References
              </span>
              {referenceImages.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-white/[0.08] text-white text-[9px] font-mono font-semibold">
                  {referenceImages.length} images
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-surface-500 group-hover:text-white transition-colors">
              <span className="text-xs font-medium">{refsOpen ? 'Collapse' : 'Expand'}</span>
              {refsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </div>
          </button>

          {refsOpen && (
            <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-2 animate-fade-in">
              {referenceImages.length > 0 && (
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                  {referenceImages.map((img, i) => {
                    const imgSrc = `data:${img.mimeType};base64,${img.base64}`;
                    return (
                      <div key={img.id || i} className="relative group shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-white/10 bg-[#18181b] select-none">
                        <img src={imgSrc} alt="" className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReferenceImages(prev => prev.filter((_, j) => j !== i));
                          }}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-red-600 text-white/90 hover:text-white flex items-center justify-center opacity-80 group-hover:opacity-100 transition-all z-20 shadow-md hover:scale-110"
                          title="Remove reference"
                          aria-label="Remove reference"
                        >
                          <X size={11} strokeWidth={2.5} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex gap-1.5">
                <label className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded border border-dashed border-white/10 cursor-pointer hover:border-white/25 hover:bg-white/[0.02] transition-colors text-xs text-surface-400 font-medium">
                  <ImagePlus size={13} />
                  <span>{referenceImages.length === 0 ? 'Add style references' : 'Add more'}</span>
                  <input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    for (const file of files) {
                      if (!file.type.startsWith('image/')) continue;
                      const result = await resizeImage(file);
                      setReferenceImages(prev => [...prev, result]);
                    }
                    e.target.value = '';
                  }} />
                </label>
                {referenceImages.length > 0 && (
                  <button onClick={() => setReferenceImages([])} className="px-2.5 h-10 px-3 text-xs text-red-400 hover:text-red-300 font-medium">
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── CARD 4: ADVANCED SETTINGS ─────────────── */}
        <div data-card-id="advanced" className="studio-card !p-2.5">
          <AdvancedSettings {...advanced} />
        </div>
        </DraggableCardList>
      </div>

      {/* ── Right Canvas Column ─────────────────────── */}
      <div className="studio-preview flex flex-col justify-center items-center min-h-0">
        {result?.image ? (
          <div className="w-full max-w-2xl animate-slide-up space-y-3">
            <ImageResult image={result.image} text={result.text} filename={`restyle_${Date.now()}.png`} />
            {onSendToContinueScene && (
              <button 
                onClick={() => onSendToContinueScene(result.image)}
                className="w-full py-2.5 rounded-lg bg-white text-black font-bold text-xs flex items-center justify-center gap-2 hover:bg-neutral-200 transition-all shadow-md"
              >
                <FastForward size={14} /> Send to Continue Scene
              </button>
            )}
            <PayloadViewer payload={result.apiPayload} />
          </div>
        ) : !loading ? (
          <div className="empty-state select-none">
            <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>Restyle</h3>
            <p className="text-[13px] max-w-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              Upload a source image, choose a style guide or describe a target look, and click Restyle.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-2xl mx-auto my-auto">
            <FerroLoader aspectClass="aspect-video" label="Restyling Image" className="rounded-2xl" />
          </div>
        )}
      </div>
    </div>
  );
}
