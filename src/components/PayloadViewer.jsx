import { useState } from 'react';
import { Code2, Copy, Check, ChevronDown, ChevronRight, X, Download } from 'lucide-react';
import { createPortal } from 'react-dom';

/**
 * Sanitize the payload for display — replace large base64 data with placeholders
 */
function sanitizePayload(payload) {
  if (!payload) return null;
  return JSON.parse(JSON.stringify(payload), (key, value) => {
    if (key === 'data' && typeof value === 'string' && value.length > 200) {
      return `[BASE64_IMAGE: ${value.length} chars]`;
    }
    return value;
  });
}

/**
 * PayloadViewer — shows the raw API payload sent to the model.
 * 
 * Props:
 *   payload  — the raw request payload object
 *   compact  — if true, opens as a fullscreen modal instead of inline (use in grids)
 */
export default function PayloadViewer({ payload, compact = false, trigger = 'pill' }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!payload) return null;

  const sanitized = sanitizePayload(payload);
  const jsonStr = JSON.stringify(sanitized, null, 2);

  const handleCopy = async (e) => {
    e?.stopPropagation();
    try {
      await navigator.clipboard.writeText(jsonStr);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
      const ta = document.createElement('textarea');
      ta.value = jsonStr;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = (e) => {
    e?.stopPropagation();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `api_payload_${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // ── Compact mode: refined pill or ferrofluid droplet icon + Ferrofluid modal portal ──
  if (compact) {
    return (
      <>
        {trigger === 'icon' ? (
          <button
            type="button"
            data-ff-drop
            onClick={(e) => { e.stopPropagation(); setOpen(true); }}
            className="ff-btn ff-btn-secondary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center"
            title="Inspect API Payload"
            aria-label="Inspect API Payload"
          >
            <Code2 size={13} />
          </button>
        ) : (
          <button
            type="button"
            data-ff-drop
            onClick={(e) => { e.stopPropagation(); setOpen(true); }}
            className="ff-btn ff-btn-secondary ff-btn-sm !h-7 !px-2.5 font-mono text-[10px]"
            title="Inspect raw API request payload"
          >
            <Code2 size={11} />
            <span>Payload</span>
          </button>
        )}

        {open && createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-md animate-fade-in p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-3xl max-h-[85vh] rounded-[24px] flex flex-col overflow-hidden"
              style={{
                background: 'var(--surface-solid)',
                border: '1px solid var(--edge-strong)',
                boxShadow: 'var(--drop-shadow)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                className="flex items-center justify-between px-5 py-3.5 shrink-0"
                style={{ borderBottom: '1px solid var(--edge)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Code2 size={14} style={{ color: 'var(--fg)' }} />
                  <span
                    className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
                    style={{ color: 'var(--fg)' }}
                  >
                    API Payload
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5" data-ff-pool="mercury">
                    <button
                      type="button"
                      data-ff-drop
                      onClick={handleCopy}
                      className="ff-btn ff-btn-secondary ff-btn-sm"
                    >
                      {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                    </button>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={handleDownload}
                      className="ff-btn ff-btn-secondary ff-btn-sm"
                    >
                      <Download size={12} /> JSON
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--fg-muted)', border: '1px solid var(--edge)' }}
                    aria-label="Close"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
              {/* Body */}
              <pre
                className="flex-1 px-5 py-4 text-[11.5px] leading-relaxed font-mono overflow-auto whitespace-pre-wrap break-words"
                style={{ background: 'var(--ground)', color: 'var(--fg-muted)' }}
              >
                {jsonStr}
              </pre>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  // ── Default inline mode ──
  return (
    <div
      className="mt-4 rounded-[18px] overflow-hidden"
      style={{ background: 'var(--surface)', border: '1px solid var(--edge)' }}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 transition-opacity hover:opacity-80 cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Code2 size={13} style={{ color: 'var(--fg-muted)' }} />
          <span
            className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: 'var(--fg-muted)' }}
          >
            API Payload
          </span>
        </div>
        {open
          ? <ChevronDown size={14} style={{ color: 'var(--fg-faint)' }} />
          : <ChevronRight size={14} style={{ color: 'var(--fg-faint)' }} />}
      </button>

      {open && (
        <div style={{ borderTop: '1px solid var(--edge)' }} className="animate-fade-in">
          <div
            className="flex items-center justify-end gap-2 px-4 py-2"
            style={{ borderBottom: '1px solid var(--edge)' }}
            data-ff-pool="mercury"
          >
            <button
              type="button"
              data-ff-drop
              onClick={handleCopy}
              className="ff-btn ff-btn-secondary ff-btn-sm"
            >
              {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
            </button>
            <button
              type="button"
              data-ff-drop
              onClick={handleDownload}
              className="ff-btn ff-btn-secondary ff-btn-sm"
            >
              <Download size={12} /> JSON
            </button>
          </div>
          <pre
            className="px-4 py-3 text-[11px] leading-relaxed font-mono overflow-x-auto max-h-[400px] overflow-y-auto whitespace-pre-wrap break-words"
            style={{ background: 'var(--ground)', color: 'var(--fg-muted)' }}
          >
            {jsonStr}
          </pre>
        </div>
      )}
    </div>
  );
}
