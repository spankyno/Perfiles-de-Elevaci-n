/**
 * IndexedDB cache for individual elevation samples.
 * Key = dataset + quantized lat/lng so nearby re-queries hit cache.
 */

import type { LatLng, ElevationResult } from '../types';

const DB_NAME = 'elevation-profile-studio';
/** Must match / exceed history DB version in storage.ts */
const DB_VERSION = 2;
const STORE = 'elevations';

/** Quantization: ~11 m at equator (5 decimals ≈ 1.1 m; 4 decimals ≈ 11 m) */
const DECIMALS = 4;
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_ENTRIES = 50_000;

export interface CacheEntry {
  key: string;
  dataset: string;
  lat: number;
  lng: number;
  elevation: number | null;
  updatedAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  written: number;
}

function quantize(n: number): number {
  const f = 10 ** DECIMALS;
  return Math.round(n * f) / f;
}

export function cacheKey(dataset: string, lat: number, lng: number): string {
  return `${dataset}|${quantize(lat).toFixed(DECIMALS)}|${quantize(lng).toFixed(DECIMALS)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error || new Error('IDB open failed'));
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      // History store (shared with storage.ts)
      if (!db.objectStoreNames.contains('profiles')) {
        const hist = db.createObjectStore('profiles', { keyPath: 'id' });
        hist.createIndex('updatedAt', 'updatedAt', { unique: false });
        hist.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('dataset', 'dataset', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
  });
}

/** Lookup many points; returns parallel array of elevations (null = miss) */
export async function getCachedElevations(
  dataset: string,
  points: LatLng[]
): Promise<(number | null | undefined)[]> {
  // undefined = miss, null = cached null elevation, number = hit
  const out: (number | null | undefined)[] = points.map(() => undefined);
  if (points.length === 0) return out;

  try {
    const db = await openDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const store = tx.objectStore(STORE);
      let pending = points.length;

      points.forEach((p, i) => {
        const key = cacheKey(dataset, p.lat, p.lng);
        const req = store.get(key);
        req.onsuccess = () => {
          const entry = req.result as CacheEntry | undefined;
          if (entry && now - entry.updatedAt < TTL_MS) {
            out[i] = entry.elevation;
          }
          if (--pending === 0) resolve();
        };
        req.onerror = () => {
          if (--pending === 0) resolve();
        };
      });

      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* cache optional */
  }
  return out;
}

export async function setCachedElevations(
  dataset: string,
  results: ElevationResult[]
): Promise<number> {
  if (results.length === 0) return 0;
  let written = 0;
  try {
    const db = await openDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const r of results) {
        const entry: CacheEntry = {
          key: cacheKey(dataset, r.lat, r.lng),
          dataset,
          lat: quantize(r.lat),
          lng: quantize(r.lng),
          elevation: r.elevation,
          updatedAt: now,
        };
        store.put(entry);
        written++;
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    // Opportunistic trim (non-blocking)
    void trimCacheIfNeeded();
  } catch {
    written = 0;
  }
  return written;
}

async function trimCacheIfNeeded(): Promise<void> {
  try {
    const db = await openDb();
    const count = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (count <= MAX_ENTRIES) {
      db.close();
      return;
    }
    // Delete oldest ~10%
    const toDelete = Math.min(5000, Math.floor(count - MAX_ENTRIES * 0.9));
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const idx = tx.objectStore(STORE).index('updatedAt');
      const req = idx.openCursor();
      let deleted = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || deleted >= toDelete) {
          resolve();
          return;
        }
        cursor.delete();
        deleted++;
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
    });
    db.close();
  } catch {
    /* ignore */
  }
}

export async function clearElevationCache(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function elevationCacheCount(): Promise<number> {
  try {
    const db = await openDb();
    const n = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return n;
  } catch {
    return 0;
  }
}

/**
 * Resolve elevations for points using cache + provider fetch for misses.
 */
export async function getElevationsCached(
  dataset: string,
  points: LatLng[],
  fetchMissing: (missing: LatLng[]) => Promise<ElevationResult[]>
): Promise<{ results: ElevationResult[]; stats: CacheStats }> {
  const stats: CacheStats = { hits: 0, misses: 0, written: 0 };
  if (points.length === 0) return { results: [], stats };

  const cached = await getCachedElevations(dataset, points);
  const missingIdx: number[] = [];
  const missingPts: LatLng[] = [];

  for (let i = 0; i < points.length; i++) {
    if (cached[i] === undefined) {
      missingIdx.push(i);
      missingPts.push(points[i]);
      stats.misses++;
    } else {
      stats.hits++;
    }
  }

  const fetchedMap = new Map<number, ElevationResult>();
  if (missingPts.length > 0) {
    const fetched = await fetchMissing(missingPts);
    for (let j = 0; j < missingIdx.length; j++) {
      const r =
        fetched[j] ||
        ({
          lat: missingPts[j].lat,
          lng: missingPts[j].lng,
          elevation: null,
          dataset,
        } satisfies ElevationResult);
      fetchedMap.set(missingIdx[j], r);
    }
    stats.written = await setCachedElevations(dataset, fetched);
  }

  const results: ElevationResult[] = points.map((p, i) => {
    if (cached[i] !== undefined) {
      return {
        lat: p.lat,
        lng: p.lng,
        elevation: cached[i] as number | null,
        dataset,
      };
    }
    return (
      fetchedMap.get(i) || {
        lat: p.lat,
        lng: p.lng,
        elevation: null,
        dataset,
      }
    );
  });

  return { results, stats };
}
