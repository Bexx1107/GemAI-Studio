import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import ImageStudioTab from './components/ImageStudioTab';
const UsageStatsTab = lazy(() => import('./components/UsageStatsTab'));
import { ApiKeyInput } from './components/Shared';
import { FerroSVGFilters, useFerroPools, useFerroCanvas } from './lib/useFerro';
import FerroField3D from './components/FerroField3D';
import {
  GemLogoIcon,
  GenerateIcon,
  ContinueIcon,
  RestyleIcon,
  CharacterIcon,
  StitcherIcon,
  RelightIcon,
  StageIcon,
  HistoryIcon,
  UsageIcon,
  McpIcon,
  ApiIcon,
  KeyIcon,
  SunIcon,
  MoonIcon,
  ChevronLeftIcon,
  CloseIcon,
  CopyIcon,
  CheckIcon,
  RotateIcon,
  EyeIcon,
  EyeOffIcon,
  DownloadIcon,
  GitHubIcon,
} from './components/FerroIcons';

const IS_LOCAL_HOST =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

const STUDIO_ITEMS = [
  { key: 'generation', label: 'Generate', meta: 'TEXT & REF IMAGE SYNTHESIS', icon: GenerateIcon },
  { key: 'continue', label: 'Continue Scene', meta: 'SEQUENTIAL FRAME CONTINUATION', icon: ContinueIcon },
  { key: 'restyle', label: 'Restyle', meta: 'STYLE TRANSFER & FREEDOM CONTROL', icon: RestyleIcon },
  { key: 'character', label: 'Character Sheet', meta: 'MULTI-VIEW IDENTITY TURNAROUND', icon: CharacterIcon },
  { key: 'stitcher', label: 'Stitcher', meta: 'LAYERED REGIONAL INPAINTING', icon: StitcherIcon },
  { key: 'stage', label: 'Stage', meta: 'SPLIT LAYERS, MOVE & HARMONIZE', icon: StageIcon },
  { key: 'relight', label: 'Relight 3D', meta: 'PBR AOV EXTRACTION & LIVE RELIGHT', icon: RelightIcon },
];

const WORKSPACE_ITEMS = [
  { key: 'history', label: 'History', meta: 'LOCAL GALLERY & PROJECTS', icon: HistoryIcon, topTab: 'studio' },
  { key: 'usage', label: 'Usage & Costs', meta: 'TOKEN & SPEND TELEMETRY', icon: UsageIcon, topTab: 'usage' },
];

const VALID_SUBTABS = new Set(['generation', 'continue', 'restyle', 'character', 'stitcher', 'stage', 'relight', 'history']);

function getInitialRoute() {
  try {
    const savedTab = localStorage.getItem('gemai_active_tab');
    const savedSub = localStorage.getItem('gemai_active_subtab');
    const tab = savedTab === 'usage' ? 'usage' : 'studio';
    const subTab = VALID_SUBTABS.has(savedSub) ? savedSub : 'generation';
    return { tab, subTab };
  } catch {
    return { tab: 'studio', subTab: 'generation' };
  }
}

export default function App() {
  const shellRef = useRef(null);
  const canvasRef = useRef(null);

  const initialRoute = getInitialRoute();
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [activeSubTab, setActiveSubTab] = useState(initialRoute.subTab);

  // Persist active tab & sub-tab in localStorage (clean URL with no #hash)
  useEffect(() => {
    try {
      localStorage.setItem('gemai_active_tab', activeTab);
      localStorage.setItem('gemai_active_subtab', activeSubTab);
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {}
  }, [activeTab, activeSubTab]);

  const [apiKey, setApiKeyState] = useState(() => {
    const stored = localStorage.getItem('gemai_api_key') || localStorage.getItem('dmd_api_key') || '';
    return stored.trim().replace(/['"\s]/g, '');
  });

  const setApiKey = (key) => {
    const cleaned = (key || '').trim().replace(/['"\s]/g, '');
    setApiKeyState(cleaned);
    if (cleaned) {
      localStorage.setItem('gemai_api_key', cleaned);
    } else {
      localStorage.removeItem('gemai_api_key');
      localStorage.removeItem('dmd_api_key');
    }
    // Only sync API key to local Go server for local MCP usage.
    // On hosted deployments (e.g. gemaistudio.mashina.si), the key stays strictly in the user's browser.
    if (IS_LOCAL_HOST) {
      fetch('/api/mcp-config/apikey', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleaned }),
      }).catch(() => {});
    }
  };

  const [sidebarOpen, setSidebarOpen] = useState(() => {
    const saved = localStorage.getItem('gemai_sidebar');
    if (saved) return saved === 'open';
    return typeof window !== 'undefined' ? window.innerWidth >= 1180 : true;
  });

  const [theme, setTheme] = useState(() => localStorage.getItem('gemai_theme') || 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('theme-light', theme === 'light');
    document.documentElement.classList.toggle('theme-dark', theme === 'dark');
    document.documentElement.classList.toggle('light-theme', theme === 'light');
    document.body.classList.toggle('light-theme', theme === 'light');
    localStorage.setItem('gemai_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!IS_LOCAL_HOST) return;
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.serverApiKey && !localStorage.getItem('gemai_api_key')) {
          setApiKeyState(data.serverApiKey);
          localStorage.setItem('gemai_api_key', data.serverApiKey);
        }
      })
      .catch(() => {});
  }, []);

  const toggleSidebar = (open) => {
    const next = typeof open === 'boolean' ? open : !sidebarOpen;
    setSidebarOpen(next);
    localStorage.setItem('gemai_sidebar', next ? 'open' : 'closed');
  };

  // Initialize Pack 09 Ferrofluid Mercury physics & magnetic field canvas
  useFerroCanvas(canvasRef, theme);
  useFerroPools(shellRef, [sidebarOpen, activeTab, activeSubTab]);

  // ── MCP & REST API Modals ─────────────────────────────────────────────
  const [mcpOpen, setMcpOpen] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  const [hostedNoticeOpen, setHostedNoticeOpen] = useState(() => {
    if (IS_LOCAL_HOST) return false;
    try {
      return localStorage.getItem('gemai_hosted_notice_ack') !== '1';
    } catch {
      return true;
    }
  });
  const dismissHostedNotice = () => {
    setHostedNoticeOpen(false);
    try { localStorage.setItem('gemai_hosted_notice_ack', '1'); } catch {}
  };
  const [mcpConfig, setMcpConfig] = useState(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpCopied, setMcpCopied] = useState('');
  const [mcpShowToken, setMcpShowToken] = useState(false);
  const [mcpRotating, setMcpRotating] = useState(false);

  const loadMcpConfig = async () => {
    setMcpLoading(true);
    try {
      const res = await fetch('/api/mcp-config');
      if (res.ok) {
        const data = await res.json();
        if (IS_LOCAL_HOST && !data.hasApiKey && apiKey) {
          const syncRes = await fetch('/api/mcp-config/apikey', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey }),
          });
          if (syncRes.ok) data.hasApiKey = true;
        }
        setMcpConfig(data);
      }
    } catch {} finally {
      setMcpLoading(false);
    }
  };

  const openMcpModal = () => {
    setMcpOpen(true);
    setMcpShowToken(false);
    if (IS_LOCAL_HOST) loadMcpConfig();
  };

  const openApiModal = () => {
    setApiOpen(true);
    if (IS_LOCAL_HOST && !mcpConfig) loadMcpConfig();
  };

  const copyText = (text, key) => {
    navigator.clipboard.writeText(text);
    setMcpCopied(key);
    setTimeout(() => setMcpCopied(''), 2000);
  };

  const rotateToken = async () => {
    if (!confirm('Rotate the MCP / REST Bearer token? Existing AI clients will need the new token.')) return;
    setMcpRotating(true);
    try {
      const res = await fetch('/api/mcp-config/rotate-token', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setMcpConfig((prev) => ({ ...prev, token: data.token }));
      }
    } catch {} finally {
      setMcpRotating(false);
    }
  };

  const currentMeta =
    activeTab === 'usage'
      ? WORKSPACE_ITEMS[1]
      : STUDIO_ITEMS.find((i) => i.key === activeSubTab) ||
        WORKSPACE_ITEMS.find((i) => i.key === activeSubTab) ||
        STUDIO_ITEMS[0];

  return (
    <div ref={shellRef} className={`gem-shell ${theme === 'light' ? 'theme-light' : 'theme-dark'}`}>
      <FerroSVGFilters />
      <canvas ref={canvasRef} className="gem-bg-canvas" aria-hidden="true" />
      <FerroField3D theme={theme} />

      {/* ── Ferrofluid Mercury Sidebar ─────────────────────────────────── */}
      <aside className="gem-sidebar" style={{ width: sidebarOpen ? 236 : 68 }}>
        {/* Brand */}
        <div
          className="flex items-center shrink-0 h-[48px]"
          style={{
            padding: sidebarOpen ? '0 12px 0 14px' : '0',
            justifyContent: sidebarOpen ? 'space-between' : 'center',
          }}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSidebar()}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="gem-brand-mark cursor-pointer"
            >
              <GemLogoIcon size={18} />
            </button>
            {sidebarOpen && (
              <span className="gem-brand-title whitespace-nowrap select-none">
                gemAI<span style={{ fontWeight: 400, color: 'var(--fg-muted)', marginLeft: 4 }}>studio</span>
              </span>
            )}
          </div>
          {sidebarOpen && (
            <button
              type="button"
              onClick={() => toggleSidebar(false)}
              title="Collapse sidebar"
              className="w-7 h-7 rounded-full flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
              style={{ color: 'var(--fg-faint)' }}
            >
              <ChevronLeftIcon size={14} />
            </button>
          )}
        </div>

        <div className="gem-hairline mx-3" />

        {/* Navigation */}
        <nav
          className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-hide py-4"
          style={{ paddingLeft: sidebarOpen ? 10 : 0, paddingRight: sidebarOpen ? 10 : 0 }}
        >
          <div className="space-y-5">
            <div>
              {sidebarOpen && <div className="gem-nav-section-label">Studio</div>}
              <div className={`gem-nav-list ${!sidebarOpen ? 'items-center' : ''}`} data-ff-pool="mercury">
                {STUDIO_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === 'studio' && activeSubTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-ff-drop
                      title={!sidebarOpen ? item.label : undefined}
                      onClick={() => {
                        setActiveTab('studio');
                        setActiveSubTab(item.key);
                      }}
                      className={`gem-nav-btn ${isActive ? 'is-active' : 'ff-menu-item'} ${!sidebarOpen ? 'is-collapsed' : ''}`}
                    >
                      <Icon size={15} />
                      {sidebarOpen && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="gem-hairline mx-2 mb-3.5" />
              {sidebarOpen && <div className="gem-nav-section-label">Workspace</div>}
              <div className={`gem-nav-list ${!sidebarOpen ? 'items-center' : ''}`} data-ff-pool="mercury">
                {WORKSPACE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    item.topTab === 'usage'
                      ? activeTab === 'usage'
                      : activeTab === 'studio' && activeSubTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-ff-drop
                      title={!sidebarOpen ? item.label : undefined}
                      onClick={() => {
                        if (item.topTab === 'usage') {
                          setActiveTab('usage');
                        } else {
                          setActiveTab('studio');
                          setActiveSubTab(item.key);
                        }
                      }}
                      className={`gem-nav-btn ${isActive ? 'is-active' : 'ff-menu-item'} ${!sidebarOpen ? 'is-collapsed' : ''}`}
                    >
                      <Icon size={15} />
                      {sidebarOpen && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </nav>

        <div className="gem-hairline mx-3" />

        {/* Sidebar Footer */}
        <div
          className="shrink-0"
          style={{
            padding: sidebarOpen ? '12px' : '10px 8px',
          }}
        >
          {sidebarOpen ? (
            <div className="space-y-3">
              <ApiKeyInput apiKey={apiKey} setApiKey={setApiKey} compact />

              <div className="space-y-2" data-ff-pool="mercury">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-ff-drop
                    onClick={openMcpModal}
                    className="ff-btn ff-btn-secondary ff-btn-sm w-full justify-center"
                    title="Configure local MCP server"
                  >
                    <McpIcon size={13} />
                    <span>MCP</span>
                  </button>
                  <button
                    type="button"
                    data-ff-drop
                    onClick={openApiModal}
                    className="ff-btn ff-btn-secondary ff-btn-sm w-full justify-center"
                    title="REST API & SKILL.md"
                  >
                    <ApiIcon size={13} />
                    <span>API</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-ff-drop
                  onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  className="ff-btn ff-btn-secondary w-full h-9 justify-center"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                  }}
                >
                  {theme === 'dark' ? <MoonIcon size={13} /> : <SunIcon size={13} />}
                  <span>{theme === 'dark' ? 'OBSIDIAN DARK' : 'SILVER MERCURY'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => toggleSidebar(true)}
                title={apiKey ? 'Gemini API Key: Configured' : 'Gemini API Key: Missing'}
                className="ff-icon-btn relative"
                style={{ width: 38, height: 38 }}
              >
                <KeyIcon size={15} />
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                  style={{ background: apiKey ? '#10b981' : '#f59e0b' }}
                />
              </button>
              <button
                type="button"
                onClick={openMcpModal}
                title="MCP Server"
                className="ff-icon-btn"
                style={{ width: 38, height: 38 }}
              >
                <McpIcon size={15} />
              </button>
              <button
                type="button"
                onClick={openApiModal}
                title="REST API"
                className="ff-icon-btn"
                style={{ width: 38, height: 38 }}
              >
                <ApiIcon size={15} />
              </button>
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                title="Switch theme"
                className="ff-icon-btn"
                style={{ width: 38, height: 38 }}
              >
                {theme === 'dark' ? <MoonIcon size={15} /> : <SunIcon size={15} />}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ── Main Content Area ──────────────────────────────────────────── */}
      <main className="gem-main">
        <header className="gem-topbar">
          <div className="flex items-center gap-3">
            <h1 className="gem-topbar-title">{currentMeta.label}</h1>
          </div>
          <div className="flex items-center gap-2.5" data-ff-pool="mercury">
            {!IS_LOCAL_HOST && (
              <a
                href="https://github.com/Bexx1107/GemAI-Studio"
                target="_blank"
                rel="noopener noreferrer"
                data-ff-drop
                title="View GemAI-Studio on GitHub"
                aria-label="View GemAI-Studio on GitHub"
                className="ff-btn ff-btn-primary !w-8 !h-8 !p-0 rounded-full flex items-center justify-center shrink-0"
                style={{ textDecoration: 'none' }}
              >
                <GitHubIcon size={18} />
              </a>
            )}
            {!apiKey && (
              <button
                type="button"
                onClick={() => toggleSidebar(true)}
                className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-full transition-opacity hover:opacity-80 cursor-pointer"
                style={{
                  background: 'var(--danger-bg)',
                  border: '1px solid var(--danger-edge)',
                  color: 'var(--danger)',
                }}
              >
                API Key Required
              </button>
            )}
          </div>
        </header>

        <div className={activeTab === 'studio' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
          <ImageStudioTab
            apiKey={apiKey}
            activeSubTab={activeSubTab}
            setActiveSubTab={setActiveSubTab}
          />
        </div>

        {activeTab === 'usage' && (
          <div className="flex flex-col flex-1 min-h-0">
            <Suspense fallback={null}>
              <UsageStatsTab theme={theme} />
            </Suspense>
          </div>
        )}
      </main>

      {/* ── Hosted Privacy Notice Popup (Public Web Only, Once) ───────── */}
      {hostedNoticeOpen && (
        <div className="gem-modal-overlay" onClick={dismissHostedNotice}>
          <div className="gem-modal ff-surface" onClick={(e) => e.stopPropagation()}>
            <div
              className="flex items-center justify-between px-6 py-5"
              style={{ borderBottom: '1px solid var(--edge)' }}
            >
              <div className="flex items-center gap-3">
                <span className="gem-brand-mark" style={{ width: 32, height: 32, borderRadius: 10 }}>
                  <GemLogoIcon size={18} />
                </span>
                <div>
                  <h2 className="gem-topbar-title" style={{ fontSize: 15.5 }}>Local-First Privacy</h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                    Hosted web preview of gemAI studio
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissHostedNotice}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--fg-muted)', border: '1px solid var(--edge)' }}
                aria-label="Close"
              >
                <CloseIcon size={15} />
              </button>
            </div>

            <div className="p-6 space-y-3.5 text-[13px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              <div className="studio-card p-3.5 space-y-1">
                <div className="text-[12.5px] font-semibold" style={{ color: 'var(--fg)' }}>
                  Your API key never leaves your browser
                </div>
                <p className="text-[12px]">
                  Your Gemini API key is stored only in your browser&apos;s <code className="font-mono">localStorage</code> and sent directly to Google&apos;s API — never saved on our server.
                </p>
              </div>

              <div className="studio-card p-3.5 space-y-1">
                <div className="text-[12.5px] font-semibold" style={{ color: 'var(--fg)' }}>
                  Private browser workspace
                </div>
                <p className="text-[12px]">
                  Active canvases and references stay in your browser&apos;s IndexedDB. Shared server disk storage (History &amp; Projects) is disabled on the public preview.
                </p>
              </div>

              <div className="studio-card p-3.5 space-y-1">
                <div className="text-[12.5px] font-semibold" style={{ color: 'var(--fg)' }}>
                  Want full local archive &amp; private MCP?
                </div>
                <p className="text-[12px]">
                  Download or run the open-source single Go binary locally from GitHub for unlimited local History, Stitcher projects, and local MCP.
                </p>
              </div>
            </div>

            <div
              className="px-6 py-4 flex items-center justify-end gap-2.5"
              style={{ borderTop: '1px solid var(--edge)' }}
              data-ff-pool="mercury"
            >
              <a
                href="https://github.com/Bexx1107/GemAI-Studio"
                target="_blank"
                rel="noopener noreferrer"
                data-ff-drop
                className="ff-btn ff-btn-secondary ff-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <GitHubIcon size={14} />
                <span>GitHub</span>
              </a>
              <button
                type="button"
                data-ff-drop
                onClick={dismissHostedNotice}
                className="ff-btn ff-btn-primary ff-btn-sm !px-5"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MCP Config Modal ───────────────────────────────────────────── */}
      {mcpOpen && (
        <div className="gem-modal-overlay" onClick={() => setMcpOpen(false)}>
          <div className="gem-modal ff-surface" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div
              className="flex items-center justify-between px-6 py-5"
              style={{ borderBottom: '1px solid var(--edge)' }}
            >
              <div className="flex items-center gap-3">
                <span className="gem-brand-mark" style={{ width: 34, height: 34, borderRadius: 11 }}>
                  <McpIcon size={16} />
                </span>
                <div>
                  <h2 className="gem-topbar-title" style={{ fontSize: 15.5 }}>MCP Server</h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                    Streamable HTTP bridge for local AI agents
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {IS_LOCAL_HOST && mcpConfig && (
                  <span className="ff-badge" style={{ gap: 6 }}>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    :{mcpConfig.port}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setMcpOpen(false)}
                  aria-label="Close modal"
                  className="ff-icon-btn"
                  style={{ width: 32, height: 32, background: 'var(--surface-alt)', border: '1px solid var(--edge)' }}
                >
                  <CloseIcon size={14} />
                </button>
              </div>
            </div>

            {!IS_LOCAL_HOST ? (
              <div className="px-6 py-5 space-y-4">
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                  The built-in <strong style={{ color: 'var(--fg)' }}>MCP Server</strong> runs locally on your machine via the open-source Go binary so your Gemini API key and local gallery never touch a shared server.
                </p>
                <div className="space-y-1.5">
                  <span className="gem-nav-section-label block !p-0">Run Locally (1 Command)</span>
                  <pre className="gem-code-box p-3.5 text-[11.5px] leading-relaxed whitespace-pre-wrap" style={{ borderRadius: 14 }}>
{`git clone https://github.com/Bexx1107/GemAI-Studio.git
cd GemAI-Studio
go run .`}
                  </pre>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1" data-ff-pool="mercury">
                  <button
                    type="button"
                    data-ff-drop
                    onClick={() => copyText('git clone https://github.com/Bexx1107/GemAI-Studio.git && cd GemAI-Studio && go run .', 'localcmd')}
                    className="ff-btn ff-btn-secondary ff-btn-sm"
                  >
                    {mcpCopied === 'localcmd' ? <><CheckIcon size={12} /> Copied</> : <><CopyIcon size={12} /> Copy Command</>}
                  </button>
                  <a
                    href="https://github.com/Bexx1107/GemAI-Studio"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ff-drop
                    className="ff-btn ff-btn-primary ff-btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <GitHubIcon size={14} />
                    <span>GitHub</span>
                  </a>
                </div>
              </div>
            ) : mcpLoading ? (
              <div className="px-6 py-12 text-center text-sm flex items-center justify-center gap-2.5" style={{ color: 'var(--fg-muted)' }}>
                <div className="spinner" /> Loading configuration...
              </div>
            ) : mcpConfig ? (
              <div className="px-6 py-5 space-y-5 max-h-[75vh] overflow-y-auto">
                {/* Endpoint URL */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="gem-nav-section-label !p-0">Endpoint URL</span>
                    <span className="text-[10.5px] font-mono" style={{ color: mcpConfig.hasApiKey ? 'var(--fg-muted)' : 'var(--danger)' }}>
                      {mcpConfig.hasApiKey ? 'API Key Synced' : 'No API Key'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5" data-ff-pool="mercury">
                    <div
                      data-ff-drop
                      data-ff-tone="surface"
                      className="flex-1 h-10 px-3.5 rounded-full flex items-center font-mono text-[11.5px] truncate"
                      style={{ border: '1px solid var(--edge)', color: 'var(--fg)' }}
                    >
                      {`http://localhost:${mcpConfig.port}${mcpConfig.endpoint}`}
                    </div>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => copyText(`http://localhost:${mcpConfig.port}${mcpConfig.endpoint}`, 'url')}
                      className="ff-icon-btn"
                      title="Copy Endpoint URL"
                    >
                      {mcpCopied === 'url' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    </button>
                  </div>
                </div>

                {/* Bearer Token */}
                <div className="space-y-1.5">
                  <span className="gem-nav-section-label block !p-0">Bearer Token</span>
                  <div className="flex items-center gap-2" data-ff-pool="mercury">
                    <div
                      data-ff-drop
                      data-ff-tone="surface"
                      className="flex-1 h-10 px-3.5 rounded-full flex items-center font-mono text-[11.5px] truncate"
                      style={{ border: '1px solid var(--edge)', color: 'var(--fg)' }}
                    >
                      {mcpShowToken ? mcpConfig.token : '•'.repeat(28)}
                    </div>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => setMcpShowToken((v) => !v)}
                      className="ff-icon-btn"
                      title={mcpShowToken ? 'Hide token' : 'Reveal token'}
                    >
                      {mcpShowToken ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
                    </button>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => copyText(mcpConfig.token, 'token')}
                      className="ff-icon-btn"
                      title="Copy token"
                    >
                      {mcpCopied === 'token' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    </button>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={rotateToken}
                      disabled={mcpRotating}
                      className="ff-icon-btn"
                      title="Rotate token"
                    >
                      <RotateIcon size={14} />
                    </button>
                  </div>
                </div>

                {/* Client JSON */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="gem-nav-section-label !p-0">AI Client Config</span>
                    <div className="flex items-center gap-2" data-ff-pool="tight">
                      <a
                        href="/mcp-proxy.mjs"
                        download="mcp-proxy.mjs"
                        data-ff-drop
                        className="ff-btn ff-btn-secondary ff-btn-sm"
                        style={{ textDecoration: 'none' }}
                      >
                        <DownloadIcon size={12} />
                        <span>proxy.mjs</span>
                      </a>
                      <button
                        type="button"
                        data-ff-drop
                        onClick={() =>
                          copyText(
                            JSON.stringify(
                              {
                                mcpServers: {
                                  'gemai-studio': {
                                    command: 'node',
                                    args: ['PATH_TO/mcp-proxy.mjs'],
                                    env: {
                                      GEMAI_STUDIO_URL: `http://localhost:${mcpConfig.port}${mcpConfig.endpoint}`,
                                      GEMAI_STUDIO_TOKEN: mcpConfig.token,
                                    },
                                  },
                                },
                              },
                              null,
                              2
                            ),
                            'json'
                          )
                        }
                        className="ff-btn ff-btn-primary ff-btn-sm"
                      >
                        {mcpCopied === 'json' ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                        <span>{mcpCopied === 'json' ? 'Copied' : 'Copy JSON'}</span>
                      </button>
                    </div>
                  </div>
                  <pre
                    className="gem-code-box p-3.5 text-[11px] leading-relaxed whitespace-pre-wrap break-all"
                    style={{ borderRadius: 14 }}
                  >
                    {JSON.stringify(
                      {
                        mcpServers: {
                          'gemai-studio': {
                            command: 'node',
                            args: ['PATH_TO/mcp-proxy.mjs'],
                            env: {
                              GEMAI_STUDIO_URL: `http://localhost:${mcpConfig.port}${mcpConfig.endpoint}`,
                              GEMAI_STUDIO_TOKEN: mcpConfig.token,
                            },
                          },
                        },
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="px-6 py-10 text-center text-sm" style={{ color: 'var(--danger)' }}>
                Failed to load MCP configuration. Is the Go backend running?
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── REST API Modal ─────────────────────────────────────────────── */}
      {apiOpen && (
        <div className="gem-modal-overlay" onClick={() => setApiOpen(false)}>
          <div className="gem-modal ff-surface" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div
              className="flex items-center justify-between px-6 py-5"
              style={{ borderBottom: '1px solid var(--edge)' }}
            >
              <div className="flex items-center gap-3">
                <span className="gem-brand-mark" style={{ width: 34, height: 34, borderRadius: 11 }}>
                  <ApiIcon size={16} />
                </span>
                <div>
                  <h2 className="gem-topbar-title" style={{ fontSize: 15.5 }}>REST API</h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                    Local HTTP endpoints &amp; agent skill manifest
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApiOpen(false)}
                aria-label="Close modal"
                className="ff-icon-btn"
                style={{ width: 32, height: 32, background: 'var(--surface-alt)', border: '1px solid var(--edge)' }}
              >
                <CloseIcon size={14} />
              </button>
            </div>

            {!IS_LOCAL_HOST ? (
              <div className="px-6 py-5 space-y-4">
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                  The local <strong style={{ color: 'var(--fg)' }}>REST API</strong> (<code className="font-mono">/api/v1/generate</code>, <code className="font-mono">/continue-scene</code>, <code className="font-mono">/gallery</code>, and <code className="font-mono">SKILL.md</code>) is served by the standalone Go binary on your machine for full privacy.
                </p>
                <div className="space-y-1.5">
                  <span className="gem-nav-section-label block !p-0">Run Locally (1 Command)</span>
                  <pre className="gem-code-box p-3.5 text-[11.5px] leading-relaxed whitespace-pre-wrap" style={{ borderRadius: 14 }}>
{`git clone https://github.com/Bexx1107/GemAI-Studio.git
cd GemAI-Studio
go run .`}
                  </pre>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1" data-ff-pool="mercury">
                  <button
                    type="button"
                    data-ff-drop
                    onClick={() => copyText('git clone https://github.com/Bexx1107/GemAI-Studio.git && cd GemAI-Studio && go run .', 'localcmd-api')}
                    className="ff-btn ff-btn-secondary ff-btn-sm"
                  >
                    {mcpCopied === 'localcmd-api' ? <><CheckIcon size={12} /> Copied</> : <><CopyIcon size={12} /> Copy Command</>}
                  </button>
                  <a
                    href="https://github.com/Bexx1107/GemAI-Studio"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ff-drop
                    className="ff-btn ff-btn-primary ff-btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <GitHubIcon size={14} />
                    <span>GitHub</span>
                  </a>
                </div>
              </div>
            ) : (
            <div className="px-6 py-5 space-y-5">
              {/* Endpoints List */}
              <div className="space-y-1.5">
                <span className="gem-nav-section-label block !p-0">Available Endpoints</span>
                <div
                  className="rounded-2xl overflow-hidden"
                  style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
                >
                  {[
                    { method: 'POST', path: '/api/v1/generate', desc: 'Synthesize image from prompt' },
                    { method: 'POST', path: '/api/v1/continue-scene', desc: 'Continue sequence from frame' },
                    { method: 'GET', path: '/api/v1/gallery', desc: 'List saved History images' },
                    { method: 'GET', path: '/api/v1/gallery/:id', desc: 'Fetch image metadata & URL' },
                  ].map((ep, idx) => (
                    <div
                      key={ep.path}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      style={{ borderTop: idx > 0 ? '1px solid var(--edge)' : 'none' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                          style={{
                            background: ep.method === 'POST' ? 'var(--inv-bg)' : 'var(--surface-alt)',
                            color: ep.method === 'POST' ? 'var(--inv-fg)' : 'var(--fg-muted)',
                            border: '1px solid var(--edge)',
                          }}
                        >
                          {ep.method}
                        </span>
                        <code className="font-mono text-[11.5px] truncate" style={{ color: 'var(--fg)' }}>
                          {ep.path}
                        </code>
                      </div>
                      <span className="text-[11px] shrink-0 hidden sm:inline" style={{ color: 'var(--fg-faint)' }}>
                        {ep.desc}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Pool */}
              <div
                className="p-4 rounded-2xl space-y-3"
                style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}
              >
                <div>
                  <div className="text-[13px] font-semibold" style={{ color: 'var(--fg)' }}>
                    Agent Skill Manifest
                  </div>
                  <p className="text-[11.5px] mt-0.5 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    Download a pre-configured <code className="font-mono">SKILL.md</code> containing your local Bearer token and full request schemas.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap" data-ff-pool="mercury">
                  <a
                    href="/api/rest-api-skill"
                    download="SKILL.md"
                    data-ff-drop
                    className="ff-btn ff-btn-primary"
                    style={{ textDecoration: 'none' }}
                  >
                    <DownloadIcon size={14} />
                    <span>Download SKILL.md</span>
                  </a>
                  {mcpConfig?.token && (
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => copyText(`Authorization: Bearer ${mcpConfig.token}`, 'auth-header')}
                      className="ff-btn ff-btn-secondary"
                    >
                      {mcpCopied === 'auth-header' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                      <span>{mcpCopied === 'auth-header' ? 'Copied Header' : 'Copy Auth Header'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
