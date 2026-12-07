import { useState, useEffect, useCallback, useMemo } from "react";
import { usePersistedState } from "../lib/usePersistedState";
import { DollarSign, Zap, Clock, Image, Download, Trash2, RefreshCw, Activity } from "lucide-react";
import { getUsageEntries, computeSummary, costByModel, costByFeature, costTimeline, exportToCSV, clearAllUsage, getAllPricing } from "../lib/usageTracker";

// ── Formatting helpers ──────────────────────────────────────────
const fmt = (n, d = 2) => (n < 0.001 && n > 0 ? "<$0.001" : "$" + n.toFixed(d));
const fmtTokens = (n) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(1) + "M" : n >= 1000 ? (n / 1000).toFixed(1) + "K" : String(n));
const fmtDuration = (ms) => (ms >= 60000 ? (ms / 60000).toFixed(1) + "m" : ms >= 1000 ? (ms / 1000).toFixed(1) + "s" : Math.round(ms) + "ms");
const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtDay = (d) => {
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const TIME_RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "all", label: "All Time" },
];

// Monochrome mercury luminance steps for multi-slice charts
const MERCURY_OPACITIES = [0.95, 0.62, 0.4, 0.24, 0.14];

// ── Monochrome Mercury Bar Chart ────────────────────────────────
function CostTimelineChart({ data, onHover }) {
  const [hovered, setHovered] = useState(null);
  if (!data.length) return null;

  const maxCost = Math.max(...data.map((d) => d.cost), 0.001);
  const barW = Math.min(36, Math.max(14, Math.floor(480 / Math.max(data.length, 1)) - 10));
  const gap = Math.max(8, Math.min(18, Math.floor(140 / Math.max(data.length, 1))));
  const chartW = Math.max(360, data.length * (barW + gap) + 72);
  const chartH = 176;
  const padTop = 16;
  const padBot = 34;
  const drawH = chartH - padTop - padBot;

  return (
    <div className="overflow-x-auto scrollbar-hide">
      <svg
        width="100%"
        height={chartH}
        viewBox={`0 0 ${chartW} ${chartH}`}
        preserveAspectRatio="xMinYMid meet"
        className="block"
      >
        <defs>
          <linearGradient id="mercury-bar-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fg)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--fg)" stopOpacity="0.32" />
          </linearGradient>
          <linearGradient id="mercury-bar-hover" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fg)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--fg)" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines */}
        {[0, 0.33, 0.66, 1].map((f) => {
          const y = padTop + drawH * (1 - f);
          return (
            <g key={f}>
              <line
                x1={52}
                y1={y}
                x2={chartW - 8}
                y2={y}
                stroke="var(--edge)"
                strokeWidth={1}
                strokeDasharray={f > 0 && f < 1 ? "3 4" : undefined}
              />
              <text
                x={44}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill="var(--fg-faint)"
                fontSize={10}
                fontFamily="var(--font-mono)"
              >
                {fmt(maxCost * f, maxCost > 1 ? 1 : 3)}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((d, i) => {
          const h = Math.max((d.cost / maxCost) * drawH, 3);
          const x = 60 + i * (barW + gap);
          const y = padTop + drawH - h;
          const isHot = hovered === i;
          return (
            <g
              key={d.date}
              className="cursor-pointer"
              onMouseEnter={() => {
                setHovered(i);
                onHover?.(d);
              }}
              onMouseLeave={() => {
                setHovered(null);
                onHover?.(null);
              }}
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx={Math.min(8, barW / 2)}
                fill={isHot ? "url(#mercury-bar-hover)" : "url(#mercury-bar-grad)"}
                style={{ transition: "opacity 160ms ease" }}
              >
                <title>{`${d.date}: ${fmt(d.cost, 4)} (${d.calls} calls)`}</title>
              </rect>
              <text
                x={x + barW / 2}
                y={chartH - 10}
                textAnchor="middle"
                fill={isHot ? "var(--fg)" : "var(--fg-faint)"}
                fontSize={10}
                fontFamily="var(--font-mono)"
              >
                {fmtDay(d.date)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Monochrome Mercury Donut Chart ──────────────────────────────
function DonutChart({ data, size = 136 }) {
  const total = data.reduce((s, d) => s + d.cost, 0) || 1;
  const strokeW = 14;
  const r = (size - strokeW - 8) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  let accumulated = 0;

  return (
    <svg width={size} height={size} className="shrink-0">
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="var(--edge)"
        strokeWidth={strokeW}
      />
      {data.map((d, i) => {
        const pct = d.cost / total;
        const dash = Math.max(circumference * pct - (data.length > 1 ? 3 : 0), 0);
        const rotation = (accumulated / total) * 360 - 90;
        accumulated += d.cost;
        const opacity = MERCURY_OPACITIES[i % MERCURY_OPACITIES.length];
        return (
          <circle
            key={d.model}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--fg)"
            strokeOpacity={opacity}
            strokeWidth={strokeW}
            strokeDasharray={`${dash} ${circumference}`}
            transform={`rotate(${rotation} ${cx} ${cy})`}
            strokeLinecap="round"
            className="transition-all duration-500"
          >
            <title>{`${d.model}: ${fmt(d.cost, 4)} (${(pct * 100).toFixed(1)}%)`}</title>
          </circle>
        );
      })}
      <text
        x={cx}
        y={cy - 3}
        textAnchor="middle"
        fill="var(--fg)"
        fontSize={16}
        fontWeight={800}
        fontFamily="var(--font-display)"
      >
        {fmt(total, total > 1 ? 2 : 3)}
      </text>
      <text
        x={cx}
        y={cy + 13}
        textAnchor="middle"
        fill="var(--fg-faint)"
        fontSize={9}
        fontWeight={600}
        letterSpacing="0.12em"
        fontFamily="var(--font-mono)"
      >
        TOTAL
      </text>
    </svg>
  );
}

// ── Main Component ──────────────────────────────────────────────
export default function UsageStatsTab() {
  const [entries, setEntries] = useState([]);
  const [timeRange, setTimeRange] = usePersistedState("usage_timeRange", "all");
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [hoveredDay, setHoveredDay] = useState(null);
  const [bottomTab, setBottomTab] = usePersistedState("usage_bottomTab", "activity");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getUsageEntries(timeRange);
      setEntries(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    load();
  }, [load]);

  const summary = useMemo(() => computeSummary(entries), [entries]);
  const modelData = useMemo(() => costByModel(entries), [entries]);
  const featureData = useMemo(() => costByFeature(entries), [entries]);
  const timeline = useMemo(() => costTimeline(entries), [entries]);
  const maxFeatureCost = useMemo(() => Math.max(...featureData.map((f) => f.cost), 0.001), [featureData]);

  // Deduplicate pricing rows by display label
  const uniquePricing = useMemo(() => {
    const raw = getAllPricing();
    const seen = new Set();
    return Object.entries(raw).filter(([, p]) => {
      if (seen.has(p.label)) return false;
      seen.add(p.label);
      return true;
    });
  }, []);

  const handleExport = () => {
    const csv = exportToCSV(entries);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `usage-stats-${timeRange}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    await clearAllUsage();
    setEntries([]);
    setConfirmClear(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent">
      {/* Minimal Floating Ferrofluid Toolbar */}
      <div className="shrink-0 px-6 pt-4 pb-2 flex items-center justify-between gap-3 flex-wrap">
        <div
          data-ff-pool="tight"
          className="flex gap-1.5 p-1 rounded-full"
          style={{ background: "var(--surface-solid)", border: "1px solid var(--edge)" }}
        >
          {TIME_RANGES.map(({ key, label }) => {
            const active = timeRange === key;
            return (
              <button
                key={key}
                type="button"
                data-ff-drop
                onClick={() => setTimeRange(key)}
                className={`gem-seg-btn !h-7 !px-3 !rounded-full ${active ? "is-active" : "ff-btn-ghost"}`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2" data-ff-pool="mercury">
          <button
            type="button"
            data-ff-drop
            onClick={load}
            className="ff-icon-btn"
            style={{ width: 34, height: 34 }}
            title="Refresh data"
            aria-label="Refresh data"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>

          <button
            type="button"
            data-ff-drop
            onClick={handleExport}
            disabled={!entries.length}
            className="ff-btn ff-btn-secondary ff-btn-sm"
          >
            <Download size={13} />
            <span>CSV</span>
          </button>

          {confirmClear ? (
            <>
              <button
                type="button"
                data-ff-drop
                onClick={handleClear}
                className="ff-btn ff-btn-danger ff-btn-sm"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                data-ff-drop
                onClick={() => setConfirmClear(false)}
                className="ff-btn ff-btn-ghost ff-btn-sm"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              data-ff-drop
              onClick={() => setConfirmClear(true)}
              disabled={!entries.length}
              className="ff-icon-btn is-danger"
              style={{ width: 34, height: 34 }}
              title="Clear all usage data"
              aria-label="Clear all usage data"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[1320px] mx-auto px-6 py-4 space-y-4">
          {entries.length === 0 && !loading && (
            <div className="flex items-center justify-center" style={{ minHeight: "calc(100vh - 180px)" }}>
              <div className="text-center max-w-sm select-none">
                <h3
                  className="text-xl font-bold mb-2 tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--fg)" }}
                >
                  No usage data yet
                </h3>
                <p className="text-[13px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
                  Generate images to track token usage, model spend, and latency.
                </p>
              </div>
            </div>
          )}

          {entries.length > 0 && (
            <>
              {/* ── 4 Sculpted Mercury KPI Cards ── */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <KpiCard
                  icon={Zap}
                  label="Total Calls"
                  value={summary.totalCalls}
                  sub={`${summary.successfulCalls} ok · ${summary.failedCalls} failed`}
                />
                <KpiCard
                  icon={DollarSign}
                  label="Total Spend"
                  value={fmt(summary.totalCost, summary.totalCost > 1 ? 2 : 4)}
                  sub={`Avg ${fmt(summary.avgCostPerCall, 4)} / call`}
                />
                <KpiCard
                  icon={Image}
                  label="Image Calls"
                  value={summary.imageCallCount}
                  sub={`${summary.textCallCount} text calls`}
                />
                <KpiCard
                  icon={Clock}
                  label="Avg Latency"
                  value={fmtDuration(summary.avgDuration)}
                  sub={`${fmtTokens(summary.totalInputTokens)} in · ${fmtTokens(summary.totalOutputTokens)} out`}
                />
              </div>

              {/* ── Cost Timeline + Model Breakdown ── */}
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                <div className="lg:col-span-3 studio-card ff-surface rounded-[20px] p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="section-header !mb-0">Cost Timeline</span>
                    <span className="ff-badge">
                      {hoveredDay
                        ? `${fmtDay(hoveredDay.date)} · ${fmt(hoveredDay.cost, 4)} (${hoveredDay.calls})`
                        : `${timeline.length} ${timeline.length === 1 ? "day" : "days"}`}
                    </span>
                  </div>
                  {timeline.length > 0 ? (
                    <CostTimelineChart data={timeline} onHover={setHoveredDay} />
                  ) : (
                    <div className="flex items-center justify-center h-[160px] text-xs" style={{ color: "var(--fg-faint)" }}>
                      No timeline data
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2 studio-card ff-surface rounded-[20px] p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="section-header !mb-0">Cost by Model</span>
                    <span className="ff-badge">{modelData.length} {modelData.length === 1 ? "model" : "models"}</span>
                  </div>
                  <div className="flex items-center gap-5 my-auto">
                    <DonutChart data={modelData} />
                    <div className="flex-1 space-y-2.5 min-w-0">
                      {modelData.map((m, i) => {
                        const share = summary.totalCost > 0 ? ((m.cost / summary.totalCost) * 100).toFixed(0) : "0";
                        return (
                          <div key={m.model} className="flex items-center gap-2.5 text-xs">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{
                                background: "var(--fg)",
                                opacity: MERCURY_OPACITIES[i % MERCURY_OPACITIES.length],
                              }}
                            />
                            <span className="truncate flex-1 font-medium" style={{ color: "var(--fg)" }}>
                              {m.model}
                            </span>
                            <span className="font-mono text-[10.5px] shrink-0" style={{ color: "var(--fg-faint)" }}>
                              {share}%
                            </span>
                            <span className="font-mono text-[11.5px] font-semibold tabular-nums shrink-0" style={{ color: "var(--fg)" }}>
                              {fmt(m.cost, 4)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Unified Feature Cost Breakdown ── */}
              <div className="studio-card ff-surface rounded-[20px] overflow-hidden">
                <div
                  className="px-5 py-3.5 flex items-center justify-between"
                  style={{ borderBottom: "1px solid var(--edge)" }}
                >
                  <span className="section-header !mb-0">Feature Breakdown</span>
                  <span className="font-mono text-[10.5px]" style={{ color: "var(--fg-faint)" }}>
                    {featureData.length} {featureData.length === 1 ? "feature" : "features"}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr
                        className="font-mono text-[10px] uppercase tracking-wider"
                        style={{ color: "var(--fg-faint)", borderBottom: "1px solid var(--edge)" }}
                      >
                        <th className="text-left px-5 py-2.5 font-semibold">Feature</th>
                        <th className="text-right px-3 py-2.5 font-semibold">Calls</th>
                        <th className="text-right px-3 py-2.5 font-semibold">Total</th>
                        <th className="text-right px-3 py-2.5 font-semibold">Avg / Call</th>
                        <th className="text-right px-3 py-2.5 font-semibold">Latency</th>
                        <th className="text-right px-5 py-2.5 font-semibold">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {featureData.map((f) => {
                        const pct = maxFeatureCost > 0 ? Math.min((f.cost / maxFeatureCost) * 100, 100) : 0;
                        const share = summary.totalCost > 0 ? ((f.cost / summary.totalCost) * 100).toFixed(1) + "%" : "—";
                        return (
                          <tr
                            key={f.feature}
                            style={{ borderTop: "1px solid var(--edge)" }}
                          >
                            <td className="px-5 py-3.5 min-w-[200px]">
                              <div className="font-semibold mb-1.5" style={{ color: "var(--fg)" }}>
                                {f.feature}
                              </div>
                              <div
                                className="w-full h-1.5 rounded-full overflow-hidden"
                                style={{ background: "var(--ground)" }}
                              >
                                <div
                                  className="h-full rounded-full transition-all duration-700"
                                  style={{
                                    width: `${pct}%`,
                                    background: "linear-gradient(90deg, var(--fg-muted), var(--fg))",
                                  }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-right font-mono tabular-nums" style={{ color: "var(--fg-muted)" }}>
                              {f.calls}
                            </td>
                            <td className="px-3 py-3.5 text-right font-mono font-semibold tabular-nums" style={{ color: "var(--fg)" }}>
                              {fmt(f.cost, 4)}
                            </td>
                            <td className="px-3 py-3.5 text-right font-mono tabular-nums" style={{ color: "var(--fg-muted)" }}>
                              {fmt(f.avgCost, 4)}
                            </td>
                            <td className="px-3 py-3.5 text-right font-mono tabular-nums" style={{ color: "var(--fg-muted)" }}>
                              {fmtDuration(f.avgDuration)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <span className="ff-badge">{share}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ── Bottom Tabbed Card: Recent Activity | Model Pricing ── */}
              <div className="studio-card ff-surface rounded-[20px] overflow-hidden">
                <div
                  className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap"
                  style={{ borderBottom: "1px solid var(--edge)" }}
                >
                  <div
                    data-ff-pool="tight"
                    className="flex gap-1.5 p-1 rounded-full"
                    style={{ background: "var(--ground)", border: "1px solid var(--edge)" }}
                  >
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => setBottomTab("activity")}
                      className={`gem-seg-btn !h-7 !px-3 !rounded-full ${bottomTab === "activity" ? "is-active" : "ff-btn-ghost"}`}
                    >
                      Recent Calls ({Math.min(entries.length, 50)})
                    </button>
                    <button
                      type="button"
                      data-ff-drop
                      onClick={() => setBottomTab("pricing")}
                      className={`gem-seg-btn !h-7 !px-3 !rounded-full ${bottomTab === "pricing" ? "is-active" : "ff-btn-ghost"}`}
                    >
                      Model Pricing
                    </button>
                  </div>

                  <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--fg-faint)" }}>
                    {bottomTab === "activity" ? `Latest ${Math.min(entries.length, 50)} requests` : "USD per 1M tokens"}
                  </span>
                </div>

                {bottomTab === "activity" ? (
                  <div className="max-h-[420px] overflow-y-auto">
                    {entries.slice(0, 50).map((e, idx) => (
                      <div
                        key={e.id || `${e.timestamp || ""}-${e.functionName || ""}-${idx}`}
                        className="flex items-center gap-3.5 px-5 py-3"
                        style={{ borderTop: idx > 0 ? "1px solid var(--edge)" : undefined }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: e.success ? "var(--fg)" : "var(--danger)" }}
                          title={e.success ? "Success" : "Failed"}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[12.5px] font-semibold truncate" style={{ color: "var(--fg)" }}>
                              {e.featureLabel || e.functionName}
                            </span>
                            <span className="ff-badge">{e.modelLabel || e.modelId}</span>
                          </div>
                          {e.error && (
                            <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--danger)" }}>
                              {e.error}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-[12px] font-semibold tabular-nums" style={{ color: "var(--fg)" }}>
                            {fmt(e.estimatedCostUSD || 0, 4)}
                          </div>
                          <div className="font-mono text-[10px]" style={{ color: "var(--fg-faint)" }}>
                            {fmtDuration(e.durationMs)} · {fmtTokens((e.inputTokens || 0) + (e.outputTokens || 0))} tok
                          </div>
                        </div>
                        <div
                          className="font-mono text-[11px] whitespace-nowrap text-right shrink-0 hidden sm:block"
                          style={{ color: "var(--fg-faint)" }}
                        >
                          {fmtDate(e.timestamp)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr
                          className="font-mono text-[10px] uppercase tracking-wider"
                          style={{ color: "var(--fg-faint)", borderBottom: "1px solid var(--edge)" }}
                        >
                          <th className="text-left px-5 py-2.5 font-semibold">Model</th>
                          <th className="text-left px-3 py-2.5 font-semibold">Type</th>
                          <th className="text-right px-3 py-2.5 font-semibold">Input $/1M</th>
                          <th className="text-right px-5 py-2.5 font-semibold">Output $/1M</th>
                        </tr>
                      </thead>
                      <tbody>
                        {uniquePricing.map(([id, p]) => (
                          <tr key={id} style={{ borderTop: "1px solid var(--edge)" }}>
                            <td className="px-5 py-3 font-semibold" style={{ color: "var(--fg)" }}>
                              {p.label}
                            </td>
                            <td className="px-3 py-3">
                              <span className="ff-badge uppercase">{p.type}</span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums" style={{ color: "var(--fg-muted)" }}>
                              ${p.inputPer1M.toFixed(2)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums" style={{ color: "var(--fg)" }}>
                              ${p.outputPer1M.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Sculpted Mercury KPI Card ───────────────────────────────────
function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="studio-card ff-surface rounded-[20px] p-5 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em]"
          style={{ color: "var(--fg-faint)" }}
        >
          {label}
        </span>
        <Icon size={14} style={{ color: "var(--fg-faint)" }} />
      </div>
      <div>
        <div
          className="text-[26px] font-extrabold tracking-tight leading-none tabular-nums mb-1.5"
          style={{ fontFamily: "var(--font-display)", color: "var(--fg)" }}
        >
          {value}
        </div>
        <div className="font-mono text-[10.5px]" style={{ color: "var(--fg-muted)" }}>
          {sub}
        </div>
      </div>
    </div>
  );
}
