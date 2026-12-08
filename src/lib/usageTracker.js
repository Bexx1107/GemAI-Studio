// ── Usage Tracking System — Server-backed API call logger with cost estimation ──

// ── Model Pricing (per 1M tokens, July 2026) ──────────────────
export const PRICING = {
  // Image generation models — charged on output image tokens
  'gemini-2.5-flash-image':          { inputPer1M: 0.50,  outputPer1M: 30.00,  type: 'image', label: 'Banana',        defaultOutputTokens: 1120 },
  'gemini-3-pro-image-preview':      { inputPer1M: 2.00,  outputPer1M: 120.00, type: 'image', label: 'Banana Pro',    defaultOutputTokens: 1120 },
  'gemini-3-pro-image':              { inputPer1M: 2.00,  outputPer1M: 120.00, type: 'image', label: 'Banana Pro',    defaultOutputTokens: 1120 },
  'gemini-3.1-flash-image-preview':  { inputPer1M: 0.50,  outputPer1M: 60.00,  type: 'image', label: 'Banana 2',     defaultOutputTokens: 1120 },
  'gemini-3.1-flash-image':          { inputPer1M: 0.50,  outputPer1M: 60.00,  type: 'image', label: 'Banana 2',     defaultOutputTokens: 1120 },
  'gemini-nano-banana-3':            { inputPer1M: 0.50,  outputPer1M: 30.00,  type: 'image', label: 'Banana 3',      defaultOutputTokens: 1120 },
  'gemini-nano-banana-2.1':          { inputPer1M: 0.50,  outputPer1M: 60.00,  type: 'image', label: 'Banana 2.1',   defaultOutputTokens: 1120 },
  'gemini-3.1-flash-lite-image':     { inputPer1M: 0.25,  outputPer1M: 34.00,  type: 'image', label: 'Banana Lite',   defaultOutputTokens: 1120 },
  // Text models — Gemini 3.x
  'gemini-3.8-flash':                { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.8 Flash' },
  'gemini-3.8-flash-preview':        { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.8 Flash Preview' },
  'gemini-3.7-flash':                { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.7 Flash' },
  'gemini-3.7-flash-preview':        { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.7 Flash Preview' },
  'gemini-3.6-flash':                { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.6 Flash' },
  'gemini-3.6-flash-preview':        { inputPer1M: 1.50,  outputPer1M: 7.50,   type: 'text',  label: '3.6 Flash Preview' },
  'gemini-3.5-flash-lite':           { inputPer1M: 0.30,  outputPer1M: 2.50,   type: 'text',  label: '3.5 Flash-Lite' },
  'gemini-3.6-flash-lite':           { inputPer1M: 0.25,  outputPer1M: 1.50,   type: 'text',  label: '3.6 Flash-Lite' },
  'gemini-3.6-flash-lite-preview':   { inputPer1M: 0.25,  outputPer1M: 1.50,   type: 'text',  label: '3.6 Flash-Lite Preview' },
  'gemini-3.5-flash':                { inputPer1M: 1.50,  outputPer1M: 9.00,   type: 'text',  label: '3.5 Flash' },
  'gemini-3.1-pro-preview':          { inputPer1M: 2.00,  outputPer1M: 12.00,  type: 'text',  label: '3.1 Pro' },
  'gemini-3.1-flash-lite':           { inputPer1M: 0.25,  outputPer1M: 1.50,   type: 'text',  label: '3.1 Flash-Lite' },
  'gemini-3.1-flash-lite-preview':   { inputPer1M: 0.25,  outputPer1M: 1.50,   type: 'text',  label: '3.1 Flash-Lite Preview' },
  'gemini-3-flash-preview':          { inputPer1M: 0.50,  outputPer1M: 3.00,   type: 'text',  label: '3.0 Flash Preview' },
  'gemini-3-flash':                  { inputPer1M: 0.50,  outputPer1M: 3.00,   type: 'text',  label: '3.0 Flash' },
  // Text models — Gemini 2.5
  'gemini-2.5-flash':                { inputPer1M: 0.30,  outputPer1M: 2.50,   type: 'text',  label: '2.5 Flash' },
  'gemini-2.5-flash-lite':           { inputPer1M: 0.10,  outputPer1M: 0.40,   type: 'text',  label: '2.5 Flash-Lite' },
  'gemini-2.5-flash-lite-preview-09-2025': { inputPer1M: 0.10, outputPer1M: 0.40, type: 'text', label: '2.5 Flash-Lite Preview' },
  'gemini-2.5-flash-preview-09-2025': { inputPer1M: 0.30, outputPer1M: 2.50,  type: 'text',  label: '2.5 Flash Preview' },
  'gemini-2.5-pro':                  { inputPer1M: 1.25,  outputPer1M: 10.00,  type: 'text',  label: '2.5 Pro' },
  // Text models — Gemini 2.0 (deprecated, shutting down June 2026)
  'gemini-2.0-flash':                { inputPer1M: 0.10,  outputPer1M: 0.40,   type: 'text',  label: '2.0 Flash' },
  'gemini-2.0-flash-lite':           { inputPer1M: 0.10,  outputPer1M: 0.40,   type: 'text',  label: '2.0 Flash-Lite' },
  // Text models — Gemini 1.5
  'gemini-1.5-flash':                { inputPer1M: 0.15,  outputPer1M: 0.60,   type: 'text',  label: '1.5 Flash' },
  'gemini-1.5-pro':                  { inputPer1M: 2.50,  outputPer1M: 10.00,  type: 'text',  label: '1.5 Pro' },
};

// Aliases for friendly model keys
PRICING['standard'] = PRICING['gemini-2.5-flash-image'];
PRICING['pro'] = PRICING['gemini-3-pro-image'];
PRICING['banana2'] = PRICING['gemini-nano-banana-2.1'];
PRICING['banana21'] = PRICING['gemini-nano-banana-2.1'];
PRICING['banana2lite'] = PRICING['gemini-3.1-flash-lite-image'];
PRICING['banana3'] = PRICING['gemini-nano-banana-3'];

// Resolution → approximate output tokens for image models
export const RESOLUTION_TOKENS = {
  'auto': 1120,   // default 1K
  '0.5K': 747,
  '1K':   1120,
  '2K':   1680,
  '4K':   2520,
  '8K':   11340,
};

// Feature labels for display
export const FEATURE_LABELS = {
  generateImage:              'Image Generation',
  generateCharacterSheet:     'Character Builder',
  restyleImage:               'Restyle',
  drawToEdit:                 'Draw to Edit',
  continueScene:              'Continue Scene',
  generateGrid:               'Grider',
  expandImage:                'Expander',
  reimagineImage:             'Reimagine',
  upscaleNanobananaPro:       'Upscale',
  generateVlogScript:         'Script Writer',
  generateVlogScriptFromPremise: 'Script (Premise)',
  editVlogScript:             'Script Editor',
  generateBeatPrompts:        'Beat Prompts',
  analyzeScript:              'Script Analysis',
  generateLocationDescription: 'Location Gen',
  generatePrompt:              'Prompter',
  refinePrompt:                'Prompter Chat',
  stitcherEdit:                'Stitcher',
  analyzeSceneAssets:           'Asset Analysis (Military)',
  generateScenePrompts:         'Prompt Gen (Military)',
  pipelineBatchGenerate:        'Pipeline Batch Gen',
  printerr2:                    'Printerr 2.0',
  assetFactory:                 'Asset Factory',
  videoark_generate:            'VideoArk (Seedance)',
};

// ── Token Estimation ────────────────────────────────────────────
// Rough heuristic: ~4 chars per token for English text
export function estimateTextTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

// Estimate input tokens from parts array (text + images)
export function estimateInputTokensFromParts(parts) {
  if (!parts) return 0;
  let tokens = 0;
  for (const part of (Array.isArray(parts) ? parts : [])) {
    if (part.text) tokens += estimateTextTokens(part.text);
    // Each image reference ≈ 258 tokens (Google's standard)
    if (part.inlineData) tokens += 258;
  }
  return tokens;
}

// Estimate output tokens for image generation
export function estimateImageOutputTokens(resolution) {
  return RESOLUTION_TOKENS[resolution] || RESOLUTION_TOKENS['auto'];
}

// ── Cost Calculation ────────────────────────────────────────────
export function calculateCost(modelId, inputTokens, outputTokens) {
  let pricing = PRICING[modelId];
  // Fallback pricing for unknown models based on name pattern
  if (!pricing) {
    if (modelId.includes('flash-lite')) {
      pricing = { inputPer1M: 0.25, outputPer1M: 1.00, type: 'text', label: modelId };
    } else if (modelId.includes('flash')) {
      pricing = { inputPer1M: 0.50, outputPer1M: 3.00, type: 'text', label: modelId };
    } else if (modelId.includes('pro')) {
      pricing = { inputPer1M: 2.00, outputPer1M: 12.00, type: 'text', label: modelId };
    } else {
      pricing = { inputPer1M: 1.00, outputPer1M: 5.00, type: 'text', label: modelId };
    }
  }
  const inputCost = (inputTokens / 1_000_000) * pricing.inputPer1M;
  const outputCost = (outputTokens / 1_000_000) * pricing.outputPer1M;
  return inputCost + outputCost;
}

/**
 * Normalizes model key/id to standard PRICING model ID
 */
export function normalizeModelId(modelId) {
  if (!modelId) return 'gemini-2.5-flash-image';
  if (modelId === 'standard') return 'gemini-2.5-flash-image';
  if (modelId === 'banana2' || modelId === 'banana21' || modelId === 'gemini-3.1-flash-image') return 'gemini-nano-banana-2.1';
  if (modelId === 'banana2lite') return 'gemini-3.1-flash-lite-image';
  if (modelId === 'pro') return 'gemini-3-pro-image';
  return modelId;
}

/**
 * Universally estimates usage (input tokens, output tokens, estimated cost USD)
 */
export function estimateUsageAndCost({
  modelId = 'standard',
  prompt = '',
  refImageCount = 0,
  resolution = 'auto',
  count = 1,
  inputTokens = 0,
  outputTokens = 0,
  success = true,
} = {}) {
  const normModelId = normalizeModelId(modelId);
  const pricing = PRICING[normModelId] || PRICING['gemini-2.5-flash-image'];

  // Input tokens
  let effectiveInputTokens = inputTokens;
  if (!effectiveInputTokens || effectiveInputTokens === 0) {
    const promptTokens = estimateTextTokens(prompt);
    const systemOverhead = 200;
    const imageTokens = (refImageCount || 0) * 258;
    effectiveInputTokens = promptTokens + systemOverhead + imageTokens;
  }

  // Output tokens
  let effectiveOutputTokens = outputTokens;
  if (!effectiveOutputTokens || effectiveOutputTokens === 0) {
    if (success) {
      if (pricing.type === 'image') {
        effectiveOutputTokens = estimateImageOutputTokens(resolution);
      } else {
        effectiveOutputTokens = 0;
      }
    } else {
      effectiveOutputTokens = 0;
    }
  }

  const singleCost = calculateCost(normModelId, effectiveInputTokens, effectiveOutputTokens);
  const totalCost = singleCost * Math.max(count || 1, 1);

  return {
    modelId: normModelId,
    inputTokens: effectiveInputTokens,
    outputTokens: effectiveOutputTokens,
    estimatedCostUSD: totalCost,
  };
}

// ── Enrich a raw server entry with display labels ───────────────
function enrichEntry(entry) {
  const pricing = PRICING[entry.modelId];
  return {
    ...entry,
    featureLabel: FEATURE_LABELS[entry.functionName] || entry.functionName,
    modelLabel: pricing?.label || entry.modelId,
    modelType: pricing?.type || 'unknown',
  };
}

// ── Public API ──────────────────────────────────────────────────

/**
 * Log an API call — POST to server
 */
export async function logCall({
  functionName,
  modelId,
  subTab = '',
  inputTokens = 0,
  outputTokens = 0,
  durationMs = 0,
  success = true,
  error = '',
  resolution = 'auto',
}) {
  try {
    const pricing = PRICING[modelId];

    // For image models, use resolution-based output tokens if not explicitly provided
    if (pricing?.type === 'image' && outputTokens === 0) {
      outputTokens = estimateImageOutputTokens(resolution);
    }

    const estimatedCostUSD = calculateCost(modelId, inputTokens, outputTokens);

    const entry = {
      functionName,
      modelId,
      subTab,
      inputTokens,
      outputTokens,
      estimatedCostUSD,
      durationMs: Math.round(durationMs),
      success,
      error: error ? String(error).slice(0, 200) : null,
    };

    // Fire-and-forget POST to server
    try {
      fetch('/api/usage/log', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      }).catch(() => {}); // silently ignore server errors
    } catch {}

    // Return enriched entry for callers that use the return value
    return enrichEntry({
      ...entry,
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      subTab: subTab || null,
      error: entry.error || '',
    });
  } catch (e) {
    console.warn('[UsageTracker] Failed to log call:', e);
  }
}

/**
 * Get all usage entries from the server, optionally filtered by time range
 * @param {string} timeRange - 'today' | '7d' | '30d' | 'all'
 */
export async function getUsageEntries(timeRange = 'all') {
  try {
    const res = await fetch(`/api/usage/entries?range=${encodeURIComponent(timeRange)}`, {
      credentials: 'same-origin',
    });
    if (!res.ok) {
      console.warn('[UsageTracker] Server returned', res.status);
      return [];
    }
    const entries = await res.json();
    // Enrich each entry with display labels
    return entries.map(enrichEntry);
  } catch (e) {
    console.warn('[UsageTracker] Failed to fetch usage entries:', e);
    return [];
  }
}

/**
 * Compute aggregate summary statistics
 */
export function computeSummary(entries) {
  const totalCalls = entries.length;
  const successfulCalls = entries.filter(e => e.success).length;
  const failedCalls = totalCalls - successfulCalls;
  const totalCost = entries.reduce((sum, e) => sum + (e.estimatedCostUSD || 0), 0);
  const avgCostPerCall = totalCalls > 0 ? totalCost / totalCalls : 0;
  const totalInputTokens = entries.reduce((sum, e) => sum + (e.inputTokens || 0), 0);
  const totalOutputTokens = entries.reduce((sum, e) => sum + (e.outputTokens || 0), 0);
  const avgDuration = totalCalls > 0
    ? entries.reduce((sum, e) => sum + (e.durationMs || 0), 0) / totalCalls
    : 0;
  const imageCallCount = entries.filter(e => e.modelType === 'image').length;
  const textCallCount = entries.filter(e => e.modelType === 'text').length;

  return {
    totalCalls, successfulCalls, failedCalls,
    totalCost, avgCostPerCall,
    totalInputTokens, totalOutputTokens,
    avgDuration,
    imageCallCount, textCallCount,
  };
}

/**
 * Group costs by model
 */
export function costByModel(entries) {
  const map = {};
  for (const e of entries) {
    const key = e.modelLabel || e.modelId;
    if (!map[key]) map[key] = { model: key, modelId: e.modelId, type: e.modelType, calls: 0, cost: 0, tokens: 0 };
    map[key].calls++;
    map[key].cost += e.estimatedCostUSD || 0;
    map[key].tokens += (e.inputTokens || 0) + (e.outputTokens || 0);
  }
  return Object.values(map).sort((a, b) => b.cost - a.cost);
}

/**
 * Group costs by feature (function name)
 */
export function costByFeature(entries) {
  const map = {};
  for (const e of entries) {
    const key = e.featureLabel || e.functionName;
    if (!map[key]) map[key] = { feature: key, calls: 0, cost: 0, avgDuration: 0, totalDuration: 0 };
    map[key].calls++;
    map[key].cost += e.estimatedCostUSD || 0;
    map[key].totalDuration += e.durationMs || 0;
  }
  return Object.values(map).map(f => ({
    ...f,
    avgDuration: f.calls > 0 ? f.totalDuration / f.calls : 0,
    avgCost: f.calls > 0 ? f.cost / f.calls : 0,
  })).sort((a, b) => b.cost - a.cost);
}

/**
 * Cost timeline — group by date
 */
export function costTimeline(entries) {
  const map = {};
  for (const e of entries) {
    const day = e.timestamp.slice(0, 10); // YYYY-MM-DD
    if (!map[day]) map[day] = { date: day, cost: 0, calls: 0, imagesCost: 0, textCost: 0 };
    map[day].cost += e.estimatedCostUSD || 0;
    map[day].calls++;
    if (e.modelType === 'image') map[day].imagesCost += e.estimatedCostUSD || 0;
    else map[day].textCost += e.estimatedCostUSD || 0;
  }
  return Object.values(map).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Export all usage data to CSV string
 */
export function exportToCSV(entries) {
  const headers = ['Timestamp', 'Feature', 'Model', 'Type', 'Input Tokens', 'Output Tokens', 'Est. Cost (USD)', 'Duration (ms)', 'Success', 'Error'];
  const rows = entries.map(e => [
    e.timestamp,
    e.featureLabel || e.functionName,
    e.modelLabel || e.modelId,
    e.modelType,
    e.inputTokens,
    e.outputTokens,
    e.estimatedCostUSD?.toFixed(6) || '0',
    e.durationMs,
    e.success ? 'Yes' : 'No',
    `"${(e.error || '').replace(/"/g, '""')}"`,
  ]);
  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

/**
 * Clear all usage data on the server
 */
export async function clearAllUsage() {
  try {
    const res = await fetch('/api/usage/clear', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      console.warn('[UsageTracker] Clear returned', res.status);
    }
  } catch (e) {
    console.warn('[UsageTracker] Failed to clear usage:', e);
  }
}

/**
 * Get pricing info for a model (exported for UI display)
 */
export function getModelPricing(modelId) {
  return PRICING[modelId] || null;
}

/**
 * Get all pricing (exported for reference table)
 */
export function getAllPricing() {
  return { ...PRICING };
}

/**
 * Live cost estimation — used by UI to show predicted cost before generation
 * @param {string} modelId - The Gemini model ID
 * @param {string} promptText - The raw prompt text
 * @param {number} refImageCount - Number of reference images attached
 * @param {string} resolution - Resolution key ('auto', '0.5K', '1K', '2K', '4K')
 * @param {number} imageCount - Number of images to generate
 * @returns {{ inputTokens: number, outputTokens: number, costPerImage: number, totalCost: number, modelLabel: string }}
 */
export function estimateLiveCost(modelId, promptText = '', refImageCount = 0, resolution = 'auto', imageCount = 1) {
  const pricing = PRICING[modelId];
  if (!pricing) return { inputTokens: 0, outputTokens: 0, costPerImage: 0, totalCost: 0, modelLabel: modelId };

  // Input: prompt text tokens + system instructions overhead (~200 tokens) + image tokens
  const promptTokens = estimateTextTokens(promptText);
  const systemOverhead = 200; // style guide, instructions, aspect ratio text etc.
  const imageRefTokens = refImageCount * 258; // Google's standard per-image token count
  const inputTokens = promptTokens + systemOverhead + imageRefTokens;

  // Output: resolution-based for image models (Nano Banana 3 uses 3,767 tokens for 4K = $0.1130)
  let outputTokens = 0;
  if (pricing.type === 'image') {
    if ((modelId === 'gemini-nano-banana-3' || modelId === 'banana3') && resolution === '4K') {
      outputTokens = 3767;
    } else {
      outputTokens = RESOLUTION_TOKENS[resolution] || RESOLUTION_TOKENS['auto'];
    }
  }

  const costPerImage = calculateCost(modelId, inputTokens, outputTokens);
  const totalCost = costPerImage * imageCount;

  return {
    inputTokens,
    outputTokens,
    costPerImage,
    totalCost,
    modelLabel: pricing.label || modelId,
  };
}

/**
 * Get feature labels map
 */
export function getFeatureLabels() {
  return { ...FEATURE_LABELS };
}

// ── Instrumentation Helpers (used by gemini.js) ─────────────────

/**
 * Estimate input tokens from a generateContent request payload
 */
export function estimateInputFromPayload(payload) {
  if (!payload) return 0;
  const contents = payload.contents;
  if (!contents) return 0;
  // contents can be a string, or { parts: [...] }
  if (typeof contents === 'string') return estimateTextTokens(contents);
  if (contents.parts) return estimateInputTokensFromParts(contents.parts);
  return 0;
}

/**
 * Get resolution from a payload config
 */
export function getResolutionFromPayload(payload) {
  return payload?.config?.imageConfig?.imageSize || 'auto';
}
