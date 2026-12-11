/**
 * Local persistence: settings (localStorage) + profile history (IndexedDB).
 */

import type {
  AnalysisQualityConfig,
  ElevationProfile,
  LatLng,
  UnitSystem,
} from '../types';

const SETTINGS_KEY = 'eps.settings.v1';
const DB_NAME = 'elevation-profile-studio';
const DB_VERSION = 2;
const STORE_HISTORY = 'profiles';

export interface AppSettings {
  unitSystem: UnitSystem;
  isDarkMode: boolean;
  selectedProviderId: string;
  qualityConfig: AnalysisQualityConfig;
  lastWaypoints: LatLng[];
  lastRouteName?: string;
}

const DEFAULT_QUALITY: AnalysisQualityConfig = {
  mode: 'balanced',
  sampleSeparation: 30,
  modelResolution: '30m',
  interpolation: 'bilinear',
  smoothing: true,
  showSlopes: true,
  showSamples: false,
  showAdvancedStats: true,
};

const PROVIDER_IDS = new Set([
  'auto',
  'ign_mdt05',
  'opentopodata',
  'opentopodata_eudem',
  'openelevation',
  'free_elevation',
  'opentopography',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function validQualityConfig(raw: unknown): AnalysisQualityConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const modes = ['fast', 'balanced', 'precise', 'custom'];
  const interpolations = ['bilinear', 'bicubic', 'nearest'];
  const out: AnalysisQualityConfig = { ...DEFAULT_QUALITY };
  if (typeof raw.mode === 'string' && modes.includes(raw.mode)) {
    out.mode = raw.mode as AnalysisQualityConfig['mode'];
  }
  if (
    typeof raw.sampleSeparation === 'number' &&
    Number.isFinite(raw.sampleSeparation) &&
    raw.sampleSeparation >= 5 &&
    raw.sampleSeparation <= 500
  ) {
    out.sampleSeparation = raw.sampleSeparation;
  }
  if (typeof raw.modelResolution === 'string' && raw.modelResolution.length <= 32) {
    out.modelResolution = raw.modelResolution;
  }
  if (typeof raw.interpolation === 'string' && interpolations.includes(raw.interpolation)) {
    out.interpolation = raw.interpolation as AnalysisQualityConfig['interpolation'];
  }
  for (const key of ['smoothing', 'showSlopes', 'showSamples', 'showAdvancedStats'] as const) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  return out;
}

function validWaypoints(raw: unknown): LatLng[] | undefined {
  if (!Array.isArray(raw) || raw.length > 1000) return undefined;
  const out: LatLng[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return undefined;
    const { lat, lng } = item;
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return undefined;
    }
    out.push({ lat, lng });
  }
  return out;
}

/**
 * B4: validación con esquema mínimo, sin dependencias. Solo se aceptan
 * campos conocidos con tipo y rango válidos; el resto se descarta y la app
 * usa sus valores por defecto.
 */
export function loadSettings(): Partial<AppSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const out: Partial<AppSettings> = {};
    if (parsed.unitSystem === 'metric' || parsed.unitSystem === 'imperial') {
      out.unitSystem = parsed.unitSystem;
    }
    if (typeof parsed.isDarkMode === 'boolean') out.isDarkMode = parsed.isDarkMode;
    if (typeof parsed.selectedProviderId === 'string' && PROVIDER_IDS.has(parsed.selectedProviderId)) {
      out.selectedProviderId = parsed.selectedProviderId;
    }
    const qualityConfig = validQualityConfig(parsed.qualityConfig);
    if (qualityConfig) out.qualityConfig = qualityConfig;
    const lastWaypoints = validWaypoints(parsed.lastWaypoints);
    if (lastWaypoints) out.lastWaypoints = lastWaypoints;
    if (typeof parsed.lastRouteName === 'string' && parsed.lastRouteName.length <= 200) {
      out.lastRouteName = parsed.lastRouteName;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('No se pudieron guardar los ajustes', e);
  }
}

export function defaultQualityConfig(): AnalysisQualityConfig {
  return { ...DEFAULT_QUALITY };
}

// ---- IndexedDB history ----

export interface HistoryEntry {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  providerId: string;
  providerName?: string;
  modelName?: string;
  modelResolution?: string;
  sampleCount?: number;
  sampleSeparationM?: number;
  responseMs?: number;
  statsSummary: {
    totalDistance: number;
    elevationGain: number;
    elevationLoss: number;
    minElevation: number;
    maxElevation: number;
  };
  /** Full profile payload for restore */
  profile: ElevationProfile;
  waypoints: LatLng[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const store = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('name', 'name', { unique: false });
      }
      // Elevation sample cache (shared with elevationCache.ts)
      if (!db.objectStoreNames.contains('elevations')) {
        const elev = db.createObjectStore('elevations', { keyPath: 'key' });
        elev.createIndex('dataset', 'dataset', { unique: false });
        elev.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
  });
}

function profileToEntry(profile: ElevationProfile, waypoints: LatLng[]): HistoryEntry {
  const now = new Date().toISOString();
  return {
    id: profile.id,
    name: profile.name,
    createdAt: profile.createdAt || now,
    updatedAt: now,
    providerId: profile.providerId,
    providerName: profile.providerName,
    modelName: profile.modelName,
    modelResolution: profile.modelResolution,
    sampleCount: profile.sampleCount,
    sampleSeparationM: profile.sampleSeparationM,
    responseMs: profile.responseMs,
    statsSummary: {
      totalDistance: profile.stats.totalDistance,
      elevationGain: profile.stats.elevationGain,
      elevationLoss: profile.stats.elevationLoss,
      minElevation: profile.stats.minElevation,
      maxElevation: profile.stats.maxElevation,
    },
    profile,
    waypoints: waypoints.map((w) => ({ lat: w.lat, lng: w.lng })),
  };
}

export async function saveProfileToHistory(
  profile: ElevationProfile,
  waypoints: LatLng[]
): Promise<HistoryEntry> {
  const entry = profileToEntry(profile, waypoints);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve(entry);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.objectStore(STORE_HISTORY).put(entry);
  });
}

export async function listHistory(limit = 50): Promise<HistoryEntry[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readonly');
      const store = tx.objectStore(STORE_HISTORY);
      const idx = store.index('updatedAt');
      const req = idx.openCursor(null, 'prev');
      const items: HistoryEntry[] = [];
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor && items.length < limit) {
          items.push(cursor.value as HistoryEntry);
          cursor.continue();
        } else {
          db.close();
          resolve(items);
        }
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function getHistoryEntry(id: string): Promise<HistoryEntry | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readonly');
      const req = tx.objectStore(STORE_HISTORY).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as HistoryEntry) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function renameHistoryEntry(id: string, name: string): Promise<void> {
  const entry = await getHistoryEntry(id);
  if (!entry) throw new Error('Perfil no encontrado');
  entry.name = name.trim() || entry.name;
  entry.updatedAt = new Date().toISOString();
  entry.profile = { ...entry.profile, name: entry.name };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.objectStore(STORE_HISTORY).put(entry);
  });
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.objectStore(STORE_HISTORY).delete(id);
  });
}

export async function duplicateHistoryEntry(id: string): Promise<HistoryEntry | null> {
  const entry = await getHistoryEntry(id);
  if (!entry) return null;
  const now = new Date().toISOString();
  const newId = `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const copy: HistoryEntry = {
    ...entry,
    id: newId,
    name: `${entry.name} (copia)`,
    createdAt: now,
    updatedAt: now,
    profile: {
      ...entry.profile,
      id: newId,
      name: `${entry.name} (copia)`,
      createdAt: now,
    },
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve(copy);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.objectStore(STORE_HISTORY).put(copy);
  });
}

/** Simple debounce helper */
export function debounce<T extends (...args: never[]) => void>(fn: T, ms: number): T {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const wrapped = ((...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  }) as T;
  return wrapped;
}
