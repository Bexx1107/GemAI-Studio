// Image utility functions

export async function resizeImage(file, maxSize = 2048, maxBase64Chars = 6 * 1024 * 1024) {
  const encodeCanvas = (canvas, preferPng) => {
    if (preferPng) {
      const pngUrl = canvas.toDataURL('image/png');
      const pngB64 = pngUrl.split(',')[1];
      if (pngB64.length <= maxBase64Chars) {
        return { base64: pngB64, mimeType: 'image/png' };
      }
      // Large PNG (e.g. 20-40MB 8K): preserve alpha via high-quality WebP
      const webpUrl = canvas.toDataURL('image/webp', 0.92);
      if (webpUrl.startsWith('data:image/webp')) {
        return { base64: webpUrl.split(',')[1], mimeType: 'image/webp' };
      }
    }
    const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
    return { base64: jpgUrl.split(',')[1], mimeType: 'image/jpeg' };
  };

  const preferPng = (file.type || '').includes('png') || (file.type || '').includes('webp');

  // Fast off-main-thread path for huge 4K/8K files using createImageBitmap
  if (typeof createImageBitmap === 'function') {
    try {
      const probe = await createImageBitmap(file);
      let { width, height } = probe;
      if (width > maxSize || height > maxSize) {
        const ratio = Math.min(maxSize / width, maxSize / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(probe, 0, 0, width, height);
      probe.close();
      const encoded = encodeCanvas(canvas, preferPng);
      return { ...encoded, width, height };
    } catch {
      // Fallback to FileReader + Image below
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to load image'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          const ratio = Math.min(maxSize / width, maxSize / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const encoded = encodeCanvas(canvas, preferPng);
        resolve({ ...encoded, width, height });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Read an image file at full resolution without any resizing or re-encoding.
 * Preserves original quality and MIME type.
 */
export function readImageFullRes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const base64 = dataUrl.split(',')[1];
      const mimeType = file.type || 'image/png';
      // Load image just to get dimensions (no re-encoding)
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to load image'));
      img.onload = () => {
        resolve({ base64, mimeType, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function cropGridImage(base64, mimeType, gridCols = 3, gridRows = 3) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const cellW = Math.floor(img.width / gridCols);
      const cellH = Math.floor(img.height / gridRows);
      const cells = [];
      for (let row = 0; row < gridRows; row++) {
        for (let col = 0; col < gridCols; col++) {
          const canvas = document.createElement('canvas');
          canvas.width = cellW;
          canvas.height = cellH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);
          cells.push({
            base64: canvas.toDataURL('image/png').split(',')[1],
            mimeType: 'image/png',
            width: cellW,
            height: cellH,
          });
        }
      }
      resolve(cells);
    };
    img.src = `data:${mimeType};base64,${base64}`;
  });
}

// Find the closest API-supported aspect ratio from pixel dimensions
export function detectAspectRatio(width, height) {
  const RATIOS = [
    { key: '1:1',  value: 1 },
    { key: '16:9', value: 16/9 },
    { key: '9:16', value: 9/16 },
    { key: '4:3',  value: 4/3 },
    { key: '3:4',  value: 3/4 },
    { key: '3:2',  value: 3/2 },
    { key: '2:3',  value: 2/3 },
  ];
  const actual = width / height;
  let closest = RATIOS[0];
  let minDiff = Infinity;
  for (const r of RATIOS) {
    const diff = Math.abs(actual - r.value);
    if (diff < minDiff) { minDiff = diff; closest = r; }
  }
  return closest.key;
}

// Native C++ off-main-thread base64 → Blob conversion (zero JS loop freeze on 40MB 8K images!)
export async function base64ToBlobAsync(base64, mimeType = 'image/png') {
  try {
    const res = await fetch(`data:${mimeType};base64,${base64}`);
    return await res.blob();
  } catch {
    const byteChars = atob(base64);
    const len = byteChars.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = byteChars.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }
}

// Bounded LRU cache for Blob URLs (async, off-main-thread for large 4K/8K images)
const BLOB_URL_CACHE = new Map();
const BLOB_URL_CACHE_MAX = 60;

export async function imageToBlobUrlAsync(base64, mimeType = 'image/png') {
  if (!base64) return '';
  const mime = mimeType || 'image/png';
  if (base64.length <= 120000) return `data:${mime};base64,${base64}`;
  const key = `${mime}:${base64.length}:${base64.slice(0, 24)}:${base64.slice(-24)}`;
  const hit = BLOB_URL_CACHE.get(key);
  if (hit) {
    BLOB_URL_CACHE.delete(key);
    BLOB_URL_CACHE.set(key, hit);
    return hit;
  }
  const blob = await base64ToBlobAsync(base64, mime);
  const url = URL.createObjectURL(blob);
  if (BLOB_URL_CACHE.size >= BLOB_URL_CACHE_MAX) {
    const [oldestKey, oldestUrl] = BLOB_URL_CACHE.entries().next().value;
    BLOB_URL_CACHE.delete(oldestKey);
    try { URL.revokeObjectURL(oldestUrl); } catch {}
  }
  BLOB_URL_CACHE.set(key, url);
  return url;
}

export async function downloadImage(base64, mimeType, filename = 'image') {
  let finalFilename = filename;
  const safeMimeType = mimeType || 'image/png';

  let ext = 'png';
  if (safeMimeType) {
    if (safeMimeType.includes('svg')) ext = 'svg';
    else if (safeMimeType.includes('jpeg') || safeMimeType.includes('jpg')) ext = 'jpg';
    else if (safeMimeType.includes('webp')) ext = 'webp';
    else if (safeMimeType.includes('gif')) ext = 'gif';
  }

  if (finalFilename.includes('.')) {
    const parts = finalFilename.split('.');
    parts.pop();
    finalFilename = `${parts.join('.')}.${ext}`;
  } else {
    finalFilename = `${finalFilename}.${ext}`;
  }

  const href = await imageToBlobUrlAsync(base64, safeMimeType);
  const link = document.createElement('a');
  link.href = href;
  link.download = finalFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// Fast synchronous URL helper (returns cached Blob URL if already converted, else data: URL — never runs a 30M-byte JS loop in render!)
const DATA_URL_CACHE = new Map();
const DATA_URL_CACHE_MAX = 120;

export function imageToDataUrl(base64, mimeType) {
  if (!base64) return '';
  const mime = mimeType || 'image/png';
  const key = `${mime}:${base64.length}:${base64.slice(0, 24)}:${base64.slice(-24)}`;
  const blobHit = BLOB_URL_CACHE.get(key);
  if (blobHit) return blobHit;
  const hit = DATA_URL_CACHE.get(key);
  if (hit) {
    DATA_URL_CACHE.delete(key);
    DATA_URL_CACHE.set(key, hit);
    return hit;
  }
  const url = `data:${mime};base64,${base64}`;
  if (DATA_URL_CACHE.size >= DATA_URL_CACHE_MAX) {
    const oldest = DATA_URL_CACHE.keys().next().value;
    DATA_URL_CACHE.delete(oldest);
  }
  DATA_URL_CACHE.set(key, url);
  return url;
}

/**
 * Generates a lightweight display thumbnail (~30-45KB) off the main thread
 * using native C++ fetch()->blob() + createImageBitmap({ resizeWidth }).
 * Preserves alpha transparency (WebP) when preserveAlpha is true, and passes SVGs through untouched.
 */
export async function createThumbnail(base64, mimeType = 'image/png', maxDim = 640, quality = 0.82, preserveAlpha = false) {
  if (!base64) return null;
  if (mimeType && mimeType.includes('svg')) {
    return { base64, mimeType: 'image/svg+xml' };
  }
  if (base64.length < 100000) {
    return { base64, mimeType };
  }
  const outMime = preserveAlpha ? 'image/webp' : 'image/jpeg';
  try {
    const blob = await base64ToBlobAsync(base64, mimeType);
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob, {
        resizeWidth: maxDim,
        resizeQuality: 'medium',
      });
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const dataUrl = canvas.toDataURL(outMime, quality);
      return { base64: dataUrl.split(',')[1], mimeType: outMime };
    }
  } catch {
    // Fallback below
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL(outMime, quality);
        resolve({ base64: dataUrl.split(',')[1], mimeType: outMime });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `data:${mimeType};base64,${base64}`;
  });
}

/**
 * Bundles multiple transparent PNG layers into a single ZIP file (lazy-loads JSZip on demand).
 */
export async function downloadLayersZip(layers, baseName = 'layers') {
  if (!Array.isArray(layers) || layers.length === 0) return;
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (!layer?.base64) continue;
    const ext = layer.mimeType?.includes('svg') ? 'svg' : 'png';
    const safeLabel = (layer.label || `layer_${i}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    zip.file(`${String(i).padStart(2, '0')}_${safeLabel}.${ext}`, layer.base64, { base64: true });
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${baseName}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
