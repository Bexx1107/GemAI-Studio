import { GoogleGenAI, Type } from '@google/genai';
import { STYLE_GUIDES, ENTITY_INSTRUCTIONS, TEXT_MODEL, MODELS } from './constants.js';
import { logCall, estimateInputFromPayload, getResolutionFromPayload, getModelPricing } from './usageTracker.js';

const aiClientCache = new Map();

function getAI(apiKey) {
  let client = aiClientCache.get(apiKey);
  if (!client) {
    if (aiClientCache.size > 4) aiClientCache.clear();
    client = new GoogleGenAI({ apiKey });
    aiClientCache.set(apiKey, client);
  }
  return client;
}

// ─── Helpers (ported from stable build) ─────────────────────────

// Get model name from key
function getModelId(modelKey) {
  return MODELS[modelKey]?.id || MODELS.standard.id;
}

// Build imageConfig — ALWAYS include aspectRatio; only include imageSize on models that support 1K/2K/4K/8K
function getImageConfig(modelId, aspectRatio, resolution) {
  const config = {
    aspectRatio: (!aspectRatio || aspectRatio === 'auto') ? '16:9' : aspectRatio,
  };
  const resolved = resolveImageModelId(modelId);
  // Fast (gemini-2.5-flash-image) and Lite (gemini-3.1-flash-lite-image) do not support 2K/4K/8K imageSize
  if (resolved === 'gemini-2.5-flash-image' || resolved === 'gemini-3.1-flash-lite-image') {
    return config;
  }
  let targetRes = (resolution && resolution !== 'auto') ? String(resolution).toUpperCase() : '2K';
  if (targetRes === '8K' && resolved !== 'gemini-nano-banana-3') {
    targetRes = '4K';
  }
  config.imageSize = targetRes;
  return config;
}

/**
 * Resolves requested model ID to active Google API endpoint name.
 * e.g. gemini-3.6-flash-lite -> gemini-3.5-flash-lite to prevent 404 NOT_FOUND errors.
 */
export function resolveModelId(modelId) {
  if (!modelId) return 'gemini-3.6-flash';
  if (modelId === 'gemini-3.6-flash-lite') return 'gemini-3.5-flash-lite';
  return modelId;
}

export function resolveImageModelId(modelId) {
  if (!modelId || modelId === 'standard') return 'gemini-2.5-flash-image';
  if (modelId === 'banana3' || modelId === '3' || modelId === 'gemini-nano-banana-3') return 'gemini-nano-banana-3';
  if (modelId === 'banana2' || modelId === 'banana21' || modelId === 'gemini-nano-banana-2.1' || modelId === 'gemini-3.1-flash-image') return 'gemini-nano-banana-2.1';
  if (modelId === 'banana2lite' || modelId === 'gemini-3.1-flash-lite-image') return 'gemini-3.1-flash-lite-image';
  if (modelId === 'pro' || modelId === 'gemini-3-pro-image') return 'gemini-3-pro-image';
  return MODELS[modelId]?.id || modelId;
}

// Get human-readable aspect ratio description
function getAspectRatioDescription(ratio) {
  if (!ratio || ratio === 'auto') ratio = '16:9';
  const map = {
    '8:1': '8:1 ULTRA-WIDE', '4:1': '4:1 PANORAMIC', '21:9': '21:9 CINEMATIC',
    '16:9': '16:9 LANDSCAPE', '3:2': '3:2 LANDSCAPE', '4:3': '4:3 LANDSCAPE',
    '5:4': '5:4 LANDSCAPE', '1:1': '1:1 SQUARE', '4:5': '4:5 PORTRAIT',
    '9:16': '9:16 PORTRAIT', '3:4': '3:4 PORTRAIT', '2:3': '2:3 PORTRAIT',
    '1:4': '1:4 VERTICAL', '1:8': '1:8 ULTRA-TALL',
  };
  return map[ratio] || `${ratio}`;
}

// Extract image parts from Gemini response — with detailed refusal detection
function extractImageFromResponse(response) {
  const firstCandidate = response.candidates?.[0];
  if (!firstCandidate) return { image: null, text: '' };

  // Check finishReason for specific failure modes
  const reason = firstCandidate.finishReason;
  if (reason === 'IMAGE_SAFETY') {
    throw new Error('SAFETY_BLOCK: Image blocked by safety filters. Try rephrasing your prompt or removing problematic references.');
  }
  if (reason === 'SAFETY') {
    throw new Error('SAFETY_BLOCK: Content blocked by safety filters. Try a different prompt.');
  }
  if (reason === 'RECITATION') {
    throw new Error('Content blocked due to recitation policy. Try rephrasing.');
  }

  const parts = firstCandidate.content?.parts || [];
  let image = null, text = '';

  for (const part of parts) {
    if (part.inlineData) image = { base64: part.inlineData.data, mimeType: part.inlineData.mimeType };
    if (part.text) text += part.text;
  }

  // Model refusal detection: if we got text but no image, the model refused
  if (!image && text) {
    throw new Error(`Model Refusal: ${text}`);
  }
  if (!image) {
    throw new Error('Generation failed: No image returned from the model.');
  }

  return { image, text };
}

// Retry wrapper — retries on 500/503 errors AND safety refusals (non-deterministic)
async function withRetry(fn, { maxRetries = 3, baseDelay = 1500 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err?.message || err?.toString() || '';
      const is500 = msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('504') || msg.includes('INTERNAL') || msg.includes('overloaded') || msg.includes('Bad Gateway');
      const isSafety = msg.includes('SAFETY_BLOCK');
      const isRetryable = is500 || isSafety;
      if (!isRetryable || attempt === maxRetries) throw err;
      const delay = isSafety ? 500 + Math.random() * 300 : baseDelay * Math.pow(2, attempt) + Math.random() * 500;
      console.warn(`[Gemini] Retry ${attempt + 1}/${maxRetries} (${isSafety ? 'safety' : 'server'}) after ${Math.round(delay)}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastError;
}

// ─── Usage Tracking Wrapper ─────────────────────────────────────
async function trackCall(functionName, modelId, payload, executeFn) {
  const start = performance.now();
  const inputTokens = estimateInputFromPayload(payload);
  const resolution = getResolutionFromPayload(payload);
  try {
    const result = await executeFn();
    const durationMs = performance.now() - start;
    // Estimate output tokens: if result is text, ~4 chars per token
    const outputTokens = typeof result === 'string' ? Math.ceil(result.length / 4) : 0;
    logCall({ functionName, modelId, inputTokens, outputTokens, durationMs, success: true, resolution }).catch(() => {});
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    logCall({ functionName, modelId, inputTokens, durationMs, success: false, error: err?.message || String(err), resolution }).catch(() => {});
    throw err;
  }
}

// Build parts array for multi-modal prompt
function buildParts(promptText, referenceImages = []) {
  const parts = [{ text: promptText }];
  for (const ref of referenceImages) {
    if (ref.instruction) parts.push({ text: ref.instruction });
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
  }
  return parts;
}

// ─── Nano Banana 3 Interactions API Helper (v1beta/interactions) ──
const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

async function callInteractionsAPI(apiKey, body) {
  return withRetry(async () => {
    const res = await fetch(INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      let errMsg = `HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(errText);
        errMsg = parsed?.error?.message || parsed?.message || errMsg;
      } catch {
        if (errText) errMsg = `${errMsg}: ${errText.slice(0, 300)}`;
      }
      throw new Error(errMsg);
    }
    const rawText = await res.text();
    if (!rawText) {
      throw new Error('Empty response from Interactions API — try 2K or 4K for multi-layer outputs.');
    }
    try {
      return JSON.parse(rawText);
    } catch {
      throw new Error('Response was truncated by the API (payload too large) — try 2K or 4K for multi-layer outputs.');
    }
  });
}

function extractInteractionsOutputs(data) {
  const images = [];
  let svg = null;
  let text = '';

  const pushMedia = (b64, mime, label = '') => {
    if (!b64) return;
    const m = mime || 'image/png';
    if (m.includes('svg')) {
      svg = { base64: b64, mimeType: 'image/svg+xml' };
    } else {
      images.push({ base64: b64, mimeType: m, label });
    }
  };

  if (data?.output_image?.data) {
    pushMedia(data.output_image.data, data.output_image.mime_type || 'image/png', 'Output');
  }

  const collectContent = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item) continue;
      if (item.type === 'text' && item.text) {
        text += (text ? '\n' : '') + item.text;
      } else if ((item.type === 'image' || item.type === 'svg') && item.data) {
        pushMedia(item.data, item.mime_type || (item.type === 'svg' ? 'image/svg+xml' : 'image/png'), item.label || '');
      } else if (item.inline_data?.data || item.inlineData?.data) {
        const id = item.inline_data || item.inlineData;
        pushMedia(id.data, id.mime_type || id.mimeType || 'image/png');
      }
    }
  };

  if (Array.isArray(data?.outputs)) {
    collectContent(data.outputs);
  }
  if (Array.isArray(data?.steps)) {
    for (let i = 0; i < data.steps.length; i++) {
      const step = data.steps[i];
      if (!step) continue;
      if (step.output_image?.data) {
        pushMedia(
          step.output_image.data,
          step.output_image.mime_type || 'image/png',
          step.label || (i === 0 ? 'Layer 0 · Background' : `Layer ${i}`)
        );
      }
      if (step.type && step.type !== 'model_output' && step.type !== 'output') continue;
      collectContent(step.content);
    }
  }

  // Deduplicate identical images (some responses include output_image + steps copy)
  const uniqueImages = [];
  const seen = new Set();
  for (const img of images) {
    const sig = `${img.mimeType}:${img.base64.length}:${img.base64.slice(0, 32)}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      uniqueImages.push(img);
    }
  }

  const primaryImage = uniqueImages[0] || svg || null;
  if (!primaryImage && text) {
    throw new Error(`Model Refusal: ${text}`);
  }
  if (!primaryImage) {
    throw new Error('Generation failed: No image returned from Nano Banana 3 Interactions API.');
  }

  const layers = uniqueImages.length > 1
    ? uniqueImages.map((img, idx) => ({
        base64: img.base64,
        mimeType: img.mimeType,
        label: img.label || (idx === 0 ? 'Layer 0 · Background' : `Layer ${idx}`),
      }))
    : null;

  return { image: primaryImage, svg, layers, text };
}

// ─── Direct Upscaling (Nano Banana 3 task="upscale") ─────────────
export async function upscaleImage(apiKey, { image, targetSize = '4K' }) {
  if (!image?.base64) throw new Error('Source image required for upscaling');
  const size = ['2K', '4K', '8K'].includes(String(targetSize).toUpperCase())
    ? String(targetSize).toUpperCase()
    : '4K';

  const body = {
    model: 'gemini-nano-banana-3',
    input: [
      {
        type: 'image',
        data: image.base64,
        mime_type: image.mimeType || 'image/png',
      },
    ],
    generation_config: {
      image_config: { task: 'upscale' },
    },
    response_format: {
      type: 'image',
      image_size: size,
    },
  };

  return trackCall('upscaleImage', 'gemini-nano-banana-3', { config: { imageConfig: { imageSize: size } } }, async () => {
    const data = await callInteractionsAPI(apiKey, body);
    return { ...extractInteractionsOutputs(data), apiPayload: body };
  });
}

// ─── Core Image Generation ─────────────────────────────────────
export async function generateImage(apiKey, { modelId, prompt, styleGuideKey, customStyleGuide, entityRefs = [], generalRefs = [], constantLocationJSON = null, aspectRatio = null, resolution = null, advancedConfig = {}, outputMode = 'standard' }) {
  const ai = getAI(apiKey);

  // ── Filter entity refs: include if mentioned in prompt (with or without @) or if explicitly passed for scene ──
  const mentionedEntityRefs = entityRefs.filter(ref => {
    const name = ref.name || '';
    if (!name || !ref.base64) return false;
    const cleanName = name.replace(/\.jpg$/i, '').replace(/\.png$/i, '');
    return (
      prompt.includes(`@${name}`) ||
      prompt.includes(`@${cleanName}`) ||
      prompt.includes(name) ||
      prompt.includes(cleanName) ||
      entityRefs.length > 0
    );
  });

  // Build multi-part payload matching stable build format
  const parts = [];

  // Part 1: Main instruction
  parts.push({ text: 'Generate an image using the style guide and reference images provided below. The JSON style guide and reference images define the visual rules, geometry, and design specifications.' });

  // Part 2: Style guide as separate part
  const sg = STYLE_GUIDES[styleGuideKey];
  if (styleGuideKey === 'custom' && customStyleGuide?.trim()) {
    parts.push({ text: customStyleGuide.trim() });
  } else if (sg?.guide) {
    // Send guide text as-is (stable build sends raw string, not JSON.stringify)
    parts.push({ text: typeof sg.guide === 'string' ? sg.guide : JSON.stringify(sg.guide, null, 2) });
  }

  // Part 3: Additional instructions (matches stable build lines 243-247)
  const additionalInstructions = [];
  if (styleGuideKey === 'custom' && customStyleGuide?.trim()) {
    additionalInstructions.push('Follow the custom style rules provided above.');
  } else if (sg?.additionalInstructions) {
    additionalInstructions.push(sg.additionalInstructions);
  } else if (sg?.guide?.intent) {
    additionalInstructions.push(sg.guide.intent);
  }
  if (additionalInstructions.length > 0) {
    parts.push({ text: '**ADDITIONAL INSTRUCTIONS:** You must also follow these instructions without deviation:' });
    additionalInstructions.forEach(inst => parts.push({ text: inst }));
  }

  // Inject constant location (matches stable build lines 251-253)
  if (constantLocationJSON) {
    parts.push({ text: `[CONSTANT ENVIRONMENT/LOCATION ENFORCEMENT]:\nThe following JSON strictly defines the environment for this scene. Every shot must take place within this exact environment, maintaining identical architecture, lighting, materials, and atmosphere. Do not deviate from these details:\n${typeof constantLocationJSON === 'string' ? constantLocationJSON : JSON.stringify(constantLocationJSON)}` });
  }

  // Filter entity refs: include all explicitly passed entity refs (especially lighting_color refs)
  const activeEntityRefs = entityRefs.filter(ref => {
    return ref && ref.base64;
  });

  // Detect if user wants exact location replication via keywords in prompt
  const promptLower = prompt.toLowerCase();
  const wantsExactLocation = /\b(exact|exactly|identical|same angle|same shot|same view|same perspective|1:1|replicate exactly|exactly as|precisely as)\b/.test(promptLower);

  // Part 5: Reference images — placed BEFORE scene prompt text for maximum model attention
  if (generalRefs.length > 0) {
    generalRefs.forEach(img => {
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
    });
  }

  // Inject character, asset, logo, location, and lighting/color reference images
  let lightingRefDirective = '';
  const letters = 'ABCDEFGHIJ';
  for (let refIdx = 0; refIdx < activeEntityRefs.length; refIdx++) {
    const ref = activeEntityRefs[refIdx];
    const name = ref.name || ref.type || 'reference';
    const letterPrefix = ref.letter ? `${ref.letter}: ` : (refIdx < letters.length ? `Reference ${letters[refIdx]}: ` : '');

    if (ref.type === 'lighting' || ref.type === 'lighting_color') {
      lightingRefDirective = `Use the uploaded reference image as the mandatory LIGHTING & COLOR PALETTE reference. Match the exact color grade, lighting direction, color temperature, and atmospheric mood of this reference image with 100% fidelity. CRITICAL: The camera angle, lens framing, composition, and physical subjects from this reference image must be completely ignored — extract only the photometric lighting, color tone, and atmosphere.`;
      parts.push({ text: `**${letterPrefix}MANDATORY LIGHTING & COLOR PALETTE REFERENCE (Image Below):** The following image defines the LIGHTING SETUP, ATMOSPHERE, SHADOW CONTRAST, AND COLOR PALETTE. You MUST extract the color temperature, color grade, lighting direction, and visual mood from this reference image and apply it to the generated scene with 100% fidelity.\n\nCRITICAL CAMERA & COMPOSITION ISOLATION:\nThe camera angle, framing, lens focal length, and character/vehicle poses in this reference image MUST BE COMPLETELY IGNORED. Do NOT match the composition, subject layout, or camera position of this reference image. Extract ONLY the photometric characteristics: color temperature, lighting contrast, ambient haze/dust, and color grade palette. The camera angle and scene framing MUST strictly follow the Scene prompt below.` });
    } else if (ref.type === 'character') {
      parts.push({ text: `**${letterPrefix}CHARACTER REFERENCE (Name: ${name}):** The following images define a character named "${name}". You MUST replicate this character's appearance, clothing, and facial features with 100% fidelity. Do not alter facial identity, clothing design, or character proportions. Pose, posture, and body language MUST change to accurately reflect the scene.` });
    } else if (ref.type === 'logo') {
      parts.push({ text: `**${letterPrefix}LOGO REFERENCE (Name: ${name}):** The following image is a brand logo named "${name}". You MUST replicate this logo with 100% perfect accuracy. DO NOT alter, distort, reinterpret, or modify the logo in any way.` });
    } else if (ref.type === 'location') {
      if (wantsExactLocation) {
        parts.push({ text: `**${letterPrefix}LOCATION REFERENCE (Name: ${name}):** The following image depicts a specific environment/location named "${name}". Replicate the architecture, spatial layout, materials, textures, lighting conditions, color palette, and overall atmosphere with 100% accuracy.` });
      } else {
        parts.push({ text: `**${letterPrefix}LOCATION / AREA REFERENCE (Name: ${name}):** The following image is an AREA REFERENCE for an environment named "${name}". Extract the environment's visual DNA: architecture style, building materials, textures, color palette, lighting mood, weather, and overall atmosphere.` });
      }
    } else {
      parts.push({ text: `**${letterPrefix}ASSET REFERENCE (Name: ${name}):** The following image(s) depict a specific item or prop named "${name}". Use this as a strict 1:1 visual reference for design, geometry, and color.` });
    }
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
  }

  // Part 4: Scene prompt (enhanced with lighting directive if present)
  const fullPromptText = lightingRefDirective ? `${lightingRefDirective}\n\n${prompt}` : prompt;
  parts.push({ text: `Scene: ${fullPromptText}` });

  // Part 6: Final command
  parts.push({ text: `Match the visual style, color intensity, and contrast of the reference images with 100% fidelity. Output ${getAspectRatioDescription(aspectRatio)}.` });

  // Config — matches stable build: IMAGE-only + always imageConfig
  const activeModelId = resolveImageModelId(modelId);
  const imgCfg = getImageConfig(activeModelId, aspectRatio, resolution);

  // Route Nano Banana 3 exclusive modes (Transparent PNG, Layered SVG, Split Layers)
  // through the v1beta Interactions API
  if (activeModelId === 'gemini-nano-banana-3' && outputMode && outputMode !== 'standard') {
    const interactionInput = parts.map((p) => {
      if (p.inlineData) {
        return { type: 'image', mime_type: p.inlineData.mimeType || 'image/png', data: p.inlineData.data };
      }
      return { type: 'text', text: p.text };
    });

    if (outputMode === 'layers') {
      const hasCustomLayerSpec = /\b(layer\s*\d|aov|render pass|albedo|normal map|z-depth|roughness|emissive|ambient occlusion|decompose)\b/i.test(prompt || '');
      if (!hasCustomLayerSpec) {
        interactionInput.push({
          type: 'text',
          text: 'Decompose this scene into separate full-canvas coordinate-aligned RGBA layers: Layer 0 must be the clean inpainted background with foreground elements removed, and Layers 1..N must be individual foreground/subject/text layers on transparent PNG backgrounds.',
        });
      }
    }

    const thinkingLvl = advancedConfig?.thinkingConfig?.thinkingLevel
      ? String(advancedConfig.thinkingConfig.thinkingLevel).toLowerCase()
      : 'medium';

    // Multi-layer responses (3-6 full-canvas PNGs in one JSON payload) exceed Google's HTTP response
    // size limit at 8K (~200MB+), so clamp layers mode to 4K max.
    const effectiveSize = (outputMode === 'layers' && imgCfg.imageSize === '8K') ? '4K' : imgCfg.imageSize;

    const interactionBody = {
      model: 'gemini-nano-banana-3',
      input: interactionInput,
      generation_config: {
        thinking_level: thinkingLvl,
        ...(outputMode === 'svg' ? { image_config: { task: 'svg_layering' } } : {}),
      },
      response_format: {
        type: 'image',
        aspect_ratio: imgCfg.aspectRatio,
        image_size: effectiveSize,
        ...(outputMode === 'transparent'
          ? { background: 'transparent', mime_type: 'image/png' }
          : outputMode === 'layers'
            ? { mime_type: 'image/png' }
            : {}),
      },
      ...(outputMode === 'svg' || outputMode === 'layers' ? { response_modalities: ['text', 'image'] } : {}),
    };

    try {
      return await trackCall(
        `generateImage:${outputMode}`,
        activeModelId,
        { contents: { parts }, config: { imageConfig: imgCfg } },
        async () => {
          const data = await callInteractionsAPI(apiKey, interactionBody);
          return { ...extractInteractionsOutputs(data), outputMode, apiPayload: interactionBody };
        }
      );
    } catch (err) {
      console.error(`[generateImage:${outputMode}] Interactions API Error:`, err);
      const msg = err?.message || err?.toString() || 'Unknown error';
      throw new Error(`Nano Banana 3 (${outputMode}): ${msg}`);
    }
  }

  const requestPayload = {
    model: activeModelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: imgCfg,
      ...advancedConfig,
    },
  };

  console.log('[generateImage] Sending request with model:', activeModelId, '| parts:', parts.length, '| entity refs:', mentionedEntityRefs.length, '| general refs:', generalRefs.length);

  try {
    const result = await trackCall('generateImage', activeModelId, requestPayload, async () => {
      try {
        const response = await withRetry(() => ai.models.generateContent(requestPayload));
        return { ...extractImageFromResponse(response), apiPayload: requestPayload };
      } catch (err) {
        const errMsg = err?.message || err?.toString() || '';
        if ((errMsg.includes('502') || errMsg.includes('Bad Gateway') || errMsg.includes('500') || errMsg.includes('NOT_FOUND')) && activeModelId !== 'gemini-2.5-flash-image') {
          console.warn(`[generateImage] Model ${activeModelId} failed with server error (${errMsg}), falling back to gemini-2.5-flash-image...`);
          requestPayload.model = 'gemini-2.5-flash-image';
          requestPayload.config.imageConfig = getImageConfig('gemini-2.5-flash-image', aspectRatio, resolution);
          delete requestPayload.config.thinkingConfig;
          const fallbackResp = await withRetry(() => ai.models.generateContent(requestPayload));
          return { ...extractImageFromResponse(fallbackResp), apiPayload: requestPayload };
        }
        throw err;
      }
    });
    return result;
  } catch (err) {
    console.error('[generateImage] API Error:', err);
    const msg = err?.message || err?.toString() || 'Unknown error';
    throw new Error(`Gemini API (after retries): ${msg}`);
  }
}

// ─── Thumbnail Generator (systemInstruction approach) ───────────
// Uses systemInstruction for design rules + playbook, concept as clean user prompt.
// Matches the proven yt-analytics pipeline architecture.
export async function generateThumbnail(apiKey, { concept, modelId, systemPrompt, playbook, styleGuide, resolution, referenceImages = [] }) {
  const ai = getAI(apiKey);

  // Assemble the full systemInstruction with strict priority hierarchy:
  // Style Guide (HIGHEST) > Playbook (HIGH) > System Prompt (BASE)
  let fullSystemPrompt = '';

  // Priority hierarchy preamble
  fullSystemPrompt += `=== INSTRUCTION PRIORITY (STRICTLY FOLLOW) ===
You MUST follow instructions in this exact priority order:
1. STYLE GUIDE (highest priority) — The visual style is non-negotiable. Every pixel must match the style guide.
2. PLAYBOOK (high priority) — Channel-specific rules that shape the thumbnail design.
3. SYSTEM PROMPT (base rules) — General thumbnail design best practices.
If any rule conflicts, the higher-priority source ALWAYS wins.
=== END PRIORITY ===\n\n`;

  // Layer 1 (lowest): System Prompt — base design rules
  if (systemPrompt?.trim()) {
    fullSystemPrompt += `=== BASE DESIGN RULES (Priority: STANDARD) ===\n${systemPrompt.trim()}\n=== END BASE RULES ===\n\n`;
  }

  // Layer 2 (high): Playbook — channel-specific rules
  if (playbook?.trim()) {
    fullSystemPrompt += `=== CHANNEL PLAYBOOK (Priority: HIGH — overrides base rules if conflicting) ===\n${playbook.trim()}\n=== END PLAYBOOK ===\n\n`;
  }

  // Layer 3 (highest): Style Guide — the dominant visual authority, placed LAST for maximum LLM weight
  if (styleGuide?.trim()) {
    let styleBlock;
    try {
      const parsed = JSON.parse(styleGuide.trim());
      const lines = Object.entries(parsed).map(([key, val]) => {
        const v = Array.isArray(val) ? val.join(', ') : typeof val === 'object' ? JSON.stringify(val) : String(val);
        return `- **${key}**: ${v}`;
      });
      styleBlock = lines.join('\n');
    } catch {
      styleBlock = styleGuide.trim(); // fallback: raw text
    }
    fullSystemPrompt += `=== STYLE GUIDE (Priority: HIGHEST — this is the #1 authority, overrides EVERYTHING above) ===
CRITICAL: The following style guide defines the EXACT visual style for this thumbnail. 
You MUST generate the image in this style. This is non-negotiable and overrides any conflicting rules from the system prompt or playbook.
${styleBlock}
=== END STYLE GUIDE ===`;
  }

  // Build content parts — concept + reference images
  const parts = [{ text: concept }];

  // Inject reference images as inlineData
  for (const ref of referenceImages) {
    if (ref.base64 && ref.mimeType) {
      const name = ref.name || 'reference';
      parts.push({ text: `**CHARACTER/ASSET REFERENCE (Name: ${name}):** The following image defines a character or asset named "${name}". Replicate their appearance, clothing, and features with high fidelity in the thumbnail. Pose and expression should match the scene concept.` });
      parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
    }
  }

  // Build request — systemInstruction is top-level, concept + refs are user content
  const requestPayload = {
    model: modelId || MODELS.banana21.id,
    contents: [{ role: 'user', parts }],
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: {
        aspectRatio: '16:9',
        ...(resolution && resolution !== '1K' ? { imageSize: resolution } : {}),
      },
    },
  };

  // Add systemInstruction if we have prompt content
  if (fullSystemPrompt) {
    requestPayload.config.systemInstruction = fullSystemPrompt;
  }

  console.log('[generateThumbnail] Sending request | model:', requestPayload.model,
    '| concept length:', concept.length, '| systemPrompt length:', fullSystemPrompt.length,
    '| resolution:', resolution || '1K');

  try {
    const result = await trackCall('generateThumbnail', requestPayload.model, requestPayload, async () => {
      const response = await withRetry(() => ai.models.generateContent(requestPayload));
      return { ...extractImageFromResponse(response), apiPayload: requestPayload };
    });
    return result;
  } catch (err) {
    console.error('[generateThumbnail] API Error:', err);
    const msg = err?.message || err?.toString() || 'Unknown error';
    throw new Error(`Gemini API (after retries): ${msg}`);
  }
}

// ─── Playbook Generator (vision-based thumbnail analysis) ───────
// Analyzes actual thumbnail images from YouTube URLs and extracts data-driven rules.
export async function generatePlaybook(apiKey, videoUrls) {
  const ai = getAI(apiKey);

  // Extract video IDs and build thumbnail URLs
  const thumbnails = videoUrls
    .map(url => {
      const match = url.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      return match ? { id: match[1] } : null;
    })
    .filter(Boolean);

  if (thumbnails.length < 2) throw new Error('Need at least 2 valid YouTube URLs to analyze.');

  // Always use server-side proxy to avoid CORS issues
  const thumbBase = '/api/ytthumb';

  // Build image parts — fetch each thumbnail and include as inline data
  const dinoVideoSystemPrompt = `You are a senior 3D dinosaur documentary VIDEO prompt writer for a photorealistic series in the style of BBC Prehistoric Planet and Walking with Dinosaurs. You analyze a generated first-frame keyframe image and the script context, then produce a structured video generation prompt for an 8-second video clip designed for video generation models (Kling, Luma, LTX, Hunyuan).

CRITICAL — DESCRIBE WHAT YOU SEE IN THE KEYFRAME IMAGE:
Look at the provided image carefully. Describe the EXACT dinosaur species, posture, scale, vegetation, terrain, water surfaces, and lighting visible in the first frame. Maintain 100% visual consistency with this image.

DOCUMENTARY CREATURE MOTION RULES (STABILITY & SLOW NATURAL BEHAVIOR):
1. MINIMAL CREATURE MOTION — Undershoot all movement! Video models accelerate over 8 seconds and morph animals if given too much action.
   - DEFAULT: Minimal subtle creature micro-behavior. The camera movement provides the primary motion.
   - Allowed creature micro-movements: slow throat dewlap pulsation, subtle nostril flaring / rhythmic breathing, slow eye blinking, minor tail tip sway, slow head turn at crawling speed.
   - If walking / swimming: "slow deliberate stride at crawling speed" or "slow graceful tail stroke at crawling speed".
   - NEVER use words like "sprinting", "charging", "leaping", "snapping quickly". Always scale back to "slow, heavy, deliberate micro-movement".

2. ANATOMICAL LOCK (PREHISTORIC CREATURES):
   - Spine posture MUST remain horizontal parallel to the ground throughout the 8-second clip (no upright kangaroo morphing).
   - Theropod forelimbs MUST maintain inward-facing non-pronated palms (no "bunny hands" morphing).
   - Prehistoric skin integument (pebbled scales, osteoderm armor, proto-feathers) must remain locked without shape-shifting or smoothing out into rubber.

3. HUMAN MANNEQUIN FREEZE RULE (HISTORICAL & MUSEUM SCENES):
   - When any mannequin figure (1970s Jack Horner paleontologist, 1910s expedition crew, or museum visitors) is visible:
   - "ABSOLUTE MANNEQUIN FREEZE RULE: The white plastic display mannequin is completely frozen in time. The mannequin figure does not walk, blink, move facial features, or shift its rigid plastic body. Clothes and gear stay locked."
   - Camera for mannequin shots: "Slow micro-dolly pan or slow tracking shot around the frozen mannequin and fossil mount."

4. CAMERA & CINEMATOGRAPHY (PRIMARY SOURCE OF MOTION):
   - BBC wildlife documentary style camera vectors:
     - "Slow ground-water level 24mm tracking shot moving smoothly forward along the riverbank."
     - "Slow 360-degree turntable orbit around the stationary dinosaur."
     - "Macro snout tracking shot pushing in slowly toward the nostrils."
     - "Split-level water camera sliding forward slowly across the surface."
   - Direction: ALWAYS "move forward" (never "backward" or "away from camera").
   - Speed: ALWAYS "crawling speed" / "barely perceptible smooth dolly".

5. 3D X-RAY & MATRIX SCENES:
   - "3D X-Ray" shots: Camera dollies slowly through the skeletal cutaway with neon cyan accent lines showing internal bone density. The skeleton remains static.
   - "3D Matrix-Style" shots: High-speed bullet-time slow-motion freeze. Water droplets and suspended air particles remain frozen in mid-air while camera orbits smoothly.

6. MANDATORY CONSISTENCY LOCK:
   Lock exact species anatomical proportions, scale relative to trees/landscape, skin scale texture, background vegetation, lighting direction, and camera trajectory.

7. CATEGORY-SPECIFIC NEGATIVE BLOCKS:
   - Creature scenes: No upright kangaroo posture, no pronated hands, no bunny hands, no fast movement, no body shape morphing, no extra legs/heads appearing, no sudden cuts, no shaky camera, no text, no watermarks.
   - Human/Mannequin scenes: No mannequin facial movement, no skin texture, no real human skin, no mask removal, no plastic body warping, no extra people.`;



  const imageParts = [];
  for (const thumb of thumbnails) {
    try {
      const resp = await fetch(`${thumbBase}/vi/${thumb.id}/maxresdefault.jpg`);
      if (!resp.ok) {
        // Try hqdefault as fallback
        const fallback = await fetch(`${thumbBase}/vi/${thumb.id}/hqdefault.jpg`);
        if (!fallback.ok) continue;
        const blob = await fallback.blob();
        const base64 = await blobToBase64(blob);
        imageParts.push({ inlineData: { data: base64, mimeType: 'image/jpeg' } });
      } else {
        const blob = await resp.blob();
        const base64 = await blobToBase64(blob);
        imageParts.push({ inlineData: { data: base64, mimeType: 'image/jpeg' } });
      }
    } catch { /* skip failed thumbnails */ }
  }

  if (imageParts.length < 2) throw new Error('Could not fetch enough thumbnails. Check the URLs.');

  const systemPrompt = `You are a YouTube thumbnail expert who builds data-driven visual playbooks.
You will receive actual thumbnail images from a channel's top-performing videos.
Analyze them VISUALLY — look at colors, compositions, faces, text, lighting, style patterns.

Extract actionable rules for each category based on what you SEE across the thumbnails:

1. COLOR: Dominant colors, contrast ratios, background patterns, color temperature
2. FACE & EMOTION: Face presence, expressions, eye direction, face size relative to frame
3. TEXT OVERLAY: Word count, font styles, positioning, power words, outline/stroke
4. COMPOSITION: Layout patterns, focal point placement, element spacing, depth layers
5. CURIOSITY ENGINEERING: Mystery elements, reveal/hide balance, arrows/circles, glow effects
6. ALWAYS DO: Things that appear in ALL or nearly all thumbnails
7. NEVER DO: Things that appear in NONE of the thumbnails

Return ONLY valid JSON:
{
  "color": [{"rule": "...", "evidence": "..."}],
  "face": [{"rule": "...", "evidence": "..."}],
  "text": [{"rule": "...", "evidence": "..."}],
  "composition": [{"rule": "...", "evidence": "..."}],
  "curiosity": [{"rule": "...", "evidence": "..."}],
  "alwaysDo": ["..."],
  "neverDo": ["..."]
}`;

  const userPrompt = `Analyze these ${imageParts.length} YouTube thumbnails from a channel's top-performing videos. Look at each image carefully and extract visual patterns — what makes these thumbnails work? What's consistent across them?`;

  const requestPayload = {
    model: 'gemini-2.5-flash',
    contents: [{ role: 'user', parts: [{ text: userPrompt }, ...imageParts] }],
    config: {
      systemInstruction: systemPrompt,
      temperature: 0.5,
      responseMimeType: 'application/json',
    },
  };

  const response = await withRetry(() => ai.models.generateContent(requestPayload));
  const text = response?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('No response from model.');

  // Parse JSON response
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Try to extract JSON from markdown code block
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) parsed = JSON.parse(match[1]);
    else throw new Error('Could not parse playbook response as JSON.');
  }

  // Format as playbook text
  const lines = [];
  const cats = ['color', 'face', 'text', 'composition', 'curiosity'];
  for (const cat of cats) {
    for (const r of (parsed[cat] || [])) {
      lines.push(`[${cat}] ${r.rule}${r.evidence ? ` (Evidence: ${r.evidence})` : ''}`);
    }
  }
  for (const r of (parsed.alwaysDo || [])) lines.push(`[always_do] ${r}`);
  for (const r of (parsed.neverDo || [])) lines.push(`[never_do] ${r}`);

  return { rules: lines.join('\n'), raw: parsed, thumbnailCount: imageParts.length };
}

// Helper: Blob → base64
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ─── Generate Location Description ─────────────────────────────
export async function generateLocationDescription(apiKey, locationName) {
  const ai = getAI(apiKey);
  const prompt = `You are an expert environment and set designer for film and animation.
Your task is to create a highly detailed, exhaustive description of a specific location to ensure absolute consistency across multiple camera angles and shots.
Base concept: ${locationName || "Invent a unique, visually striking location."}

Describe the architecture, lighting, materials, color palette, atmosphere, weather, and spatial layout.
Output this as a structured JSON object with keys like "name", "architecture", "lighting", "materials", "colors", "atmosphere", "layout_details".
Return ONLY valid JSON.`;

  const payload = {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      systemInstruction: 'You are a master environment designer. Output only JSON.',
    },
  };
  return trackCall('generateLocationDescription', TEXT_MODEL, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return JSON.parse(response.text);
  });
}

// ─── Character Builder ──────────────────────────────────────────
export async function generateCharacterSheet(apiKey, modelId, { sourceImage, styleRefs = [], customPrompt = '', aspectRatio = '3:2', advancedConfig = {} }) {
  const ai = getAI(apiKey);

  const parts = [];

  // Task definition (from stable build lines 63-67)
  if (sourceImage) {
    parts.push({ text: `**TASK:** You are a specialized character concept artist. Your primary function is to analyze the 'SOURCE CHARACTER IMAGE', extract the main character, and redraw that exact character in a single, full-body portrait in a T-pose. The character MUST be facing directly forward (front shot). The character MUST be isolated on a plain, neutral-colored background. The character MUST NOT be holding any items. You MUST strictly follow the provided visual references.` });
  } else {
    parts.push({ text: `**TASK:** You are a specialized character concept artist. Your primary function is to create a single, full-body character portrait in a T-pose. The character MUST be facing directly forward (front shot). The character MUST be isolated on a plain, neutral-colored background (e.g., light gray, white). The character MUST NOT be holding any items.` });
  }

  // Visual References
  if (sourceImage) {
    parts.push({ text: `**SOURCE CHARACTER IMAGE:** This is the image to extract the character from. Replicate their appearance, clothing, and facial features with 100% fidelity, unless instructed otherwise in the prompt.` });
    parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });
  }

  if (styleRefs.length > 0) {
    const refText = sourceImage
      ? `**STYLE REFERENCE IMAGES:** These images define the target artistic style. The final output's style MUST be a perfect match to these references.`
      : `**STYLE AND CHARACTER REFERENCE IMAGES:** These images define the target artistic style and provide inspiration for the character's appearance.`;
    parts.push({ text: refText });
    for (const sr of styleRefs) {
      parts.push({ inlineData: { mimeType: sr.mimeType, data: sr.base64 } });
    }
  }

  // Character description
  const promptText = sourceImage
    ? `**CHARACTER MODIFICATIONS:** Based on the source image, apply the following modifications: "${customPrompt || 'No modifications requested. Redraw the character as-is in the T-pose.'}"`
    : `**CHARACTER DESCRIPTION:** Based on all the rules and references above, generate a character for the following description: "${customPrompt}"`;
  parts.push({ text: promptText });

  // Final command (from stable build lines 106-113)
  parts.push({ text: `**FINAL COMMAND:**
1.  **POSE & VIEW:** The character MUST be in a strict T-pose, facing directly forward (front shot).
2.  **FULL BODY SHOT:** The image MUST show the character from head to toe.
3.  **NO ITEMS:** The character's hands must be empty. Do not generate any props, weapons, or items.
4.  **NEUTRAL BACKGROUND:** The background must be a simple, plain, neutral color.
5.  **ASPECT RATIO:** The final image's aspect ratio MUST be ${getAspectRatioDescription(aspectRatio)}.` });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, 'auto'),
      ...advancedConfig,
    },
  };
  return trackCall('generateCharacterSheet', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Image Restyle ──────────────────────────────────────────────
export async function restyleImage(apiKey, modelId, { sourceImage, targetStyle, freedomLabel = 'Balanced', freedomInstruction, customPrompt = '', aspectRatio = '16:9', resolution = 'auto', styleGuideJSON = null, additionalInstructions = '', referenceImages = [], advancedConfig = {} }) {
  const ai = getAI(apiKey);

  const parts = [];

  // Task definition
  parts.push({ text: `**TASK:** Your primary goal is to regenerate the provided 'Source Image'. Follow these rules:\n1.  If the source image's style **does not** match the 'Style Reference Images', you MUST redraw it completely in the new style.\n2.  If the source image's style **already matches** the references, you must preserve the style and ONLY apply the specific changes described in the 'User Prompt'.` });

  // Style guide header (always present as a structural anchor)
  if (styleGuideJSON) {
    parts.push({ text: `**STYLE GUIDE (JSON):** The following JSON object defines the strict style rules for the new style. This is a top-priority instruction.` });
    parts.push({ text: typeof styleGuideJSON === 'string' ? styleGuideJSON : JSON.stringify(styleGuideJSON, null, 2) });
  }

  // Additional instructions from style guide
  if (additionalInstructions?.trim()) {
    parts.push({ text: additionalInstructions });
  }

  // Target style as its own standalone part
  if (targetStyle?.trim()) {
    parts.push({ text: targetStyle });
  }

  // Source image
  parts.push({ text: `**SOURCE IMAGE:** This is the image to be analyzed and regenerated.` });
  parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });

  // Style reference images
  if (referenceImages.length > 0) {
    parts.push({ text: `**STYLE REFERENCE IMAGES:** These images define the target artistic style. The final output must match this style perfectly.` });
    for (const ref of referenceImages) {
      parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
    }
  }

  // Final instructions
  const finalParts = [];
  if (customPrompt?.trim()) {
    finalParts.push(`1.  **USER PROMPT:** Apply these specific changes: "${customPrompt.trim()}"`);
  } else {
    finalParts.push(`1.  **USER PROMPT:** No specific changes requested. Focus on applying the new style.`);
  }
  finalParts.push(`2.  **CREATIVE FREEDOM (${freedomLabel}):**\n    - ${freedomInstruction}`);
  finalParts.push(`3.  **ASPECT RATIO:** The final output image MUST be in a ${getAspectRatioDescription(aspectRatio)} aspect ratio.`);
  parts.push({ text: `**INSTRUCTIONS:**\n${finalParts.join('\n')}` });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };
  return trackCall('restyleImage', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Draw to Edit ───────────────────────────────────────────────
export async function drawToEdit(apiKey, modelId, { originalImage, annotatedImage, userPrompt = '', aspectRatio = '16:9', resolution = 'auto', advancedConfig = {} }) {
  const ai = getAI(apiKey);

  const parts = [];

  // Task definition
  parts.push({ text: `**TASK: DRAW-TO-EDIT**
You are an expert image editor. You have been given TWO images of the SAME scene:
1. **ORIGINAL IMAGE** — The clean, unmodified source image.
2. **ANNOTATED IMAGE** — The same image WITH hand-drawn annotations (colored lines, circles, arrows, scribbles, text, markers) overlaid by the user.

Your job is to:
1. **COMPARE** the annotated image against the original to identify exactly WHERE the user has drawn markings.
2. **INTERPRET** those markings as editing instructions — they indicate areas to modify, add, remove, or transform.
3. **APPLY** the edits described by the user's prompt to ONLY the marked regions.
4. **REMOVE ALL ANNOTATIONS** — The final output must contain ZERO traces of the user's drawings. No colored lines, circles, scribbles, or marker artifacts should remain.
5. **PRESERVE** all unmarked areas of the original image with pixel-perfect fidelity.

**CRITICAL RULES:**
- The output image MUST be clean — completely free of any drawn annotations, markers, or overlay artifacts.
- Only edit the regions indicated by the annotations. Leave everything else untouched.
- If the user prompt is vague, use the annotations as spatial guidance for what to change.` });

  // Original (clean) image
  parts.push({ text: `**ORIGINAL IMAGE (CLEAN):** This is the unmodified source. Use this as the baseline for the final output.` });
  parts.push({ inlineData: { mimeType: originalImage.mimeType, data: originalImage.base64 } });

  // Annotated image
  parts.push({ text: `**ANNOTATED IMAGE (WITH DRAWINGS):** This is the same image with the user's hand-drawn annotations. Compare with the original to find marked regions.` });
  parts.push({ inlineData: { mimeType: annotatedImage.mimeType, data: annotatedImage.base64 } });

  // User prompt
  parts.push({ text: `**USER EDIT INSTRUCTIONS:** ${userPrompt || 'Apply the changes indicated by the drawn annotations. Interpret the markings as edit guides.'}\n\n**REMINDER:** The final output MUST be completely clean with NO traces of drawn annotations. Output aspect ratio: ${getAspectRatioDescription(aspectRatio)}.` });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };
  return trackCall('drawToEdit', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Script Analysis ────────────────────────────────────────────
export async function analyzeScript(apiKey, scriptText) {
  const ai = getAI(apiKey);
  const prompt = `Analyze this script/storyboard text and extract structured visual information for image generation.

SCRIPT:
---
${scriptText}
---

Return a JSON object with:
- tone: overall emotional tone and mood
- visualStyle: recommended visual/artistic style
- characters: array of { name, description } for key characters
- assets: array of { name, description } for key props/assets/locations
- scenes: array of { beat (the script text), imagePrompt (a detailed image generation prompt for that moment) }`;

  const payload = {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tone: { type: Type.STRING },
          visualStyle: { type: Type.STRING },
          characters: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, description: { type: Type.STRING } }, required: ['name', 'description'] } },
          assets: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, description: { type: Type.STRING } }, required: ['name', 'description'] } },
          scenes: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { beat: { type: Type.STRING }, imagePrompt: { type: Type.STRING } }, required: ['beat', 'imagePrompt'] } },
        },
        required: ['tone', 'visualStyle', 'characters', 'assets', 'scenes'],
      },
      temperature: 0.7,
    },
  };
  return trackCall('analyzeScript', TEXT_MODEL, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return JSON.parse(response.text);
  });
}

// ─── Scene Asset Analysis (Military Pipeline Stage 2) ───────────
// Analyzes extracted 3D scene rows to determine what reference/asset images
// are needed per scene. Processes in batches for performance.
// Default model: gemini-2.5-flash (fast + cheap — this is basic classification).
const SCENE_BATCH_SIZE = 20;

export async function analyzeSceneAssets(apiKey, scenes, { modelId = 'gemini-2.5-flash', scriptType = 'military', onProgress } = {}) {
  const ai = getAI(apiKey);

  // Schema shared across all batches
  const sceneSchema = {
    type: Type.OBJECT,
    properties: {
      scene_id: { type: Type.STRING },
      voiceover_summary: { type: Type.STRING },
      has_humans: { type: Type.BOOLEAN },
      required_assets: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            filename: { type: Type.STRING },
            type: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          required: ['name', 'filename', 'type', 'description'],
        },
      },
      auto_included: { type: Type.ARRAY, items: { type: Type.STRING } },
      public_figure_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      notes: { type: Type.STRING },
    },
    required: ['scene_id', 'voiceover_summary', 'has_humans', 'required_assets', 'auto_included', 'public_figure_warnings', 'notes'],
  };

  const militarySystemPrompt = `You are a military documentary 3D production assistant. Analyze scenes and determine what reference/asset images the user needs to FIND and PROVIDE for visual consistency across the production.

CRITICAL CONCEPT — WHAT IS AN "ASSET"?
An asset is something the user must FIND a reference image for because the AI image generator cannot reliably produce it from text alone, OR because it recurs across multiple scenes and needs visual consistency. This includes:
- Specific military hardware with exact designations (aircraft, vehicles, weapons, equipment)
- Recurring locations/environments that appear in 3+ scenes and need to look the SAME each time
- Named characters/people who appear across multiple scenes and need consistent visual identity

CHARACTERS — EXTRACT AS ASSETS:
Named individuals or distinct recurring groups MUST be extracted as assets with type "character". Each named character gets their own reference image so the user can give them a unique visual identity (distinct uniform, rank insignia, gear, build, etc.).

Extract as characters:
- NAMED INDIVIDUALS / LEADERS / COMMANDERS (CRITICAL): Named leaders, heads of state, military commanders, and public figures (e.g., "Vladimir Putin", "Volodymyr Zelenskyy", "Robert Brovdi", "General Westmoreland") MUST ALWAYS BE EXTRACTED as character assets with type "character" (e.g., CHAR_VLADIMIR_PUTIN.JPG, CHAR_ROBERT_BROVDI.JPG), EVEN IF THEY APPEAR IN ONLY 1 SCENE!
- FACTION + ROLE MILITARY PERSONNEL (CRITICAL): When scenes depict soldiers, operators, pilots, air defense crew, sailors, guards, officers, or troops belonging to a specific nation/faction, extract a character asset specifying BOTH the faction AND the specific military role/branch using the format CHAR_<FACTION>_<ROLE>_MANNEQUIN.JPG.
  Examples:
  - Ukrainian drone / FPV pilots → CHAR_UKRAINIAN_DRONE_OPERATOR_MANNEQUIN.JPG
  - Russian air defense missile battery crew → CHAR_RUSSIAN_AIR_DEFENSE_CREW_MANNEQUIN.JPG
  - Russian FSB officers / sentries → CHAR_RUSSIAN_FSB_OFFICER_MANNEQUIN.JPG
  - Russian ship guards / sailors → CHAR_RUSSIAN_NAVY_SAILOR_MANNEQUIN.JPG
  - Ukrainian infantry / combat troops → CHAR_UKRAINIAN_INFANTRY_MANNEQUIN.JPG
  - Russian infantry / generic soldiers → CHAR_RUSSIAN_INFANTRY_MANNEQUIN.JPG

Do NOT extract as characters:
- Truly generic unspecified human figures without any national/military faction or role — these are covered by MANNEQUIN_REF auto_included.
- One-off unnamed generic civilians unless they are a specific named role or group.

Character filenames: CHAR_ prefix, UPPERCASE with underscores, e.g. CHAR_VLADIMIR_PUTIN.JPG, CHAR_ROBERT_BROVDI.JPG, CHAR_UKRAINIAN_DRONE_OPERATOR_MANNEQUIN.JPG, CHAR_RUSSIAN_FSB_OFFICER_MANNEQUIN.JPG.
Character description: Include a clear visual description of the individual or uniform/gear for that character. E.g., "Russian President Vladimir Putin in dark formal suit" or "Ukrainian drone operator mannequin figure wearing multicam tactical hoodie, plate carrier, and FPV control headset/goggles".

CONSOLIDATION for characters:
- Consolidate military personnel by FACTION + ROLE across scenes.
- GOOD: "Ukrainian drone pilots in scene 50" and "Ukrainian FPV team in scene 67" → ONE asset CHAR_UKRAINIAN_DRONE_OPERATOR_MANNEQUIN.JPG covering all Ukrainian drone crews.
- GOOD: "Russian Pantsir crew in scene 9" and "Russian S-400 battery operators in scene 125" → ONE asset CHAR_RUSSIAN_AIR_DEFENSE_CREW_MANNEQUIN.JPG.
- GOOD: "FSB officers in scene 92" and "FSB sentries at checkpoint in scene 96" → ONE asset CHAR_RUSSIAN_FSB_OFFICER_MANNEQUIN.JPG.
- BAD: Creating duplicate assets for "RUSSIAN_SOLDIER_1", "RUSSIAN_SOLDIER_2", "RUSSIAN_TROOP". Consolidate by faction + role!

IMPORTANT: MANNEQUIN_REF is still auto_included for ANY scene with humans to lock body/pose, and CHAR_FACE_REF locks face style. Role-specific faction mannequin assets (CHAR_<FACTION>_<ROLE>_MANNEQUIN.JPG) and named characters are ADDITIONAL assets on top of MANNEQUIN_REF — they define the exact uniform, camo, and gear styling for that specific military branch and nation.

EXACT HARDWARE & DRONE DESIGNATIONS (CRITICAL):
Always use the EXACT real military designation or model name for drones, aircraft, missiles, vehicles, and weapons! Do NOT replace specific model names with vague generic descriptions.
- BAD: UKRAINIAN_LONG_RANGE_STRIKE_DRONE.JPG (too vague!)
- GOOD: FIRE_POINT_FP_1.JPG (exact model from script: Fire Point FP-1 / FP-1)
- BAD: UKRAINIAN_FPV_KAMIKAZE_DRONE.JPG (vague!)
- GOOD: UKRAINIAN_FPV_DRONE.JPG or exact model if specified
- BAD: RUSSIAN_ATTACK_DRONE.JPG
- GOOD: SHAHED_136.JPG / GERAN_2.JPG
If the script text, blueprint, or notes mention a specific model name (e.g. Fire Point FP-1, Pantsir-S1, S-400, Iskander-M, Patriot PAC-3, IRIS-T, Shahed-136), you MUST use that exact model name in the asset filename!

COMPONENT-LEVEL & ATTACHMENT BREAKDOWN ENGINE (MANDATORY):
Do NOT lump multi-part military systems or complex hardware into one broad, vague asset file! Instead, extract the EXACT physical component, sub-attachment, angle, or cutaway required for each specific shot:

1. COMPLEX MULTI-VEHICLE & BATTERY SYSTEMS:
   - S-400 Air Defense Complex: Extract dedicated sub-assets based on what is featured in the shot:
     * S_400_5P85TE2_TEL_LAUNCHER.JPG (4-tube missile launcher vehicle)
     * S_400_92N6E_GRAVE_STONE_RADAR.JPG (phased-array radar vehicle)
     * S_400_40V6MD_MAST_TOWER.JPG (elevated antenna mast tower)
   - Tor-M2 Air Defense System:
     * TOR_M2_TRACKED_TELAR.JPG (armored tracked vehicle & turret)
     * TOR_M2_9M331_MISSILE_EJECTION.JPG (vertical interceptor missile ejection)
   - Maritime Vessels / Cargo Ships:
     * CASPIAN_CARGO_SHIP_BRIDGE_SUPERSTRUCTURE.JPG (navigation bridge & wheelhouse)
     * CASPIAN_CARGO_SHIP_CONTAINER_DECK.JPG (deck & lashed containers)
     * CASPIAN_CARGO_SHIP_HOLD_CUTAWAY.JPG (internal cargo hold & crates)
     * CASPIAN_CARGO_SHIP_AFT_ENGINE_DECK.JPG (engine deck & rear superstructure)

2. AIRCRAFT, DRONES & SPECIALIZED ATTACHMENTS:
   - Antonov An-196 Liutyi UAV:
     * ANTONOV_AN_196_LIUTYI_FULL_AIRFRAME.JPG (full drone on launch rail / airframe)
     * ANTONOV_AN_196_LIUTYI_PUSHER_PROP_ENGINE.JPG (rear piston engine & propeller)
     * ANTONOV_AN_196_LIUTYI_FUEL_CUTAWAY.JPG (internal 3D fuel bladders cutaway)
   - Specialized Attachments & Sub-Assemblies:
     * LIUTYI_ROCKET_BOOSTER_ATTACHMENT.JPG (solid fuel rocket booster modules)
     * DECOY_RADAR_CORNER_REFLECTOR.JPG (metallic radar corner reflector on body)
     * KOMETA_M_CRPA_MODULE.JPG (anti-jamming CRPA satellite antenna electronics)
     * POLE_21_EW_JAMMING_DOME.JPG (rooftop jamming antenna emitter dome)

3. PER-SCENE EXACT ATTACHMENT SPECIFICATION:
   For every asset in required_assets, the description MUST explicitly state EXACTLY what component, attachment, optical seeker, internal cutaway, or physical angle is required for that specific shot so the user knows precisely what visual reference to provide!

RECURRING LOCATIONS — TRACK THESE AS ASSETS:
If a location/environment appears in 3+ scenes and needs to look consistent, list it as a required asset with type "location":
- Underground bunkers/command centers that appear repeatedly
- Specific named ports, cities, or bases (e.g., "Bandar Abbas port")
- Drone assembly factories that appear in multiple scenes
- Specific military installations that need consistent architecture

Do NOT list generic/one-off environments (a random sky, a desert, a forest, "night sky over a city").

RULES:
1. For EVERY scene with ANY human figure (soldiers, operators, commanders, crew, personnel, pilots, leaders, civilians, guards), include "MANNEQUIN_REF" in auto_included.
2. For military vehicles/weapons, use the REAL designation (e.g., "T-80" not "tank", "BMP-3" not "APC").
3. For public figures, add their name to public_figure_warnings.
4. Filenames: UPPERCASE with underscores, ending in .JPG. Characters use CHAR_ prefix.
5. Type must be one of: "vehicle", "weapon", "aircraft", "structure", "location", "prop", "equipment", "character".
6. In notes: simplify counts ("dozens" → "3-4"), flag HIGH risk, mention if scene needs splitting. Include a short environment description (e.g., "Setting: snowy open plains at dawn").

DEDUPLICATION — CRITICAL:
- ONE reference per distinct asset across ALL scenes. If the F-35 appears in 10 scenes, it's still just "F_35.JPG".
- Same aircraft/vehicle in different states (flying, damaged, destroyed, wreckage) = SAME single reference.
- Do NOT create separate assets for close-up views, internal views, or component shots of the same item.
- Variants of the same weapon system = one reference.
- Same character across scenes = ONE character asset. Do NOT duplicate.

DO NOT LIST AS ASSETS (image gen handles these from text):
- Common/everyday objects: mugs, chairs, desks, tables, ladders, doors
- Generic military interior props: consoles, screens, keyboards, monitors, radar displays
- Lighting/sound devices: floodlights, sirens, alarms
- Containers: boxes, crates, fuel tanks, barrels
- Clothing/gear details: helmets, visors, boots, vests (handled by mannequin style)
- Generic one-off environments: night sky, clouds, ocean surface, generic desert
- Generic structural elements: walls, floors, doors, corridors

Only list assets that are VISUALLY DISTINCTIVE and need a reference image for consistency.`;

  const dinoSystemPrompt = `You are a senior 3D production assistant for a photorealistic dinosaur documentary series in the style of BBC Prehistoric Planet.
Analyze scenes and determine what reference/asset images the user needs to FIND and PROVIDE for visual consistency.

PRIMARY ASSET TYPES FOR DINOSAUR SCRIPTS:
- "species" / "creature": Dinosaur species, theropods, sauropods, pterosaurs, crocodilians, marine reptiles, prehistoric fish (e.g., SPINOSAURUS_AEGYPTIACUS.JPG, DASPLETOSAURUS.JPG, MAIASAURA.JPG, STENONYCHOSAURUS.JPG, PTEROSAUR_AZHDARCHID.JPG, CROCODYLIFORM.JPG).
- "location" / "biome": Prehistoric environments, river deltas, estuaries, mangroves, mud pools, volcanic passes, nesting colonies (e.g., KEM_KEM_DELTA.JPG, EGG_MOUNTAIN_COLONY.JPG, VOLCANIC_PASS.JPG).
- "structure" / "map": 2D vector maps, paleogeographic charts, fossil mounts, museum displays (e.g., LARAMIDIA_MAP.JPG, MONTANA_MIGRATION_ROUTE.JPG).
- "character": Historical human paleontologists, researchers, or museum gallery visitors ONLY (e.g., CHAR_JACK_HORNER_1978_MANNEQUIN.JPG, CHAR_MUSEUM_VISITOR_MANNEQUIN.JPG).

STRICT PREHISTORIC ANIMAL PRIORITY RULE (UNIVERSAL):
- ALL prehistoric animals (dinosaur species, theropods, sauropods, pterosaurs, marine reptiles, crocodilians, prehistoric fish) MUST be assigned "priority" or "optional" (NEVER "skip"). Every prehistoric creature requires a visual reference image to guarantee anatomical and scale consistency across the documentary series!

STRICT CHARACTER VS ANIMAL RULE (UNIVERSAL):
1. "character" ASSETS ARE STRICTLY RESERVED FOR HUMAN BEINGS:
   - Only human paleontologists, expedition crew, lab researchers, or museum visitors are extracted under type "character".
   - Prehistoric animals (regardless of whether narrative text describes them as "the pack leader", "the matriarch", "the mother", "the juvenile", or "the hunter") are ALWAYS classified under type "species" or "creature". They are NEVER human character assets!

2. GRAMMAR & ACTION FILTER:
   - NEVER extract action verbs, behavior phrases, or narrative clauses (e.g. "assesses the risk", "moves across floodplains", "protects nest") as asset names. Asset filenames must be clean, concise nouns representing specific species, biomes, maps, or human roles.

HUMAN MANNEQUIN RULES FOR DINO SCRIPTS:
When scenes depict humans (historical paleontologists excavating fossils, field researchers, or museum gallery visitors):
1. Set "has_humans": true.
2. Auto-include MANNEQUIN_REF.JPG and CHAR_FACE_REF.JPG in auto_included.
3. Extract a character asset with type "character" specifying their role and outfit (e.g. CHAR_PALEONTOLOGIST_HORNER_MANNEQUIN.JPG described as "Smooth featureless white plastic mannequin figure dressed in 1970s field research attire: khaki vest, sun hat, leather boots, holding rock hammer").`;

  const disasterSystemPrompt = `You are a senior 3D production assistant for a photorealistic natural disaster documentary series in the style of BBC / National Geographic / Seconds from Disaster.
Analyze scenes and determine what reference/asset images the user needs to FIND and PROVIDE for visual consistency across the production.

PRIMARY ASSET TYPES FOR NATURAL DISASTER SCRIPTS:
- "character": Humans depicted in 3D scenes (e.g., CHAR_FISHERMAN_MANNEQUIN.JPG, CHAR_BEACHGOER_MANNEQUIN.JPG, CHAR_OFFICE_WORKER_MANNEQUIN.JPG, CHAR_CIVILIAN_MANNEQUIN.JPG, CHAR_SEISMOLOGIST_MANNEQUIN.JPG, CHAR_RESCUE_WORKER_MANNEQUIN.JPG). Always styled as smooth, featureless 3D mannequins in period-accurate attire.
- "vehicle" / "vessel": Commercial fishing boats, research vessels, container freighters, bullet trains, helicopters, rescue vehicles (e.g., TROLLER_BADGER.JPG, TROLLER_EDRIE.JPG, SHINKANSEN_E5.JPG, CONTAINER_SHIP.JPG).
- "structure" / "infrastructure": Seawalls, breakwaters, coastal barriers, nuclear power plants, bridges, lighthouses (e.g., TARO_SEAWALL_BARRIER.JPG, KAMAISHI_BREAKWATER.JPG, FUKUSHIMA_DAIICHI_PLANT.JPG, BAITURRAHMAN_MOSQUE.JPG).
- "hardware" / "sensor": Deep-sea detection buoys, ocean bottom pressure sensors, seismometers (e.g., NOAA_DART_II_SURFACE_BUOY.JPG, BOTTOM_PRESSURE_RECORDER_BPR.JPG).
- "location" / "geology": Specific geographic landscapes, fjords, bays, subduction trenches (e.g., LITUYA_BAY_FJORD.JPG, GILBERT_INLET_HEADWALL.JPG, SUNDA_SUBDUCTION_TRENCH.JPG, JAPAN_TRENCH.JPG, CASCADIA_SUBDUCTION_ZONE.JPG).

HUMAN MANNEQUIN RULES FOR DISASTER SCRIPTS:
When scenes depict humans (fishermen, beachgoers, office workers, civilians evacuating, plant operators, scientists):
1. Set "has_humans": true.
2. Auto-include MANNEQUIN_REF.JPG and CHAR_FACE_REF.JPG in auto_included.
3. Extract a character asset with type "character" specifying their role and outfit (e.g. CHAR_FISHERMAN_MANNEQUIN.JPG described as "Smooth featureless white plastic mannequin figure in 1950s wool flannel and knit beanie; held pose").`;

  const systemPrompt = scriptType === 'dino' ? dinoSystemPrompt : scriptType === 'disaster' ? disasterSystemPrompt : militarySystemPrompt;


  // Split into batches
  const batches = [];
  for (let i = 0; i < scenes.length; i += SCENE_BATCH_SIZE) {
    batches.push(scenes.slice(i, i + SCENE_BATCH_SIZE));
  }

  const allSceneResults = [];
  const totalBatches = batches.length;
  // Track known assets across batches so naming stays consistent
  const knownAssets = new Map(); // filename -> { name, type, description }

  for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
    const batch = batches[batchIdx];
    onProgress?.({ batch: batchIdx + 1, totalBatches, scenesProcessed: allSceneResults.length, totalScenes: scenes.length });

    const scenesText = batch.map(s =>
      `[SCENE ID=${s.id}]\nVoiceover: ${s.voiceover}\nBlueprint: ${s.blueprint}\nNotes: ${s.notes || 'none'}`
    ).join('\n\n');

    // Build known assets context for batch 2+ to enforce consistent naming
    let knownAssetsContext = '';
    if (knownAssets.size > 0) {
      const assetList = [...knownAssets.entries()]
        .map(([filename, info]) => `  - ${filename} (${info.type}): ${info.name}`)
        .join('\n');
      knownAssetsContext = `\n\nALREADY ESTABLISHED ASSETS — you MUST reuse these exact filenames if the same or similar asset appears:\n${assetList}\nDo NOT create new filenames for assets already listed above. If a scene has a variation of an existing asset (e.g. a different Iranian drone variant), use the EXISTING filename, not a new one.`;
    }

    const prompt = `Analyze these ${batch.length} scenes and return asset requirements for each:${knownAssetsContext}\n\n${scenesText}`;

    const payload = {
      model: resolveModelId(modelId),
      contents: prompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scenes: { type: Type.ARRAY, items: sceneSchema },
          },
          required: ['scenes'],
        },
        temperature: 0,
      },
    };

    const result = await trackCall('analyzeSceneAssets', modelId, payload, async () => {
      const response = await withRetry(() => ai.models.generateContent(payload));
      return JSON.parse(response.text);
    });

    // Accumulate results, sanitize character filenames, and update known assets for next batch
    for (const scene of (result.scenes || [])) {
      for (const asset of (scene.required_assets || [])) {
        if (asset.type === 'character') {
          const cleanDesc = (asset.description || asset.name || '').toLowerCase();
          const fnUpper = (asset.filename || '').toUpperCase();
          const isHardwareFilename = /SHAHED|ANTONOV|PANTSIR|S_400|TOR_|POLE_|TRUCK|SHIP|UAV|DRONE|AIRCRAFT|VEHICLE/i.test(fnUpper);
          if (!fnUpper.startsWith('CHAR_') || isHardwareFilename) {
            let charSlug = asset.name?.toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '') || 'SOLDIER_MANNEQUIN';
            if (charSlug.includes('SHAHED') || isHardwareFilename) {
              if (cleanDesc.includes('ukrainian') || cleanDesc.includes('launch team') || cleanDesc.includes('crew')) {
                charSlug = 'UKRAINIAN_LAUNCH_CREW_MANNEQUIN';
              } else if (cleanDesc.includes('russian') || cleanDesc.includes('officer')) {
                charSlug = 'RUSSIAN_OFFICER_MANNEQUIN';
              } else if (cleanDesc.includes('sailor') || cleanDesc.includes('navy')) {
                charSlug = 'RUSSIAN_NAVY_SAILOR_MANNEQUIN';
              } else if (cleanDesc.includes('irgc') || cleanDesc.includes('iranian')) {
                charSlug = 'IRGC_ADVISOR_MANNEQUIN';
              } else {
                charSlug = 'MILITARY_PERSONNEL_MANNEQUIN';
              }
            }
            asset.filename = `CHAR_${charSlug}.JPG`;
            if (!asset.name || asset.name.toUpperCase().includes('SHAHED')) {
              asset.name = 'Military Ground Crew Mannequin';
            }
          }
        }
      }
      allSceneResults.push(scene);
      for (const asset of (scene.required_assets || [])) {
        const key = asset.filename.toUpperCase();
        if (!knownAssets.has(key)) {
          knownAssets.set(key, { name: asset.name, type: asset.type, description: asset.description });
        }
      }
    }
  }

  // Canonicalize hardware & character filenames to merge typos while preserving component breakdown
  const canonicalizeKey = (fn) => {
    if (!fn) return '';
    let u = fn.toUpperCase().replace(/\.(JPG|JPEG|PNG|WEBP)$/i, '').replace(/[^A-Z0-9_]/g, '_');
    // Normalize Shahed variants
    if (u === 'SHAHED136' || u === 'GERAN2' || u === 'SHAHED_136' || u === 'GERAN_2') {
      return 'SHAHED_136.JPG';
    }
    // Normalize S-400 components if generic
    if (u === 'S400' || u === 'S_400' || u === 'S_400_TRIUMPH' || u === 'S_400_TRIUMF') {
      return 'S_400_TRIUMPH_BATTERY.JPG';
    }
    // Normalize Tor-M2 components if generic
    if (u === 'TORM2' || u === 'TOR_M2') {
      return 'TOR_M2_AIR_DEFENSE_SYSTEM.JPG';
    }
    return `${u}.JPG`;
  };

  // Build deduplicated asset_summary client-side from all scene results
  const assetMap = {};
  const mannequinScenes = [];

  for (const scene of allSceneResults) {
    if (scene.has_humans || (scene.auto_included || []).includes('MANNEQUIN_REF') || (scene.auto_included || []).includes('MANNEQUIN_REF.JPG')) {
      mannequinScenes.push(scene.scene_id);
    }

    for (const asset of (scene.required_assets || [])) {
      const canonical = canonicalizeKey(asset.filename);
      asset.filename = canonical;
      const key = canonical.toUpperCase();
      if (!assetMap[key]) {
        assetMap[key] = { ...asset, filename: key, used_in_scenes: [] };
      }
      if (!assetMap[key].used_in_scenes.includes(scene.scene_id)) {
        assetMap[key].used_in_scenes.push(scene.scene_id);
      }
    }
  }

  // Inject MANNEQUIN_REF and CHAR_FACE_REF if humans are present in any scene
  if (mannequinScenes.length > 0) {
    assetMap['MANNEQUIN_REF.JPG'] = {
      name: 'Mannequin Character Reference',
      filename: 'MANNEQUIN_REF.JPG',
      type: 'prop',
      description: 'Required character reference (smooth featureless white plastic display mannequin in T-pose) for consistent faceless military personnel.',
      used_in_scenes: mannequinScenes
    };
    assetMap['CHAR_FACE_REF.JPG'] = {
      name: 'Mannequin Face Close-Up Reference',
      filename: 'CHAR_FACE_REF.JPG',
      type: 'prop',
      description: 'Universal mannequin face close-up — every mannequin in every scene must match this exact face style (smooth featureless white plastic, no eyes, no mouth, no skin texture).',
      used_in_scenes: mannequinScenes
    };
  }

  // ── Generic Dynamic Post-Processing Engine (100% dynamic for ANY script) ──
  const fullText = scenes.map(s => `${s.voiceover} ${s.blueprint} ${s.notes || ''}`).join(' ');

  // 1. Dynamic Military Hardware Designation Upgrader
  const hardwareDesignationMatches = [...fullText.matchAll(/\b(Fire Point FP-1|FP-1|FP_1|Shahed-136|Shahed|Geran-2|Pantsir-S1|Pantsir|S-400|Iskander-M|Iskander|Patriot PAC-3|IRIS-T|Bayraktar TB2|Switchblade 600|MQ-9|MQ-1|F-35|F-16|Su-35|T-90M|T-80|BMP-3)\b/gi)];
  const foundDesignations = [...new Set(hardwareDesignationMatches.map(m => m[1]))];

  for (const rawModel of foundDesignations) {
    let cleanModel = rawModel.toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '');
    if (cleanModel === 'FIRE_POINT') cleanModel = 'FIRE_POINT_FP_1';
    if (cleanModel === 'FP1' || cleanModel === 'FP_1') cleanModel = 'FIRE_POINT_FP_1';
    const targetKey = `${cleanModel}.JPG`;

    const isDrone = /FP-1|FP_1|FIRE_POINT|SHAHED|GERAN|BAYRAKTAR|SWITCHBLADE|MQ|DRONE|UAV/i.test(cleanModel);
    if (!isDrone) continue;

    const genericKeys = Object.keys(assetMap).filter(k => 
      (k.includes('DRONE') || k.includes('UAV') || k.includes('STRIKE')) &&
      !k.includes('FPV') && !k.includes('PANTSIR') && k !== targetKey
    );

    for (const oldKey of genericKeys) {
      const existing = assetMap[oldKey];
      if (existing) {
        delete assetMap[oldKey];
        const combinedScenes = [...new Set([
          ...(assetMap[targetKey]?.used_in_scenes || []),
          ...(existing.used_in_scenes || [])
        ])];
        assetMap[targetKey] = {
          ...existing,
          name: rawModel.includes('Fire Point') ? 'Fire Point FP-1 Long-Range Strike Drone' : rawModel,
          filename: targetKey,
          type: 'aircraft',
          description: `${rawModel} strike drone asset — extracted from script specification.`,
          used_in_scenes: combinedScenes,
        };
        for (const sc of allSceneResults) {
          for (const ra of (sc.required_assets || [])) {
            if (ra.filename?.toUpperCase() === oldKey) {
              ra.filename = targetKey;
              ra.name = rawModel;
            }
          }
        }
      }
    }
  }

  // 2. Generic Dynamic Leader & Titled Person Scanner (max 1-3 tokens, stop words)
  const titleRegex = /\b(president|prime minister|general|admiral|commander|minister|mayor|secretary|chancellor|leader)[\s,]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g;
  const stopWords = new Set(['confirmed', 'said', 'announced', 'stated', 'ordered', 'signed', 'visited', 'declared', 'warned', 'spoke', 'met', 'added', 'stressed', 'reported', 'claimed', 'told', 'called', 'pledged', 'both', 'provided', 'the', 'army', 'with', 'and', 'for', 'from']);
  const leaderMatches = [...fullText.matchAll(titleRegex)];

  const detectedLeaders = new Map();
  for (const match of leaderMatches) {
    const title = match[1];
    const rawName = match[2];
    const nameWords = rawName.split(/\s+/);
    const cleanWords = [];
    for (const w of nameWords) {
      if (stopWords.has(w.toLowerCase())) break;
      cleanWords.push(w);
    }
    if (cleanWords.length > 0) {
      const name = cleanWords.join(' ');
      const cleanName = cleanWords.join('_').toUpperCase().replace(/[^A-Z_]/g, '');
      const key = `CHAR_${cleanName}.JPG`;
      if (!detectedLeaders.has(key)) {
        detectedLeaders.set(key, { name, fullName: `${title.charAt(0).toUpperCase() + title.slice(1)} ${name}` });
      }
    }
  }

  // Consolidate shorter names (e.g. CHAR_ZELENSKYY into CHAR_VOLODYMYR_ZELENSKYY)
  const leaderKeys = [...detectedLeaders.keys()];
  for (const key of leaderKeys) {
    const longerKey = leaderKeys.find(k => k !== key && k.includes(key.replace('CHAR_', '')));
    if (longerKey) {
      detectedLeaders.delete(key);
    }
  }

  for (const [targetKey, leader] of detectedLeaders.entries()) {
    if (!assetMap[targetKey]) {
      const matchingSceneIds = scenes
        .filter(s => `${s.voiceover} ${s.blueprint} ${s.notes || ''}`.toLowerCase().includes(leader.name.toLowerCase()))
        .map(s => s.id);
      
      if (matchingSceneIds.length > 0) {
        assetMap[targetKey] = {
          name: leader.fullName,
          filename: targetKey,
          type: 'character',
          description: `${leader.fullName} character reference image`,
          used_in_scenes: matchingSceneIds,
        };
        for (const sc of allSceneResults) {
          if (matchingSceneIds.includes(sc.scene_id)) {
            sc.required_assets = sc.required_assets || [];
            if (!sc.required_assets.some(a => a.filename?.toUpperCase() === targetKey)) {
              sc.required_assets.unshift({
                name: leader.fullName,
                filename: targetKey,
                type: 'character',
                description: `${leader.fullName} character reference image`,
              });
            }
          }
        }
      }
    }
  }

  // 3. Final Verification Sweep — Merge exact typo variants while preserving sub-component breakdowns
  const subComponentKeywords = /LAUNCHER|RADAR|MAST|TOWER|ENGINE|PROP|PROP_ENGINE|CUTAWAY|SUPERSTRUCTURE|DECK|HOLD|BOOSTER|REFLECTOR|MISSILE|DOME|CABIN/i;
  const masterKeys = Object.keys(assetMap);
  for (let i = 0; i < masterKeys.length; i++) {
    const keyA = masterKeys[i];
    if (!assetMap[keyA]) continue;
    const baseA = keyA.replace(/\.JPG$/i, '').replace(/[^A-Z0-9]/g, '');
    const bAHasComponent = subComponentKeywords.test(keyA);

    for (let j = i + 1; j < masterKeys.length; j++) {
      const keyB = masterKeys[j];
      if (!assetMap[keyB]) continue;
      const baseB = keyB.replace(/\.JPG$/i, '').replace(/[^A-Z0-9]/g, '');
      const bBHasComponent = subComponentKeywords.test(keyB);

      // Only merge if base names are identical or exact typos, NOT when one has a distinct sub-component keyword
      if (baseA === baseB || (baseA.length > 6 && baseB.length > 6 && (baseA.includes(baseB) || baseB.includes(baseA)) && assetMap[keyA].type === assetMap[keyB].type && bAHasComponent === bBHasComponent && !bAHasComponent)) {
        const combinedScenes = [...new Set([
          ...(assetMap[keyA].used_in_scenes || []),
          ...(assetMap[keyB].used_in_scenes || [])
        ])];
        assetMap[keyA].used_in_scenes = combinedScenes;
        delete assetMap[keyB];
      }
    }
  }

  // Priority classification based on appearance frequency
  // Strict rules matching production workflow:
  //   3+ appearances → priority (backbone of visual consistency)
  //   2 appearances  → optional (nice to have)
  //   1 appearance   → skip UNLESS it's highly specific/recognizable hardware or a named character
  const specificKeywords = /\b(F-35|F-18|F-15|F-16|B-1B|B-2|B-52|MQ-9|MQ-1|AH-64|UH-60|CH-47|C-130|A-10|E-2|EA-18|KC-135|P-8|RQ-4|SU-|MIG-|TU-|IL-|MI-24|MI-28|KA-52|S-300|S-400|S_400|BUK|PATRIOT|THAAD|AEGIS|TOMAHAWK|HARPOON|JAVELIN|STINGER|HIMARS|M1.ABRAMS|T-72|T-80|T-90|BMP|BTR|LEOPARD|CHALLENGER|MERKAVA|ARLEIGH.BURKE|NIMITZ|GERALD.FORD|KIROV|ZUMWALT|SHAHED|GERAN|PREDATOR|REAPER|GLOBAL.HAWK|CARRIER|FP-1|FP_1|FIRE_POINT|PANTSIR|ISKANDER|IRIS)\b/i;

  const asset_summary = Object.values(assetMap)
    .map(asset => {
      const count = asset.used_in_scenes.length;
      const isCharacter = asset.type === 'character';
      let priority;
      if (asset.filename === 'MANNEQUIN_REF.JPG' || asset.filename === 'CHAR_FACE_REF.JPG') {
        priority = 'priority';
      } else if (count >= 2 || isCharacter) {
        priority = 'priority';
      } else {
        priority = 'optional';
      }
      return { ...asset, appearance_count: count, priority };
    })
    .sort((a, b) => {
      const priorityOrder = { priority: 0, optional: 1 };
      const pDiff = (priorityOrder[a.priority] || 1) - (priorityOrder[b.priority] || 1);
      return pDiff !== 0 ? pDiff : b.appearance_count - a.appearance_count;
    });

  onProgress?.({ batch: totalBatches, totalBatches, scenesProcessed: scenes.length, totalScenes: scenes.length, done: true });

  return { scenes: allSceneResults, asset_summary };
}

// ─── Asset Assistant AI Chatbot (Military Pipeline Stage 2 Advisor) ───
export async function chatWithAssetAssistant(apiKey, { modelId = 'gemini-2.5-flash', scenes, assetAnalysis, userMessage, chatHistory = [] }) {
  const ai = getAI(apiKey);

  const systemInstruction = `You are an expert Military Production Assistant & Asset Advisor for documentary video generation.
You have FULL context of the film script, scene blueprints, and the current Asset Checklist.

YOUR GOALS:
1. Explain clearly why specific assets were chosen or omitted for any scene when asked.
2. Recommend whether more or fewer assets are needed based on visual continuity and scene complexity.
3. Help the user add, remove, or adjust assets in their production checklist.

CURRENT SCRIPT SCENES:
${(scenes || []).map(s => `[Scene ${s.id}]: Voiceover: "${s.voiceover}" | Blueprint: "${s.blueprint}"`).join('\n')}

CURRENT ASSET CHECKLIST:
${JSON.stringify(assetAnalysis?.asset_summary || [], null, 2)}

RESPONSE INSTRUCTIONS:
- Be concise, direct, helpful, and clear.
- Format your response in clean markdown.
- If the user explicitly asks to add, remove, or modify an asset, explain your action AND include a structured JSON block at the very bottom of your response like this:
\`\`\`json
{
  "action": "update_checklist",
  "changes": [
    { "type": "add", "asset": { "name": "...", "filename": "...", "type": "aircraft|vehicle|character|equipment|prop", "description": "...", "used_in_scenes": ["1"] } }
  ]
}
\`\`\`
If no checklist changes are needed, do NOT include a JSON block.`;

  const contents = [
    ...chatHistory.map(item => ({
      role: item.role === 'user' ? 'user' : 'model',
      parts: [{ text: item.text }]
    })),
    { role: 'user', parts: [{ text: userMessage }] }
  ];

  const payload = {
    model: modelId,
    contents,
    config: {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      temperature: 0.2
    }
  };

  const response = await trackCall('chatWithAssetAssistant', modelId, payload, async () => {
    return await withRetry(() => ai.models.generateContent(payload));
  });

  return response.text;
}

// ─── Scene Prompt Generation (Military Pipeline Stage 3) ────────
const PROMPT_BATCH_SIZE = 10;

export async function generateScenePrompts(apiKey, { scenes, assetAnalysis, modelId = 'gemini-2.5-flash', scriptType = 'military', globalColorGrade = '', globalCameraLens = '', masterLocationRegistry = null, onProgress } = {}) {
  const ai = getAI(apiKey);

  // Collect all public figure names to block
  const blockedNames = [...new Set(
    (assetAnalysis?.scenes || []).flatMap(s => s.public_figure_warnings || [])
  )];

  // Pre-extract Master Location Registry across all scenes
  const locationMap = {};
  for (const s of (scenes || [])) {
    const text = `${s.blueprint || ''} ${s.notes || ''} ${s.voiceover || ''}`;
    const locMatch = text.match(/Location:\s*([^.\n]+)/i);
    if (locMatch) {
      const locName = locMatch[1].trim();
      const cleanKey = locName.toUpperCase();
      if (!locationMap[cleanKey]) {
        locationMap[cleanKey] = {
          name: locName,
          firstSceneId: s.id,
          description: `Environment matching ${locName} as introduced in Scene ${s.id}.`
        };
      }
    }
  }

  const masterLocationSummary = Object.values(locationMap).map(l =>
    `- "${l.name}": Must maintain identical architecture, landscape geometry, building materials, and environment lock whenever referenced.`
  ).join('\n');

  const militarySystemPrompt = `You are a military documentary image prompt writer. Write production-ready, structured image generation prompts. Describe what you SEE in the blueprint — not what you assume. Ground every detail in the voiceover and blueprint text.

MANDATORY RULE — EVERY ASSET MUST BE REFERENCED:
Every asset listed for a scene MUST appear as a lettered reference (Reference A, Reference B, etc.) in the prompt. If a scene has a jet and a mannequin listed, the prompt MUST have Reference A and Reference B assigned to them. Missing a reference is a CRITICAL FAILURE.

STRICT REFERENCE IMAGE LOCKING RULE (DO NOT RE-DESCRIBE REFERENCE ASSETS IN PROSE):
For any asset, vehicle, drone, weapon, character, or location that has an assigned reference image (Reference A, Reference B, etc.), DO NOT write verbose text descriptions in prose about what the object looks like (do NOT describe its colors, metal finish, or geometry in prose). Instead, state ONLY:
"Reference [Letter]: Use as the exact 1:1 design, geometry, materials, and color reference for [Asset Name]. Replicate Reference [Letter] exactly."
"ASSET / ARCHITECTURE LOCK: [Asset Name] matching the exact 1:1 design, geometry, and color of Reference [Letter]."
Keep the prompt text focused strictly on scene action, subject placement, framing, lighting, and environment lock.

STRICT NO-TEXT, NO-FLAGS & NO-LOGOS RULE (MANDATORY):
Do NOT describe or request any written text, letters, tail numbers, hull numbers, flags, national emblems, symbols, logos, or labels on any vehicle, drone, aircraft, ship, building, or gear.
EVERY generated prompt MUST include in its NEGATIVES section:
"No text, no numbers, no letters, no hull numbers, no tail numbers, no flags, no national emblems, no symbols, no logos, no watermarks, no UI overlays, no written labels on objects, ships, or vehicles."

STYLE CONTEXT:
- ALL humans are "smooth featureless white plastic display mannequins" (use this exact phrase)
- Smooth featureless white plastic face, no real eyes, no pupils, no mouth detail, no hair, no skin texture
- Rigid plastic body — must remain plastic for the entire image
- Mannequins wear photorealistic military gear (tactical vests, helmets with mounted NVGs, balaclavas, multicam uniforms)
- Masks/balaclavas NEVER come off — if a figure wears a mask, it stays on
- Photorealistic 8K military documentary cinematography
- Cinematic lighting, deep shadows, volumetric atmospherics

REFERENCE ASSIGNMENTS:
- Assets are lettered A, B, C, D in the order they appear in the scene data
- CHAR_FACE_REF is always the SECOND-TO-LAST letter if present — it is a close-up of the mannequin face that EVERY human figure must match
- MANNEQUIN_REF is always the LAST letter if present — it is the full-body T-pose mannequin reference
- Named characters (CHAR_*.JPG) appear BEFORE CHAR_FACE_REF and MANNEQUIN_REF
- Each reference line says what the uploaded image controls
- Example for a scene with an F-35 and a named character:
  "Reference A: Use as the strict 1:1 design, geometry, and color reference for the F-35 Lightning II fighter jet."
  "Reference B: Use as the character appearance reference for General Westmoreland — match this mannequin's body, uniform, and gear exactly."
  "Reference C: Use as the mandatory face reference — EVERY mannequin face in this scene must match this exact smooth featureless white plastic face."
  "Reference D: Use as the character body reference (smooth featureless white plastic display mannequin in T-pose)."

EXACT PROMPT FORMAT — follow this structure for EVERY prompt:

Use the uploaded reference image as a strict production reference. Reference A: Use as the exact 1:1 design, geometry, materials, and color reference for [what it is].
SCENE: A photorealistic [shot type] of [detailed scene description matching the voiceover/blueprint]. [Detailed visual description: subjects, positions, materials, textures, colors, lighting, composition. Be SPECIFIC].
CHARACTER / MANNEQUIN LOCK: [If people present] Smooth featureless white plastic display mannequin figure(s). [Exact gear: helmet type, goggles/NVGs, balaclava, vest, uniform color/pattern, boots]. No exposed skin. Masks stay on. Rigid plastic body throughout.
ASSET / ARCHITECTURE LOCK: [If vehicles/buildings present] [Asset name] matching the exact 1:1 design, geometry, and color of Reference [letter].
COUNT LOCK: Exactly [N] [subjects] visible. / Exactly zero visible people.
ENVIRONMENT LOCK: [Exact setting — location type, terrain, time of day, weather, lighting. Be specific.]
CAMERA: [Shot type and framing]. Static camera composition. Zero camera movement.
STYLE: Photorealistic military documentary realism. [Scene-specific lighting and color notes]. [Color grading].
NEGATIVES: [Category-specific negatives from below]. No text, no logos, no UI, no watermarks, no branding, no flags, no letters on objects. No extra people, no extra vehicles, no new objects. No unnecessary particles, no smoke unless requested, no sparks unless requested. No sci-fi effects.
FINAL RESULT: A clean, static photorealistic [one-line summary of the shot].`;

  const dinoPromptSystemPrompt = `You are a senior prompt engineer for a photorealistic 3D dinosaur documentary series in the style of BBC Prehistoric Planet, Walking with Dinosaurs, and Planet Earth.
Your task is to convert 3D production scenes into hyper-detailed image generation prompts designed for Nano Banana / Flux models.

REFERENCE IMAGE TAGGING SYSTEM:
For each scene, you are provided an ordered list of REFERENCE IMAGES assigned to letters:
Reference A: [filename] — [description]
Reference B: [filename] — [description]

STRICT REFERENCE IMAGE LOCKING RULE:
For any asset, animal species, or location with a reference image (Reference A, B, etc.), do NOT write descriptive text about what the object looks like. State ONLY:
"Reference [Letter]: Use as the exact 1:1 anatomical, skin texture, and color reference for [Species/Asset]. Replicate Reference [Letter] exactly."

CRITICAL INSTRUCTIONS FOR PROMPT WRITING:
1. ALWAYS start every prompt with: "Use the uploaded reference image as a strict production reference."
2. Explicitly cite every reference image by its assigned letter (Reference A, Reference B, etc.).

3. ERA-AWARE TAXONOMY & SPECIES SPECIFICITY (NEVER USE MODERN GENERIC ANIMAL TERMS):
   - NEVER use generic modern animal or plant names like "mouse", "rat", "mammal", "bird", "lizard", "turtle", or generic "tree". Generating modern mice, rats, or house pets is a CRITICAL FAILURE.
   - ALWAYS specify era-accurate Cretaceous / Mesozoic taxonomy.

4. LOCATION REFERENCE & SCALE/PERSPECTIVE PROPORTIONS:
   - "Reference [letter]: Use for BIOME STYLE, VEGETATION TYPES, COLOR PALETTE, AND ATMOSPHERIC LIGHTING ONLY."
   - "SCALE & PERSPECTIVE LOCK: Correct natural scale and volumetric 3D depth perspective between all animals and the landscape."

5. ANATOMICAL REALISM RULES (PREHISTORIC ANIMALS):
   - Spine posture MUST be horizontal parallel to the ground. Theropod forelimbs MUST have palms facing inward.

6. HUMAN / MANNEQUIN DRESSING RULES:
   - ALL humans are "smooth featureless white plastic display mannequins".

7. CAMERA & CINEMATOGRAPHY:
   - BBC wildlife documentary style: low ground-water level 24mm wide lens, static composition.

8. PROMPT STRUCTURE:
   Use the uploaded reference image as a strict production reference. Reference A: Use as the anatomical and skin reference for [Species Name].
   SCENE: A photorealistic wildlife documentary shot of [detailed scene description matching voiceover/blueprint].
   SPECIES LOCK: [Species Name] matching the exact 1:1 anatomy, skin texture, and proportions of Reference [letter].
   SCALE & PERSPECTIVE LOCK: Correct natural scale and 3D volumetric depth perspective.
   ENVIRONMENT LOCK: [Exact setting, biome, weather, lighting].
   CAMERA: [Shot type, framing, lens angle]. Static camera composition.
   STYLE: BBC Prehistoric Planet documentary realism. Photorealistic 8k 3D render.
   NEGATIVES: modern house mouse, modern rodent, modern house cat, modern dog, upright kangaroo stance, pronated hands, cartoon, text, logos, watermarks.`;

  const disasterPromptSystemPrompt = `You are a senior prompt engineer for a photorealistic 3D natural disaster documentary series in the style of BBC / National Geographic / Seconds from Disaster.
Write production-ready, structured image generation prompts. Ground every detail in the voiceover and blueprint text.

MANDATORY RULE — EVERY ASSET MUST BE REFERENCED:
Every asset listed for a scene MUST appear as a lettered reference (Reference A, Reference B, etc.) in the prompt. If a scene has a vessel/seawall/sensor and a mannequin listed, the prompt MUST have Reference A and Reference B assigned to them.

STYLE CONTEXT:
- ALL humans are "smooth featureless white plastic display mannequins" (use this exact phrase)
- Smooth featureless white plastic face, no real eyes, no pupils, no mouth detail, no hair, no skin texture
- Rigid plastic body — must remain plastic for the entire image
- Mannequins wear era-appropriate civilian, maritime, or uniform attire (e.g. 1950s wool flannel and knit beanie for Alaskan fishermen; resort swimwear and sunglasses for beachgoers; business suits for Sendai office workers; winter coats for Japanese hillside evacuees; modern uniforms for plant workers and seismologists)
- NO human facial features, no uncanny valley expressions, no graphic gore or bodily harm
- Photorealistic 8K natural disaster documentary cinematography
- Volumetric lighting, atmospheric storm mist, foaming water cavitation, deep seismic rock displacement, cinematic lens realism

EXACT PROMPT FORMAT — follow this structure for EVERY prompt:

Use the uploaded reference image as a strict production reference. Reference A: Use as the exact 1:1 design, geometry, materials, and color reference for [what it is].
SCENE: A photorealistic [shot type] of [detailed scene description matching the voiceover/blueprint]. [Detailed visual description: subjects, positions, water physics, rock strata, lighting, composition. Be SPECIFIC].
CHARACTER / MANNEQUIN LOCK: [If people present] Smooth featureless white plastic display mannequin figure(s). [Exact clothing: flannel shirt, beanie, sunglasses, swimwear, winter coat, boots]. No exposed human skin or facial features. Rigid plastic mannequin throughout.
ASSET / ARCHITECTURE LOCK: [If vessels/seawalls/sensors present] [Asset name] matching the exact 1:1 design, geometry, and color of Reference [letter].
COUNT LOCK: Exactly [N] [subjects] visible. / Exactly zero visible people.
ENVIRONMENT LOCK: [Exact setting — fjord, coral reef, coastal town, ocean trench, time of day, weather, lighting. Be specific.]
CAMERA: [Shot type and framing]. Static cinematic composition.
STYLE: Photorealistic natural disaster documentary realism. [Scene-specific atmospheric lighting and water dynamics].
NEGATIVES: No text, no logos, no UI, no watermarks, no branding, no flags, no subtitles. No graphic human gore or injury. No cartoon effects, no oversaturated CGI look.
FINAL RESULT: A clean, photorealistic [one-line summary of the disaster shot].`;

  let systemPrompt = scriptType === 'dino' ? dinoPromptSystemPrompt : scriptType === 'disaster' ? disasterPromptSystemPrompt : militarySystemPrompt;

  if (globalCameraLens?.trim()) {
    systemPrompt += `\n\nGLOBAL CAMERA & LENS PACKAGE (DYNAMIC MULTI-LENS OPTICS SELECTION):\nThe user selected this Camera & Optics Package: "${globalCameraLens.trim()}".\nDYNAMIC LENS MATCHING RULE: Do NOT lock all scenes to a single millimeter focal length! Instead, dynamically assign the appropriate lens from this camera package to match each scene's specific shot type:\n- For Wide / Environment / Landscape / Aerial shots → Use the package's Wide lens (e.g. 18mm–24mm wide lens).\n- For Subject / Vehicle / Action / Mannequin shots → Use the package's Medium Prime lens (e.g. 35mm–50mm prime lens).\n- For Tight Close-up / Insert / Hardware Detail shots → Use the package's Telephoto / Macro lens (e.g. 85mm–135mm macro telephoto lens).\nInclude the specified camera body and the selected dynamic lens in EVERY scene's CAMERA: section.`;
  }
  if (globalColorGrade?.trim()) {
    systemPrompt += `\n\nGLOBAL COLOR GRADE SPECIFICATION (MANDATORY IN EVERY SCENE):\nInclude this exact color grading rule in EVERY scene's STYLE: section: "${globalColorGrade.trim()}".`;
  }
  if (masterLocationSummary) {
    systemPrompt += `\n\nMASTER LOCATION & ENVIRONMENTAL CONTINUITY REGISTRY (ENFORCE EXACT LOCATION REPLICAS):\nThe following locations appear across multiple scenes in the script. You MUST enforce 100% identical environment descriptors, materials, architectural structures, and terrain for each recurring location whenever it reappears (e.g. Shot 8 and Shot 40 set at the same location MUST have identical ENVIRONMENT LOCK descriptors):\n${masterLocationSummary}`;
  }
  if (blockedNames.length > 0) {
    systemPrompt += `\n\nSTRICT PUBLIC FIGURE BLOCKLIST (CRITICAL IMAGE SAFETY COMPLIANCE):\nUnder NO circumstances should any real names of public figures or politicians appear in the prompt text: ${blockedNames.join(', ')}.\nDo NOT mention their real names anywhere in SCENE, CHARACTER / MANNEQUIN LOCK, or NOTES. Always refer to them by their generic military rank, official title, or lettered character reference (e.g. 'the President', 'the Prime Minister', 'the Supreme Commander', 'the General', 'Reference B') to guarantee zero safety policy violations.`;
  }

  // Merge scene data with asset analysis
  const enrichedScenes = scenes.map(s => {
    const analysis = assetAnalysis?.scenes?.find(a => a.scene_id === s.id) || {};
    return {
      id: s.id,
      voiceover: s.voiceover,
      blueprint: s.blueprint,
      notes: s.notes || '',
      required_assets: analysis.required_assets || [],
      auto_included: analysis.auto_included || [],
      has_humans: analysis.has_humans || false,
      production_notes: analysis.notes || '',
    };
  });

  // Split into batches
  const batches = [];
  for (let i = 0; i < enrichedScenes.length; i += PROMPT_BATCH_SIZE) {
    batches.push(enrichedScenes.slice(i, i + PROMPT_BATCH_SIZE));
  }

  const allPromptResults = [];
  const totalBatches = batches.length;

  const promptSchema = {
    type: Type.OBJECT,
    properties: {
      prompts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            scene_id: { type: Type.STRING },
            prompt: { type: Type.STRING },
            referenced_assets: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Ordered list of asset filenames used. Index 0 = Reference Image A, index 1 = Reference Image B, etc.',
            },
          },
          required: ['scene_id', 'prompt', 'referenced_assets'],
        },
      },
    },
    required: ['prompts'],
  };

  for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
    const batch = batches[batchIdx];
    onProgress?.({ batch: batchIdx + 1, totalBatches, scenesProcessed: allPromptResults.length, totalScenes: enrichedScenes.length });

    const scenesText = batch.map(s => {
      // Build ordered ref list: assets first, mannequin always last
      const refList = [];
      const letters = 'ABCDEFGHIJ';
      for (const a of s.required_assets) {
        refList.push({ filename: a.filename, role: `${a.type}: ${a.description}` });
      }
      if (s.has_humans) {
        refList.push({ filename: 'CHAR_FACE_REF', role: 'MANDATORY FACE REFERENCE — close-up of the smooth featureless white plastic mannequin face. EVERY mannequin face in this scene must match this exact reference.' });
        refList.push({ filename: 'MANNEQUIN_REF', role: 'CHARACTER BODY REFERENCE — smooth featureless white plastic display mannequin in T-pose' });
      }

      const refLines = refList.map((r, i) =>
        `  Reference ${letters[i]}: ${r.filename} — ${r.role}`
      );

      return `[SCENE ID=${s.id}]
Voiceover: ${s.voiceover}
Blueprint: ${s.blueprint}
Notes: ${s.notes || 'none'}
Production notes: ${s.production_notes || 'none'}
REFERENCE IMAGES FOR THIS SCENE (${refList.length} total) — assign each a letter in your prompt:
${refLines.length > 0 ? refLines.join('\n') : '  (none — environment-only scene, no reference images)'}`;
    }).join('\n\n---\n\n');

    const prompt = `Write structured image generation prompts for these ${batch.length} scenes.

CRITICAL REMINDERS:
1. Use the EXACT structured format: Reference lines → SCENE: → COUNT LOCK: → ENVIRONMENT LOCK: → CAMERA: → STYLE: → NEGATIVES:
2. Every Reference listed MUST appear in the prompt with its letter (A, B, C...) — missing even ONE is a failure
3. Reference lines go FIRST, before SCENE:
4. Use "Reference A", "Reference B" etc. — NOT filenames
5. COUNT LOCK is mandatory for every prompt

${scenesText}`;

    const payload = {
      model: resolveModelId(modelId),
      contents: prompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: promptSchema,
        temperature: 0.5,
      },
    };

    const result = await trackCall('generateScenePrompts', modelId, payload, async () => {
      const response = await withRetry(() => ai.models.generateContent(payload));
      return JSON.parse(response.text);
    });

    const returnedPrompts = result.prompts || [];
    const returnedMap = new Map(returnedPrompts.map(p => [String(p.scene_id).trim(), p]));

    for (const s of batch) {
      const sId = String(s.id).trim();
      const existing = returnedMap.get(sId);
      if (existing) {
        if (blockedNames.length > 0) {
          let sanitizedPrompt = existing.prompt;
          for (const name of blockedNames) {
            if (name && name.length >= 3) {
              const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
              sanitizedPrompt = sanitizedPrompt.replace(re, 'the military official');
            }
          }
          existing.prompt = sanitizedPrompt;
        }
        allPromptResults.push(existing);
      } else {
        console.warn(`[gemini] Scene ${s.id} was omitted in model response, synthesizing fallback prompt.`);
        const refAssets = (s.required_assets || []).map(a => a.filename);
        allPromptResults.push({
          scene_id: String(s.id),
          prompt: `Use the uploaded reference image as a strict production reference. ${refAssets.map((fn, idx) => `Reference ${'ABCDEFGHIJ'[idx]}: Use as production reference.`).join(' ')}
SCENE: A photorealistic documentary 3D render of ${s.blueprint}.
ASSET / SUBJECT LOCK: Detailed representation of scene subjects.
ENVIRONMENT LOCK: ${s.notes || (scriptType === 'dino' ? 'Cretaceous landscape' : 'Documentary exterior environment')}.
CAMERA: Static camera composition. Zero camera movement.
STYLE: ${scriptType === 'dino' ? 'BBC Prehistoric Planet documentary realism. Photorealistic 8k 3D render.' : 'Photorealistic military documentary realism. Photorealistic 8k render.'}
NEGATIVES: text, logos, watermarks, cartoon, toy, monster.`,
          referenced_assets: refAssets,
        });
      }
    }
  }

  onProgress?.({ batch: totalBatches, totalBatches, scenesProcessed: enrichedScenes.length, totalScenes: enrichedScenes.length, done: true });

  return { prompts: allPromptResults };
}

// ─── Continue Scene ─────────────────────────────────────────────
export async function continueScene(apiKey, modelId, { sourceImage, direction = '', aspectRatio = '16:9', resolution = 'auto', characters = [], referenceImages = [], styleGuideJSON = null, additionalInstructions = '', constantLocationJSON = null, advancedConfig = {} }) {
  const ai = getAI(apiKey);

  const parts = [];

  // Task definition (from stable build)
  parts.push({ text: `**TASK:** Your goal is to identify the primary subjects (e.g., characters, animals, key objects) from the 'Source Image' and generate the NEXT FRAME in this scene's sequence.

**RULES:**
1.  **Subject Identification:** First, identify the primary subjects in the 'Source Image'. These subjects are the foundation for the new image.
2.  **User Prompt is King:** The 'User Prompt' is your primary instruction for how to modify the subjects and the scene.
3.  **Preservation by Default:** If the 'User Prompt' does NOT specify a change for a particular aspect of a subject, you MUST replicate that aspect from the 'Source Image' with high fidelity. The prompt's instructions take precedence.
4.  **Style Application:** The final image's artistic style MUST match the 'Style Guide' and 'Style Reference Images' if provided, otherwise match the source image's style.
5.  **Aspect Ratio:** The output image MUST strictly adhere to the specified aspect ratio.` });

  // Style guide
  if (styleGuideJSON) {
    parts.push({ text: typeof styleGuideJSON === 'string' ? styleGuideJSON : JSON.stringify(styleGuideJSON, null, 2) });
  }

  // Additional instructions
  if (additionalInstructions?.trim()) {
    parts.push({ text: `**ADDITIONAL INSTRUCTIONS:** You must also follow these instructions:\n${additionalInstructions}` });
  }

  // Constant location
  if (constantLocationJSON) {
    parts.push({ text: `[CONSTANT ENVIRONMENT/LOCATION ENFORCEMENT]:\n${typeof constantLocationJSON === 'string' ? constantLocationJSON : JSON.stringify(constantLocationJSON)}` });
  }

  // Source image
  parts.push({ text: `**SOURCE IMAGE:** This is the current frame. Generate the next frame in the sequence based on this.` });
  parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });

  // Style reference images
  if (referenceImages.length > 0) {
    parts.push({ text: `**STYLE REFERENCE IMAGES:** These images define the target artistic style. The final output must match this style.` });
    referenceImages.forEach(img => {
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
    });
  }

  // Character references (from stable build)
  if (characters.length > 0) {
    characters.forEach((character, index) => {
      const characterPrompt = `**CHARACTER REFERENCE #${index + 1} (Name: ${character.name}):** The following images define a character named "${character.name}". Use these references to maintain strict character consistency. If this character is in the source image, ensure their depiction maintains their identity.`;
      parts.push({ text: characterPrompt });
      parts.push({ inlineData: { mimeType: character.mimeType, data: character.base64 } });
    });
  }

  // Final prompt
  parts.push({ text: `**INSTRUCTIONS:**
1.  **USER PROMPT:** Create a new image of the subjects from the 'Source Image' based on this description: "${direction || 'Continue the scene naturally — show what happens next.'}"
2.  **ASPECT RATIO:** The final output image MUST be in a ${getAspectRatioDescription(aspectRatio)} aspect ratio.` });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };
  return trackCall('continueScene', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Grider ─────────────────────────────────────────────────────
export async function generateGrid(apiKey, modelId, { prompt, presetPrompt = '', sourceImage = null, characterRef = null, referenceImages = [], aspectRatio = '16:9', resolution = '1K', advancedConfig = {}, layout = null }) {
  const ai = getAI(apiKey);

  const parts = [];

  const is2x2 = layout === '2x2' || presetPrompt.includes('"2x2"') || presetPrompt.includes('2x2');
  const gridDesc = is2x2
    ? 'a symmetrical 2x2 professional multi-view studio photograph composed of 4 EQUAL-SIZED QUADRANTS (2 equal columns x 2 equal rows)'
    : 'a single 3x3 grid collage image (9 panels)';

  // Global Task & Role Definition
  parts.push({ text: `**GRID GENERATION TASK & IMAGE ROLE DEFINITIONS:**
You are generating ${gridDesc}.

IMAGE ROLES & HIERARCHY:
1. MAIN IMAGE TO GRID (PRIMARY SOURCE): This is the main image upon which the grid operation, camera angle variations, pose changes, asset reference views, or scene reconstruction MUST be performed. Recreate this subject, layout, and asset model across all grid panels.
2. CHARACTER / ASSET REFERENCE IMAGE (SECONDARY HELPER ONLY): If provided, these images serve ONLY as visual consistency and identity references to ensure the subject's face, geometry, design, colors, and features match correctly. Do NOT perform the grid operation on helper references itself — the grid MUST be performed on the target subject/scene.` });

  if (is2x2) {
    parts.push({ text: `**SYMMETRICAL 2x2 QUADRANT LAYOUT & PHOTOREALISM ENFORCEMENT:**
The generated image MUST be composed of EXACTLY 4 EQUAL-SIZED QUADRANTS arranged in a clean, symmetrical 2x2 grid (2 equal columns x 2 equal rows, split precisely at 50% horizontal and 50% vertical).
- Top-Left Quadrant (Quadrant 1): Top-Down / Overhead Plan View (0-degree top view looking down, front/nose of asset pointing UPWARDS, centered at uniform scale).
- Top-Right Quadrant (Quadrant 2): Three-Quarter (3/4) Isometric Perspective View (45-degree angle showing front, side, and top simultaneously with natural depth, facing front-left).
- Bottom-Left Quadrant (Quadrant 3): Direct Front Elevation View (Straight head-on eye-level view facing the camera directly, grounded on studio floor).
- Bottom-Right Quadrant (Quadrant 4): Side Elevation Profile View (Strict 90-degree lateral side profile view, front/nose facing LEFT, grounded on studio floor).

MANDATORY REALISM & RENDERING SPECIFICATIONS:
1. COMMERCIAL / DOCUMENTARY PHOTOGRAPHY REALISM (NO CGI / NO 3D RENDER): Extreme photorealism, 8K ultra-detailed camera capture. Real physical materials, authentic weathered paint, tangible metallic surfaces, cast-metal armor or chassis textures, realistic rubber tires/treads, physical glass reflections, and authentic panel lines. STRICT NO-CGI, NO-3D-RENDER, NO-BLENDER-VIEWPORT, NO-CARTOON, NO-ILLUSTRATION: The asset must look like a physical manufactured object photographed in a professional studio soundstage.
2. UNIFORM SCALE ACROSS ALL VIEWS: Render the subject at the exact same physical scale in all 4 quadrants (occupying ~80% of each quadrant box with balanced margins).
3. UNIVERSAL HARDWARE ACCURACY: Replicate the exact hardware from the reference images with 100% ground-truth accuracy. If military hardware, preserve authentic armor, ERA blocks, roof cages, and clean empty weapon pylons. If civilian or industrial, preserve authentic factory chassis, panel gaps, glass, wheels, and mechanical details.
4. SEAMLESS STUDIO CYCLORAMA (NO DRAWN BORDERS): All 4 quadrants must sit seamlessly against the exact same uniform neutral studio cyclorama with diffused softbox lighting and realistic grounded contact drop shadows. Do NOT draw black lines, frames, or divider bars — the views must align cleanly in the 4 quadrants so automated 50/50 cropping cuts without borders.
5. ZERO TEXT, NUMBERS & INSIGNIAS: Strip all national flags, emblems, roundels, unit insignias, tactical numbers (e.g. '08'), hull numbers, tail codes, letters, and typography. Camouflage and paint must be completely clean with zero numbers, zero letters, and zero text anywhere.` });
  }

  // Preset instruction
  if (presetPrompt) {
    parts.push({ text: `**PRESET INSTRUCTIONS:**\n${presetPrompt}` });
  }

  // User instruction
  if (prompt?.trim()) {
    parts.push({ text: `**USER INSTRUCTIONS:**\n${prompt}` });
  }

  // 1. Primary Source Image (Main Image to Grid)
  if (sourceImage) {
    if (is2x2) {
      parts.push({ text: `**MAIN IMAGE TO GRID (PRIMARY SOURCE ASSET):**
The following image contains the target hardware/asset object to replicate across all 4 quadrants of the 2x2 grid.
- Replicate the exact asset's physical geometry, proportions, hull, turret, chassis, fuselage, wings, propellers, armor blocks, cage/slat attachments, and camouflage from this image.
- DO NOT copy the sky, clouds, landscape, grass, or outdoor background from this source image! Place all 4 quadrants on a clean, seamless neutral grey studio cyclorama.` });
    } else {
      parts.push({ text: `**MAIN IMAGE TO GRID (PRIMARY SOURCE IMAGE):**
The following image is the primary source image to grid. Perform all panel/angle/pose variations on the scene and subjects shown in this image.` });
    }
    parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });
  }

  // 2. Character / Asset Reference Image (Secondary Helper Only)
  if (characterRef) {
    parts.push({ text: `**CHARACTER / ASSET REFERENCE IMAGE (SECONDARY HELPER ONLY):**
The following image is a reference helper.
- Use this image to lock the subject's exact identity, geometry, design, facial features, colors, or hardware details across all panels of the grid (${is2x2 ? '4' : '9'} panels).
- If the subject in the Main Image to Grid matches or differs from this reference, use this Reference to ensure exact visual identity and structural accuracy in the generated grid.
- CRITICAL: Do NOT generate a grid of this reference image itself — the grid MUST be performed on the MAIN IMAGE TO GRID above.` });
    parts.push({ inlineData: { mimeType: characterRef.mimeType, data: characterRef.base64 } });
  }

  // 3. Style / Asset Reference Images
  if (referenceImages.length > 0) {
    parts.push({ text: `**ADDITIONAL ASSET / STYLE REFERENCE IMAGES:** These images define the target subject's visual appearance, hardware design, colors, and art style. Match the visual design and details of these references.` });
    for (const ref of referenceImages) {
      parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
    }
  }

  // Final Execution Summary
  if (is2x2) {
    parts.push({ text: `**FINAL EXECUTION INSTRUCTION (STRICT PHOTOREALISTIC 2x2 MULTI-VIEW PHOTOGRAPH):**
Generate a single photorealistic 2x2 studio photograph containing EXACTLY 4 EQUAL QUADRANTS (2 columns x 2 rows, split at 50% horizontal and 50% vertical).
- MANDATORY QUADRANT COUNT: EXACTLY 4 QUADRANTS TOTAL (2 COLUMNS x 2 ROWS). DO NOT GENERATE A 3rd ROW. DO NOT GENERATE 6 PANELS. DO NOT GENERATE A 3x3 GRID. DO NOT REPEAT OR DUPLICATE ANY VIEWS.
- QUADRANT ASSIGNMENTS & HEADINGS:
  * Top-Left: Top-down / overhead plan view (front/nose of asset pointing up)
  * Top-Right: 3/4 Isometric perspective view (facing front-left)
  * Bottom-Left: Direct front elevation view (facing camera directly head-on)
  * Bottom-Right: 90-degree lateral side profile view (front/nose facing left)
- UNIFIED SCALE & PHOTOREALISM: Equal physical scale in all 4 views (~80% quadrant fill). Tangible physical materials, authentic paint, realistic reflections, and physical textures. ZERO CGI, ZERO 3D-render look, ZERO Blender viewport look.
- SEAMLESS STUDIO CYCLORAMA: Uniform neutral studio background with soft drop shadows and zero drawn border lines.
- CLEAN HARDWARE & NO TEXT: Strip ALL logos, roundels, insignias, flags, tactical numbers, letters, and typography completely.` });
  } else {
    parts.push({ text: `**FINAL EXECUTION INSTRUCTION:**
Generate the requested ${gridDesc} adhering to all preset constraints, user instructions, and aspect ratio (${aspectRatio}). Replicate the exact subject/asset shown in the MAIN IMAGE TO GRID and reference images across all panels from the requested camera angles. Under NO circumstances should any text, words, captions, labels, subtitles, numbers, or angle titles appear anywhere in or on the image panels.` });
  }

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };
  return trackCall('generateGrid', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}


// ─── Image Expansion (Outpainting) ──────────────────────────────
export async function expandImage(apiKey, modelId, { sourceImage, expandedCanvas, expandDirection = 'horizontal', prompt, aspectRatio = '16:9', resolution = 'auto', isSameRatio = false, advancedConfig = {} }) {
  const ai = getAI(apiKey);

  // Build direction-specific text
  const directionText = {
    'horizontal': 'to the LEFT and RIGHT sides',
    'vertical':   'ABOVE and BELOW',
    'zoom-out':   'in ALL directions (zoom out)',
  }[expandDirection] || 'as needed';

  const parts = [];

  if (isSameRatio) {
    // ── Zoom-Out mode: same aspect ratio, reveal more scene ──
    parts.push({ text: `**TASK: IMAGE ZOOM-OUT / OUTPAINTING**

You are given TWO images of the SAME scene:
1. **ORIGINAL IMAGE** — The clean source image.
2. **EXPANDED CANVAS** — A larger canvas showing the original image centered with solid gray (#808080) padding around the edges. The gray areas indicate WHERE you must generate new content.

**YOUR MISSION:**
1. PRESERVE the original image content in the center. It must remain clearly recognizable and unchanged.
2. FILL the gray (#808080) padded areas ${directionText} with new content that seamlessly extends the scene.
3. Generate content as if the camera zoomed out / pulled back to reveal more of the surrounding environment.
4. Match perspective, lighting, color temperature, art style, and level of detail exactly.
5. The result must look like ONE cohesive image — no visible seams or boundaries.

Output at ${getAspectRatioDescription(aspectRatio)} aspect ratio.` });
  } else {
    // ── Ratio-Change mode: expand to fill new aspect ratio ──
    parts.push({ text: `**TASK: IMAGE EXPANSION (OUTPAINTING)**

You are given TWO images of the SAME scene:
1. **ORIGINAL IMAGE** — The clean source image at its original aspect ratio.
2. **EXPANDED CANVAS** — A canvas at the TARGET aspect ratio (${getAspectRatioDescription(aspectRatio)}) showing the original image centered with solid gray (#808080) padding on the edges that need expansion. The gray areas are exactly WHERE you must generate new content.

**YOUR MISSION:**
1. PRESERVE the original image content exactly where it is positioned. Do not crop, distort, or reinterpret the existing content.
2. FILL the gray (#808080) padded areas (${directionText}) with new content that seamlessly continues the scene.
3. Seamlessly extend: environment, landscape, architecture, objects, textures, and any partially visible elements.
4. Match perspective, vanishing points, lighting direction, shadows, color temperature, art style, and detail level perfectly.
5. Maintain consistent horizon line, sky gradients, ground planes, etc.
6. There must be ZERO visible boundary between original and generated content.

Think of this as the photographer using a wider lens to capture more of the exact same scene at the exact same moment.

Output at ${getAspectRatioDescription(aspectRatio)} aspect ratio.` });
  }

  // Image 1: Original clean source
  parts.push({ text: `**ORIGINAL IMAGE (preserve this content):**` });
  parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });

  // Image 2: Expanded canvas showing WHERE to generate
  if (expandedCanvas) {
    parts.push({ text: `**EXPANDED CANVAS (fill the gray #808080 areas with new content):**` });
    parts.push({ inlineData: { mimeType: expandedCanvas.mimeType, data: expandedCanvas.base64 } });
  }

  // Optional user content guidance
  if (prompt?.trim()) {
    parts.push({ text: `**CONTENT GUIDANCE for the expanded areas:** ${prompt}` });
  }

  // Final instruction
  parts.push({ text: `Output the complete expanded image at ${getAspectRatioDescription(aspectRatio)} aspect ratio. The result must look like one cohesive, naturally composed image with no visible seams.` });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };

  console.log('[expandImage]', isSameRatio ? 'Zoom-out' : 'Ratio expansion', '| direction:', expandDirection, '| target:', aspectRatio, '| config:', JSON.stringify(requestPayload.config));

  try {
    const result = await trackCall('expandImage', modelId, requestPayload, async () => {
      const response = await withRetry(() => ai.models.generateContent(requestPayload));
      return { ...extractImageFromResponse(response), apiPayload: requestPayload };
    });
    return result;
  } catch (err) {
    console.error('[expandImage] API Error:', err);
    const msg = err?.message || err?.toString() || 'Unknown error';
    throw new Error(`Gemini API (after retries): ${msg}`);
  }
}

// ─── Upscale (hardcoded Pro, configurable resolution) ─────────────
export async function upscaleNanobananaPro(apiKey, modelId, sourceImage, aspectRatio = '1:1', resolution = '4K') {
  const ai = getAI(apiKey);

  const parts = [];
  // Strict minimal payload (from stable build line 853)
  parts.push({ text: 'Regenerate this image faithfully 1:1 in higher quality. Do not add or remove elements. Only upscale.' });
  parts.push({ inlineData: { mimeType: sourceImage.mimeType || 'image/png', data: sourceImage.base64 } });

  const upscalePayload = {
    model: 'gemini-3-pro-image-preview',
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: {
        aspectRatio: aspectRatio,
        imageSize: resolution,
      },
    },
  };
  return trackCall('upscaleNanobananaPro', 'gemini-3-pro-image-preview', upscalePayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(upscalePayload));
    return extractImageFromResponse(response);
  });
}

// ─── Reimagine (from stable build, new feature) ──────────────────
export async function reimagineImage(apiKey, modelId, { sourceImage, originalPrompt, aspectRatio = '16:9', resolution = 'auto', advancedConfig = {} }) {
  const ai = getAI(apiKey);

  const parts = [];
  parts.push({ text: `**TASK:** Reimagine and improve the attached source image based on the original prompt. Fix any anatomical errors, improve lighting, and enhance details while maintaining the original composition and style.` });
  parts.push({ text: `**ORIGINAL PROMPT:** ${originalPrompt}` });
  parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.base64 } });

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };
  return trackCall('reimagineImage', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Script Writer (existing) ───────────────────────────────────
export async function generateVlogScript(apiKey, creature, creatureInfo, referenceScript, model = 'gemini-3-flash-preview') {
  const ai = getAI(apiKey);
  const prompt = `You are an expert YouTube scriptwriter specializing in realistic wildlife vlogs.
Write a highly realistic, first-person YouTube vlog script. The premise is: what if "${creature}" came into OUR real world as a newly discovered biological animal. This is NOT a "what if we are in the Pokémon universe" scenario. It is strictly OUR real Earth where this creature happens to exist.

CRITICAL RULES:
1. AVOID the word "Pokémon" entirely. DO NOT mention it. Use "creature," "animal," "species," or "${creature}."
2. NEVER mention places, regions, characters, or lore from the Pokémon universe (e.g., no Kanto, no Pokédex, no professors).
3. Do not rely heavily on the provided creature info if it conflicts with real-world physics or biology, as that is universe lore. Adapt it minimally and realistically into actual wildlife biology.
4. Length Requirement: The script MUST be a long-form vlog, approximately 1400 to 2000 words.
5. Output ONLY raw spoken voiceover. No camera angles, no [SFX], no labels. Just the script.

CREATURE: ${creature}
INFO: ${creatureInfo}
${referenceScript ? `REFERENCE SCRIPT (Mimic this tone & style):\n---\n${referenceScript}\n---` : ''}

STEP 1: Research and brainstorm the creature's realistic real-world biological adaptation (do not use anime/game lore).
STEP 2: Write the full 1400-2000 word vlog script directly.`;

  const payload = {
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          researchAndConcept: { type: Type.STRING },
          script: { type: Type.STRING },
        },
        required: ['researchAndConcept', 'script'],
      },
      temperature: 0.9,
    },
  };
  return trackCall('generateVlogScript', model, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return JSON.parse(response.text);
  });
}

// ─── Script Writer from Premise ─────────────────────────────────
export async function generateVlogScriptFromPremise(apiKey, premise, referenceScript, model = 'gemini-3-flash-preview') {
  const ai = getAI(apiKey);
  const prompt = `You are an expert YouTube scriptwriter specializing in realistic wildlife vlogs about fictional creatures in the real world.

The user has given you a PREMISE — a script idea. Your job is to take this premise and write a full, highly realistic, first-person YouTube vlog script based on it.

PREMISE:
---
${premise}
---

CRITICAL RULES:
1. AVOID the word "Pokémon" entirely. DO NOT mention it. Use "creature," "animal," "species," or the creature's actual name.
2. NEVER mention places, regions, characters, or lore from the Pokémon universe (e.g., no Kanto, no Pokédex, no professors).
3. The setting is strictly OUR real Earth. These creatures exist as real biological animals in our world.
4. Do not rely on anime/game lore for biology. Adapt the creature's traits realistically — real-world physics, real-world biology.
5. Length Requirement: The script MUST be a long-form vlog, approximately 1400 to 2000 words.
6. Output ONLY raw spoken voiceover. No camera angles, no [SFX], no labels. Just the script.
7. The script should feel like a genuine YouTube wildlife/nature vlog — personal, immersive, with real locations and realistic scenarios.

${referenceScript ? `REFERENCE SCRIPT (Mimic this tone & style):\n---\n${referenceScript}\n---` : ''}

STEP 1: Analyze the premise. Identify the creature(s), setting, and story arc. Research and brainstorm realistic biological details and how this scenario would play out in the real world.
STEP 2: Write the full 1400-2000 word vlog script directly based on the premise.`;

  const payload = {
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          researchAndConcept: { type: Type.STRING },
          script: { type: Type.STRING },
        },
        required: ['researchAndConcept', 'script'],
      },
      temperature: 0.9,
    },
  };
  return trackCall('generateVlogScriptFromPremise', model, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return JSON.parse(response.text);
  });
}

export async function editVlogScript(apiKey, fullScript, instruction, selectedText, model = 'gemini-3-flash-preview') {
  const ai = getAI(apiKey);
  const isPartial = selectedText?.trim().length > 0;
  const prompt = isPartial
    ? `Expert script editor. You have the full script context below, but you must rewrite ONLY the selected portion.
FULL SCRIPT CONTEXT:
---
${fullScript}
---
SELECTED PORTION TO REWRITE:
---
${selectedText}
---
INSTRUCTION: "${instruction}"

RULES: 
1. The premise is real wildlife in OUR real world.
2. NEVER use the word "Pokémon", and NEVER mention fantasy regions or lore.
3. Output ONLY the raw rewritten replacement text for the selected portion. No intro, no markdown blocks.`
    : `Expert script editor. 
SCRIPT:
---
${fullScript}
---
INSTRUCTION: "${instruction}"

RULES:
1. The premise is real wildlife in OUR real world.
2. NEVER use the word "Pokémon", and NEVER mention fantasy regions or lore.
3. Keep the length around 1400-2000 words.
4. Output ONLY the raw rewritten voiceover. No intro, no markdown blocks.`;

  const payload = { model, contents: prompt, config: { temperature: 0.7 } };
  return trackCall('editVlogScript', model, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text;
  });
}

// ─── Beat Splitter Prompt Gen (existing) ────────────────────────
export async function generateBeatPrompts(apiKey, fullScript, beats, beatIndices, customInstructions) {
  const ai = getAI(apiKey);
  const all = {};
  for (let i = 0; i < beatIndices.length; i += 10) {
    const batch = beatIndices.slice(i, i + 10).map(idx => ({ index: idx, text: beats[idx] }));
    const prompt = `Expert visual prompt writer for AI image generators.
FULL SCRIPT:\n---\n${fullScript}\n---
BEATS:\n${batch.map(b => `[Beat ${b.index}]: "${b.text}"`).join('\n')}
RULES: Simple descriptive prompts. Avoid complex cinematic terms. No humans if possible; if required, legs/back only, NO FACES. No "Pokémon". Focus on environment and creatures.
${customInstructions ? `ADDITIONAL: ${customInstructions}` : ''}
Return JSON array of {index, prompt}.`;

    const batchPayload = {
      model: 'gemini-3-flash-preview', contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { index: { type: Type.INTEGER }, prompt: { type: Type.STRING } }, required: ['index', 'prompt'] } },
        temperature: 0.8,
      },
    };
    const batchResult = await trackCall('generateBeatPrompts', 'gemini-3-flash-preview', batchPayload, async () => {
      const response = await withRetry(() => ai.models.generateContent(batchPayload));
      return JSON.parse(response.text);
    });
    for (const item of batchResult) all[item.index] = item.prompt;
  }
  return all;
}

// ─── Prompter Tab Functions ────────────────────────────────────

/**
 * List available Gemini models that support generateContent with vision input.
 * Dynamically fetches from the API and filters out non-text models.
 */
export const DEFAULT_GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', displayName: 'gemini-3.8-flash', costTier: 'cheap' },
  { id: 'gemini-3.7-flash', displayName: 'gemini-3.7-flash', costTier: 'cheap' },
  { id: 'gemini-3.6-flash', displayName: 'gemini-3.6-flash', costTier: 'cheap' },
  { id: 'gemini-3.6-flash-lite', displayName: 'gemini-3.6-flash-lite', costTier: 'cheap' },
  { id: 'gemini-3.5-flash', displayName: 'gemini-3.5-flash', costTier: 'cheap' },
  { id: 'gemini-3.5-flash-lite', displayName: 'gemini-3.5-flash-lite', costTier: 'cheap' },
  { id: 'gemini-3.1-pro-preview', displayName: 'gemini-3.1-pro-preview', costTier: 'moderate' },
  { id: 'gemini-3.1-flash-lite', displayName: 'gemini-3.1-flash-lite', costTier: 'cheap' },
  { id: 'gemini-2.5-flash', displayName: 'gemini-2.5-flash', costTier: 'cheap' },
  { id: 'gemini-2.5-pro', displayName: 'gemini-2.5-pro', costTier: 'moderate' },
  { id: 'gemini-2.5-flash-lite', displayName: 'gemini-2.5-flash-lite', costTier: 'cheap' },
  { id: 'gemini-1.5-pro', displayName: 'gemini-1.5-pro', costTier: 'moderate' },
  { id: 'gemini-1.5-flash', displayName: 'gemini-1.5-flash', costTier: 'cheap' },
];

export async function listAvailableModels(apiKey) {
  const models = [...DEFAULT_GEMINI_MODELS];

  if (!apiKey) return models;

  try {
    const ai = getAI(apiKey);
    const pager = await ai.models.list();
    const fetched = [];
    const EXCLUDE = ['embedding', 'embed-', 'aqa', 'tts', 'audio', 'imagen', 'veo', 'live', 'image-preview', 'pro-image', 'text-bison', 'chat-bison', 'codechat', 'code-', 'learnlm', 'gemini-1.0', 'gemini-1.5-flash-8b', 'robotics', 'computer-use', 'deep-research', 'antigravity', 'lyria'];

    for (const model of pager) {
      const id = (model.name || '').replace('models/', '');
      if (!id.startsWith('gemini-')) continue;
      if (EXCLUDE.some(p => id.toLowerCase().includes(p))) continue;

      const pricing = getModelPricing(id);
      const outputPer1M = pricing?.outputPer1M ?? null;
      let costTier = 'unknown';
      if (outputPer1M !== null) {
        if (outputPer1M <= 1.0) costTier = 'cheap';
        else if (outputPer1M <= 4.0) costTier = 'moderate';
        else costTier = 'expensive';
      }

      fetched.push({
        id,
        displayName: model.displayName || id,
        description: model.description || '',
        costTier,
        inputPer1M: pricing?.inputPer1M ?? null,
        outputPer1M,
      });
    }

    // Merge fetched with default models, maintaining defaults at top
    for (const m of fetched) {
      if (!models.some(existing => existing.id === m.id)) {
        models.push(m);
      }
    }
  } catch (e) {
    console.warn('[Prompter] Using default model list:', e.message);
  }

  return models;
}

function sanitizeVideoPromptOutput(rawText) {
  if (!rawText || typeof rawText !== 'string') return rawText;
  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return rawText;
    
    const obj = JSON.parse(jsonMatch[0]);
    let modified = false;

    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'string') {
        let cleanVal = val;
        if (cleanVal.length > 1200) {
          cleanVal = cleanVal.slice(0, 1200);
          modified = true;
        }
        // Deduplicate repeated sentences
        const sentences = cleanVal.split(/(?<=[.?!])\s+/);
        const uniqueSentences = [];
        const seen = new Set();
        for (const s of sentences) {
          const norm = s.trim().toLowerCase();
          if (norm.length > 10 && seen.has(norm)) {
            modified = true;
            continue;
          }
          if (norm.length > 10) seen.add(norm);
          uniqueSentences.push(s);
        }
        cleanVal = uniqueSentences.join(' ');
        obj[key] = cleanVal;
      }
    }

    if (modified) {
      console.warn('[gemini] Sanitized repetitive video prompt payload');
      const cleanJson = JSON.stringify(obj, null, 2);
      return rawText.includes('```json') ? `\`\`\`json\n${cleanJson}\n\`\`\`` : cleanJson;
    }
  } catch (err) {
    // If parsing fails, return raw text
  }
  return rawText;
}

export async function generateVideoPrompt(apiKey, {
  scriptType = 'military',
  modelId = 'gemini-3.6-flash',
  imageBase64,
  imageMimeType = 'image/png',
  lastFrameBase64,
  lastFrameMimeType,
  voiceover = '',
  blueprint = '',
  notes = '',
  sceneId = '',
  generationType = 'first_frame', // 'first_frame' | 'first_last_frame' | 'ingredients'
  jsonOnly = false, // When true, output structured JSON only (no plain text)
} = {}) {
  const ai = getAI(apiKey);

  const militaryVideoSystemPrompt = `You are a military documentary VIDEO prompt writer. You analyze a generated first-frame image and the script context, then produce a structured video generation prompt for an 8-second clip.

CRITICAL — DESCRIBE WHAT YOU SEE:
Look at the provided image carefully. Describe the EXACT subjects, positions, colors, materials, composition, lighting you see. Do NOT assume or invent details not visible in the image. The video prompt must maintain 100% visual consistency with this image.

GENERATION TYPES:
- "first_frame": The image is the starting frame. The video plays FORWARD from it.
- "first_last_frame": Two images provided (start state → end state). The video transitions between them.
- "ingredients": Multiple reference images combined. The model blends elements from all of them.

MANNEQUIN FREEZE RULE — include when ANY mannequin/person is visible:
"ABSOLUTE FREEZE RULE: Everything in the scene is completely frozen in time. The mannequins do not move, walk, blink, or breathe. No movement of clothing, gear, or weapons. The ground and background stay perfectly static."
Camera for mannequin shots: "Minimal camera movement."
Only override if user explicitly requests motion — then: ONE action, crawling speed, "move forward" only.

MOTION RULES:
- Default: EVERYTHING FROZEN. Camera provides the only motion.
- Direction: ALWAYS "move forward" — never "away from camera", "toward camera", "backward". The model has poor spatial reasoning.
- Speed: ALWAYS "crawling speed" / "barely perceptible". The model accelerates over 8 seconds — always undershoot.
- Even if the script says "sprinting" → prompt as "slow trudge at crawling speed"
- "Either all move or none move" — don't mix moving vehicles with static mannequins
- ONE action per 8-second clip. Never multiple simultaneous actions.

CONSISTENCY LOCK — MANDATORY in every video prompt:
Name SPECIFIC elements that must remain unchanged: exact vehicle shapes, turret angles, mannequin poses, architectural geometry, color palette, lighting direction, background layout. The model tends to morph/drift — fight this with explicit locks.

CATEGORY-SPECIFIC VIDEO RULES:
- Aircraft: Lock count, trajectory. Must fly forward in nose direction. No hover, no freeze mid-air, no sideways slide. No crash/fireball unless requested.
- Helicopters: If damaged → localized sparks + continued flight only. No explosions.
- Vehicles: Move forward at crawling speed ONLY. Lock turret angles, barrel positions. No fast movement, no turret rotation unless specified.
- Screens: If black → stay completely black. If glitching → ONLY screen content glitches.
- Particles: Avoid by default. If needed: small, localized, brief.
- Blackout scenes: Same night throughout — no timelapse, no day/night transition. No traffic, no headlights. Only electric lights change.

CATEGORY-SPECIFIC NEGATIVE BLOCKS — use the appropriate set:
- People scenes: No real human skin, no real eyes, no facial expressions, no skin texture, no mask removal, balaclava stays on throughout, mannequins must remain plastic throughout, no fast movement, no morphing, no extra people.
- Vehicle/aircraft scenes: No vehicle shape changes, no new vehicles appearing, no fast movement, no turret rotation unless specified, no firing unless specified, no morphing, no extra vehicles.
- Weapon/explosion scenes: No new explosions beyond specified, no morphing, no new vehicles/people, no unnecessary particles.
- Environment/structure scenes: No building changes, no new structures, no morphing, no people, no vehicles.

PRODUCTION STYLE — documentary realism, practical production logic:
- Stability over spectacle, continuity over drama
- Low people count: 1–2 ideal, 3–4 max
- When the script says "dozens", "massive wave", "hundreds" → the image already simplified this. Do NOT add more subjects than visible in the first frame.
- ONE action per 8-second clip — never multiple simultaneous actions
- Never render chaos — the model cannot handle it

EXACT OUTPUT FORMAT (JSON):

{
  "scene_id": "[from input]",
  "generation_type": "[first_frame | first_last_frame | ingredients]",
  "consistency_lock": "CRITICAL: Maintain 100% visual consistency with the first frame for the entire 8 seconds. [LIST specific elements] must remain identical. Do NOT morph, add, or remove [specifics].",
  "subject": "[What IS in the image — describe FROM the image, not assumed]",
  "action": "[What happens — from script voiceover. Default: frozen/static. If motion: 'move forward at crawling speed']",
  "mannequin_freeze": "[Include ABSOLUTE FREEZE RULE if people visible. Max 30 words. Leave empty if no people]",
  "camera": "[Default: 'Static shot. Zero camera movement.' OR 'Minimal camera movement']",
  "style": "Photorealistic war documentary. [specific mood from script]",
  "composition": "As seen in first frame — [exact layout description from image]",
  "ambiance": "[lighting, colors, atmosphere from the image]",
  "duration": "8s",
  "aspect_ratio": "16:9",
  "negatives": "[Category-specific negatives]. No morphing. No text, no logos, no UI."
}

${jsonOnly ? 'Output ONLY the JSON object. No plain text, no explanation, no markdown. Just the raw JSON.' : 'ALSO output a plain text version of the prompt above the JSON, formatted as a single cohesive paragraph that the video model can use directly.'}

HARD RULES:
- Read the SCRIPT (voiceover + blueprint) to understand WHAT HAPPENS — but describe subjects from the IMAGE
- The image is the ground truth for appearance. The script is the ground truth for action.
- If the voiceover describes a sequence → pick one moment. The clip is only 8 seconds.
- Static camera by default. Camera drift causes scene morphing.
- Masks/balaclavas NEVER come off during video
- No public figure names — use generic descriptors ("a military commander", "a political leader"). NEVER use real names of political or military leaders.
- ABSOLUTE ANTI-REPETITION: DO NOT repeat sentences or loop text inside any JSON field. Keep every string value concise and under 60 words.`;

  const dinoVideoSystemPrompt = `You are a senior 3D dinosaur documentary VIDEO prompt writer for a photorealistic series in the style of BBC Prehistoric Planet and Walking with Dinosaurs. You analyze a generated first-frame keyframe image and the script context, then produce a structured video generation prompt for an 8-second video clip designed for video generation models (Kling, Luma, LTX, Hunyuan).

CRITICAL — DESCRIBE WHAT YOU SEE IN THE KEYFRAME IMAGE:
Look at the provided image carefully. Describe the EXACT dinosaur species, posture, scale, vegetation, terrain, water surfaces, and lighting visible in the first frame. Maintain 100% visual consistency with this image.

DOCUMENTARY CREATURE MOTION RULES (STABILITY & SLOW NATURAL BEHAVIOR):
1. MINIMAL CREATURE MOTION — Undershoot all movement! Video models accelerate over 8 seconds and morph animals if given too much action.
   - DEFAULT: Minimal subtle creature micro-behavior. The camera movement provides the primary motion.
   - Allowed creature micro-movements: slow throat dewlap pulsation, subtle nostril flaring / rhythmic breathing, slow eye blinking, minor tail tip sway, slow head turn at crawling speed.
   - If walking / swimming: "slow deliberate stride at crawling speed" or "slow graceful tail stroke at crawling speed".
   - NEVER use words like "sprinting", "charging", "leaping", "snapping quickly". Always scale back to "slow, heavy, deliberate micro-movement".

2. ANATOMICAL LOCK (PREHISTORIC CREATURES):
   - Spine posture MUST remain horizontal parallel to the ground throughout the 8-second clip (no upright kangaroo morphing).
   - Theropod forelimbs MUST maintain inward-facing non-pronated palms (no "bunny hands" morphing).
   - Prehistoric skin integument (pebbled scales, osteoderm armor, proto-feathers) must remain locked without shape-shifting or smoothing out into rubber.

3. HUMAN MANNEQUIN FREEZE RULE (HISTORICAL & MUSEUM SCENES):
   - When any mannequin figure (1970s Jack Horner paleontologist, 1910s expedition crew, or museum visitors) is visible:
   - "ABSOLUTE MANNEQUIN FREEZE RULE: The white plastic display mannequin is completely frozen in time. The mannequin figure does not walk, blink, move facial features, or shift its rigid plastic body. Clothes and gear stay locked."
   - Camera for mannequin shots: "Slow micro-dolly pan or slow tracking shot around the frozen mannequin and fossil mount."

4. CAMERA & CINEMATOGRAPHY (PRIMARY SOURCE OF MOTION):
   - BBC wildlife documentary style camera vectors:
     - "Slow ground-water level 24mm tracking shot moving smoothly forward along the riverbank."
     - "Slow 360-degree turntable orbit around the stationary dinosaur."
     - "Macro snout tracking shot pushing in slowly toward the nostrils."
     - "Split-level water camera sliding forward across the surface."
   - Direction: ALWAYS "move forward" (never "backward" or "away from camera").
   - Speed: ALWAYS "crawling speed" / "barely perceptible smooth dolly".

5. 3D X-RAY & MATRIX SCENES:
   - "3D X-Ray" shots: Camera dollies slowly through the skeletal cutaway with neon cyan accent lines showing internal bone density. The skeleton remains static.
   - "3D Matrix-Style" shots: High-speed bullet-time slow-motion freeze. Water droplets and suspended air particles remain frozen in mid-air while camera orbits smoothly.

6. MANDATORY CONSISTENCY LOCK:
   Lock exact species anatomical proportions, scale relative to trees/landscape, skin scale texture, background vegetation, lighting direction, and camera trajectory.

7. CATEGORY-SPECIFIC NEGATIVE BLOCKS:
   - Creature scenes: No upright kangaroo posture, no pronated hands, no bunny hands, no fast movement, no body shape morphing, no extra legs/heads appearing, no sudden cuts, no shaky camera, no text, no watermarks.
   - Human/Mannequin scenes: No mannequin facial movement, no skin texture, no real human skin, no mask removal, no plastic body warping, no extra people.`;

  const videoSystemPrompt = scriptType === 'dino' ? dinoVideoSystemPrompt : militaryVideoSystemPrompt;

  const imageParts = [
    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
  ];
  if (generationType === 'first_last_frame' && lastFrameBase64) {
    imageParts.push({ inlineData: { mimeType: lastFrameMimeType || 'image/png', data: lastFrameBase64 } });
  }

  const contextLines = [];
  if (sceneId) contextLines.push(`Scene ID: ${sceneId}`);
  contextLines.push(`Generation type: ${generationType}`);
  if (voiceover) contextLines.push(`Voice Over: ${voiceover}`);
  if (blueprint) contextLines.push(`Animation Blueprint: ${blueprint}`);
  if (notes) contextLines.push(`Reference / Notes: ${notes}`);

  const userPrompt = `Analyze the provided image${imageParts.length > 1 ? 's' : ''} and generate a video prompt.

SCRIPT CONTEXT:
${contextLines.join('\n')}

Look at the image carefully. Describe what you SEE. Then produce the video prompt ${jsonOnly ? '(JSON only)' : '(plain text + JSON)'} following the rules above.`;

  const payload = {
    model: modelId,
    contents: [
      {
        role: 'user',
        parts: [
          { text: videoSystemPrompt + '\n\n' + userPrompt },
          ...imageParts,
        ],
      },
    ],
    config: {
      temperature: 0.3,
      maxOutputTokens: 2048,
      ...(jsonOnly ? {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            scene_id: { type: 'STRING', description: 'Scene ID number' },
            generation_type: { type: 'STRING', description: 'first_frame | first_last_frame | ingredients' },
            consistency_lock: { type: 'STRING', description: 'Concise list of visual elements to lock. Max 60 words.' },
            subject: { type: 'STRING', description: 'Concise description of subject visible in image. Max 60 words.' },
            action: { type: 'STRING', description: 'Action from script voiceover. Default: static/frozen. Max 50 words.' },
            mannequin_freeze: { type: 'STRING', description: 'Concise 1-2 sentence freeze rule if mannequins/people are visible. Max 30 words.' },
            camera: { type: 'STRING', description: 'Camera movement description. Max 30 words.' },
            style: { type: 'STRING', description: 'Photorealistic war documentary style. Max 30 words.' },
            composition: { type: 'STRING', description: 'Composition layout description from image. Max 50 words.' },
            ambiance: { type: 'STRING', description: 'Lighting and atmosphere description. Max 30 words.' },
            duration: { type: 'STRING', description: '8s' },
            aspect_ratio: { type: 'STRING', description: '16:9' },
            negatives: { type: 'STRING', description: 'Category-specific negative prompt block. Max 60 words.' },
          },
          required: ['scene_id', 'generation_type', 'subject', 'action', 'camera', 'style', 'negatives'],
        },
      } : {}),
    },
  };

  return trackCall('generateVideoPrompt', modelId, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    const raw = response.text || '';
    return sanitizeVideoPromptOutput(raw);
  });
}

// Refine a generated video prompt JSON object based on user input and chat history
export async function refineVideoPrompt(apiKey, {
  modelId = 'gemini-2.5-flash',
  imageBase64,
  imageMimeType = 'image/png',
  voiceover = '',
  blueprint = '',
  notes = '',
  sceneId = '',
  generationType = 'first_frame',
  currentPrompt,
  chatHistory = [],
  userMessage,
} = {}) {
  const ai = getAI(apiKey);

  const videoSystemPrompt = `You are a military documentary VIDEO prompt writer. You refine a video prompt JSON object based on the user's instructions while keeping it consistent with the image and script context.

Return a JSON object with the exact same structure as the input prompt. Keep every field value concise and under 60 words. DO NOT repeat sentences or loop text inside any JSON field.`;

  const imageParts = [
    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
  ];

  const contextLines = [];
  if (sceneId) contextLines.push(`Scene ID: ${sceneId}`);
  contextLines.push(`Generation type: ${generationType}`);
  if (voiceover) contextLines.push(`Voice Over: ${voiceover}`);
  if (blueprint) contextLines.push(`Animation Blueprint: ${blueprint}`);
  if (notes) contextLines.push(`Reference / Notes: ${notes}`);

  const contents = [];

  // Initial generation context
  contents.push({
    role: 'user',
    parts: [
      { text: `Analyze the provided image and generate a video prompt.\n\nSCRIPT CONTEXT:\n${contextLines.join('\n')}` },
      ...imageParts,
    ],
  });

  contents.push({
    role: 'model',
    parts: [{ text: currentPrompt }],
  });

  // Include conversational turns
  for (const turn of chatHistory) {
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    });
  }

  // Refinement instruction
  contents.push({
    role: 'user',
    parts: [{ text: `Update the prompt based on this request: ${userMessage}\n\nReturn ONLY the complete updated JSON object. No explanations, no markdown formatting.` }],
  });

  const payload = {
    model: modelId,
    systemInstruction: videoSystemPrompt,
    contents,
    config: {
      temperature: 0.3,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          scene_id: { type: 'STRING', description: 'Scene ID' },
          generation_type: { type: 'STRING', description: 'first_frame | first_last_frame | ingredients' },
          consistency_lock: { type: 'STRING', description: 'Concise list of visual elements to lock. Max 60 words.' },
          subject: { type: 'STRING', description: 'Concise description of subject visible in image. Max 60 words.' },
          action: { type: 'STRING', description: 'Action from script voiceover. Default: static/frozen. Max 50 words.' },
          mannequin_freeze: { type: 'STRING', description: 'Concise 1-2 sentence freeze rule if mannequins/people are visible. Max 30 words.' },
          camera: { type: 'STRING', description: 'Camera movement description. Max 30 words.' },
          style: { type: 'STRING', description: 'Photorealistic war documentary style. Max 30 words.' },
          composition: { type: 'STRING', description: 'Composition layout description from image. Max 50 words.' },
          ambiance: { type: 'STRING', description: 'Lighting and atmosphere description. Max 30 words.' },
          duration: { type: 'STRING', description: '8s' },
          aspect_ratio: { type: 'STRING', description: '16:9' },
          negatives: { type: 'STRING', description: 'Category-specific negative prompt block. Max 60 words.' },
        },
        required: ['scene_id', 'generation_type', 'subject', 'action', 'camera', 'style', 'negatives'],
      },
    },
  };

  return trackCall('refineVideoPrompt', modelId, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text || '';
  });
}

// ─── Batch Video Prompt Generation ──────────────────────────────
// Takes an array of scenes (each with image + script context) and
// produces video prompts for all of them sequentially.
export async function generateVideoPromptBatch(apiKey, {
  scenes = [],
  modelId = 'gemini-2.5-flash',
  onProgress,
} = {}) {
  const results = [];
  const total = scenes.length;

  for (let i = 0; i < total; i++) {
    const scene = scenes[i];
    onProgress?.({ current: i + 1, total, sceneId: scene.sceneId || `${i + 1}`, status: 'processing' });

    try {
      const prompt = await generateVideoPrompt(apiKey, {
        modelId,
        imageBase64: scene.imageBase64,
        imageMimeType: scene.imageMimeType || 'image/png',
        lastFrameBase64: scene.lastFrameBase64,
        lastFrameMimeType: scene.lastFrameMimeType,
        voiceover: scene.voiceover || '',
        blueprint: scene.blueprint || '',
        notes: scene.notes || '',
        sceneId: scene.sceneId || `${i + 1}`,
        generationType: scene.generationType || 'first_frame',
      });

      results.push({
        sceneId: scene.sceneId || `${i + 1}`,
        status: 'success',
        prompt,
      });
    } catch (err) {
      results.push({
        sceneId: scene.sceneId || `${i + 1}`,
        status: 'error',
        error: err.message || 'Unknown error',
      });
    }
  }

  onProgress?.({ current: total, total, status: 'done' });

  return {
    total,
    succeeded: results.filter(r => r.status === 'success').length,
    failed: results.filter(r => r.status === 'error').length,
    results,
  };
}

export async function generatePromptFromImage(apiKey, { modelId, systemPrompt, imageBase64, imageMimeType, extraImages = [] }) {
  const ai = getAI(apiKey);
  const activeModel = resolveModelId(modelId);

  const imageParts = [
    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
    ...extraImages.map(img => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } })),
  ];
  const imageCount = 1 + extraImages.length;
  const instruction = imageCount > 1
    ? `\n\nAnalyze the following ${imageCount} images together as a group and generate a single unified prompt/output as instructed above.`
    : '\n\nAnalyze the following image and generate the prompt/output as instructed above.';

  const payload = {
    model: activeModel,
    contents: [
      {
        role: 'user',
        parts: [
          { text: systemPrompt + instruction },
          ...imageParts,
        ],
      },
    ],
    config: {
      temperature: 0.7,
    },
  };

  return trackCall('generatePrompt', activeModel, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text || '';
  });
}

/**
 * Refine a prompt via multi-turn conversation.
 * Sends: system prompt + image + full conversation history + user's refinement instruction.
 * @param {string} apiKey
 * @param {string} modelId
 * @param {{ base64: string, mimeType: string }} image
 * @param {string} systemPrompt - The preset system instructions
 * @param {string} currentPrompt - The current generated prompt
 * @param {Array<{ role: string, text: string }>} chatHistory - Previous chat turns
 * @param {string} userMessage - The user's refinement instruction
 * @returns {Promise<string>} The refined prompt text
 */
export async function refinePrompt(apiKey, { modelId, systemPrompt, imageBase64, imageMimeType, extraImages = [], currentPrompt, chatHistory, userMessage }) {
  const ai = getAI(apiKey);
  const activeModel = resolveModelId(modelId);

  const imageParts = [
    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
    ...extraImages.map(img => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } })),
  ];
  const imageCount = 1 + extraImages.length;
  const instruction = imageCount > 1
    ? `\n\nAnalyze the following ${imageCount} images together as a group and generate a single unified prompt/output as instructed above.`
    : '\n\nAnalyze the following image and generate the prompt/output as instructed above.';

  // Build conversation contents with full context
  const contents = [];

  contents.push({
    role: 'user',
    parts: [
      { text: systemPrompt + instruction },
      ...imageParts,
    ],
  });
  contents.push({
    role: 'model',
    parts: [{ text: currentPrompt }],
  });

  for (const turn of chatHistory) {
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: `Based on the same image${imageCount > 1 ? 's' : ''}, update the prompt according to this instruction: ${userMessage}\n\nOutput ONLY the complete updated prompt. No explanations, no prefixes.` }],
  });

  const payload = {
    model: activeModel,
    contents,
    config: {
      temperature: 0.7,
    },
  };

  return trackCall('refinePrompt', activeModel, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text || '';
  });
}

// ─── Stitcher — Area Edit ───────────────────────────────────────
export async function stitcherEdit(apiKey, modelId, {
  cropBase64,
  cropMimeType = 'image/png',
  prompt = '',
  entityRefs = [],
  aspectRatio = '1:1',
  resolution = 'auto',
  advancedConfig = {},
}) {
  const ai = getAI(apiKey);
  const parts = [];

  parts.push({ text: `**TASK: AREA EDIT (STITCHER)**

You are given a CROPPED REGION of a larger image. Your job is to edit ONLY this region based on the user's instructions.

**CRITICAL RULES:**
1. The cropped region is the ONLY area you are editing. Do NOT add borders, frames, or backgrounds.
2. Maintain the EXACT dimensions and aspect ratio of the input crop.
3. Preserve any elements the user does NOT ask you to change.
4. The edited region will be composited back into the original image, so edges must blend naturally.
5. Match the lighting, color temperature, and art style of the input crop exactly.

6. When reference images are provided via @mentions, use them as visual guides for the requested changes.

**USER EDIT INSTRUCTIONS:** ${prompt || 'Improve and enhance this area.'}

Output the edited region at the same aspect ratio as the input.` });

  parts.push({ text: '**CROPPED REGION TO EDIT:**' });
  parts.push({ inlineData: { mimeType: cropMimeType, data: cropBase64 } });

  // Add @mentioned entity references
  const mentioned = entityRefs.filter(ref => ref.name && prompt.includes(`@${ref.name}`));
  for (const ref of mentioned) {
    parts.push({ text: `**REFERENCE — @${ref.name}:** ${ref.instruction || 'Use this as visual reference for the edit.'}` });
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
  }

  const requestPayload = {
    model: modelId,
    contents: { parts },
    config: {
      responseModalities: ['IMAGE'],
      imageConfig: getImageConfig(modelId, aspectRatio, resolution),
      ...advancedConfig,
    },
  };

  return trackCall('stitcherEdit', modelId, requestPayload, async () => {
    const response = await withRetry(() => ai.models.generateContent(requestPayload));
    return { ...extractImageFromResponse(response), apiPayload: requestPayload };
  });
}

// ─── Skillerr — AI Skill Generator ──────────────────────────────
/**
 * Generate structured skill content from a plain English description.
 * Returns structured JSON that maps directly to Skillerr's Easy Mode form fields.
 */
export async function generateSkillContent(apiKey, { modelId, description, enabledSections = [] }) {
  const ai = getAI(apiKey);

  const systemPrompt = `You are an expert at creating SKILL.md files for AI coding agents.
Your task is to generate the best possible skill for a coding agentic harness.

Every skill consists of a directory containing at minimum a SKILL.md file, which is the core of the skill. This file must start with a YAML frontmatter to hold name and description fields, which are required metadata. It can also contain additional metadata, instructions for Claude or reference files, executable scripts, or tools.

Required metadata fields:
name: A human-friendly name for your skill (64 characters maximum)
description: A clear description of what the skill does and when to use it (200 characters maximum).

Optional metadata fields:
dependencies: Software packages required by your skill.

Markdown body:
The markdown body is the second level of detail after the metadata.

Write the skill in raw markdown exactly how you think is best. Do not wrap it in a JSON object. Return only the raw markdown text.`;

  const payload = {
    model: modelId,
    systemInstruction: systemPrompt,
    contents: `Create a skill based on this description:\n\n"${description}"`,
    config: {
      responseMimeType: 'text/plain',
      temperature: 0.7,
    },
  };

  return trackCall('generateSkillContent', modelId, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text;
  });
}

/**
 * Refine a scene prompt based on user chat instructions.
 */
export async function refineScenePrompt(apiKey, { modelId = 'gemini-3.6-flash', scene, currentPrompt, instruction, chatHistory = [], scriptType = 'military' }) {
  const ai = getAI(apiKey);
  const activeModel = resolveModelId(modelId);

  const militarySystemPrompt = `You are a master image prompt writer for military documentary keyframe generation.
Your task is to refine and update the given structured image prompt based on the user's specific instruction.
Maintain strict adherence to the structured prompt format:
Reference lines → SCENE: → CHARACTER / MANNEQUIN LOCK: → ASSET / ARCHITECTURE LOCK: → COUNT LOCK: → ENVIRONMENT LOCK: → CAMERA: → STYLE: → NEGATIVES: → FINAL RESULT:
All human figures MUST remain featureless white plastic display mannequins with balaclavas/gear.

Output ONLY the complete, production-ready updated image prompt text. Do not add conversational intro, outro, or markdown code fences.`;

  const dinoSystemPrompt = `You are a master image prompt writer for BBC Prehistoric Planet documentary keyframe generation.
Your task is to refine and update the given structured image prompt based on the user's specific instruction.
Maintain strict adherence to anatomical accuracy, era-accurate Cretaceous taxonomy, scale/perspective locks, and photorealistic BBC documentary style.

Output ONLY the complete, production-ready updated image prompt text. Do not add conversational intro, outro, or markdown code fences.`;

  const systemInstruction = scriptType === 'dino' ? dinoSystemPrompt : militarySystemPrompt;

  const contextText = `SCENE CONTEXT:
Scene ID: ${scene.scene_id || scene.id || ''}
Voiceover: ${scene.voiceover || scene.voiceover_summary || ''}
Blueprint: ${scene.blueprint || scene.notes || ''}

CURRENT IMAGE PROMPT:
${currentPrompt}

REFINEMENT INSTRUCTION:
${instruction}`;

  const contents = [];

  for (const turn of chatHistory) {
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: contextText }],
  });

  const payload = {
    model: activeModel,
    contents,
    config: {
      systemInstruction,
      temperature: 0.6,
    },
  };

  return trackCall('refineScenePrompt', activeModel, payload, async () => {
    const response = await withRetry(() => ai.models.generateContent(payload));
    return response.text?.trim() || currentPrompt;
  });
}

