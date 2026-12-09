import { useState, useEffect, useCallback, useRef, useMemo, memo } from 'react';
import { usePersistedState, usePersistedImages, usePersistedGallery, getGalleryFullImage, saveGalleryFullImage } from '../../lib/usePersistedState';
import { estimateLiveCost } from '../../lib/usageTracker';
import { 
  Sparkles, MapPin, ChevronDown, ChevronRight, Link2, Pause, Users, 
  Package, Badge, Pencil, Check, X, Maximize2, Download, FastForward, 
  Trash2, RefreshCw, AlertTriangle, Layers, Plus, Eye, EyeOff, Atom, Orbit, Car, Compass, Camera, ImagePlus, RotateCcw, ArrowUpRight
} from 'lucide-react';
import { 
  ImageUpload, LoadingButton, ImageLightbox, ErrorBanner,
  StudioAspectRatioPicker, StudioModelSelector, StudioResolutionPicker, StudioPrimaryButton,
  StudioThinkingPicker, StudioOutputModePicker, getThinkingConfig
} from '../Shared';
import PayloadViewer from '../PayloadViewer';
import FerroLoader from '../FerroLoader';
import DraggableCardList from '../DraggableCardList';
import MentionTextarea from './MentionTextarea';
import { generateImage, generateLocationDescription, upscaleImage } from '../../lib/gemini';
import { MODELS, STYLE_GUIDES, MODEL_DISPLAY, ASPECT_RATIOS } from '../../lib/constants';
import { imageToDataUrl, imageToBlobUrlAsync, downloadImage, createThumbnail, downloadLayersZip } from '../../lib/imageUtils';
import AdvancedSettings, { useAdvancedSettings, getAdvancedConfig } from './AdvancedSettings';

const TYPE_DEFAULTS = {
  character: 'Character',
  asset: 'Asset',
  logo: 'Logo',
  location: 'Location',
};

const RESOLUTIONS = [
  { key: 'auto', label: 'Auto' },
  { key: '512', label: '512px' },
  { key: '1K', label: '1K' },
  { key: '2K', label: '2K' },
  { key: '4K', label: '4K' },
];

// ─── Unified Tabbed Visual References Drawer ─────────────────────
const VisualReferencesDrawer = memo(function VisualReferencesDrawer({
  characterRefs, setCharacterRefs,
  assetRefs, setAssetRefs,
  logoRefs, setLogoRefs,
  locationRefs, setLocationRefs,
  generalRefs, setGeneralRefs,
  locationEnabled, setLocationEnabled,
  locationName, setLocationName,
  locationCache, setLocationCache,
  locationLoading, handleGenLocation,
  onPreview
}) {
  const [activeTab, setActiveTab] = useState('character');
  const [isOpen, setIsOpen] = useState(false);
  const [editIdx, setEditIdx] = useState(-1);
  const [editValue, setEditValue] = useState('');

  const totalEntityCount = characterRefs.length + assetRefs.length + logoRefs.length + locationRefs.length;
  const totalGeneralCount = generalRefs.length;
  const totalCount = totalEntityCount + totalGeneralCount + (locationEnabled ? 1 : 0);

  const selectedCount = 
    characterRefs.filter(r => r.selected !== false).length +
    assetRefs.filter(r => r.selected !== false).length +
    logoRefs.filter(r => r.selected !== false).length +
    locationRefs.filter(r => r.selected !== false).length +
    generalRefs.filter(r => r.selected !== false).length +
    (locationEnabled ? 1 : 0);

  const getTabProps = () => {
    switch (activeTab) {
      case 'character': return { refs: characterRefs, setRefs: setCharacterRefs, type: 'character', label: 'Character' };
      case 'asset': return { refs: assetRefs, setRefs: setAssetRefs, type: 'asset', label: 'Asset' };
      case 'logo': return { refs: logoRefs, setRefs: setLogoRefs, type: 'logo', label: 'Logo' };
      case 'location': return { refs: locationRefs, setRefs: setLocationRefs, type: 'location', label: 'Location' };
      default: return null;
    }
  };

  const startRename = (i, currentName) => {
    setEditIdx(i);
    setEditValue(currentName || '');
  };

  const commitRename = (i, setRefs) => {
    if (editValue.trim()) {
      setRefs(prev => prev.map((r, j) => j === i ? { ...r, name: editValue.trim() } : r));
    }
    setEditIdx(-1);
  };

  const toggleSelected = (i, setRefs) => {
    setRefs(prev => prev.map((r, j) => j === i ? { ...r, selected: !r.selected } : r));
  };

  const handleAdd = (img, type, setRefs) => {
    setRefs(prev => {
      const count = prev.length + 1;
      const defaultName = `${TYPE_DEFAULTS[type]} ${count}`;
      return [...prev, { ...img, type, name: defaultName, selected: true }];
    });
  };

  const tabProps = getTabProps();

  return (
    <div className="studio-card p-4 space-y-3 transition-all">
      {/* Header bar */}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between text-left select-none group"
      >
        <div className="flex items-center gap-2">
          <Layers size={13} className="text-surface-400 group-hover:text-white transition-colors" />
          <span className="text-xs font-bold uppercase tracking-wider text-surface-400 group-hover:text-surface-200 transition-colors">
            Visual References
          </span>
          {totalCount > 0 && (
            <span className="px-1.5 py-0.2 rounded bg-white/[0.08] text-white text-[9px] font-mono font-semibold">
              {selectedCount}/{totalCount} active
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-surface-500 group-hover:text-white transition-colors">
          <span className="text-xs font-medium text-surface-400">{isOpen ? 'Collapse' : 'Expand'}</span>
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </div>
      </button>

      {/* Drawer content */}
      {isOpen && (
        <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-2.5 animate-fade-in">
          {/* Sub-tab Navigation (Ferrofluid Pool) */}
          <div
            data-ff-pool="tight"
            className="flex items-center gap-0.5 p-1 rounded-2xl overflow-hidden ref-tabs-container"
            style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
          >
            {[
              { id: 'character', label: 'Chars', count: characterRefs.length },
              { id: 'asset', label: 'Assets', count: assetRefs.length },
              { id: 'logo', label: 'Logos', count: logoRefs.length },
              { id: 'location', label: 'Locs', count: locationRefs.length },
              { id: 'general', label: 'Images', count: generalRefs.length },
              { id: 'environment', label: 'Env', count: 0, activeDot: locationEnabled },
            ].map(tab => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-ff-drop
                  onClick={() => setActiveTab(tab.id)}
                  className={`gem-seg-btn flex-1 whitespace-nowrap !h-7 !px-2 !gap-1 !text-[10.5px] ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
                >
                  <span>{tab.label}</span>
                  {tab.activeDot && (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: isActive ? 'var(--inv-fg)' : 'var(--fg)' }}
                    />
                  )}
                  {tab.count > 0 && (
                    <span
                      className="text-[9px] font-mono font-semibold tabular-nums"
                      style={{ opacity: isActive ? 0.72 : 0.55 }}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Named Entity Tab Content */}
          {tabProps && (
            <div className="space-y-2">
              {tabProps.refs.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {tabProps.refs.map((ref, i) => {
                    const imgSrc = `data:${ref.mimeType};base64,${ref.base64}`;
                    const isSelected = ref.selected !== false;
                    return (
                      <div 
                        key={ref.id || i} 
                        onClick={() => toggleSelected(i, tabProps.setRefs)}
                        className={`flex items-center gap-2.5 p-2 rounded-xl border transition-all cursor-pointer select-none group ${
                          isSelected ? '' : 'opacity-50 hover:opacity-80'
                        }`}
                        style={{
                          background: isSelected ? 'var(--surface-alt)' : 'var(--ground)',
                          borderColor: isSelected ? 'var(--edge-strong)' : 'var(--edge)',
                        }}
                        title={isSelected ? 'Click to exclude' : 'Click to include'}
                      >
                        {/* Inclusion checkbox */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelected(i, tabProps.setRefs);
                          }}
                          className={`shrink-0 w-4.5 h-4.5 rounded border flex items-center justify-center transition-colors ${
                            isSelected ? 'bg-blue-600 text-white border-blue-500' : 'bg-transparent border-white/25 text-transparent hover:border-white/50'
                          }`}
                          title={isSelected ? 'Included — click to exclude' : 'Excluded — click to include'}
                        >
                          <Check size={11} strokeWidth={2.5} className={isSelected ? 'block' : 'hidden'} />
                        </button>

                        {/* Thumbnail with preview on hover */}
                        <div 
                          className="relative shrink-0 w-8 h-8 rounded-md overflow-hidden border border-white/10 group/thumb"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPreview?.(imgSrc, ref.name);
                          }}
                          title="Click to preview"
                        >
                          <img
                            src={imgSrc} 
                            alt={ref.name}
                            className="w-full h-full object-cover transition-transform group-hover/thumb:scale-110"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center">
                            <Eye size={11} className="text-white" />
                          </div>
                        </div>

                        {/* Name or Rename Input */}
                        <div className="flex-1 min-w-0" onClick={e => editIdx === i && e.stopPropagation()}>
                          {editIdx === i ? (
                            <div className="flex items-center gap-1">
                              <input
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                onKeyDown={e => { 
                                  if (e.key === 'Enter') commitRename(i, tabProps.setRefs); 
                                  if (e.key === 'Escape') setEditIdx(-1); 
                                }}
                                onBlur={() => commitRename(i, tabProps.setRefs)}
                                autoFocus
                                className="flex-1 px-1.5 py-0.5 text-xs rounded border outline-none"
                                style={{ background: 'var(--ground)', borderColor: 'var(--fg)', color: 'var(--fg)' }}
                              />
                              <button 
                                type="button"
                                onClick={(e) => { e.stopPropagation(); commitRename(i, tabProps.setRefs); }} 
                                className="btn-primary rounded w-5 h-5 flex items-center justify-center shrink-0"
                              >
                                <Check size={10} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1">
                              <span className={`text-[11.5px] font-medium truncate ${isSelected ? 'text-surface-200' : 'text-surface-400'}`}>
                                {ref.name || `${TYPE_DEFAULTS[tabProps.type]} ${i + 1}`}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startRename(i, ref.name);
                                }}
                                className="opacity-0 group-hover:opacity-100 text-surface-500 hover:text-white p-1 rounded transition-opacity"
                                title={`Rename "${ref.name}"`}
                              >
                                <Pencil size={10} />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Delete button with clear target and stopPropagation */}
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            tabProps.setRefs(prev => prev.filter((_, j) => j !== i));
                          }}
                          className="shrink-0 text-surface-400 hover:text-red-400 p-1.5 rounded-md hover:bg-red-500/15 transition-all"
                          title="Remove reference"
                          aria-label="Remove reference"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <ImageUpload 
                label="" 
                image={null} 
                onImageChange={img => handleAdd(img, tabProps.type, tabProps.setRefs)} 
                onClear={() => {}} 
                compact 
                multiple 
              />
            </div>
          )}

          {/* General Reference Images Tab */}
          {activeTab === 'general' && (
            <div className="space-y-2">
              <p className="text-[10.5px] text-surface-400 leading-tight">
                Upload reference images for mood, color palette, or composition.
              </p>
              {generalRefs.length > 0 && (
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1 rounded-lg bg-black/20 border border-white/[0.04]">
                  {generalRefs.map((ref, i) => {
                    const imgSrc = `data:${ref.mimeType};base64,${ref.base64}`;
                    const isSelected = ref.selected !== false;
                    return (
                      <div 
                        key={ref.id || i} 
                        onClick={() => {
                          setGeneralRefs(prev => prev.map((r, j) => j === i ? { ...r, selected: !isSelected } : r));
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
                            onPreview?.(imgSrc, ref.name || `Reference ${i + 1}`);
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
                            setGeneralRefs(prev => prev.filter((_, j) => j !== i));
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
              <ImageUpload 
                label="" 
                image={null} 
                onImageChange={img => setGeneralRefs(prev => [...prev, { ...img, selected: true }])} 
                onClear={() => {}} 
                compact 
                multiple 
              />
            </div>
          )}

          {/* Constant Environment Tab */}
          {activeTab === 'environment' && (
            <div className="space-y-3 pt-1">
              {/* Header card with toggle and status */}
              <div
                className="flex items-center justify-between gap-3 p-3 rounded-xl cursor-pointer transition-colors"
                style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
                onClick={() => setLocationEnabled(!locationEnabled)}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Compass size={15} className="shrink-0" style={{ color: locationEnabled ? 'var(--fg)' : 'var(--fg-faint)' }} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>Enforce Constant Environment</span>
                      <span
                        className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wider"
                        style={
                          locationEnabled
                            ? { background: 'var(--inv-bg)', color: 'var(--inv-fg)' }
                            : { background: 'var(--surface-alt)', color: 'var(--fg-faint)', border: '1px solid var(--edge)' }
                        }
                      >
                        {locationEnabled ? 'On' : 'Off'}
                      </span>
                    </div>
                    <p className="text-[10.5px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                      Locks spatial layout, lighting, and architecture across generated shots.
                    </p>
                  </div>
                </div>
              </div>

              {/* Environment definition section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>Environment Prompt / Concept</span>
                  {locationCache && (
                    <button
                      type="button"
                      onClick={() => setLocationCache(null)}
                      className="text-[10px] transition-opacity hover:opacity-75 flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                    >
                      <RotateCcw size={10} /> Reset Blueprint
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2" data-ff-pool="mercury">
                  <input
                    value={locationName}
                    onChange={e => setLocationName(e.target.value)}
                    placeholder="e.g. Lake Bled at sunrise, misty alpine water..."
                    className="input-field flex-1 text-xs py-1.5"
                  />
                  <button
                    type="button"
                    data-ff-drop
                    onClick={() => {
                      if (!locationEnabled) setLocationEnabled(true);
                      handleGenLocation();
                    }}
                    disabled={!locationName.trim() || locationLoading}
                    className="ff-btn ff-btn-primary ff-btn-sm shrink-0"
                    title="Generate detailed architectural & lighting blueprint via Gemini"
                  >
                    {locationLoading ? <div className="spinner !w-3 !h-3" /> : <Compass size={12} />}
                    <span>{locationLoading ? 'Analyzing...' : 'AI Lock'}</span>
                  </button>
                </div>

                {/* Locked details preview */}
                {locationCache ? (
                  <div
                    className="p-3 rounded-xl space-y-2 text-xs animate-fade-in"
                    style={{ background: 'var(--ground)', border: '1px solid var(--edge-strong)' }}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--edge)' }}>
                      <div className="flex items-center gap-1.5 font-semibold text-[11px] shrink-0" style={{ color: 'var(--fg)' }}>
                        <Check size={12} />
                        <span>Blueprint Locked</span>
                      </div>
                      {typeof locationCache === 'object' && locationCache.name && (
                        <span
                          className="ff-badge truncate max-w-[160px]"
                          title={locationCache.name}
                        >
                          {locationCache.name}
                        </span>
                      )}
                    </div>

                    {typeof locationCache === 'object' ? (
                      <div className="text-[11px] leading-relaxed space-y-1.5 max-h-32 overflow-y-auto pr-1" style={{ color: 'var(--fg-muted)' }}>
                        {locationCache.architecture && (
                          <div><span className="font-semibold" style={{ color: 'var(--fg)' }}>Architecture:</span> {locationCache.architecture}</div>
                        )}
                        {locationCache.lighting && (
                          <div><span className="font-semibold" style={{ color: 'var(--fg)' }}>Lighting:</span> {locationCache.lighting}</div>
                        )}
                        {locationCache.atmosphere && (
                          <div><span className="font-semibold" style={{ color: 'var(--fg)' }}>Atmosphere:</span> {locationCache.atmosphere}</div>
                        )}
                        {locationCache.materials && (
                          <div><span className="font-semibold" style={{ color: 'var(--fg)' }}>Materials:</span> {locationCache.materials}</div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] leading-relaxed max-h-24 overflow-y-auto" style={{ color: 'var(--fg-muted)' }}>
                        {typeof locationCache === 'string' ? locationCache : JSON.stringify(locationCache)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl text-[11px]" style={{ background: 'var(--ground)', border: '1px solid var(--edge)', color: 'var(--fg-faint)' }}>
                    Tip: Enter a setting and click <strong>AI Lock</strong> to extract an architectural layout, or toggle the switch to enforce your concept directly.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

// ─── Memoized Inspiration Starters Component ────────────────────
const INSPIRATION_STARTERS = [
  {
    icon: Sparkles,
    label: 'Cinematic Portrait',
    category: 'PORTRAIT',
    prompt: 'Cinematic medium shot of a cyberpunk runner in heavy neon rain, wet asphalt reflections, 35mm lens, atmospheric volumetric depth',
    cardHover: 'hover:border-rose-500/35',
    iconBox: 'bg-rose-500/10 border-rose-500/25 text-rose-300 group-hover:bg-rose-500/20',
    badgeHover: 'group-hover:bg-rose-500/20 group-hover:text-rose-200',
    titleHover: 'group-hover:text-rose-200',
  },
  {
    icon: Atom,
    label: 'Alien Flora',
    category: 'MACRO',
    prompt: 'Surreal bioluminescent mushroom forest with glowing organic spores floating at twilight, ultra-macro photorealistic, 8k',
    cardHover: 'hover:border-emerald-500/35',
    iconBox: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300 group-hover:bg-emerald-500/20',
    badgeHover: 'group-hover:bg-emerald-500/20 group-hover:text-emerald-200',
    titleHover: 'group-hover:text-emerald-200',
  },
  {
    icon: Orbit,
    label: 'Sci-Fi Hangar',
    category: 'ENVIRONMENT',
    prompt: 'Massive cavernous spaceship hangar overlooking an orbital docking ring, dramatic volumetric fog, brutalist scale',
    cardHover: 'hover:border-cyan-500/35',
    iconBox: 'bg-cyan-500/10 border-cyan-500/25 text-cyan-300 group-hover:bg-cyan-500/20',
    badgeHover: 'group-hover:bg-cyan-500/20 group-hover:text-cyan-200',
    titleHover: 'group-hover:text-cyan-200',
  },
  {
    icon: Car,
    label: 'Retro Luxury',
    category: 'AUTOMOTIVE',
    prompt: 'A vintage 1970s luxury concept sports car parked outside a modernist concrete villa in Palm Springs at dusk, golden hour',
    cardHover: 'hover:border-amber-500/35',
    iconBox: 'bg-amber-500/10 border-amber-500/25 text-amber-300 group-hover:bg-amber-500/20',
    badgeHover: 'group-hover:bg-amber-500/20 group-hover:text-amber-200',
    titleHover: 'group-hover:text-amber-200',
  },
];

const InspirationStarters = memo(function InspirationStarters({ onSelectPrompt }) {
  const quickPrompts = [
    {
      label: 'Editorial architecture',
      prompt: 'Brutalist travertine pavilion overlooking calm coastal fog at blue hour, architectural digest photography, 35mm tilt-shift lens, soft diffused skylight',
    },
    {
      label: 'Macro industrial design',
      prompt: 'Close-up studio photograph of a bead-blasted titanium mechanical dial resting on matte obsidian slate, crisp directional rim light, 85mm macro lens',
    },
    {
      label: 'Atmospheric cinema still',
      prompt: 'Wide anamorphic film still of a lone researcher standing beneath a glass botanical dome during heavy rain at dusk, muted natural color grade, 35mm Kodak Vision3',
    },
  ];

  return (
    <div className="max-w-xl w-full mx-auto my-auto px-6 py-10 text-center select-none">
      <h2
        className="text-xl font-bold tracking-tight mb-2"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}
      >
        Ready to synthesize
      </h2>
      <p className="text-[13px] max-w-sm mx-auto leading-relaxed mb-8" style={{ color: 'var(--fg-muted)' }}>
        Write a prompt on the left, drop references with <span className="font-mono font-semibold" style={{ color: 'var(--fg)' }}>@</span>, or start from a quiet direction below.
      </p>

      <div data-ff-pool="mercury" className="flex flex-wrap items-center justify-center gap-3">
        {quickPrompts.map((item) => (
          <button
            key={item.label}
            type="button"
            data-ff-drop
            onClick={() => onSelectPrompt(item.prompt)}
            className="ff-btn ff-btn-secondary ff-btn-sm"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
});

// ─── Memoized Generation Parameters Card Component ──────────────
const GenerationParametersCard = memo(function GenerationParametersCard({
  modelKey, setModelKey,
  thinkingLevel, setThinkingLevel,
  outputMode, setOutputMode,
  aspectRatio, setAspectRatio,
  imageCount, setImageCount,
  resolution, setResolution,
  styleKey, setStyleKey,
  customStyleGuide, setCustomStyleGuide
}) {
  return (
    <div className="studio-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-surface-400">Settings</span>
      </div>

      {/* Model Selector */}
      <div>
        <span className="block text-[11px] uppercase font-bold text-surface-400 mb-1.5 tracking-wider">Model & Engine</span>
        <StudioModelSelector
          value={modelKey}
          onChange={setModelKey}
        />
      </div>

      {/* Thinking Level (Nano Banana 2.1 & 3) */}
      <StudioThinkingPicker
        modelKey={modelKey}
        value={thinkingLevel}
        onChange={setThinkingLevel}
      />

      {/* Output Mode (Nano Banana 3 exclusive: Transparent PNG, Layered SVG, Split Layers) */}
      <StudioOutputModePicker
        modelKey={modelKey}
        value={outputMode}
        onChange={setOutputMode}
      />

      {/* Aspect Ratio Selector */}
      <div>
        <span className="block text-[11px] uppercase font-bold text-surface-400 mb-1.5 tracking-wider">Aspect Ratio</span>
        <StudioAspectRatioPicker
          value={aspectRatio}
          onChange={setAspectRatio}
        />
      </div>

      {/* Row: Count (35%) & Resolution (65%) */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-1">
        {/* Image Count (2 cols) */}
        <div className="sm:col-span-2">
          <span className="block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>Count</span>
          <div
            data-ff-pool="tight"
            className="gem-seg-pool"
            style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
          >
            {[1, 2, 4].map(n => {
              const isActive = imageCount === n;
              return (
                <button
                  key={n}
                  type="button"
                  data-ff-drop
                  onClick={() => setImageCount(n)}
                  className={`gem-seg-btn ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        {/* Resolution (3 cols) */}
        <div className="sm:col-span-3">
          <span className="block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>Resolution</span>
          <StudioResolutionPicker
            value={resolution}
            onChange={setResolution}
            allow8K={modelKey === 'banana3'}
            disabled={modelKey === 'standard' || modelKey === 'banana2lite'}
          />
        </div>
      </div>

      {/* Row: Style Guide (Sleek Ferrofluid Segmented Control — zero native OS select) */}
      <div className="pt-1">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10.5px] uppercase font-semibold tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>
            Style Guide
          </span>
          <div className="flex items-center gap-2">
            {styleKey !== 'none' && styleKey !== 'custom' && (
              <button
                type="button"
                onClick={() => {
                  if (STYLE_GUIDES[styleKey]?.guide && !customStyleGuide) {
                    setCustomStyleGuide(
                      typeof STYLE_GUIDES[styleKey].guide === 'object'
                        ? JSON.stringify(STYLE_GUIDES[styleKey].guide, null, 2)
                        : String(STYLE_GUIDES[styleKey].guide)
                    );
                  }
                  setStyleKey('custom');
                }}
                className="text-[11px] font-medium transition-colors cursor-pointer"
                style={{ color: 'var(--fg-muted)' }}
              >
                Edit JSON
              </button>
            )}
            {styleKey !== 'none' && (
              <button
                type="button"
                onClick={() => setStyleKey('none')}
                className="text-[11px] font-medium transition-colors cursor-pointer"
                style={{ color: 'var(--fg-faint)' }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
        <div
          data-ff-pool="tight"
          className="gem-seg-pool !flex items-center gap-1"
        >
          {[
            { key: 'none', label: 'None' },
            { key: 'photorealistic', label: 'Photoreal' },
            { key: 'flatVector', label: 'Flat Vector' },
            { key: 'custom', label: 'Custom' },
          ].map((opt) => {
            const isActive = styleKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                data-ff-drop
                onClick={() => setStyleKey(opt.key)}
                className={`gem-seg-btn flex-auto ${isActive ? 'is-active' : 'ff-btn-ghost'}`}
                style={{ fontSize: 10.5, padding: '0 10px' }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom style drawer */}
      {styleKey === 'custom' && (
        <div className="pt-1 animate-fade-in">
          <textarea
            value={customStyleGuide}
            onChange={e => setCustomStyleGuide(e.target.value)}
            rows={3}
            placeholder="Paste style constraints or JSON..."
            className="input-field font-mono text-[11px]"
          />
        </div>
      )}
    </div>
  );
});

// ─── Memoized Canvas Gallery Component ──────────────────────────
const CanvasGallery = memo(function CanvasGallery({
  galleryResults,
  galleryColumns,
  setGalleryColumns,
  setGalleryResults,
  completedGalleryItems,
  openPreviewList,
  setGeneralRefs,
  onSendToContinueScene,
  onUpscaleItem,
  onInspectLayers,
  apiKey,
  buildGenArgs
}) {
  return (
    <div className={`w-full flex-1 flex flex-col ${galleryResults.length > 0 ? 'justify-start space-y-4' : 'justify-center space-y-3'}`}>
      {/* Canvas Header */}
      {galleryResults.length > 0 && (
        <div
          className="flex items-center justify-between pb-3 sticky top-0 bg-transparent z-10 backdrop-blur-sm"
          style={{ borderBottom: '1px solid var(--edge)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="section-header !mb-0">Canvas Gallery</span>
            <span className="ff-badge">
              {galleryResults.filter(r => !r._pending).length} {galleryResults.filter(r => !r._pending).length === 1 ? 'item' : 'items'}
            </span>
            {galleryResults.some(r => r._pending) && (
              <span className="ff-badge" style={{ gap: 6 }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--fg)' }} />
                Generating
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5" data-ff-pool="mercury">
            {/* Column Zoom Stepper */}
            <div
              data-ff-drop
              data-ff-tone="surface"
              className="flex items-center gap-1 rounded-full px-1.5 h-8 select-none"
              style={{ border: '1px solid var(--edge)', color: 'var(--fg)' }}
            >
              <button
                type="button"
                onClick={() => setGalleryColumns(prev => Math.min(6, (prev || 4) + 1))}
                disabled={galleryColumns >= 6}
                className="w-6 h-6 rounded-full flex items-center justify-center disabled:opacity-30 font-mono text-xs cursor-pointer transition-opacity hover:opacity-75"
                title="More columns (zoom out)"
                aria-label="Zoom out"
              >
                −
              </button>
              <span
                className="font-mono text-[10.5px] font-semibold px-1.5 tabular-nums"
                style={{ color: 'var(--fg-muted)' }}
                title="Hold Ctrl and scroll wheel on canvas to zoom columns"
              >
                {galleryColumns} {galleryColumns === 1 ? 'col' : 'cols'}
              </span>
              <button
                type="button"
                onClick={() => setGalleryColumns(prev => Math.max(1, (prev || 4) - 1))}
                disabled={galleryColumns <= 1}
                className="w-6 h-6 rounded-full flex items-center justify-center disabled:opacity-30 font-mono text-xs cursor-pointer transition-opacity hover:opacity-75"
                title="Fewer columns (zoom in)"
                aria-label="Zoom in"
              >
                +
              </button>
            </div>

            <button
              type="button"
              data-ff-drop
              onClick={() => setGalleryResults(prev => prev.filter(r => r._pending))}
              className="ff-btn ff-btn-danger ff-btn-sm"
              title="Clear all generated images from canvas"
            >
              <Trash2 size={12} />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {/* Gallery Grid */}
      <div
        className="w-full transition-all duration-200"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${galleryColumns}, minmax(0, 1fr))`,
          gap: galleryColumns === 1 ? '24px' : galleryColumns <= 3 ? '16px' : '12px',
          maxWidth: galleryColumns === 1 ? '880px' : '100%',
          margin: galleryColumns === 1 ? '0 auto' : undefined,
        }}
      >
        {galleryResults.slice(0, 15).map((item, i) => {
          // Pending Placeholder
          if (item._pending) {
            return (
              <div key={item.id} className="studio-card overflow-hidden">
                <FerroLoader
                  aspectClass={galleryColumns === 1 ? 'aspect-video' : 'aspect-square'}
                  label="Synthesizing"
                  prompt={item.prompt}
                  compact={galleryColumns >= 3}
                  className="rounded-2xl border-0"
                />
              </div>
            );
          }

          // Error Result
          if (item._error) {
            const errStr = String(item._error)
              .replace('SAFETY_BLOCK: ', '')
              .replace('Gemini API (after retries): ', '');
            let displayError = errStr;
            try {
              const jsonStart = errStr.indexOf('{');
              if (jsonStart !== -1) {
                const parsed = JSON.parse(errStr.slice(jsonStart));
                if (parsed?.error?.message) displayError = parsed.error.message;
                else if (parsed?.message) displayError = parsed.message;
              }
            } catch {}
            return (
              <div
                key={item.id}
                className="studio-card overflow-hidden flex flex-col"
                style={{ borderColor: 'var(--danger-edge)' }}
              >
                <div
                  className="aspect-square flex flex-col items-center justify-center gap-3 relative p-5 text-center overflow-hidden"
                  style={{ background: 'var(--danger-bg)' }}
                >
                  <button
                    type="button"
                    onClick={() => setGalleryResults(prev => prev.filter(r => r.id !== item.id))}
                    className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full flex items-center justify-center transition-opacity hover:opacity-80"
                    style={{ color: 'var(--danger)', background: 'var(--surface-solid)', border: '1px solid var(--danger-edge)' }}
                    title="Dismiss"
                  >
                    <X size={12} />
                  </button>
                  <AlertTriangle size={20} style={{ color: 'var(--danger)' }} />
                  <p
                    className="text-[12px] font-medium leading-snug max-w-full break-words line-clamp-4"
                    style={{ color: 'var(--danger)' }}
                    title={errStr}
                  >
                    {displayError}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setGalleryResults(prev => prev.map(r => r.id === item.id ? { ...r, _error: undefined, _pending: true } : r));
                      generateImage(apiKey, { ...buildGenArgs(), prompt: item.prompt })
                        .then(async (r) => {
                          if (r?.image?.base64) {
                            await saveGalleryFullImage(item.id, r.image);
                          }
                          const thumb = r?.image?.base64
                            ? await createThumbnail(r.image.base64, r.image.mimeType)
                            : null;
                          setGalleryResults(prev => prev.map(g => {
                            if (g.id !== item.id) return g;
                            const { image: _omit, ...rest } = g;
                            return { ...rest, thumb, _hasBlob: Boolean(r?.image?.base64), mimeType: r.image?.mimeType, text: r.text, apiPayload: r.apiPayload, _pending: false };
                          }));
                        })
                        .catch(e => setGalleryResults(prev => prev.map(g => g.id === item.id ? { ...g, _pending: false, _error: e.message } : g)));
                    }}
                    className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm mt-1"
                  >
                    <RefreshCw size={12} /> Retry
                  </button>
                </div>
                <div className="p-3" style={{ borderTop: '1px solid var(--edge)' }}>
                  <p className="text-[11.5px] line-clamp-2 leading-snug" style={{ color: 'var(--fg-muted)' }}>
                    {item.prompt}
                  </p>
                </div>
              </div>
            );
          }

          const displayImg = item.thumb || (item.image?.base64 && item.image.base64.length < 250000 ? item.image : null);
          const hasAnyImage = Boolean(displayImg?.base64 || item.image?.base64 || item._hasBlob);
          if (!hasAnyImage) return null;
          const imgSrc = displayImg?.base64 ? imageToDataUrl(displayImg.base64, displayImg.mimeType) : null;

          // Completed Result Card
          const metaAspect = item.apiPayload?.generationConfig?.imageConfig?.aspectRatio || item.apiPayload?.response_format?.aspect_ratio || item.aspectRatio || null;
          const isTransparent = item.outputMode === 'transparent' || item.outputMode === 'layers';
          const isSvg = Boolean(item.svg?.base64) || item.outputMode === 'svg' || (item.mimeType || '').includes('svg');
          const layerCount = Array.isArray(item.layers) ? item.layers.length : 0;
          const metaExt = isSvg
            ? 'SVG'
            : layerCount > 1
              ? `${layerCount} LAYERS`
              : isTransparent
                ? 'RGBA · PNG'
                : ((item.mimeType || item.image?.mimeType || displayImg?.mimeType)?.split('/')[1] || 'png').toUpperCase().replace('JPEG', 'JPG');
          const showSaveLabel = galleryColumns === 1;
          return (
            <div
              key={item.id}
              className="studio-card ff-surface rounded-[24px] p-2.5 flex flex-col gap-2.5 group transition-all duration-300 min-w-0 overflow-hidden"
              style={{
                contentVisibility: 'auto',
                containIntrinsicSize: '300px 360px',
              }}
            >
              {/* Inset Rounded Artwork Frame */}
              <div
                className={`relative rounded-[16px] cursor-pointer overflow-hidden ${isTransparent || isSvg ? 'gem-checkerboard' : ''} ${galleryColumns === 1 ? 'flex items-center justify-center' : ''}`}
                style={{ background: isTransparent || isSvg ? undefined : 'var(--ground)', border: '1px solid var(--edge)' }}
                onClick={() => {
                  if (layerCount > 1 && onInspectLayers) {
                    onInspectLayers(item);
                    return;
                  }
                  const targetIdx = completedGalleryItems.findIndex(g => g.id === item.id);
                  openPreviewList(completedGalleryItems, targetIdx >= 0 ? targetIdx : 0);
                }}
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={`w-full block ${galleryColumns === 1 ? 'max-h-[75vh] object-contain' : 'aspect-square object-cover'} group-hover:scale-[1.03] transition-transform duration-500 ease-out`}
                  />
                ) : (
                  <div className="w-full aspect-square flex items-center justify-center animate-pulse" style={{ background: 'var(--ground)' }}>
                    <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--fg-faint)' }}>Optimizing preview…</span>
                  </div>
                )}

                {/* Quiet top hover sheen */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />

                {/* Top-left format/ratio chip on hover */}
                <div className="pointer-events-none absolute top-2.5 left-2.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[9.5px] font-medium tracking-wider uppercase backdrop-blur-md"
                    style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
                  >
                    {metaAspect ? `${metaAspect} · ${metaExt}` : metaExt}
                  </span>
                </div>

                {/* Top-right expand droplet on hover */}
                <div className="pointer-events-none absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md"
                    style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
                  >
                    <Maximize2 size={12} />
                  </span>
                </div>
              </div>

              {/* Prompt Caption */}
              <p
                className="px-1 text-[12px] line-clamp-2 leading-[1.45] flex-1"
                style={{ color: 'var(--fg-muted)' }}
                title={item.prompt}
              >
                {item.prompt}
              </p>

              {/* Card Action Bar (compact responsive sizing so all 6 icons fit cleanly even in 5-6 columns) */}
              <div
                className={`flex items-center justify-between flex-wrap ${galleryColumns >= 4 ? 'gap-1' : 'gap-1.5'} pt-0.5 px-0.5 min-w-0`}
                onClick={e => e.stopPropagation()}
              >
                <div className={`flex items-center flex-wrap ${galleryColumns >= 4 ? 'gap-1' : 'gap-1.5'} min-w-0`}>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const full = await getGalleryFullImage(item.id, item.image) || displayImg;
                      if (!full?.base64) return;
                      setGeneralRefs(prev => [
                        ...(prev || []),
                        {
                          id: 'ref_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                          name: `Reference ${(prev?.length || 0) + 1}`,
                          base64: full.base64,
                          mimeType: full.mimeType || 'image/png',
                        }
                      ]);
                    }}
                    className={`ff-btn ff-btn-standalone ff-btn-secondary ${galleryColumns >= 4 ? '!w-6 !h-6' : '!w-7 !h-7'} !p-0 rounded-full flex items-center justify-center shrink-0`}
                    title="Add to reference images"
                    aria-label="Add to reference images"
                  >
                    <ImagePlus size={galleryColumns >= 4 ? 11 : 12} />
                  </button>
                  {onSendToContinueScene && (
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        const full = await getGalleryFullImage(item.id, item.image) || displayImg;
                        if (full?.base64) onSendToContinueScene(full);
                      }}
                      className={`ff-btn ff-btn-standalone ff-btn-secondary ${galleryColumns >= 4 ? '!w-6 !h-6' : '!w-7 !h-7'} !p-0 rounded-full flex items-center justify-center shrink-0`}
                      title="Send to Continue Scene"
                      aria-label="Send to Continue Scene"
                    >
                      <FastForward size={galleryColumns >= 4 ? 11 : 12} />
                    </button>
                  )}
                  {layerCount > 1 && onInspectLayers && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onInspectLayers(item); }}
                      className={`ff-btn ff-btn-standalone ff-btn-secondary ${galleryColumns >= 4 ? '!w-6 !h-6' : '!w-7 !h-7'} !p-0 rounded-full flex items-center justify-center shrink-0`}
                      title={`Inspect ${layerCount} RGBA layers`}
                      aria-label={`Inspect ${layerCount} RGBA layers`}
                    >
                      <Layers size={galleryColumns >= 4 ? 11 : 12} />
                    </button>
                  )}
                  {!isSvg && apiKey && onUpscaleItem && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onUpscaleItem(item); }}
                      className={`ff-btn ff-btn-standalone ff-btn-secondary ${galleryColumns >= 4 ? '!w-6 !h-6' : '!w-7 !h-7'} !p-0 rounded-full flex items-center justify-center shrink-0`}
                      title="Upscale to 4K (Nano Banana 3)"
                      aria-label="Upscale to 4K"
                    >
                      <ArrowUpRight size={galleryColumns >= 4 ? 11 : 12} />
                    </button>
                  )}
                  <PayloadViewer payload={item.apiPayload} compact trigger="icon" />
                </div>

                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (layerCount > 1) {
                      await downloadLayersZip(item.layers, `layers_${item.id.slice(0, 8)}`);
                      return;
                    }
                    if (item.svg?.base64) {
                      await downloadImage(item.svg.base64, 'image/svg+xml', `vector_${item.id.slice(0, 8)}.svg`);
                      return;
                    }
                    const full = await getGalleryFullImage(item.id, item.image) || displayImg;
                    if (full?.base64) downloadImage(full.base64, full.mimeType, `gen_${item.id.slice(0, 8)}.png`);
                  }}
                  className={
                    showSaveLabel
                      ? 'ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm !h-8 !px-3.5 shrink-0'
                      : `ff-btn ff-btn-standalone ff-btn-primary ${galleryColumns >= 4 ? '!w-6 !h-6' : '!w-7 !h-7'} !p-0 rounded-full flex items-center justify-center shrink-0`
                  }
                  title={layerCount > 1 ? 'Download all layers (.zip)' : isSvg ? 'Download editable SVG' : 'Download image'}
                  aria-label={layerCount > 1 ? 'Download all layers' : isSvg ? 'Download SVG' : 'Download image'}
                >
                  <Download size={galleryColumns >= 4 ? 11 : 12} />
                  {showSaveLabel && <span>{layerCount > 1 ? 'ZIP' : isSvg ? 'SVG' : 'Save'}</span>}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {galleryResults.length > 15 && (
        <p className="text-[11px] text-center py-2" style={{ color: 'var(--fg-faint)' }}>
          Showing 15 of {galleryResults.length} images — full archive saved in History.
        </p>
      )}
    </div>
  );
});

// ─── Memoized Chain Canvas Component ────────────────────────────
const ChainCanvas = memo(function ChainCanvas({
  chainRunning,
  chainProgress,
  chainResults,
  handlePreview
}) {
  return (
    <div className={`w-full flex-1 flex flex-col ${chainResults.length > 0 || chainRunning ? 'justify-start space-y-4' : 'justify-center space-y-3'}`}>
      {chainRunning && (
        <div className="chain-progress animate-slide-up p-3 rounded-lg bg-[#121418] border border-white/[0.08]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-white">Generating {chainProgress.current} of {chainProgress.total}</span>
            <span className="badge badge-accent">{Math.round((chainProgress.current / chainProgress.total) * 100)}%</span>
          </div>
          <div className="chain-bar h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-white transition-all duration-200" style={{ width: `${(chainProgress.current / chainProgress.total) * 100}%` }} />
          </div>
          <p className="text-[10.5px] text-surface-400 mt-2 truncate font-mono">{chainProgress.currentPrompt}</p>
        </div>
      )}

      {chainResults.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full animate-fade-in">
          {chainResults.map((item, i) => (
            <div key={i} className="image-card group">
              <div 
                className="relative cursor-pointer overflow-hidden" 
                onClick={() => handlePreview(imageToDataUrl(item.image.base64, item.image.mimeType), item.prompt)}
              >
                <img src={imageToDataUrl(item.image.base64, item.image.mimeType)} alt="" className="w-full aspect-video object-cover" />
                <div className="absolute top-1.5 left-1.5 badge badge-accent">#{i + 1}</div>
                <div className="absolute bottom-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); downloadImage(item.image.base64, item.image.mimeType, `chain_${i + 1}.png`); }}
                    className="btn-primary px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 shadow"
                  >
                    <Download size={10} /> Save
                  </button>
                </div>
              </div>
              <div className="p-2 border-t border-white/[0.06]">
                <p className="text-[10.5px] text-surface-300 line-clamp-2 font-mono leading-tight">{item.prompt}</p>
                <PayloadViewer payload={item.apiPayload} compact />
              </div>
            </div>
          ))}
        </div>
      ) : !chainRunning && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Link2 size={22} />
          </div>
          <h3 className="text-sm font-bold text-surface-200 mb-1">Chain Generation Ready</h3>
          <p className="text-xs text-surface-500 max-w-sm leading-relaxed">
            Enter multiple prompts separated by <code className="text-white font-mono">//</code> to run sequential renders.
          </p>
        </div>
      )}
    </div>
  );
});

// ─── Generation Sub Tab Main Component ───────────────────────────
export default function GenerationSubTab({ apiKey, onHistoryAdd, onSendToContinueScene }) {
  const [prompt, setPrompt] = usePersistedState('gen_prompt', '');
  const [modelKey, setModelKey] = usePersistedState('gen_model', 'standard');
  const [thinkingLevel, setThinkingLevel] = usePersistedState('gen_thinking', 'minimal');
  const [outputMode, setOutputMode] = usePersistedState('gen_outputMode', 'standard');
  const [layerInspectItem, setLayerInspectItem] = useState(null);
  const [hiddenLayerIdxs, setHiddenLayerIdxs] = useState(() => new Set());
  const [styleKey, setStyleKey] = usePersistedState('gen_style', 'none');
  const [customStyleGuide, setCustomStyleGuide] = usePersistedState('gen_customStyle', '');
  const [aspectRatioRaw, setAspectRatio] = usePersistedState('gen_aspect', '16:9');
  const aspectRatio = aspectRatioRaw === 'auto' ? '16:9' : (aspectRatioRaw || '16:9');
  const [resolution, setResolution] = usePersistedState('gen_resolution', 'auto');
  const [imageCount, setImageCount] = usePersistedState('gen_imgCount', 1);
  const [galleryResults, setGalleryResults] = usePersistedGallery('gen_galleryResults', []);
  const [galleryColumns, setGalleryColumns] = usePersistedState('gen_gallery_cols', 4);
  const galleryContainerRef = useRef(null);

  // Ctrl + Scroll dynamic zoom listener (scales columns between 1 and 6)
  useEffect(() => {
    const el = galleryContainerRef.current;
    if (!el) return;
    let lastWheelTime = 0;
    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const now = Date.now();
        if (now - lastWheelTime < 60) return; // Smooth throttling
        lastWheelTime = now;
        // e.deltaY < 0 = wheel up (zoom in -> fewer columns, down to 1)
        // e.deltaY > 0 = wheel down (zoom out -> more columns, up to 6)
        const step = e.deltaY < 0 ? -1 : 1;
        setGalleryColumns(prev => {
          const cur = typeof prev === 'number' ? prev : 4;
          return Math.min(6, Math.max(1, cur + step));
        });
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [setGalleryColumns]);

  useEffect(() => {
    window.__dmdInjectTestResult = (mockItem) => {
      setGalleryResults(prev => [mockItem, ...prev]);
    };
    return () => { delete window.__dmdInjectTestResult; };
  }, [setGalleryResults]);

  // References state
  const [characterRefs, setCharacterRefs] = usePersistedImages('gen_charRefs');
  const [assetRefs, setAssetRefs] = usePersistedImages('gen_assetRefs');
  const [logoRefs, setLogoRefs] = usePersistedImages('gen_logoRefs');
  const [locationRefs, setLocationRefs] = usePersistedImages('gen_locRefs');
  const [generalRefs, setGeneralRefs] = usePersistedImages('gen_generalRefs');

  // Location environment
  const [locationEnabled, setLocationEnabled] = usePersistedState('gen_locEnabled', false);
  const [locationName, setLocationName] = usePersistedState('gen_locName', '');
  const [locationCache, setLocationCache] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);

  const [error, setError] = useState('');

  // Chain prompts
  const [chainMode, setChainMode] = usePersistedState('gen_chainMode', false);
  const [chainPrompts, setChainPrompts] = usePersistedState('gen_chainPrompts', '');
  const [chainResults, setChainResults] = useState([]);
  const [chainRunning, setChainRunning] = useState(false);
  const [chainProgress, setChainProgress] = useState({ current: 0, total: 0, currentPrompt: '' });
  const cancelRef = useRef(false);
  const promptRef = useRef(prompt);
  promptRef.current = prompt;
  const chainPromptsRef = useRef(chainPrompts);
  chainPromptsRef.current = chainPrompts;

  // Advanced settings
  const advanced = useAdvancedSettings();

  // Lightbox preview state
  const [previewItems, setPreviewItems] = useState(null);
  const [previewIndex, setPreviewIndex] = useState(-1);

  const handlePreview = useCallback((src, name) => {
    setPreviewItems([{ src, name }]);
    setPreviewIndex(0);
  }, []);

  const openPreviewList = useCallback((items, index) => {
    setPreviewItems(items);
    setPreviewIndex(index);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewItems(null);
    setPreviewIndex(-1);
  }, []);

  const handlePrev = useCallback(() => {
    if (!previewItems || previewItems.length <= 1) return;
    setPreviewIndex(i => (i > 0 ? i - 1 : previewItems.length - 1));
  }, [previewItems]);

  const handleNext = useCallback(() => {
    if (!previewItems || previewItems.length <= 1) return;
    setPreviewIndex(i => (i < previewItems.length - 1 ? i + 1 : 0));
  }, [previewItems]);

  const currentPreviewItem = (previewItems && previewIndex >= 0 && previewIndex < previewItems.length) 
    ? previewItems[previewIndex] 
    : null;

  // Upgrade Lightbox src from instant thumbnail → crisp full-res 8K Blob URL off the main thread
  const [lightboxFullSrc, setLightboxFullSrc] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setLightboxFullSrc(null);
    if (!currentPreviewItem?.id) return;
    getGalleryFullImage(currentPreviewItem.id, currentPreviewItem.fullImage).then(async (full) => {
      if (!cancelled && full?.base64) {
        const blobUrl = await imageToBlobUrlAsync(full.base64, full.mimeType);
        if (!cancelled) setLightboxFullSrc(blobUrl);
      }
    });
    return () => { cancelled = true; };
  }, [currentPreviewItem]);

  // One-time background migration: convert legacy full-res items into ~35KB thumbs,
  // save their full-res blobs individually to IndexedDB, and strip the 30MB strings from React RAM!
  const migratingIdsRef = useRef(new Set());
  useEffect(() => {
    const needsThumb = galleryResults.filter(
      (item) => !item._pending && !item._error && item.image?.base64 && !item.thumb?.base64 && !migratingIdsRef.current.has(item.id)
    );
    if (needsThumb.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const item of needsThumb) {
        if (cancelled) break;
        migratingIdsRef.current.add(item.id);
        await saveGalleryFullImage(item.id, item.image);
        const thumb = await createThumbnail(item.image.base64, item.image.mimeType);
        if (!cancelled && thumb?.base64) {
          setGalleryResults((prev) =>
            prev.map((g) => {
              if (g.id !== item.id) return g;
              const { image: _stripped, ...rest } = g;
              return { ...rest, thumb, _hasBlob: true, mimeType: g.image?.mimeType || g.mimeType || 'image/png' };
            })
          );
        }
        // Yield a frame so UI stays 60fps while migrating existing 8K items
        await new Promise((r) => setTimeout(r, 16));
      }
    })();
    return () => { cancelled = true; };
  }, [galleryResults, setGalleryResults]);

  // Memoized completed gallery items for lightbox navigation (uses lightweight thumb initially)
  const completedGalleryItems = useMemo(() => {
    return galleryResults
      .filter(item => !item._pending && !item._error && (item.thumb?.base64 || item.image?.base64))
      .map(item => {
        const previewImg = item.thumb || item.image;
        return {
          id: item.id,
          src: imageToDataUrl(previewImg.base64, previewImg.mimeType),
          fullImage: item.image || null,
          name: item.prompt || '',
        };
      });
  }, [galleryResults]);

  const allEntityRefs = useMemo(() => [
    ...characterRefs, 
    ...assetRefs, 
    ...logoRefs, 
    ...locationRefs
  ], [characterRefs, assetRefs, logoRefs, locationRefs]);

  const selectedGeneralRefs = useMemo(() => generalRefs.filter(r => r.selected !== false), [generalRefs]);
  const _refCount = allEntityRefs.length + generalRefs.length;
  const selectedRefCount = useMemo(() => 
    allEntityRefs.filter(r => r.selected !== false).length + selectedGeneralRefs.length, 
    [allEntityRefs, selectedGeneralRefs]
  );

  // Live cost calculation
  const liveCost = useMemo(() => {
    const model = MODELS[modelKey];
    if (!model) return null;
    const totalRefImages = selectedRefCount + (locationEnabled && locationCache ? 1 : 0);
    return estimateLiveCost(model.id, prompt, totalRefImages, resolution, imageCount);
  }, [modelKey, prompt, selectedRefCount, resolution, imageCount, locationEnabled, locationCache]);

  // Mention entities list for MentionTextarea (lightweight, no base64 overhead)
  const mentionEntities = useMemo(() => [
    ...characterRefs.map((r, i) => ({ name: r.name || `Character ${i + 1}`, type: 'character' })),
    ...assetRefs.map((r, i) => ({ name: r.name || `Asset ${i + 1}`, type: 'asset' })),
    ...logoRefs.map((r, i) => ({ name: r.name || `Logo ${i + 1}`, type: 'logo' })),
    ...locationRefs.map((r, i) => ({ name: r.name || `Location ${i + 1}`, type: 'location' })),
  ], [characterRefs, assetRefs, logoRefs, locationRefs]);

  const handleGenLocation = useCallback(async () => {
    if (!locationName.trim() || !apiKey) return;
    setLocationLoading(true);
    try { 
      const res = await generateLocationDescription(apiKey, locationName);
      setLocationCache(res);
      setLocationEnabled(true);
    } catch (e) { 
      setError(e.message); 
    } finally { 
      setLocationLoading(false); 
    }
  }, [apiKey, locationName, setLocationEnabled]);

  const buildGenArgs = useCallback(() => ({
    modelId: MODELS[modelKey].id, 
    styleGuideKey: styleKey, 
    customStyleGuide,
    entityRefs: allEntityRefs.filter(r => r.selected !== false),
    generalRefs: selectedGeneralRefs,
    constantLocationJSON: locationEnabled ? (locationCache || (locationName.trim() ? { name: locationName.trim(), description: locationName.trim() } : null)) : null, 
    aspectRatio, 
    resolution,
    outputMode: modelKey === 'banana3' ? outputMode : 'standard',
    advancedConfig: { ...getAdvancedConfig(advanced.settings), ...getThinkingConfig(modelKey, thinkingLevel) },
  }), [modelKey, thinkingLevel, outputMode, styleKey, customStyleGuide, allEntityRefs, selectedGeneralRefs, locationEnabled, locationCache, locationName, aspectRatio, resolution, advanced.settings]);

  const handleInspectLayers = useCallback((item) => {
    setHiddenLayerIdxs(new Set());
    setLayerInspectItem(item);
  }, []);

  const handleUpscaleItem = useCallback(async (sourceItem) => {
    if (!apiKey || !sourceItem) return;
    const full = await getGalleryFullImage(sourceItem.id, sourceItem.image) || sourceItem.thumb;
    if (!full?.base64) return;
    const upscaleId = `up-${crypto.randomUUID()}`;
    const labelPrompt = `[4K Upscale] ${sourceItem.prompt || ''}`.trim();
    setGalleryResults((prev) => [
      { id: upscaleId, prompt: labelPrompt, _pending: true, timestamp: Date.now() },
      ...prev,
    ].slice(0, 20));
    try {
      const r = await upscaleImage(apiKey, { image: full, targetSize: '4K' });
      await saveGalleryFullImage(upscaleId, r.image);
      const preserveAlpha = sourceItem.outputMode === 'transparent';
      const thumb = await createThumbnail(r.image.base64, r.image.mimeType, 640, 0.82, preserveAlpha);
      setGalleryResults((prev) => prev.map((g) =>
        g.id === upscaleId
          ? { ...g, thumb, _hasBlob: true, mimeType: r.image.mimeType, outputMode: sourceItem.outputMode || 'standard', text: r.text, apiPayload: r.apiPayload, _pending: false }
          : g
      ));
      onHistoryAdd?.({ subTab: 'generation', model: 'Nano Banana 3 (Upscale 4K)', prompt: labelPrompt, result: r });
    } catch (e) {
      setGalleryResults((prev) => prev.map((g) =>
        g.id === upscaleId ? { ...g, _pending: false, _error: e?.message || 'Upscale failed' } : g
      ));
    }
  }, [apiKey, onHistoryAdd, setGalleryResults]);

  // Non-blocking generation: inserts placeholders, resolves them async, button stays enabled
  const handleGenerate = useCallback(async () => {
    const currentPrompt = (promptRef.current || '').trim();
    if (!currentPrompt || !apiKey) return;
    setError('');
    const genArgs = buildGenArgs();
    const batchId = crypto.randomUUID();
    
    // Insert skeleton placeholders into gallery
    const placeholders = Array.from({ length: imageCount }, (_, i) => ({
      id: `${batchId}-${i}`, 
      prompt: currentPrompt, 
      _pending: true, 
      timestamp: Date.now(),
    }));
    setGalleryResults(prev => [...placeholders, ...prev].slice(0, 20));

    // Fire generation tasks in parallel
    const promises = Array.from({ length: imageCount }, (_, i) =>
      generateImage(apiKey, { ...genArgs, prompt: currentPrompt })
        .then(async (r) => {
          if (!r?.image?.base64) {
            throw new Error('Generation failed: No image returned from the model.');
          }
          // Persist full-res 8K blob directly to its own IndexedDB key & keep only ~35KB thumb in React RAM
          const itemId = `${batchId}-${i}`;
          await saveGalleryFullImage(itemId, r.image);
          const effectiveMode = genArgs.outputMode || 'standard';
          const preserveAlpha = effectiveMode === 'transparent' || effectiveMode === 'layers';
          const thumb = await createThumbnail(r.image.base64, r.image.mimeType, 640, 0.82, preserveAlpha);
          setGalleryResults(prev => prev.map(item =>
            item.id === itemId
              ? {
                  ...item,
                  thumb,
                  _hasBlob: true,
                  mimeType: r.image.mimeType,
                  outputMode: effectiveMode,
                  svg: r.svg || null,
                  layers: r.layers || null,
                  text: r.text,
                  apiPayload: r.apiPayload,
                  _pending: false,
                }
              : item
          ));
          onHistoryAdd?.({ subTab: 'generation', model: MODELS[modelKey]?.label || modelKey || 'Banana Fast', prompt: currentPrompt, result: r });
        })
        .catch(e => {
          const errMsg = (e?.message || String(e) || 'Unknown error');
          setGalleryResults(prev => prev.map(item =>
            item.id === `${batchId}-${i}` ? { ...item, _pending: false, _error: errMsg } : item
          ));
        })
    );
    await Promise.allSettled(promises);
  }, [apiKey, buildGenArgs, modelKey, onHistoryAdd, imageCount, setGalleryResults]);

  const handleChainGenerate = useCallback(async () => {
    const currentChain = chainPromptsRef.current || '';
    const prompts = currentChain.split('//').map(p => p.trim()).filter(Boolean);
    if (!prompts.length || !apiKey) return;
    cancelRef.current = false;
    setChainRunning(true); 
    setChainResults([]); 
    setError('');
    setChainProgress({ current: 0, total: prompts.length, currentPrompt: '' });

    const results = [];
    for (let i = 0; i < prompts.length; i++) {
      if (cancelRef.current) break;
      setChainProgress({ current: i + 1, total: prompts.length, currentPrompt: prompts[i] });
      try {
        const r = await generateImage(apiKey, { ...buildGenArgs(), prompt: prompts[i] });
        results.push({ prompt: prompts[i], ...r });
        setChainResults([...results]);
        onHistoryAdd?.({ subTab: 'chain', model: MODELS[modelKey]?.label || modelKey || 'Banana Fast', prompt: prompts[i], result: r });
      } catch (e) {
        results.push({ prompt: prompts[i], error: e.message });
        setChainResults([...results]);
      }
    }
    setChainRunning(false);
  }, [apiKey, buildGenArgs, modelKey, onHistoryAdd]);

  return (
    <div className="studio-split">
      {/* Lightbox Modal */}
      {currentPreviewItem && (
        <ImageLightbox
          src={lightboxFullSrc || currentPreviewItem.src}
          name={currentPreviewItem.name}
          onClose={closePreview}
          onPrev={previewItems.length > 1 ? handlePrev : undefined}
          onNext={previewItems.length > 1 ? handleNext : undefined}
        />
      )}

      {/* ── Multi-Layer Inspector Modal (Nano Banana 3 Split Layers) ───── */}
      {layerInspectItem && Array.isArray(layerInspectItem.layers) && (
        <div
          className="gem-modal-overlay"
          onClick={() => setLayerInspectItem(null)}
        >
          <div
            className="gem-modal ff-surface !max-w-4xl w-full p-5 rounded-[24px] flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold" style={{ color: 'var(--fg)' }}>
                  Split RGBA Layers ({layerInspectItem.layers.length})
                </h3>
                <p className="text-[11.5px] line-clamp-1 mt-0.5" style={{ color: 'var(--fg-faint)' }}>
                  {layerInspectItem.prompt}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadLayersZip(layerInspectItem.layers, `layers_${layerInspectItem.id.slice(0, 8)}`)}
                  className="ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm whitespace-nowrap shrink-0 !px-3.5"
                >
                  <Download size={13} />
                  <span>Download ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayerInspectItem(null)}
                  className="ff-btn ff-btn-standalone ff-btn-secondary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center"
                  aria-label="Close"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              {/* Live Composited Preview Stack */}
              <div
                className="md:col-span-2 relative rounded-2xl overflow-hidden gem-checkerboard flex items-center justify-center min-h-[300px]"
                style={{ border: '1px solid var(--edge-strong)' }}
              >
                {layerInspectItem.layers.map((layer, idx) => {
                  if (hiddenLayerIdxs.has(idx)) return null;
                  return (
                    <img
                      key={idx}
                      src={imageToDataUrl(layer.base64, layer.mimeType)}
                      alt={layer.label || `Layer ${idx}`}
                      className={idx === 0 ? 'w-full max-h-[60vh] object-contain block' : 'absolute inset-0 w-full h-full object-contain pointer-events-none'}
                    />
                  );
                })}
              </div>

              {/* Layer Toggle & Individual Download List */}
              <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto pr-1">
                {layerInspectItem.layers.map((layer, idx) => {
                  const isHidden = hiddenLayerIdxs.has(idx);
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 p-2 rounded-xl"
                      style={{ background: 'var(--ground)', border: '1px solid var(--edge)', opacity: isHidden ? 0.5 : 1 }}
                    >
                      <div className="w-11 h-11 rounded-lg overflow-hidden gem-checkerboard shrink-0" style={{ border: '1px solid var(--edge)' }}>
                        <img
                          src={imageToDataUrl(layer.base64, layer.mimeType)}
                          alt=""
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-medium truncate" style={{ color: 'var(--fg)' }}>
                          {layer.label || `Layer ${idx}`}
                        </div>
                        <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--fg-faint)' }}>
                          RGBA PNG
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHiddenLayerIdxs((prev) => {
                          const next = new Set(prev);
                          if (next.has(idx)) next.delete(idx);
                          else next.add(idx);
                          return next;
                        })}
                        className="ff-btn ff-btn-standalone ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center shrink-0"
                        title={isHidden ? 'Show layer' : 'Hide layer'}
                      >
                        {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadImage(layer.base64, layer.mimeType, `layer_${idx}_${layerInspectItem.id.slice(0, 6)}.png`)}
                        className="ff-btn ff-btn-standalone ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center shrink-0"
                        title="Download layer PNG"
                      >
                        <Download size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Left Controls Column (Draggable Cards) ────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        <DraggableCardList
          storageKey="generate_v2"
          items={[
            {
              id: 'references',
              render: () => (
                <VisualReferencesDrawer
                  characterRefs={characterRefs}
                  setCharacterRefs={setCharacterRefs}
                  assetRefs={assetRefs}
                  setAssetRefs={setAssetRefs}
                  logoRefs={logoRefs}
                  setLogoRefs={setLogoRefs}
                  locationRefs={locationRefs}
                  setLocationRefs={setLocationRefs}
                  generalRefs={generalRefs}
                  setGeneralRefs={setGeneralRefs}
                  locationEnabled={locationEnabled}
                  setLocationEnabled={setLocationEnabled}
                  locationName={locationName}
                  setLocationName={setLocationName}
                  locationCache={locationCache}
                  setLocationCache={setLocationCache}
                  locationLoading={locationLoading}
                  handleGenLocation={handleGenLocation}
                  onPreview={handlePreview}
                />
              ),
            },
            {
              id: 'settings',
              render: () => (
                <GenerationParametersCard
                  modelKey={modelKey}
                  setModelKey={setModelKey}
                  thinkingLevel={thinkingLevel}
                  setThinkingLevel={setThinkingLevel}
                  outputMode={outputMode}
                  setOutputMode={setOutputMode}
                  aspectRatio={aspectRatio}
                  setAspectRatio={setAspectRatio}
                  imageCount={imageCount}
                  setImageCount={setImageCount}
                  resolution={resolution}
                  setResolution={setResolution}
                  styleKey={styleKey}
                  setStyleKey={setStyleKey}
                  customStyleGuide={customStyleGuide}
                  setCustomStyleGuide={setCustomStyleGuide}
                />
              ),
            },
            {
              id: 'prompt',
              render: () => (
                <div className="studio-card p-5 space-y-3.5">
                  {/* Header & Mode Switcher */}
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>Prompt</span>
                    <div data-ff-pool="tight" className="flex items-center gap-1 p-1 rounded-full" style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}>
                      <button
                        type="button"
                        data-ff-drop
                        onClick={() => setChainMode(false)}
                        className={`gem-seg-btn !h-6 !px-2.5 !rounded-full !text-[10.5px] ${!chainMode ? 'is-active' : 'ff-btn-ghost'}`}
                      >
                        Single
                      </button>
                      <button
                        type="button"
                        data-ff-drop
                        onClick={() => setChainMode(true)}
                        className={`gem-seg-btn !h-6 !px-2.5 !rounded-full !text-[10.5px] ${chainMode ? 'is-active' : 'ff-btn-ghost'}`}
                      >
                        <Link2 size={10} /> Chain
                      </button>
                    </div>
                  </div>

                  {/* Prompt Area */}
                  {!chainMode ? (
                    <>
                      <MentionTextarea
                        value={prompt}
                        onChange={setPrompt}
                        entities={mentionEntities}
                        rows={4}
                        placeholder="Describe your scene in detail... Type @ to mention character or asset references"
                        onSubmit={handleGenerate}
                      />

                      {/* Shortcut & Cost Row */}
                      <div className="flex items-center justify-between pt-1 select-none">
                        <span className="text-[11px]" style={{ color: 'var(--fg-faint)' }}>
                          Type <span className="font-mono font-semibold" style={{ color: 'var(--fg)' }}>@</span> to reference · <kbd className="font-mono">Ctrl+↵</kbd>
                        </span>
                        {liveCost && liveCost.totalCost > 0 && (
                          <div
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums"
                            style={{ background: 'var(--ground)', border: '1px solid var(--edge)', color: 'var(--fg)' }}
                            title={`Input: ~${liveCost.inputTokens.toLocaleString()} tokens | Output: ~${liveCost.outputTokens.toLocaleString()} tokens`}
                          >
                            ${liveCost.totalCost < 0.001 ? '<0.001' : liveCost.totalCost.toFixed(4)}
                          </div>
                        )}
                      </div>

                      {/* Primary Generate Button */}
                      <StudioPrimaryButton
                        onClick={handleGenerate}
                        disabled={!prompt.trim() || !apiKey}
                        loading={false}
                        label={`Generate ${imageCount} Image${imageCount > 1 ? 's' : ''}`}
                        className="mt-2"
                      />
                    </>
                  ) : (
                    <>
                      <MentionTextarea
                        value={chainPrompts}
                        onChange={setChainPrompts}
                        entities={mentionEntities}
                        rows={4}
                        placeholder="Scene 1 // Scene 2 // Scene 3 (separated by //)"
                        onSubmit={handleChainGenerate}
                      />
                      <div className="flex items-center justify-between text-[10px] text-surface-400 pt-0.5">
                        <span>Separate multiple prompts with <code className="font-mono" style={{ color: 'var(--fg)' }}>//</code></span>
                        {chainPrompts.trim() && (
                          <span className="font-mono font-semibold" style={{ color: 'var(--fg)' }}>
                            {chainPrompts.split('//').filter(p => p.trim()).length} prompts
                          </span>
                        )}
                      </div>

                      {/* Chain Generate Button + Stop Button */}
                      <div className="flex gap-1.5 mt-1">
                        <LoadingButton
                          onClick={handleChainGenerate}
                          disabled={!chainPrompts.trim() || !apiKey || chainRunning}
                          loading={chainRunning}
                          icon={Sparkles}
                          label={`Generate Chain (${chainPrompts.split('//').filter(p => p.trim()).length || 0})`}
                          loadingLabel="Running..."
                          className="btn-primary flex-1 py-2 text-[12.5px] font-bold shadow-sm"
                        />
                        {chainRunning && (
                          <button
                            onClick={() => { cancelRef.current = true; }}
                            className="btn-danger px-3 py-2 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                          >
                            <Pause size={12} /> Stop
                          </button>
                        )}
                      </div>
                    </>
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

      {/* ── Right Canvas / Gallery Column ───────────── */}
      <div 
        ref={galleryContainerRef}
        className={`studio-preview flex flex-col min-h-0 ${galleryResults.length > 0 || (chainMode && chainResults.length > 0) ? 'justify-start' : 'justify-center'}`}
      >
        {!chainMode ? (
          galleryResults.length > 0 ? (
            <CanvasGallery
              galleryResults={galleryResults}
              galleryColumns={galleryColumns}
              setGalleryColumns={setGalleryColumns}
              setGalleryResults={setGalleryResults}
              completedGalleryItems={completedGalleryItems}
              openPreviewList={openPreviewList}
              setGeneralRefs={setGeneralRefs}
              onSendToContinueScene={onSendToContinueScene}
              onUpscaleItem={handleUpscaleItem}
              onInspectLayers={handleInspectLayers}
              apiKey={apiKey}
              buildGenArgs={buildGenArgs}
            />
          ) : (
            <InspirationStarters onSelectPrompt={setPrompt} />
          )
        ) : (
          <ChainCanvas
            chainRunning={chainRunning}
            chainProgress={chainProgress}
            chainResults={chainResults}
            handlePreview={handlePreview}
          />
        )}
      </div>
    </div>
  );
}
