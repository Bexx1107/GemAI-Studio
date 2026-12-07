import { useState, useRef, useEffect, useCallback, useMemo, memo, startTransition } from 'react';
import { Users, Package, Badge, Image as ImageIcon, Film, Music } from 'lucide-react';

const TYPE_ICONS = { character: Users, asset: Package, logo: Badge, reference: Package, image: ImageIcon, video: Film, audio: Music };
const TYPE_COLORS = {
  character: 'text-sky-400',
  asset: 'text-emerald-400',
  logo: 'text-surface-200',
  reference: 'text-amber-400',
  image: 'text-sky-400',
  video: 'text-fuchsia-400',
  audio: 'text-emerald-400',
};
const HIGHLIGHT_CSS = {
  character: { color: '#38bdf8', background: 'rgba(56,189,248,0.15)' },
  asset: { color: '#34d399', background: 'rgba(52,211,153,0.15)' },
  logo: { color: '#06b6d4', background: 'rgba(6,182,212,0.15)' },
  reference: { color: '#fbbf24', background: 'rgba(251,191,36,0.15)' },
  image: { color: '#38bdf8', background: 'rgba(56,189,248,0.15)' },
  video: { color: '#e879f9', background: 'rgba(232,121,249,0.15)' },
  audio: { color: '#34d399', background: 'rgba(52,211,153,0.15)' },
};

const MentionTextarea = memo(function MentionTextarea({
  value,
  onChange,
  entities = [],
  placeholder,
  rows = 4,
  minHeight = 104,
  maxHeight = 340,
  className = '',
  onSubmit
}) {
  // ── Local state for instant responsiveness ──
  const [localValue, setLocalValue] = useState(value || '');
  const [highlightValue, setHighlightValue] = useState(value || '');
  const [showMenu, setShowMenu] = useState(false);
  const [menuFilter, setMenuFilter] = useState('');
  const [menuIndex, setMenuIndex] = useState(0);
  const [mentionStart, setMentionStart] = useState(-1);

  const debounceRef = useRef(null);
  const isLocalChange = useRef(false);
  const onSubmitRef = useRef(onSubmit);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  // Sync parent value → local only when not actively typing locally
  useEffect(() => {
    if (isLocalChange.current) {
      isLocalChange.current = false;
      return;
    }
    if (debounceRef.current !== null) {
      return; // actively typing with pending sync
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocalValue(value || '');
    setHighlightValue(value || '');
  }, [value]);

  // Debounced sync local → parent (500ms idle, non-blocking while typing)
  const syncToParent = useCallback((newValue) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      isLocalChange.current = true;
      onChange?.(newValue);
    }, 500);
  }, [onChange]);

  const handleBlur = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      isLocalChange.current = true;
      onChange?.(localValue);
    }
    // Also close menu on blur with slight delay for clicks
    setTimeout(() => setShowMenu(false), 200);
  }, [localValue, onChange]);

  // Flush on unmount
  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  const textareaRef = useRef(null);
  const backdropRef = useRef(null);
  const menuRef = useRef(null);

  // Fast entity type map
  const entityTypeMap = useMemo(() => {
    const m = {};
    for (const e of entities) { if (e.name) m[e.name.toLowerCase()] = e.type || 'reference'; }
    return m;
  }, [entities]);

  // Compiled regex for exact mention highlighting: @(Name1|Name2)\b
  const mentionRegex = useMemo(() => {
    if (!entities || entities.length === 0) return null;
    const sorted = entities
      .map(e => e.name)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (sorted.length === 0) return null;
    return new RegExp(`@(${sorted.join('|')})(?=[\\s.,!?;:)]|$)`, 'gi');
  }, [entities]);

  // Filter entities by current search query (only when menu is open)
  const filtered = useMemo(() => {
    if (!showMenu || !entities.length) return [];
    const q = menuFilter.toLowerCase().trim();
    if (!q) return entities.slice(0, 8);
    return entities.filter(e => e.name && e.name.toLowerCase().includes(q)).slice(0, 8);
  }, [showMenu, entities, menuFilter]);

  // Highlighted HTML for backdrop — computed non-blocking via startTransition
  const highlightedHtml = useMemo(() => {
    if (!highlightValue || !mentionRegex || !highlightValue.includes('@')) return null;
    const escaped = highlightValue.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let hasMatch = false;
    const result = escaped.replace(mentionRegex, (match, name) => {
      hasMatch = true;
      const type = entityTypeMap[name.toLowerCase()] || 'reference';
      const css = HIGHLIGHT_CSS[type] || HIGHLIGHT_CSS.reference;
      return `<span style="color:${css.color};background:${css.background};border-radius:3px;padding:0 2px">@${name}</span>`;
    });
    return hasMatch ? result + '\n' : null;
  }, [highlightValue, mentionRegex, entityTypeMap]);

  const hasActiveMentions = Boolean(highlightedHtml);

  // Sync scroll between textarea and backdrop
  const syncScroll = useCallback(() => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  }, []);

  // Close menu on outside click
  useEffect(() => {
    if (!showMenu) return;
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target) && e.target !== textareaRef.current) {
        setShowMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMenu]);

  const insertMention = useCallback((entity) => {
    const before = localValue.slice(0, mentionStart);
    const after = localValue.slice(textareaRef.current?.selectionStart ?? mentionStart);
    const mention = `@${entity.name} `;
    const newValue = before + mention + after;
    setLocalValue(newValue);
    setHighlightValue(newValue);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = null;
    isLocalChange.current = true;
    onChange?.(newValue);
    setShowMenu(false);
    setMenuFilter('');
    setMentionStart(-1);

    setTimeout(() => {
      const pos = before.length + mention.length;
      textareaRef.current?.setSelectionRange(pos, pos);
      textareaRef.current?.focus();
    }, 0);
  }, [localValue, mentionStart, onChange]);

  const handleKeyDown = useCallback((e) => {
    // Ctrl+Enter / Cmd+Enter to submit
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = null;
      isLocalChange.current = true;
      onChange?.(localValue);
      setTimeout(() => onSubmitRef.current?.(), 0);
      return;
    }
    if (!showMenu || !filtered.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMenuIndex(i => (i + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMenuIndex(i => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const target = filtered[menuIndex] || filtered[0];
      if (target) insertMention(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowMenu(false);
    }
  }, [showMenu, filtered, menuIndex, insertMention, localValue, onChange]);

  const handleChange = useCallback((e) => {
    const newValue = e.target.value;
    const cursorPos = e.target.selectionStart;
    
    // Update local state immediately for 100% instant typing
    setLocalValue(newValue);

    // Concurrent non-blocking highlight calculation
    startTransition(() => {
      setHighlightValue(newValue);
    });

    syncToParent(newValue);

    // Precise cursor-based @mention detection:
    // Looks for @ directly preceding cursor with max 25 chars of name query
    if (entities.length > 0) {
      const textBeforeCursor = newValue.slice(0, cursorPos);
      const match = textBeforeCursor.match(/(?:^|[\s\n])@([A-Za-z0-9_# -]{0,25})$/);
      if (match) {
        const query = match[1];
        // If query has multiple spaces or ends with double-space, dismiss
        if (!query.includes('  ')) {
          const atPos = textBeforeCursor.length - match[0].length + (match[0].startsWith('@') ? 0 : 1);
          setMentionStart(atPos);
          setMenuFilter(query);
          setMenuIndex(0);
          setShowMenu(true);
          return;
        }
      }
    }
    
    // If not actively matching, ensure menu is closed without redundant state updates
    setShowMenu(prev => (prev ? false : prev));
  }, [syncToParent, entities.length]);

  return (
    <div className="relative">
      {/* Highlight backdrop — only mounted when active @mentions exist */}
      {hasActiveMentions && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={`input-field pointer-events-none whitespace-pre-wrap break-words overflow-hidden ${className}`}
          style={{
            position: 'absolute',
            inset: 0,
            color: 'inherit',
            zIndex: 0,
            pointerEvents: 'none',
          }}
          dangerouslySetInnerHTML={{ __html: highlightedHtml }}
        />
      )}
      {/* Auto-resizing textarea */}
      <textarea
        ref={textareaRef}
        value={localValue}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onScroll={hasActiveMentions ? syncScroll : undefined}
        rows={rows}
        placeholder={placeholder}
        className={`input-field auto-resize-prompt-cell ${className}`}
        style={{
          position: 'relative',
          zIndex: 1,
          fieldSizing: 'content',
          minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight,
          maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
          overflowY: 'auto',
          resize: 'vertical',
          background: hasActiveMentions ? 'transparent' : undefined,
          color: hasActiveMentions ? 'transparent' : 'inherit',
          caretColor: 'currentColor',
        }}
      />

      {/* Pure CSS positioned @mention dropdown (above textarea, no forced getBoundingClientRect) */}
      {showMenu && filtered.length > 0 && (
        <div
          ref={menuRef}
          className="absolute z-50 left-0 right-0 bottom-full mb-1.5 bg-[#14161b] border border-white/10 rounded-xl shadow-2xl overflow-hidden animate-fade-in"
          style={{ maxHeight: '240px' }}
        >
          <div className="px-3 py-1.5 border-b border-white/[0.08] bg-[#111215]">
            <span className="text-[10px] text-surface-400 font-bold uppercase tracking-wider">
              @ Mention — {filtered.length} match{filtered.length !== 1 ? 'es' : ''}
            </span>
          </div>
          <div className="max-h-44 overflow-y-auto">
            {filtered.map((entity, i) => {
              const Icon = TYPE_ICONS[entity.type] || Package;
              const color = TYPE_COLORS[entity.type] || 'text-surface-300';
              return (
                <button
                  key={`${entity.type}-${entity.name}-${i}`}
                  onClick={() => insertMention(entity)}
                  type="button"
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                    i === (menuIndex < filtered.length ? menuIndex : 0) ? 'bg-white/10 text-white border-l-2 border-white' : 'text-surface-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="w-6 h-6 rounded flex items-center justify-center bg-white/[0.06] border border-white/10 shrink-0">
                    <Icon size={13} className={color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[12px] font-medium truncate">{entity.name}</div>
                    <div className={`text-[9px] font-semibold uppercase tracking-wider ${color}`}>
                      {entity.type}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="px-3.5 py-1.5 border-t border-white/[0.08] bg-black/40">
            <span className="text-[10px] text-surface-400">↑↓ Navigate · Enter to insert · Esc to dismiss</span>
          </div>
        </div>
      )}
    </div>
  );
});

export default MentionTextarea;
