import { useState, useEffect, useCallback, useMemo } from 'react';
import { usePersistedState } from '../../lib/usePersistedState';
import { Clock, Download, Trash2, RefreshCw, CheckSquare, Square, Maximize2, Check, Layers, FileDown, Scissors, AlertTriangle, Play, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { ImageLightbox, SkeletonImage } from '../Shared';
import { listImages, deleteImage, getStorageStats, getImageUrl, getThumbUrl, listProjects, deleteProject as apiDeleteProject, getProjectThumbUrl, getProjectExportUrl } from '../../lib/api';

const ZOOM_LEVELS = [2, 3, 4, 5, 6, 8];
const DEFAULT_ZOOM = 2; // 4 cols
const PAGE_SIZE = 60;

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'projects', label: 'Projects' },
  { key: 'generation', label: 'Generate' },
  { key: 'continue', label: 'Continue Scene' },
  { key: 'restyle', label: 'Restyle' },
  { key: 'character', label: 'Character Sheet' },
  { key: 'stitcher', label: 'Stitcher' },
];

const isVideoItem = (item) => !!item?.mimeType?.startsWith('video/');

function downloadExt(item) {
  if (item?.mimeType === 'video/quicktime') return 'mov';
  if (isVideoItem(item)) return 'mp4';
  return item?.mimeType?.includes('png') ? 'png' : 'jpg';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function VideoLightbox({ src, prompt, onClose, onPrev, onNext }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && onPrev) onPrev();
      else if (e.key === 'ArrowRight' && onNext) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  return (
    <div className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-6" onClick={onClose}>
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-white/80 hover:text-white"
        style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.16)' }}
      >
        <X size={18} />
      </button>
      {onPrev && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onPrev(); }}
          className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white"
          style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.16)' }}
        >
          <ChevronLeft size={20} />
        </button>
      )}
      {onNext && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center text-white/80 hover:text-white"
          style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.16)' }}
        >
          <ChevronRight size={20} />
        </button>
      )}
      <video key={src} src={src} controls autoPlay className="max-w-full max-h-[80vh] rounded-2xl bg-black" onClick={(e) => e.stopPropagation()} />
      {prompt && <p className="mt-3 max-w-3xl text-center text-[12px] text-white/70 line-clamp-3" onClick={(e) => e.stopPropagation()}>{prompt}</p>}
    </div>
  );
}

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

const IS_LOCAL_HOST =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

export default function HistorySubTab({ refreshKey, isActive, onLoadStitcherProject }) {
  const [hostedCopied, setHostedCopied] = useState(false);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(IS_LOCAL_HOST);
  const [previewIndex, setPreviewIndex] = useState(-1);
  const [selected, setSelected] = useState(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [storageStats, setStorageStats] = useState(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [filter, setFilter] = usePersistedState('history_filter', 'all');
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [zoomIdx, setZoomIdxRaw] = useState(() => {
    const saved = localStorage.getItem('history_zoom_v2');
    return saved !== null ? Math.min(Math.max(Number(saved), 0), ZOOM_LEVELS.length - 1) : DEFAULT_ZOOM;
  });
  const setZoomIdx = (v) => {
    setZoomIdxRaw(v);
    localStorage.setItem('history_zoom_v2', String(v));
  };

  const cols = ZOOM_LEVELS[zoomIdx];

  const loadImages = async () => {
    if (!IS_LOCAL_HOST) return;
    setLoading(true);
    try {
      const imgs = await listImages();
      imgs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      setImages(imgs);
      setVisibleCount(PAGE_SIZE);
      setStorageStats(await getStorageStats());
    } catch (e) {
      console.warn('Failed to load history:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (IS_LOCAL_HOST && isActive !== false) {
      loadImages();
    }
  }, [isActive, refreshKey]);

  const loadProjects = useCallback(async () => {
    if (!IS_LOCAL_HOST) return;
    setProjectsLoading(true);
    try {
      const list = await listProjects();
      setProjects(Array.isArray(list) ? list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : []);
    } catch (e) {
      console.warn('Failed to load projects:', e);
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (IS_LOCAL_HOST && filter === 'projects') loadProjects();
  }, [filter, loadProjects]);

  useEffect(() => {
    if (!isActive) setVisibleCount(PAGE_SIZE);
  }, [isActive]);

  if (!IS_LOCAL_HOST) {
    const runCmd = 'git clone https://github.com/Bexx1107/GemAI-Studio.git && cd GemAI-Studio && go run .';
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div
          className="studio-card ff-surface max-w-lg w-full p-6 rounded-[24px] flex flex-col gap-4"
          style={{ border: '1px solid var(--edge-strong)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight" style={{ color: 'var(--fg)' }}>
                Local Disk Archive
              </h2>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--fg-faint)' }}>
                Hosted web preview · Zero server storage
              </p>
            </div>
            <span
              className="px-2.5 py-1 rounded-full text-[10.5px] font-mono uppercase tracking-wider"
              style={{ background: 'var(--ground)', border: '1px solid var(--edge)', color: 'var(--fg-muted)' }}
            >
              Localhost Only
            </span>
          </div>

          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            Nothing you generate on this public preview is ever uploaded to a server. Your recent outputs stay locally inside your browser&apos;s <strong style={{ color: 'var(--fg)' }}>Generate</strong> canvas gallery.
          </p>

          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            Run <strong style={{ color: 'var(--fg)' }}>gemAI studio</strong> locally to unlock the full 20 GB disk archive, Stitcher projects, MCP server, and REST API:
          </p>

          <div
            className="rounded-xl p-3 font-mono text-[11.5px] flex items-center justify-between gap-3 overflow-x-auto"
            style={{ background: 'var(--ground)', border: '1px solid var(--edge)', color: 'var(--fg)' }}
          >
            <code className="whitespace-nowrap">{runCmd}</code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(runCmd);
                setHostedCopied(true);
                setTimeout(() => setHostedCopied(false), 1800);
              }}
              className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm shrink-0"
            >
              {hostedCopied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center justify-end pt-1">
            <a
              href="https://github.com/Bexx1107/GemAI-Studio"
              target="_blank"
              rel="noopener noreferrer"
              className="ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm"
              style={{ textDecoration: 'none' }}
            >
              View on GitHub
            </a>
          </div>
        </div>
      </div>
    );
  }

  const handleDelete = async (id) => {
    try {
      await deleteImage(id);
      setImages((prev) => prev.filter((i) => i.id !== id));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setStorageStats(await getStorageStats());
    } catch (e) {
      console.warn('Failed to delete:', e);
    }
  };

  const handleBulkDelete = async () => {
    for (const id of selected) {
      try {
        await deleteImage(id);
      } catch (e) {
        console.warn(e);
      }
    }
    setImages((prev) => prev.filter((i) => !selected.has(i.id)));
    setSelected(new Set());
    setSelectMode(false);
    try {
      setStorageStats(await getStorageStats());
    } catch {}
  };

  const getItemUrl = (item) => getImageUrl(item.id);

  const handleBulkDownload = () => {
    for (const id of selected) {
      const item = images.find((i) => i.id === id);
      if (!item) continue;
      const link = document.createElement('a');
      link.href = getItemUrl(item);
      link.download = `${item.id}.${downloadExt(item)}`;
      link.click();
    }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownload = (item) => {
    const link = document.createElement('a');
    link.href = getItemUrl(item);
    link.download = `${item.id}.${downloadExt(item)}`;
    link.click();
  };

  const filteredImages = useMemo(
    () =>
      filter === 'all' || filter === 'projects'
        ? images
        : images.filter((i) => {
            if (filter === 'generation') return i.subTab === 'generation' || i.subTab === 'chain' || i.subTab === 'generate';
            return i.subTab === filter;
          }),
    [images, filter]
  );

  const toggleSelectAll = () => {
    if (selected.size === filteredImages.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filteredImages.map((i) => i.id)));
    }
  };

  const categoryCounts = useMemo(() => {
    const counts = { all: images.length, projects: projects.length };
    images.forEach((img) => {
      if (img.subTab) {
        let key = img.subTab;
        if (key === 'chain' || key === 'generate') key = 'generation';
        counts[key] = (counts[key] || 0) + 1;
      }
    });
    return counts;
  }, [images, projects.length]);

  // Normalize storage stats from Go backend ({ usedBytes, maxBytes, percentUsed })
  const storageDisplay = useMemo(() => {
    if (!storageStats) return null;
    const usedBytes = storageStats.usedBytes ?? storageStats.totalBytes ?? 0;
    const maxBytes = storageStats.maxBytes ?? 20 * 1024 * 1024 * 1024;
    const pct = storageStats.percentUsed ?? storageStats.usagePercent ?? (maxBytes > 0 ? (usedBytes / maxBytes) * 100 : 0);
    return {
      usedLabel: formatBytes(usedBytes),
      maxLabel: formatBytes(maxBytes),
      pct: Math.min(100, Math.max(0, Number(pct) || 0)),
    };
  }, [storageStats]);

  const previewItem = previewIndex >= 0 ? filteredImages[previewIndex] : null;
  const previewSrc = previewItem ? getImageUrl(previewItem.id) : null;
  const previewPrompt = previewItem?.prompt || '';

  const openPreview = (item) => {
    const idx = filteredImages.findIndex((i) => i.id === item.id);
    setPreviewIndex(idx);
  };

  const closePreview = () => setPreviewIndex(-1);

  const handlePrev = useCallback(() => {
    setPreviewIndex((i) => (i > 0 ? i - 1 : filteredImages.length - 1));
  }, [filteredImages.length]);

  const handleNext = useCallback(() => {
    setPreviewIndex((i) => (i < filteredImages.length - 1 ? i + 1 : 0));
  }, [filteredImages.length]);

  if (loading) {
    return (
      <div className="space-y-4 p-6">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols * 2 }).map((_, i) => (
            <div key={i} className="studio-card p-2 rounded-[20px]">
              <SkeletonImage aspectRatio="1/1" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const allSelected = filteredImages.length > 0 && selected.size === filteredImages.length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4">
      {previewSrc && isVideoItem(previewItem) && (
        <VideoLightbox
          src={previewSrc}
          prompt={previewPrompt}
          onClose={closePreview}
          onPrev={filteredImages.length > 1 ? handlePrev : undefined}
          onNext={filteredImages.length > 1 ? handleNext : undefined}
        />
      )}
      {previewSrc && !isVideoItem(previewItem) && (
        <ImageLightbox
          src={previewSrc}
          name={previewPrompt}
          imageId={previewItem?.id}
          hasPayload={previewItem?.hasPayload}
          onClose={closePreview}
          onPrev={filteredImages.length > 1 ? handlePrev : undefined}
          onNext={filteredImages.length > 1 ? handleNext : undefined}
        />
      )}

      {/* ── Top Bar: Filter Pills + Controls ── */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {/* Category Filter Pool */}
        <div
          data-ff-pool="tight"
          className="inline-flex items-center gap-1 p-1 rounded-full overflow-x-auto scrollbar-hide max-w-full"
          style={{ background: 'var(--surface-solid)', border: '1px solid var(--edge)' }}
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.key;
            const count = categoryCounts[tab.key] ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                data-ff-drop
                onClick={() => {
                  setFilter(tab.key);
                  setSelected(new Set());
                  setSelectMode(false);
                }}
                className={`gem-seg-btn !h-7 !px-3.5 !rounded-full shrink-0 gap-1.5 ${active ? 'is-active' : 'ff-btn-ghost'}`}
              >
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className="font-mono text-[10px] tabular-nums"
                    style={{ opacity: active ? 0.72 : 0.55 }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Controls Pool (Zoom Stepper + Refresh) */}
        {filter !== 'projects' && (
          <div className="flex items-center gap-2" data-ff-pool="mercury">
            <div
              data-ff-drop
              data-ff-tone="surface"
              className="flex items-center gap-1 rounded-full px-1.5 h-8 select-none"
              style={{ border: '1px solid var(--edge)', color: 'var(--fg)' }}
            >
              <button
                type="button"
                onClick={() => setZoomIdx(Math.min(ZOOM_LEVELS.length - 1, zoomIdx + 1))}
                disabled={zoomIdx === ZOOM_LEVELS.length - 1}
                className="w-6 h-6 rounded-full flex items-center justify-center disabled:opacity-30 font-mono text-xs cursor-pointer transition-opacity hover:opacity-75"
                title="More columns (zoom out)"
                aria-label="Zoom out"
              >
                −
              </button>
              <span
                className="font-mono text-[10.5px] font-semibold px-1.5 tabular-nums"
                style={{ color: 'var(--fg-muted)' }}
              >
                {cols} cols
              </span>
              <button
                type="button"
                onClick={() => setZoomIdx(Math.max(0, zoomIdx - 1))}
                disabled={zoomIdx === 0}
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
              onClick={loadImages}
              className="ff-icon-btn"
              style={{ width: 34, height: 34 }}
              title="Refresh gallery"
              aria-label="Refresh gallery"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        )}
      </div>

      {/* ── Secondary Bar: Select Actions + Storage Telemetry ── */}
      {filter !== 'projects' && (
        <div
          className="flex items-center justify-between gap-4 flex-wrap pb-3"
          style={{ borderBottom: '1px solid var(--edge)' }}
        >
          <div className="flex items-center gap-2 flex-wrap" data-ff-pool="mercury">
            <span className="ff-badge">
              {filteredImages.length} {filteredImages.length === 1 ? 'image' : 'images'}
            </span>

            <button
              type="button"
              data-ff-drop
              onClick={() => {
                setSelectMode(!selectMode);
                setSelected(new Set());
              }}
              className={`ff-btn ff-btn-sm ${selectMode ? 'ff-btn-primary' : 'ff-btn-secondary'}`}
            >
              {selectMode ? <CheckSquare size={12} /> : <Square size={12} />}
              <span>{selectMode ? 'Done' : 'Select'}</span>
            </button>

            {selectMode && (
              <button
                type="button"
                data-ff-drop
                onClick={toggleSelectAll}
                className={`ff-btn ff-btn-sm ${allSelected ? 'ff-btn-primary' : 'ff-btn-secondary'}`}
              >
                <Check size={12} />
                <span>{allSelected ? 'Deselect All' : `Select All (${filteredImages.length})`}</span>
              </button>
            )}

            {selectMode && selected.size > 0 && (
              <>
                <button
                  type="button"
                  data-ff-drop
                  onClick={handleBulkDownload}
                  className="ff-btn ff-btn-secondary ff-btn-sm"
                >
                  <Download size={12} />
                  <span>Download {selected.size}</span>
                </button>
                <button
                  type="button"
                  data-ff-drop
                  onClick={handleBulkDelete}
                  className="ff-btn ff-btn-danger ff-btn-sm"
                >
                  <Trash2 size={12} />
                  <span>Delete {selected.size}</span>
                </button>
              </>
            )}
          </div>

          {/* Compact Monochrome Storage Meter */}
          {storageDisplay && (
            <div className="flex items-center gap-3 min-w-[200px]">
              <span
                className="font-mono text-[10.5px] tabular-nums whitespace-nowrap"
                style={{ color: 'var(--fg-faint)' }}
              >
                {storageDisplay.usedLabel} / {storageDisplay.maxLabel}
              </span>
              <div
                className="w-28 h-1.5 rounded-full overflow-hidden shrink-0"
                style={{ background: 'var(--surface-solid)', border: '1px solid var(--edge)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(storageDisplay.pct, storageDisplay.pct > 0 ? 2 : 0)}%`,
                    background: storageDisplay.pct >= 90 ? 'var(--danger)' : 'var(--fg)',
                  }}
                />
              </div>
              <span
                className="font-mono text-[10px] font-semibold tabular-nums"
                style={{ color: storageDisplay.pct >= 90 ? 'var(--danger)' : 'var(--fg-muted)' }}
              >
                {storageDisplay.pct < 0.1 && storageDisplay.pct > 0
                  ? '<0.1%'
                  : `${storageDisplay.pct.toFixed(storageDisplay.pct >= 10 ? 0 : 1)}%`}
              </span>
            </div>
          )}
        </div>
      )}

      {storageDisplay && storageDisplay.pct >= 90 && filter !== 'projects' && (
        <div
          className="flex items-center gap-2 px-3.5 py-2 rounded-full text-[11px]"
          style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-edge)', color: 'var(--danger)' }}
        >
          <AlertTriangle size={12} className="shrink-0" />
          <span>Storage near capacity — oldest images will be pruned automatically.</span>
        </div>
      )}

      {/* ── Projects View ── */}
      {filter === 'projects' && (
        <div className="space-y-3">
          {projectsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="studio-card rounded-[22px] p-2.5 aspect-[4/3] animate-pulse" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center select-none" style={{ minHeight: 'calc(100vh - 220px)' }}>
              <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>
                No saved projects
              </h3>
              <p className="text-[13px]" style={{ color: 'var(--fg-muted)' }}>
                Save a layered edit in Stitcher to see your projects here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.map((proj) => (
                <div
                  key={proj.id}
                  className="studio-card ff-surface rounded-[22px] p-2.5 flex flex-col gap-2.5 group cursor-pointer transition-all duration-300"
                  onClick={() => onLoadStitcherProject?.(proj.id)}
                >
                  <div
                    className="relative aspect-[4/3] rounded-[14px] overflow-hidden"
                    style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
                  >
                    <img
                      src={getProjectThumbUrl(proj.id)}
                      alt={proj.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="min-w-0">
                      <h3 className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--fg)' }}>
                        {proj.name || 'Untitled'}
                      </h3>
                      <div className="flex items-center gap-2 mt-0.5 font-mono text-[10px]" style={{ color: 'var(--fg-faint)' }}>
                        <span className="inline-flex items-center gap-1"><Layers size={9} />{proj.layerCount || 0} layers</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1"><Clock size={9} />{timeAgo(proj.updatedAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0" data-ff-pool="tight" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        data-ff-drop
                        onClick={() => onLoadStitcherProject?.(proj.id)}
                        className="ff-btn ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                        title="Open in Stitcher"
                      >
                        <Scissors size={11.5} />
                      </button>
                      <a
                        href={getProjectExportUrl(proj.id)}
                        download={`${proj.name || 'project'}.dmd`}
                        data-ff-drop
                        className="ff-btn ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                        title="Export .dmd"
                      >
                        <FileDown size={11.5} />
                      </a>
                      <button
                        type="button"
                        data-ff-drop
                        onClick={async () => {
                          if (!confirm('Delete this project? This cannot be undone.')) return;
                          try {
                            await apiDeleteProject(proj.id);
                            setProjects((prev) => prev.filter((p) => p.id !== proj.id));
                          } catch (e) {
                            console.warn('Delete failed:', e);
                          }
                        }}
                        className="ff-btn ff-btn-danger !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                        title="Delete project"
                      >
                        <Trash2 size={11.5} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Image Grid ── */}
      {filter !== 'projects' && (
        <>
          {filteredImages.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center select-none" style={{ minHeight: 'calc(100vh - 240px)' }}>
              <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>
                {filter === 'all' ? 'No images yet' : `No images in ${FILTER_TABS.find((t) => t.key === filter)?.label || filter}`}
              </h3>
              <p className="text-[13px] mb-5" style={{ color: 'var(--fg-muted)' }}>
                {filter === 'all' ? 'Generated images are archived here automatically.' : 'Nothing saved under this category yet.'}
              </p>
              {filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm"
                >
                  Show All ({images.length})
                </button>
              )}
            </div>
          ) : (
            <>
              <div
                className="grid transition-all duration-200"
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gap: cols <= 4 ? '14px' : '10px',
                }}
              >
                {filteredImages.slice(0, visibleCount).map((item) => {
                  const isSel = selected.has(item.id);
                  const showFooter = cols <= 5;
                  return (
                    <div
                      key={item.id}
                      className="studio-card ff-surface rounded-[20px] p-2 flex flex-col gap-2 group cursor-pointer transition-all duration-200 min-w-0 overflow-hidden"
                      style={
                        isSel
                          ? { borderColor: 'var(--fg)', boxShadow: '0 0 0 1px var(--fg)' }
                          : undefined
                      }
                      onClick={() => (selectMode ? toggleSelect(item.id) : openPreview(item))}
                    >
                      {/* Inset Rounded Media Frame */}
                      <div
                        className="relative rounded-[14px] overflow-hidden"
                        style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
                      >
                        <img
                          src={getThumbUrl(item.id)}
                          alt={item.prompt || ''}
                          className="w-full aspect-square object-cover block group-hover:scale-[1.03] transition-transform duration-500 ease-out"
                          loading="lazy"
                          onError={isVideoItem(item) ? (e) => { e.currentTarget.style.visibility = 'hidden'; } : undefined}
                        />

                        {isVideoItem(item) && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span
                              className="w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md"
                              style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
                            >
                              <Play size={13} className="ml-0.5" />
                            </span>
                            {item.video?.duration && (
                              <span
                                className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full font-mono text-[9.5px] backdrop-blur-md"
                                style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
                              >
                                {item.video.duration}s
                              </span>
                            )}
                          </div>
                        )}

                        {/* Selection Checkbox Droplet */}
                        {selectMode && (
                          <div
                            className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center transition-all z-10 backdrop-blur-md"
                            style={
                              isSel
                                ? { background: 'var(--inv-bg)', color: 'var(--inv-fg)', border: '1px solid var(--inv-bg)' }
                                : { background: 'var(--surface)', color: 'transparent', border: '1px solid var(--edge-strong)' }
                            }
                          >
                            <Check size={12} strokeWidth={2.5} />
                          </div>
                        )}

                        {/* Quiet Top-Right Expand Badge on Hover */}
                        {!selectMode && (
                          <div className="pointer-events-none absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md"
                              style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)', color: 'var(--fg)' }}
                            >
                              <Maximize2 size={11.5} />
                            </span>
                          </div>
                        )}

                        {/* Dense Grid Hover Action Droplets (when footer hidden at 6-8 cols) */}
                        {!selectMode && !showFooter && (
                          <div
                            className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              className="flex items-center gap-1 p-1 rounded-full backdrop-blur-md"
                              data-ff-pool="tight"
                              style={{ background: 'var(--surface)', border: '1px solid var(--edge-strong)' }}
                            >
                              <button
                                type="button"
                                data-ff-drop
                                onClick={() => handleDownload(item)}
                                className="ff-btn ff-btn-primary !w-6 !h-6 !p-0 rounded-full flex items-center justify-center"
                                title="Download"
                              >
                                <Download size={11} />
                              </button>
                              <button
                                type="button"
                                data-ff-drop
                                onClick={() => handleDelete(item.id)}
                                className="ff-btn ff-btn-danger !w-6 !h-6 !p-0 rounded-full flex items-center justify-center"
                                title="Delete"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Sculpted Card Footer (2-5 cols) */}
                      {showFooter && (
                        <div className="flex flex-col gap-2 px-0.5 flex-1 justify-between">
                          <p
                            className="text-[11.5px] line-clamp-2 leading-[1.4]"
                            style={{ color: 'var(--fg-muted)' }}
                            title={item.prompt || ''}
                          >
                            {item.prompt || 'Untitled generation'}
                          </p>

                          <div
                            className="flex items-center justify-between gap-2 pt-0.5"
                            data-ff-pool="mercury"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span
                              className="font-mono text-[10px] truncate"
                              style={{ color: 'var(--fg-faint)' }}
                            >
                              {timeAgo(item.timestamp)}
                            </span>

                            {!selectMode && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  data-ff-drop
                                  onClick={() => handleDelete(item.id)}
                                  className="ff-btn ff-btn-danger !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                                  title="Delete image"
                                  aria-label="Delete image"
                                >
                                  <Trash2 size={11.5} />
                                </button>
                                <button
                                  type="button"
                                  data-ff-drop
                                  onClick={() => handleDownload(item)}
                                  className="ff-btn ff-btn-primary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                                  title="Download image"
                                  aria-label="Download image"
                                >
                                  <Download size={11.5} />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Load More */}
              {visibleCount < filteredImages.length && (
                <div className="flex items-center justify-center gap-2.5 py-5" data-ff-pool="mercury">
                  <button
                    type="button"
                    data-ff-drop
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="ff-btn ff-btn-primary ff-btn-sm"
                  >
                    Load More ({Math.min(filteredImages.length - visibleCount, PAGE_SIZE)} of {filteredImages.length - visibleCount})
                  </button>
                  <button
                    type="button"
                    data-ff-drop
                    onClick={() => setVisibleCount(filteredImages.length)}
                    className="ff-btn ff-btn-secondary ff-btn-sm"
                  >
                    Load All ({filteredImages.length})
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
