import { useState, useCallback } from 'react';
import { usePersistedState, usePersistedImages, usePersistedImage } from '../../lib/usePersistedState';
import { User, ChevronDown, ChevronRight, X, Maximize2, Layers } from 'lucide-react';
import { ImageUpload, ImageResult, ErrorBanner, LoadingButton, ImageLightbox, StudioModelSelector, StudioPrimaryButton, DebouncedTextarea, StudioThinkingPicker, getThinkingConfig } from '../Shared';
import PayloadViewer from '../PayloadViewer';
import FerroLoader from '../FerroLoader';
import DraggableCardList from '../DraggableCardList';
import { generateCharacterSheet } from '../../lib/gemini';
import { MODELS, MODEL_DISPLAY } from '../../lib/constants';
import AdvancedSettings, { useAdvancedSettings, getAdvancedConfig } from './AdvancedSettings';

export default function CharacterBuilderSubTab({ apiKey, onHistoryAdd }) {
  const [modelKey, setModelKey] = usePersistedState('cb_model', 'standard');
  const [thinkingLevel, setThinkingLevel] = usePersistedState('cb_thinking', 'low');
  const [sourceImage, setSourceImage] = usePersistedImage('cb_source');
  const [styleRefs, setStyleRefs] = usePersistedImages('cb_styleRefs');
  const [customPrompt, setCustomPrompt] = usePersistedState('cb_customPrompt', '');
  const [result, setResult] = usePersistedImage('cb_result');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewSrc, setPreviewSrc] = useState(null);
  const [previewName, setPreviewName] = useState('');
  const [styleOpen, setStyleOpen] = useState(false);

  // Advanced settings
  const advanced = useAdvancedSettings();

  const handleGenerate = useCallback(async () => {
    if (!apiKey) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const r = await generateCharacterSheet(apiKey, MODELS[modelKey].id, {
        sourceImage, styleRefs, customPrompt,
        advancedConfig: { ...getAdvancedConfig(advanced.settings), ...getThinkingConfig(modelKey, thinkingLevel) },
      });
      setResult(r);
      onHistoryAdd?.({ subTab: 'character', model: MODELS[modelKey].label, prompt: 'Character Sheet', result: r });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [apiKey, modelKey, thinkingLevel, sourceImage, styleRefs, customPrompt, advanced.settings, onHistoryAdd]);

  return (
    <div className="studio-split">
      {previewSrc && <ImageLightbox src={previewSrc} name={previewName} onClose={() => { setPreviewSrc(null); setPreviewName(''); }} />}
      
      {/* ── Left Controls Column (Draggable Islands) ────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        <DraggableCardList
          storageKey="character_v1"
          items={[
            {
              id: 'source',
              render: () => (
                <div className="studio-card p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="section-header !mb-0">Source Character</span>
                    {sourceImage && (
                      <button type="button" onClick={() => setSourceImage(null)} className="text-xs" style={{ color: 'var(--fg-faint)' }}>
                        Clear
                      </button>
                    )}
                  </div>
                  <ImageUpload label="" image={sourceImage} onImageChange={setSourceImage} onClear={() => setSourceImage(null)} compact />

                  <div>
                    <span className="section-header">Custom Prompt &amp; Attributes</span>
                    <DebouncedTextarea
                      value={customPrompt}
                      onChange={setCustomPrompt}
                      rows={2}
                      placeholder="e.g. In heavy dark armor, flowing silver cape, holding runic staff..."
                      className="input-field text-xs"
                    />
                  </div>

                  <StudioPrimaryButton
                    onClick={handleGenerate}
                    disabled={!apiKey || loading}
                    loading={loading}
                    label="Generate Character Sheet"
                    className="mt-2"
                  />
                </div>
              ),
            },
            {
              id: 'model',
              render: () => (
                <div className="studio-card p-5 space-y-3">
                  <span className="section-header !mb-0">Model &amp; Engine</span>
                  <StudioModelSelector value={modelKey} onChange={setModelKey} />
                  <StudioThinkingPicker modelKey={modelKey} value={thinkingLevel} onChange={setThinkingLevel} />
                </div>
              ),
            },
            {
              id: 'style_refs',
              render: () => (
                <div className="studio-card p-4 space-y-3">
                  <button
                    type="button"
                    onClick={() => setStyleOpen(!styleOpen)}
                    className="w-full flex items-center justify-between text-left select-none group"
                  >
                    <div className="flex items-center gap-2">
                      <Layers size={13} className="text-surface-400" />
                      <span className="section-header !mb-0">Style References</span>
                      {styleRefs.length > 0 && (
                        <span className="ff-badge" style={{ height: 18, fontSize: 9.5 }}>{styleRefs.length}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-surface-500">
                      <span className="text-xs font-medium">{styleOpen ? 'Collapse' : 'Expand'}</span>
                      {styleOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </div>
                  </button>

                  {styleOpen && (
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-2 animate-fade-in">
                      {styleRefs.length > 0 && (
                        <div className="flex gap-2 flex-wrap max-h-40 overflow-y-auto p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                          {styleRefs.map((sr, i) => {
                            const imgSrc = `data:${sr.mimeType};base64,${sr.base64}`;
                            return (
                              <div key={sr.id || i} className="relative group shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-white/10 select-none">
                                <img src={imgSrc} alt="" className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setPreviewSrc(imgSrc); setPreviewName(`Style Ref ${i + 1}`); }}
                                  className="absolute bottom-1 left-1 w-5 h-5 rounded bg-black/70 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10 shadow"
                                  title="Preview full image"
                                >
                                  <Maximize2 size={10} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setStyleRefs(prev => prev.filter((_, j) => j !== i)); }}
                                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-red-600 text-white/90 flex items-center justify-center opacity-80 group-hover:opacity-100 transition-all z-20"
                                  title="Remove reference"
                                >
                                  <X size={11} strokeWidth={2.5} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <ImageUpload label="" image={null} onImageChange={img => setStyleRefs(prev => [...prev, img])} onClear={() => {}} compact multiple />
                    </div>
                  )}
                </div>
              ),
            },
            {
              id: 'advanced',
              render: () => (
                <div className="studio-card !p-2.5">
                  <AdvancedSettings {...advanced} />
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* ── Right Canvas Column ─────────────────────── */}
      <div className="studio-preview flex flex-col justify-center items-center min-h-0">
        {result?.image ? (
          <div className="w-full max-w-2xl animate-slide-up space-y-3">
            <ImageResult image={result.image} text={result.text} filename={`character_${Date.now()}.png`} />
            <PayloadViewer payload={result.apiPayload} />
          </div>
        ) : !loading ? (
          <div className="empty-state select-none">
            <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>Character Sheet</h3>
            <p className="text-[13px] max-w-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              Upload a source character to generate a standardized multi-view reference sheet.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-2xl mx-auto my-auto">
            <FerroLoader aspectClass="aspect-video" label="Building Character Sheet" className="rounded-2xl" />
          </div>
        )}
      </div>
    </div>
  );
}
