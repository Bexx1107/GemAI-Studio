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

// ── Gallery image results (canvas generation) → IndexedDB ────────────

export function usePersistedGallery(key, defaultValue = []) {
  const fullKey = `dmd_gallery_${key}`;
  const [state, setState] = useState(defaultValue);
  const loaded = useRef(false);
  const mounting = useRef(true);

  // Load from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    idbGet(fullKey).then(saved => {
      if (!cancelled && saved && Array.isArray(saved) && saved.length > 0) {
        // Strip any lingering skeletons or invalid items from previous interrupted runs
        const valid = saved.filter(item => !item._pending && (item.image?.base64 || item.url));
        if (valid.length > 0) {
          setState(valid);
        }
      }
      loaded.current = true;
      mounting.current = false;
    });
    return () => { cancelled = true; };
  }, [fullKey]);

  // Save to IndexedDB on state change (debounced, strip pending items)
  useEffect(() => {
    if (!loaded.current || mounting.current) return;
    const timer = setTimeout(() => {
      // If empty array, clear storage
      if (Array.isArray(state) && state.length === 0) {
        idbSet(fullKey, []);
        return;
      }
      // Only persist completed items with image data (max 20)
      const valid = state.filter(item => !item._pending && (item.image?.base64 || item.url)).slice(0, 20);
      idbSet(fullKey, valid);
    }, 400);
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

