// ── Project Browser Modal ──────────────────────────────────────────────
// Grid of saved Stitcher projects with load, delete, export, rename.

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, FolderOpen, Trash2, Pencil, Check, Upload, Search, Clock, Layers, FileDown } from 'lucide-react';
import { getProjectThumbUrl } from '../../lib/api';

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

export default function ProjectBrowser({
  isOpen,
  onClose,
  projects,
  isLoading,
  onLoad,
  onDelete,
  onExport,
  onImport,
  onRefresh,
}) {
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      onRefresh?.();
      setSearch('');
      setRenamingId(null);
      setConfirmDeleteId(null);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filtered = (projects || [])
    .filter((p) => !search || p.name?.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const handleImportClick = () => fileInputRef.current?.click();
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await onImport?.(file);
      onClose();
    } catch (err) {
      console.error('Import failed:', err);
    }
    e.target.value = '';
  };

  const handleDelete = async (id) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    await onDelete?.(id);
    setConfirmDeleteId(null);
  };

  const modal = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-3xl max-h-[82vh] rounded-[24px] flex flex-col overflow-hidden ff-surface"
        style={{
          background: 'var(--surface-solid)',
          border: '1px solid var(--edge-strong)',
          boxShadow: 'inset 0 1px 0 var(--spec-top), var(--drop-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 shrink-0"
          style={{ borderBottom: '1px solid var(--edge)' }}
        >
          <div className="flex items-center gap-3">
            <span className="gem-brand-mark" style={{ width: 34, height: 34, borderRadius: 11 }}>
              <FolderOpen size={15} />
            </span>
            <div>
              <h2 className="gem-topbar-title" style={{ fontSize: 15.5 }}>Projects</h2>
              <p className="font-mono text-[10.5px] mt-0.5" style={{ color: 'var(--fg-faint)' }}>
                {filtered.length} saved {filtered.length === 1 ? 'project' : 'projects'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2" data-ff-pool="mercury">
            <button
              type="button"
              data-ff-drop
              onClick={handleImportClick}
              className="ff-btn ff-btn-secondary ff-btn-sm"
            >
              <Upload size={12} />
              <span>Import .dmd</span>
            </button>
            <input ref={fileInputRef} type="file" accept=".dmd,.json" className="hidden" onChange={handleFileChange} />
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
              style={{ color: 'var(--fg-muted)', border: '1px solid var(--edge)' }}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-6 py-3 shrink-0" style={{ borderBottom: '1px solid var(--edge)' }}>
          <div className="relative flex items-center">
            <Search
              size={14}
              className="absolute left-3.5 pointer-events-none"
              style={{ color: 'var(--fg-faint)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="ff-input w-full !h-10 !pl-10 !pr-4 text-[13px]"
            />
          </div>
        </div>

        {/* Project Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="studio-card rounded-[20px] p-2 aspect-[4/3] animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center select-none">
              <p className="text-[15px] font-bold mb-1" style={{ color: 'var(--fg)' }}>
                {search ? 'No projects match your search' : 'No saved projects yet'}
              </p>
              <p className="text-[12.5px]" style={{ color: 'var(--fg-muted)' }}>
                {search ? 'Try a different search term.' : 'Save an edit in Stitcher to see your projects here.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filtered.map((project) => (
                <div
                  key={project.id}
                  className="studio-card ff-surface rounded-[20px] p-2 flex flex-col gap-2 group cursor-pointer transition-all duration-200 overflow-hidden"
                  onClick={() => { onLoad?.(project.id); onClose(); }}
                >
                  {/* Inset Rounded Thumbnail */}
                  <div
                    className="relative aspect-[4/3] rounded-[14px] overflow-hidden"
                    style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
                  >
                    <img
                      src={getProjectThumbUrl(project.id)}
                      alt={project.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  </div>

                  {/* Info + Ferrofluid Actions */}
                  <div className="px-1 pb-0.5 flex flex-col gap-2">
                    {renamingId === project.id ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setRenamingId(null); }}
                          autoFocus
                          className="flex-1 bg-transparent text-[12px] py-0.5 outline-none font-semibold"
                          style={{ color: 'var(--fg)', borderBottom: '1px solid var(--edge-strong)' }}
                        />
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="p-1 rounded-full"
                          style={{ color: 'var(--fg)' }}
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <h3 className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--fg)' }}>
                        {project.name || 'Untitled'}
                      </h3>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] truncate" style={{ color: 'var(--fg-faint)' }}>
                        <span className="inline-flex items-center gap-1"><Layers size={9} />{project.layerCount || 0}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1"><Clock size={9} />{timeAgo(project.updatedAt)}</span>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        data-ff-pool="tight"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-ff-drop
                          onClick={() => { setRenamingId(project.id); setRenameValue(project.name || ''); }}
                          className="ff-btn ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                          title="Rename"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          data-ff-drop
                          onClick={() => onExport?.(project.id)}
                          className="ff-btn ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                          title="Export .dmd"
                        >
                          <FileDown size={11} />
                        </button>
                        <button
                          type="button"
                          data-ff-drop
                          onClick={() => handleDelete(project.id)}
                          className={`ff-btn !w-7 !h-7 !p-0 rounded-full flex items-center justify-center ${
                            confirmDeleteId === project.id ? 'ff-btn-primary' : 'ff-btn-danger'
                          }`}
                          title={confirmDeleteId === project.id ? 'Click again to confirm delete' : 'Delete'}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
