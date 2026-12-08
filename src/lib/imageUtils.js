// Image utility functions

export function resizeImage(file, maxSize = 2048) {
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
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const base64 = canvas.toDataURL('image/png').split(',')[1];
        resolve({ base64, mimeType: 'image/png', width, height });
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

export function base64ToBlob(base64, mimeType = 'image/png') {
  const byteChars = atob(base64);
  const len = byteChars.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function downloadImage(base64, mimeType, filename = 'image') {
  let finalFilename = filename;
  const safeMimeType = mimeType || 'image/png';

  // Determine correct extension from safeMimeType
  let ext = 'png';
  if (safeMimeType) {
    if (safeMimeType.includes('jpeg') || safeMimeType.includes('jpg')) ext = 'jpg';
    else if (safeMimeType.includes('webp')) ext = 'webp';
    else if (safeMimeType.includes('gif')) ext = 'gif';
  }

  // Swap out the existing extension if present, or append
  if (finalFilename.includes('.')) {
    const parts = finalFilename.split('.');
    parts.pop();
    finalFilename = `${parts.join('.')}.${ext}`;
  } else {
    finalFilename = `${finalFilename}.${ext}`;
  }

  const link = document.createElement('a');
  // Use cached Blob URL so 30-40MB 8K downloads never allocate giant data: URI strings
  link.href = imageToDataUrl(base64, safeMimeType);
  link.download = finalFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// Bounded LRU cache of Blob URLs (for large images >64KB) and data URLs (for tiny icons/thumbs).
// Prevents 20-40MB base64 strings from being duplicated in DOM attributes or re-parsed on re-render.
const OBJECT_URL_CACHE = new Map();
const OBJECT_URL_CACHE_MAX = 120;

export function imageToDataUrl(base64, mimeType) {
  if (!base64) return '';
  const mime = mimeType || 'image/png';
  const key = `${mime}:${base64.length}:${base64.slice(0, 24)}:${base64.slice(-24)}`;
  const hit = OBJECT_URL_CACHE.get(key);
  if (hit) {
    OBJECT_URL_CACHE.delete(key);
    OBJECT_URL_CACHE.set(key, hit);
    return hit.url;
  }

  let url;
  let isBlob = false;
  if (base64.length > 65536 && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const blob = base64ToBlob(base64, mime);
      url = URL.createObjectURL(blob);
      isBlob = true;
    } catch {
      url = `data:${mime};base64,${base64}`;
    }
  } else {
    url = `data:${mime};base64,${base64}`;
  }

  if (OBJECT_URL_CACHE.size >= OBJECT_URL_CACHE_MAX) {
    const [oldestKey, oldestVal] = OBJECT_URL_CACHE.entries().next().value;
    OBJECT_URL_CACHE.delete(oldestKey);
    if (oldestVal?.isBlob) {
      try { URL.revokeObjectURL(oldestVal.url); } catch {}
    }
  }
  OBJECT_URL_CACHE.set(key, { url, isBlob });
  return url;
}

/**
 * Generates a lightweight display thumbnail (~35-55KB JPEG) from a large 2K/4K/8K image
 * using hardware-accelerated createImageBitmap so gallery cards never decode 33MP 8K textures.
 */
export async function createThumbnail(base64, mimeType = 'image/png', maxDim = 760, quality = 0.84) {
  if (!base64) return null;
  // Already tiny (<90KB base64) — skip re-encoding
  if (base64.length < 120000) {
    return { base64, mimeType };
  }
  try {
    const blob = base64ToBlob(base64, mimeType);
    if (typeof createImageBitmap === 'function') {
      const probe = await createImageBitmap(blob);
      const { width, height } = probe;
      let targetW = width;
      let targetH = height;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        targetW = Math.max(1, Math.round(width * ratio));
        targetH = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(probe, 0, 0, targetW, targetH);
      probe.close();
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      return { base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' };
    }
  } catch {
    // Fallback below
  }

  // Fallback via Image element
  return new Promise((resolve) => {
    const img = new Image();
    const srcUrl = imageToDataUrl(base64, mimeType);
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
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
}
