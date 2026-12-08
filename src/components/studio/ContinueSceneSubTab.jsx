import { useState, useCallback, useEffect, memo } from 'react';
import { usePersistedState, usePersistedImages, usePersistedImage } from '../../lib/usePersistedState';
import { FastForward, ChevronDown, ChevronRight, X, ArrowRight, Maximize2, Check, Layers, Pencil, Trash2 } from 'lucide-react';
import { 
  ImageUpload, ImageResult, ErrorBanner, LoadingButton, ImageLightbox, DebouncedTextarea,
  StudioAspectRatioPicker, StudioModelSelector, StudioResolutionPicker, StudioPrimaryButton, StudioStyleGuidePicker,
  StudioThinkingPicker, getThinkingConfig
} from '../Shared';
import PayloadViewer from '../PayloadViewer';
import FerroLoader from '../FerroLoader';
import DraggableCardList from '../DraggableCardList';
import { continueScene } from '../../lib/gemini';
import { MODELS, STYLE_GUIDES, MODEL_DISPLAY, ASPECT_RATIOS } from '../../lib/constants';
import AdvancedSettings, { useAdvancedSettings, getAdvancedConfig } from './AdvancedSettings';

const RESOLUTIONS = [
  { key: 'auto', label: 'Auto' },
  { key: '1K', label: '1K' },
  { key: '2K', label: '2K' },
  { key: '4K', label: '4K' },
];

export default function ContinueSceneSubTab({ apiKey, onHistoryAdd, injectedSourceImage, onConsumeInjected }) {
  const [modelKey, setModelKey] = usePersistedState('cont_model', 'standard');
  const [thinkingLevel, setThinkingLevel] = usePersistedState('cont_thinking', 'low');
  const [sourceImage, setSourceImage] = usePersistedImage('cont_source');
  const [direction, setDirection] = usePersistedState('cont_direction', '');
  const [aspectRatio, setAspectRatio] = usePersistedState('cont_aspect', '16:9');
  const [resolution, setResolution] = usePersistedState('cont_resolution', 'auto');
  const [styleKey, setStyleKey] = usePersistedState('cont_style', 'none');
  const [customStyleGuide, setCustomStyleGuide] = usePersistedState('cont_customStyle', '');

  // Character references
  const [characterRefs, setCharacterRefs] = usePersistedImages('cont_charRefs');
  const [editingName, setEditingName] = useState(-1);
  const [editNameValue, setEditNameValue] = useState('');

  // Reference images
  const [referenceImages, setReferenceImages] = usePersistedImages('cont_refs');

  // References drawer tab
  const [refTab, setRefTab] = useState('character');
  const [refDrawerOpen, setRefDrawerOpen] = useState(false);

  const [result, setResult] = usePersistedImage('cont_result');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewSrc, setPreviewSrc] = useState(null);
  const [previewName, setPreviewName] = useState('');

  // Advanced settings
  const advanced = useAdvancedSettings();

  // Accept injected source image from Generate tab
  useEffect(() => {
    if (injectedSourceImage) {
      setSourceImage(injectedSourceImage);
      onConsumeInjected?.();
    }
  }, [injectedSourceImage, onConsumeInjected]);

  // Use result as new source (chain frames)
  const handleUseResultAsSource = useCallback(() => {
    if (result?.image) {
      setSourceImage(result.image);
      setResult(null);
    }
  }, [result]);

  const handleAddCharacter = (img) => {
    const count = characterRefs.length + 1;
    setCharacterRefs(prev => [...prev, { ...img, name: `Character ${count}`, selected: true }]);
  };

  const toggleCharSelected = (i) => {
    setCharacterRefs(prev => prev.map((r, j) => j === i ? { ...r, selected: !r.selected } : r));
  };

  const handleGenerate = useCallback(async () => {
    if (!sourceImage || !apiKey) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const sg = STYLE_GUIDES[styleKey];
      let styleGuideJSON = null;
      if (styleKey === 'custom' && customStyleGuide?.trim()) {
        styleGuideJSON = customStyleGuide.trim();
      } else if (sg?.guide) {
        styleGuideJSON = sg.guide;
      }

      const r = await continueScene(apiKey, MODELS[modelKey].id, {
        sourceImage,
        direction,
        aspectRatio,
        resolution,
        characters: characterRefs.filter(c => c.selected !== false),
        referenceImages: referenceImages.filter(r => r.selected !== false),
        styleGuideJSON,
        additionalInstructions: sg?.additionalInstructions || '',
        advancedConfig: { ...getAdvancedConfig(advanced.settings), ...getThinkingConfig(modelKey, thinkingLevel) },
      });
      setResult(r);
      onHistoryAdd?.({ subTab: 'continue', model: MODELS[modelKey].label, prompt: direction || 'Continue scene', result: r });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [apiKey, modelKey, thinkingLevel, sourceImage, direction, aspectRatio, resolution, styleKey, customStyleGuide, characterRefs, referenceImages, advanced.settings, onHistoryAdd]);

  const totalRefs = characterRefs.length + referenceImages.length;
  const activeRefs = characterRefs.filter(c => c.selected !== false).length + referenceImages.filter(r => r.selected !== false).length;

  return (
    <div className="studio-split">
      {previewSrc && (
        <ImageLightbox 
          src={previewSrc} 
          name={previewName} 
          onClose={() => { setPreviewSrc(null); setPreviewName(''); }} 
        />
      )}

      {/* ── Left Controls Column ────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        <DraggableCardList storageKey="continue_v1">
        {/* ── CARD 1: SOURCE FRAME & DIRECTION HERO ─── */}
        <div data-card-id="source" className="studio-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-surface-400">Current Scene Frame</span>
            {sourceImage && (
              <button 
                onClick={() => setSourceImage(null)} 
                className="text-xs text-surface-500 hover:text-red-400 transition-colors"
              >
                Clear
              </button>
            )}
          </div>
          <ImageUpload 
            image={sourceImage} 
            onImageChange={setSourceImage} 
            onClear={() => setSourceImage(null)} 
            compact 
          />

          <div className="pt-1">
            <span className="block text-xs font-bold uppercase tracking-wider text-surface-400 mb-1">
              Scene Direction
            </span>
            <DebouncedTextarea 
              value={direction} 
              onChange={setDirection} 
              rows={3}
              placeholder="Describe what happens next in the sequence..."
              className="input-field" 
            />
          </div>

          <StudioPrimaryButton 
            onClick={handleGenerate} 
            disabled={!sourceImage || !apiKey || loading} 
            loading={loading} 
            icon={FastForward} 
            label="Generate Next Frame" 
            hotkey="⌘↵"
            className="mt-2" 
          />
        </div>

        {/* ── CARD 2: PARAMETERS ────────────────────── */}
        <div data-card-id="parameters" className="studio-card p-5 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-surface-400">Settings</span>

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

          {/* Style Guide */}
          <div className="pt-0.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs uppercase font-bold text-surface-500 tracking-wider">Style</span>
                {styleKey !== 'none' && (
                  <button
                    type="button"
                    onClick={() => setStyleKey('none')}
                    className="text-xs text-surface-500 hover:text-blue-500 dark:hover:text-white transition-colors cursor-pointer font-medium"
                  >
                    Reset
                  </button>
                )}
              </div>
              <StudioStyleGuidePicker value={styleKey} onChange={setStyleKey} />
            </div>
          </div>

          {styleKey === 'custom' && (
            <div className="pt-1 animate-fade-in">
              <DebouncedTextarea 
                value={customStyleGuide} 
                onChange={setCustomStyleGuide} 
                rows={3}
                placeholder="Paste JSON config or style constraints..."
                className="input-field font-mono text-xs" 
              />
            </div>
          )}
        </div>

        {/* ── CARD 3: REFERENCES DRAWER ─────────────── */}
        <div data-card-id="references" className="studio-card p-4">
          <button 
            onClick={() => setRefDrawerOpen(!refDrawerOpen)}
            className="w-full flex items-center justify-between text-left select-none group"
          >
            <div className="flex items-center gap-2">
              <Layers size={13} className="text-surface-400 group-hover:text-white transition-colors" />
              <span className="text-xs font-bold uppercase tracking-wider text-surface-400 group-hover:text-surface-200 transition-colors">
                References
              </span>
              {totalRefs > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-white/[0.08] text-white text-[9px] font-mono font-semibold">
                  {activeRefs}/{totalRefs} active
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-surface-500 group-hover:text-white transition-colors">
              <span className="text-xs font-medium">{refDrawerOpen ? 'Collapse' : 'Expand'}</span>
              {refDrawerOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </div>
          </button>

          {refDrawerOpen && (
            <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-2 animate-fade-in">
              {/* Tab Selector */}
              <div className="flex items-center gap-1 p-0.5 rounded bg-[#090a0d] border border-white/[0.06]">
                <button
                  onClick={() => setRefTab('character')}
                  className={`flex-1 py-1 rounded text-[10.5px] font-medium transition-colors ${
                    refTab === 'character' ? 'bg-[#18181b] text-white font-semibold' : 'text-surface-400 hover:text-white'
                  }`}
                >
                  Characters ({characterRefs.length})
                </button>
                <button
                  onClick={() => setRefTab('style')}
                  className={`flex-1 py-1 rounded text-[10.5px] font-medium transition-colors ${
                    refTab === 'style' ? 'bg-[#18181b] text-white font-semibold' : 'text-surface-400 hover:text-white'
                  }`}
                >
                  Images ({referenceImages.length})
                </button>
              </div>

              {refTab === 'character' ? (
                <div className="space-y-1.5">
                  {characterRefs.length > 0 && (
                    <div className="space-y-1 max-h-36 overflow-y-auto p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                      {characterRefs.map((ref, i) => {
                        const imgSrc = `data:${ref.mimeType};base64,${ref.base64}`;
                        const isSelected = ref.selected !== false;
                        return (
                          <div 
                            key={ref.id || i} 
                            onClick={() => toggleCharSelected(i)}
                            className={`flex items-center gap-2.5 p-2 rounded-lg border transition-all cursor-pointer select-none group ${
                              isSelected 
                                ? 'bg-[#18181b] border-white/12 shadow-sm' 
                                : 'bg-[#111215]/60 border-white/[0.04] opacity-50 hover:opacity-80'
                            }`}
                            title={isSelected ? 'Click to exclude' : 'Click to include'}
                          >
                            {/* Inclusion Checkbox */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCharSelected(i);
                              }}
                              className={`shrink-0 w-4.5 h-4.5 rounded border flex items-center justify-center transition-colors ${
                                isSelected ? 'bg-blue-600 text-white border-blue-500' : 'bg-transparent border-white/25 text-transparent hover:border-white/50'
                              }`}
                              title={isSelected ? 'Included — click to exclude' : 'Excluded — click to include'}
                            >
                              <Check size={11} strokeWidth={2.5} className={isSelected ? 'block' : 'hidden'} />
                            </button>

                            {/* Thumbnail with preview hover */}
                            <div 
                              className="relative shrink-0 w-8 h-8 rounded-md overflow-hidden border border-white/10 group/thumb"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewSrc(imgSrc);
                                setPreviewName(ref.name);
                              }}
                              title="Click to preview"
                            >
                              <img 
                                src={imgSrc} 
                                alt="" 
                                className="w-full h-full object-cover transition-transform group-hover/thumb:scale-110"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center">
                                <Maximize2 size={10} className="text-white" />
                              </div>
                            </div>

                            {/* Name / Rename Input */}
                            <div className="flex-1 min-w-0" onClick={e => editingName === i && e.stopPropagation()}>
                              {editingName === i ? (
                                <div className="flex items-center gap-1">
                                  <input 
                                    value={editNameValue} 
                                    onChange={e => setEditNameValue(e.target.value)} 
                                    className="px-1.5 py-0.5 text-xs rounded bg-[#090a0d] border border-blue-500/50 text-white outline-none flex-1" 
                                    autoFocus 
                                    onKeyDown={e => { 
                                      if (e.key === 'Enter') { 
                                        setCharacterRefs(prev => prev.map((r, j) => j === i ? { ...r, name: editNameValue.trim() || r.name } : r)); 
                                        setEditingName(-1); 
                                      } 
                                      if (e.key === 'Escape') setEditingName(-1);
                                    }} 
                                    onBlur={() => {
                                      setCharacterRefs(prev => prev.map((r, j) => j === i ? { ...r, name: editNameValue.trim() || r.name } : r)); 
                                      setEditingName(-1); 
                                    }}
                                  />
                                  <button 
                                    type="button"
                                    onClick={(e) => { 
                                      e.stopPropagation();
                                      setCharacterRefs(prev => prev.map((r, j) => j === i ? { ...r, name: editNameValue.trim() || r.name } : r)); 
                                      setEditingName(-1); 
                                    }} 
                                    className="btn-primary rounded w-5 h-5 flex items-center justify-center shrink-0"
                                  >
                                    <Check size={10} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-1">
                                  <span className={`text-[11.5px] font-medium truncate ${isSelected ? 'text-surface-200' : 'text-surface-400'}`}>
                                    {ref.name}
                                  </span>
                                  <button 
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingName(i);
                                      setEditNameValue(ref.name);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 text-surface-500 hover:text-white p-1 rounded transition-opacity"
                                    title={`Rename "${ref.name}"`}
                                  >
                                    <Pencil size={10} />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Delete Button */}
                            <button 
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCharacterRefs(prev => prev.filter((_, j) => j !== i));
                              }} 
                              className="shrink-0 text-surface-400 hover:text-red-400 p-1.5 rounded-md hover:bg-red-500/15 transition-all"
                              title="Remove character"
                              aria-label="Remove character"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <ImageUpload image={null} onImageChange={handleAddCharacter} onClear={() => {}} compact />
                </div>
              ) : (
                <div className="space-y-1.5">
                  {referenceImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                      {referenceImages.map((ref, i) => {
                        const imgSrc = `data:${ref.mimeType};base64,${ref.base64}`;
                        const isSelected = ref.selected !== false;
                        return (
                          <div 
                            key={ref.id || i} 
                            onClick={() => {
                              setReferenceImages(prev => prev.map((r, j) => j === i ? { ...r, selected: !isSelected } : r));
                            }}
                            className={`relative group shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all select-none cursor-pointer ${
                              isSelected 
                                ? 'border-blue-500 shadow-sm shadow-blue-500/30' 
                                : 'border-white/10 opacity-40 hover:opacity-75'
                            }`}
                            title={isSelected ? 'Active reference (click to exclude)' : 'Excluded reference (click to include)'}
                          >
                            <img 
                              src={imgSrc} 
                              alt="" 
                              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />

                            {/* Inclusion Checkbox Badge (inside top-left) */}
                            <div 
                              className={`absolute top-1 left-1 w-5 h-5 rounded flex items-center justify-center transition-colors shadow z-10 ${
                                isSelected 
                                  ? 'bg-blue-600 text-white shadow-blue-900/50' 
                                  : 'bg-black/70 border border-white/30 text-transparent'
                              }`}
                            >
                              <Check size={11} strokeWidth={2.5} className={isSelected ? 'block' : 'hidden'} />
                            </div>

                            {/* Preview Icon (inside bottom-left, on hover) */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewSrc(imgSrc);
                                setPreviewName(`Reference ${i + 1}`);
                              }}
                              className="absolute bottom-1 left-1 w-5 h-5 rounded bg-black/70 hover:bg-black/90 text-white/90 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10 shadow"
                              title="Preview full image"
                            >
                              <Maximize2 size={10} />
                            </button>

                            {/* Remove Button (inside top-right, always accessible, stopPropagation) */}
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
                  <ImageUpload image={null} onImageChange={img => setReferenceImages(prev => [...prev, { ...img, selected: true }])} onClear={() => {}} compact multiple />
                </div>
              )}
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
            <ImageResult image={result.image} text={result.text} filename={`continue_${Date.now()}.png`} />
            <button 
              onClick={handleUseResultAsSource}
              className="w-full py-2.5 rounded-lg bg-white text-black font-bold text-xs flex items-center justify-center gap-2 hover:bg-neutral-200 transition-all shadow-md"
            >
              <ArrowRight size={14} /> Use This as Next Source Frame
            </button>
            <PayloadViewer payload={result.apiPayload} />
          </div>
        ) : !loading ? (
          <div className="empty-state select-none">
            <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>Continue Scene</h3>
            <p className="text-[13px] max-w-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              Upload a source frame, describe what happens next in the sequence, and generate.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-2xl mx-auto my-auto">
            <FerroLoader aspectClass="aspect-video" label="Continuing Scene" className="rounded-2xl" />
          </div>
        )}
      </div>
    </div>
  );
}
