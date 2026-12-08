// ── Form State Persistence ──────────────────────────────────────────
// usePersistedState  → localStorage for text/numbers/booleans (small data)
// usePersistedImages → IndexedDB for image arrays (large binary data)
// usePersistedImage  → IndexedDB for single image objects
//
// All data survives page refresh. Users clear by removing items in the UI.

import { useState, useEffect, useRef } from 'react';

// ── Simple values → localStorage ────────────────────────────────────

export function usePersistedState(key, defaultValue) {
  const fullKey = `dmd_${key}`;

  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(fullKey);
      if (saved !== null) return JSON.parse(saved);
    } catch { /* corrupt data, use default */ }
    return defaultValue;
  });

  const isFirstMount = useRef(true);
  useEffect(() => {
    // Skip redundant write on initial mount (state was just read from localStorage)
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    const timer = setTimeout(() => {
      try {
        if (state === defaultValue && typeof defaultValue !== 'object') {
          localStorage.removeItem(fullKey);
        } else {
          localStorage.setItem(fullKey, JSON.stringify(state));
        }
      } catch { /* quota exceeded */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [fullKey, state, defaultValue]);

  return [state, setState];
}

// ── IndexedDB helpers (singleton connection + memory cache) ─────────

const DB_NAME = 'dmd-form-images';
const DB_VERSION = 1;
const STORE_NAME = 'refs';

let dbPromise = null;
const idbMemCache = new Map();

function openFormDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function idbGet(key) {
  if (idbMemCache.has(key)) return idbMemCache.get(key);
  try {
    const db = await openFormDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result ?? null;
        idbMemCache.set(key, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    });
  } catch { return null; }
}

async function idbSet(key, value) {
  const isEmpty = value === null || (Array.isArray(value) && value.length === 0);
  idbMemCache.set(key, isEmpty ? null : value);
  try {
    const db = await openFormDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (isEmpty) {
        store.delete(key);
      } else {
        store.put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* silently fail */ }
}

// ── Image arrays (characterRefs, referenceImages, etc.) → IndexedDB ─

export function usePersistedImages(key, defaultValue = []) {
  const fullKey = `dmd_img_${key}`;
  const [state, setState] = useState(defaultValue);
  const loaded = useRef(false);
  const mounting = useRef(true);

  // Load from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then(saved => {
      if (!cancelled && saved && Array.isArray(saved) && saved.length > 0) {
        setState(saved);
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey]);

  // Save to IndexedDB on state change (debounced, skip initial mount)
  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(() => {
      idbSet(fullKey, state);
    }, 500);
    return () => clearTimeout(timer);
  }, [fullKey, state]);

  return [state, setState];
}

// ── Gallery image results (canvas generation) → Split IndexedDB ─────
// Heavy 4K/8K image blobs (20-40MB each) are stored individually under `dmd_gblob_<id>`
// so adding/deleting 1 image NEVER re-serializes the other 5×40MB images,
// and the gallery index only holds lightweight metadata + ~45KB thumbnails.

const GALLERY_BLOB_PREFIX = 'dmd_gblob_';
const galleryFullImageMem = new Map();
const GALLERY_FULL_MEM_MAX = 6;

function cacheFullImageMem(id, image) {
  if (!id || !image?.base64) return;
  galleryFullImageMem.delete(id);
  galleryFullImageMem.set(id, image);
  if (galleryFullImageMem.size > GALLERY_FULL_MEM_MAX) {
    const oldest = galleryFullImageMem.keys().next().value;
    galleryFullImageMem.delete(oldest);
  }
}

export async function saveGalleryFullImage(id, image) {
  if (!id || !image?.base64) return;
  cacheFullImageMem(id, image);
  await idbPutRaw(GALLERY_BLOB_PREFIX + id, image);
}

export async function getGalleryFullImage(id, fallbackImage = null) {
  if (fallbackImage?.base64) return fallbackImage;
  if (!id) return null;
  const cached = galleryFullImageMem.get(id);
  if (cached?.base64) return cached;
  try {
    const db = await openFormDB();
    const img = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(GALLERY_BLOB_PREFIX + id);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (img?.base64) cacheFullImageMem(id, img);
    return img;
  } catch {
    return null;
  }
}

async function idbPutRaw(key, value) {
  try {
    const db = await openFormDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (value === null || value === undefined) {
        store.delete(key);
      } else {
        store.put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* quota or transient error */ }
}

export function usePersistedGallery(key, defaultValue = []) {
  const fullKey = `dmd_gallery_${key}`;
  const [state, setState] = useState(defaultValue);
  const loaded = useRef(false);
  const mounting = useRef(true);
  const persistedBlobIds = useRef(new Set());

  // Load lightweight gallery index from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then((saved) => {
      if (!cancelled && saved && Array.isArray(saved) && saved.length > 0) {
        const valid = saved.filter(
          (item) => !item._pending && (item.thumb?.base64 || item.image?.base64 || item._hasBlob || item.url)
        );
        for (const item of valid) {
          if (item._hasBlob && item.id) persistedBlobIds.current.add(item.id);
        }
        if (valid.length > 0) {
          setState(valid);
        }
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey]);

  // Persist gallery index + ONLY newly added full-res blobs (never re-writes existing 8K blobs!)
  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(async () => {
      if (Array.isArray(state) && state.length === 0) {
        for (const oldId of persistedBlobIds.current) {
          idbPutRaw(GALLERY_BLOB_PREFIX + oldId, null);
          galleryFullImageMem.delete(oldId);
        }
        persistedBlobIds.current.clear();
        idbSet(fullKey, []);
        return;
      }

      const completed = state
        .filter((item) => !item._pending && (item.thumb?.base64 || item.image?.base64 || item._hasBlob || item.url))
        .slice(0, 20);

      const activeIds = new Set(completed.map((item) => item.id).filter(Boolean));

      // Delete blobs for removed/trimmed items
      for (const oldId of [...persistedBlobIds.current]) {
        if (!activeIds.has(oldId)) {
          persistedBlobIds.current.delete(oldId);
          galleryFullImageMem.delete(oldId);
          idbPutRaw(GALLERY_BLOB_PREFIX + oldId, null);
        }
      }

      // Persist ONLY new full-res blobs individually
      const indexEntries = [];
      for (const item of completed) {
        if (item.id && item.image?.base64 && !persistedBlobIds.current.has(item.id)) {
          cacheFullImageMem(item.id, item.image);
          persistedBlobIds.current.add(item.id);
          await idbPutRaw(GALLERY_BLOB_PREFIX + item.id, item.image);
        }
        // Strip heavy full-res image from the index record when thumb exists (or keep lightweight reference)
        if (item.thumb?.base64 && item.id) {
          const { image: _omit, ...light } = item;
          indexEntries.push({ ...light, _hasBlob: true, mimeType: item.image?.mimeType || item.mimeType || 'image/png' });
        } else {
          indexEntries.push(item);
        }
      }

      idbSet(fullKey, indexEntries);
    }, 450);
    return () => clearTimeout(timer);
  }, [fullKey, state]);

  return [state, setState];
}

// ── Single image (sourceImage) → IndexedDB ──────────────────────────

export function usePersistedImage(key) {
  const fullKey = `dmd_img_${key}`;
  const [state, setState] = useState(null);
  const loaded = useRef(false);
  const mounting = useRef(true);

  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then(saved => {
      if (!cancelled && saved) {
        setState(saved);
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey]);

  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(() => {
      idbSet(fullKey, state);
    }, 500);
    return () => clearTimeout(timer);
  }, [fullKey, state]);

  return [state, setState];
}

// ── Large JSON data (script rows, asset analysis, prompts) → IndexedDB ──

export function usePersistedLargeState(key, defaultValue) {
  const fullKey = `dmd_data_${key}`;
  const legacyKey = `dmd_${key}`;
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(legacyKey);
      if (saved !== null) return JSON.parse(saved);
    } catch {}
    return defaultValue;
  });
  const loaded = useRef(false);
  const mounting = useRef(true);

  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then(saved => {
      if (!cancelled && saved !== null && saved !== undefined) {
        setState(saved);
        try { localStorage.removeItem(legacyKey); } catch {}
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey, legacyKey]);

  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(() => {
      idbSet(fullKey, state);
    }, 500);
    return () => clearTimeout(timer);
  }, [fullKey, state]);

  return [state, setState];
}

// ── Key-Value Maps (uploaded asset images, generated scene images) → IndexedDB ──

export function usePersistedMap(key) {
  const fullKey = `dmd_map_${key}`;
  const [map, setMap] = useState(() => new Map());
  const loaded = useRef(false);
  const mounting = useRef(true);

  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then(savedEntries => {
      if (!cancelled && Array.isArray(savedEntries)) {
        setMap(new Map(savedEntries));
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey]);

  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(() => {
      const entries = map instanceof Map ? Array.from(map.entries()) : [];
      idbSet(fullKey, entries);
    }, 500);
    return () => clearTimeout(timer);
  }, [fullKey, map]);

  return [map, setMap];
}

