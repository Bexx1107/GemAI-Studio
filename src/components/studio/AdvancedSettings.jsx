/* eslint-disable react-refresh/only-export-components */
import { useState, useMemo, useCallback, memo } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, RotateCcw } from 'lucide-react';

export const ADVANCED_DEFAULTS = {
  temperature: 1.0,
  topP: 0.95,
  topK: 64,
  seed: '',
  systemInstruction: '',
};

export function getAdvancedConfig(settings) {
  const config = {};
  if (settings.temperature !== ADVANCED_DEFAULTS.temperature) {
    config.temperature = settings.temperature;
  }
  if (settings.topP !== ADVANCED_DEFAULTS.topP) {
    config.topP = settings.topP;
  }
  if (settings.topK !== ADVANCED_DEFAULTS.topK) {
    config.topK = settings.topK;
  }
  if (settings.seed !== '' && settings.seed !== null && settings.seed !== undefined) {
    config.seed = parseInt(settings.seed, 10);
  }
  if (settings.systemInstruction && settings.systemInstruction.trim()) {
    config.systemInstruction = settings.systemInstruction.trim();
  }
  return config;
}

export function useAdvancedSettings() {
  const [temperature, setTemperature] = useState(ADVANCED_DEFAULTS.temperature);
  const [topP, setTopP] = useState(ADVANCED_DEFAULTS.topP);
  const [topK, setTopK] = useState(ADVANCED_DEFAULTS.topK);
  const [seed, setSeed] = useState(ADVANCED_DEFAULTS.seed);
  const [systemInstruction, setSystemInstruction] = useState(ADVANCED_DEFAULTS.systemInstruction);

  const settings = useMemo(() => ({
    temperature, topP, topK, seed, systemInstruction,
  }), [temperature, topP, topK, seed, systemInstruction]);

  const reset = useCallback(() => {
    setTemperature(ADVANCED_DEFAULTS.temperature);
    setTopP(ADVANCED_DEFAULTS.topP);
    setTopK(ADVANCED_DEFAULTS.topK);
    setSeed(ADVANCED_DEFAULTS.seed);
    setSystemInstruction(ADVANCED_DEFAULTS.systemInstruction);
  }, []);

  const isModified = useMemo(() =>
    temperature !== ADVANCED_DEFAULTS.temperature ||
    topP !== ADVANCED_DEFAULTS.topP ||
    topK !== ADVANCED_DEFAULTS.topK ||
    seed !== ADVANCED_DEFAULTS.seed ||
    systemInstruction !== ADVANCED_DEFAULTS.systemInstruction,
    [temperature, topP, topK, seed, systemInstruction]
  );

  return useMemo(() => ({
    settings,
    setTemperature, setTopP, setTopK, setSeed, setSystemInstruction,
    reset,
    isModified,
  }), [settings, reset, isModified]);
}

function MercurySlider({ label, min, max, step, value, displayValue, leftHint, rightHint, onChange }) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-tight" style={{ color: 'var(--fg-muted)' }}>
          {label}
        </span>
        <span className="ff-slider-val" style={{ fontSize: 11.5 }}>{displayValue}</span>
      </div>
      <div className="ff-slider-wrap">
        <div className="ff-slider-track" />
        <div className="ff-slider-fill" style={{ width: `${pct}%` }} />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={onChange}
          className="ff-slider"
          aria-label={label}
        />
      </div>
      {(leftHint || rightHint) && (
        <div className="flex justify-between text-[10px]" style={{ color: 'var(--fg-faint)' }}>
          <span>{leftHint}</span>
          <span>{rightHint}</span>
        </div>
      )}
    </div>
  );
}

const AdvancedSettings = memo(function AdvancedSettings({
  settings,
  setTemperature,
  setTopP,
  setTopK,
  setSeed,
  setSystemInstruction,
  reset,
  isModified,
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="advanced-settings-panel">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-1 py-1.5 text-left select-none group"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={13} style={{ color: 'var(--fg-faint)' }} />
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)', fontFamily: 'var(--font-mono)' }}>
            Advanced Parameters
          </span>
          {isModified && <span className="ff-badge" style={{ height: 18, fontSize: 9.5 }}>Modified</span>}
        </div>
        <span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--fg-faint)' }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>

      {open && (
        <div className="mt-3 pt-3 space-y-4" style={{ borderTop: '1px solid var(--edge)' }}>
          {isModified && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={reset}
                className="flex items-center gap-1.5 text-[11px] font-medium transition-colors"
                style={{ color: 'var(--fg-muted)' }}
              >
                <RotateCcw size={11} /> Reset defaults
              </button>
            </div>
          )}

          <MercurySlider
            label="Temperature"
            min={0}
            max={2}
            step={0.05}
            value={settings.temperature}
            displayValue={settings.temperature.toFixed(2)}
            leftHint="Deterministic"
            rightHint="Creative"
            onChange={(e) => setTemperature(parseFloat(e.target.value))}
          />

          <MercurySlider
            label="Top P"
            min={0}
            max={1}
            step={0.01}
            value={settings.topP}
            displayValue={settings.topP.toFixed(2)}
            leftHint="Focused"
            rightHint="Diverse"
            onChange={(e) => setTopP(parseFloat(e.target.value))}
          />

          <MercurySlider
            label="Top K"
            min={1}
            max={100}
            step={1}
            value={settings.topK}
            displayValue={String(settings.topK)}
            leftHint="1"
            rightHint="100"
            onChange={(e) => setTopK(parseInt(e.target.value, 10))}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Seed</label>
              {settings.seed !== '' && (
                <button type="button" onClick={() => setSeed('')} className="text-[11px]" style={{ color: 'var(--fg-faint)' }}>
                  Clear
                </button>
              )}
            </div>
            <input
              type="number"
              min="0"
              step="1"
              value={settings.seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="Random (leave empty)"
              className="input-field"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>System Instruction</label>
              {settings.systemInstruction && (
                <button type="button" onClick={() => setSystemInstruction('')} className="text-[11px]" style={{ color: 'var(--fg-faint)' }}>
                  Clear
                </button>
              )}
            </div>
            <textarea
              value={settings.systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              rows={2}
              placeholder="Global constraints or persistent style rules injected before generation..."
              className="input-field"
            />
          </div>
        </div>
      )}
    </div>
  );
});

export default AdvancedSettings;
