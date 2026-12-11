import {
  ElevationProfile,
  DemProvider,
  AnalysisQualityConfig,
  LatLng,
  ProfilePoint,
  ElevationResult,
  ProviderHealth,
} from '../types';
import {
  samplePolyline,
  samplePolylineAdaptive,
  buildProfilePoints,
  smoothElevations,
  computeStats,
  computeSlopeDistribution,
  isInSpain,
  isInEurope,
  generateId,
  haversineDistance,
  polylineLength,
  routeLengthWarning,
} from '../lib/geo';
export { routeLengthWarning, polylineLength } from '../lib/geo';
import { DemAdapter, ProviderError } from './providers/types';
import {
  getElevationsCached,
  setCachedElevations,
  type CacheStats,
} from '../lib/elevationCache';
import { IgnMdt05Adapter } from './providers/ign';
import { OpenTopoDataAdapter } from './providers/opentopodata';
import { OpenElevationAdapter } from './providers/openelevation';
import { ElevationApiEuAdapter } from './providers/elevationapi';
import { OpenTopographyAdapter } from './providers/opentopography';
import { proxyElevations, proxyHealth, proxyProfile } from './proxyClient';
import { escapeXml } from '../lib/textSafety';

export const DEM_PROVIDERS: DemProvider[] = [
  {
    id: 'auto',
    name: 'Automático (Recomendado)',
    model: 'Multi-DEM Optimal Router',
    resolution: '5 m – 30 m adaptativo',
    coverage: 'Global / Multi-fuente',
    status: 'active',
    type: 'Smart Cascade REST',
    latency: 'variable',
  },
  {
    id: 'ign_mdt05',
    name: 'IGN MDT05 (España)',
    model: 'Modelo Digital del Terreno 5 m',
    resolution: '5 metros',
    coverage: 'Península y Baleares',
    status: 'active',
    type: 'OGC API Processes',
    latency: '~1–5 s',
  },
  {
    id: 'opentopodata',
    name: 'Open Topo Data (SRTM 30 m)',
    model: 'SRTM 30 m',
    resolution: '30 metros',
    coverage: 'Lat −60° a 60°',
    status: 'active',
    type: 'REST API v1',
    latency: '~1 s + rate limit',
  },
  {
    id: 'opentopodata_eudem',
    name: 'Open Topo Data (EU-DEM 25 m)',
    model: 'EU-DEM 25 m',
    resolution: '25 metros',
    coverage: 'Europa',
    status: 'active',
    type: 'REST API v1',
    latency: '~1 s + rate limit',
  },
  {
    id: 'openelevation',
    name: 'Open-Elevation',
    model: 'SRTM / Terrain',
    resolution: '~30–90 m',
    coverage: 'Global',
    status: 'active',
    type: 'REST API',
    latency: 'variable',
  },
  {
    id: 'free_elevation',
    name: 'Free Elevation API (EU)',
    model: 'Global Terrain',
    resolution: '~30 m',
    coverage: 'Global',
    status: 'active',
    type: 'JSON Endpoint',
    latency: 'variable',
  },
  {
    id: 'opentopography',
    name: 'OpenTopography (Copernicus 30 m)',
    model: 'COP30 — vía proxy seguro',
    resolution: '30 metros',
    coverage: 'Global (clave en servidor)',
    status: 'offline',
    type: 'Proxy Worker REST',
    latency: 'variable',
    requiresServerKey: true,
  },
];

export const PRESET_ROUTES: {
  name: string;
  description: string;
  origin: LatLng;
  destination: LatLng;
  pointsCount: number;
}[] = [
  {
    name: 'Puerto de Navacerrada - Bola del Mundo (Guadarrama)',
    description: 'Ruta clásica de montaña en el Sistema Central (Madrid/Segovia)',
    origin: { lat: 40.7842, lng: -4.0178 },
    destination: { lat: 40.7915, lng: -3.9742 },
    pointsCount: 45,
  },
  {
    name: 'Travesía Aneto - Maladeta (Pirineos)',
    description: 'Ascenso técnico por crestas y morrenas',
    origin: { lat: 42.6399, lng: 0.6558 },
    destination: { lat: 42.6281, lng: 0.6472 },
    pointsCount: 60,
  },
  {
    name: 'Chamonix - Aiguille du Midi (Alpes)',
    description: 'Perfil alpino de gran desnivel',
    origin: { lat: 45.9237, lng: 6.8694 },
    destination: { lat: 45.8787, lng: 6.8874 },
    pointsCount: 50,
  },
  {
    name: 'Grand Canyon South Rim to Colorado River',
    description: 'Descenso profundo por el cañón',
    origin: { lat: 36.0544, lng: -112.1401 },
    destination: { lat: 36.1012, lng: -112.0935 },
    pointsCount: 75,
  },
];

// ---- Adapter registry ----

const adapters: Record<string, DemAdapter> = {
  ign_mdt05: new IgnMdt05Adapter(),
  opentopodata: new OpenTopoDataAdapter('srtm30m'),
  opentopodata_eudem: new OpenTopoDataAdapter('eudem25m'),
  openelevation: new OpenElevationAdapter(),
  free_elevation: new ElevationApiEuAdapter(),
  opentopography: new OpenTopographyAdapter(),
};

// ---- Provider health state ----

const providerHealthMap: Record<string, ProviderHealth> = {
  ign_mdt05: { id: 'ign_mdt05', status: 'checking' },
  opentopodata: { id: 'opentopodata', status: 'checking' },
  opentopodata_eudem: { id: 'opentopodata_eudem', status: 'checking' },
  openelevation: { id: 'openelevation', status: 'checking' },
  free_elevation: { id: 'free_elevation', status: 'checking' },
  opentopography: {
    id: 'opentopography',
    status: 'offline',
    configured: false,
    reason: 'Requiere OPEN_TOPOGRAPHY_API_KEY en el servidor',
  },
};

export function getProviderHealthSnapshot(): Record<string, ProviderHealth> {
  return { ...providerHealthMap };
}

export function isProviderOffline(providerId: string): boolean {
  return providerHealthMap[providerId]?.status === 'offline';
}

function updateHealthEntry(id: string, patch: Partial<ProviderHealth>): void {
  providerHealthMap[id] = {
    ...(providerHealthMap[id] || { id, status: 'active' }),
    ...patch,
    id,
  };
}

/** Probe all providers (via /api/health first, with direct fallback in local Vite dev). */
export async function checkAllProvidersHealth(
  force = false,
  signal?: AbortSignal,
  passive = false
): Promise<Record<string, ProviderHealth>> {
  const viaWorker = await proxyHealth(force, signal, passive);
  if (viaWorker) {
    for (const [id, info] of Object.entries(viaWorker.providers)) {
      updateHealthEntry(id, info);
    }
    return getProviderHealthSnapshot();
  }

  const now = new Date().toISOString();
  // In passive startup mode without Worker, avoid burning public DEM quotas on page load
  if (passive && !force) {
    for (const id of ['ign_mdt05', 'opentopodata', 'opentopodata_eudem', 'openelevation', 'free_elevation']) {
      updateHealthEntry(id, { status: 'active', checkedAt: now });
    }
    updateHealthEntry('opentopography', {
      status: 'offline',
      configured: false,
      checkedAt: now,
      reason: 'Requiere proxy /api/elevation con OPEN_TOPOGRAPHY_API_KEY',
    });
    return getProviderHealthSnapshot();
  }

  const probeOne = async (id: string, adapter: DemAdapter) => {
    const t0 = performance.now();
    const ok = await adapter.checkAvailability(signal);
    const latencyMs = Math.round(performance.now() - t0);
    updateHealthEntry(id, {
      status: ok ? (latencyMs > 3500 ? 'degraded' : 'active') : 'offline',
      latencyMs,
      checkedAt: now,
      reason: ok ? undefined : 'Sin respuesta en comprobación directa',
    });
  };

  await Promise.allSettled([
    probeOne('ign_mdt05', adapters.ign_mdt05),
    probeOne('opentopodata', adapters.opentopodata).then(() => {
      updateHealthEntry('opentopodata_eudem', {
        ...providerHealthMap.opentopodata,
        id: 'opentopodata_eudem',
      });
    }),
    probeOne('openelevation', adapters.openelevation),
    probeOne('free_elevation', adapters.free_elevation),
  ]);

  updateHealthEntry('opentopography', {
    status: 'offline',
    configured: false,
    checkedAt: now,
    reason: 'Requiere proxy /api/elevation con OPEN_TOPOGRAPHY_API_KEY',
  });

  return getProviderHealthSnapshot();
}

/** Dataset id used as cache namespace (provider + model) */
function cacheDatasetId(providerResolvedId: string, model?: string): string {
  return `${providerResolvedId}:${model || 'default'}`;
}

function estimateBatchRequests(providerId: string, pointCount: number): number {
  if (pointCount <= 0) return 0;
  if (providerId.startsWith('opentopodata')) return Math.ceil(pointCount / 100);
  if (providerId === 'ign_mdt05') return Math.ceil(pointCount / 50);
  if (providerId === 'free_elevation') return Math.ceil(pointCount / 40);
  if (providerId === 'opentopography') return pointCount;
  return 1;
}

async function fetchElevationsWithCache(
  adapter: DemAdapter,
  resolvedId: string,
  samples: LatLng[],
  signal?: AbortSignal
): Promise<{
  elevations: (number | null)[];
  cacheStats: CacheStats;
  apiRequests: number;
  viaProxy: boolean;
}> {
  const meta = adapter.getMetadata();
  const dataset = cacheDatasetId(resolvedId, meta.model);
  let apiRequests = 0;
  let viaProxy = false;

  const { results, stats } = await getElevationsCached(dataset, samples, async (missing) => {
    const proxied = await proxyElevations(resolvedId, missing, signal);
    if (proxied.available) {
      viaProxy = true;
      apiRequests += proxied.apiRequests;
      return proxied.results;
    }
    apiRequests += estimateBatchRequests(resolvedId, missing.length);
    // M4 (menor impacto): el fallback directo se mantiene para desarrollo
    // local sin Worker, pero solo para proveedores públicos sin clave
    // (OpenTopography es siempre vía proxy) y cada adaptador ya pasa por
    // el rate limiter del cliente (src/lib/rateLimiter.ts). El proxy sigue
    // siendo la ruta preferida y la única en producción con Worker.
    return adapter.getElevations(missing, signal);
  });

  return {
    elevations: results.map((r) => r.elevation),
    cacheStats: stats,
    apiRequests,
    viaProxy,
  };
}

function resolveSampleSeparation(mode: AnalysisQualityConfig['mode'], custom: number): number {
  switch (mode) {
    case 'fast':
      return 100;
    case 'balanced':
      return 30;
    case 'precise':
      return 10;
    case 'custom':
    default:
      return Math.max(5, Math.min(500, custom || 30));
  }
}

/**
 * Automatic provider selection based on geography and availability.
 */
export async function selectProvider(
  providerId: string,
  waypoints: LatLng[],
  signal?: AbortSignal
): Promise<{ adapter: DemAdapter; resolvedId: string }> {
  if (providerId !== 'auto' && adapters[providerId]) {
    return { adapter: adapters[providerId], resolvedId: providerId };
  }

  // Auto cascade (skipping providers marked offline by health check)
  if (isInSpain(waypoints) && !isProviderOffline('ign_mdt05')) {
    try {
      const ign = adapters.ign_mdt05;
      if (providerHealthMap.ign_mdt05?.status === 'active' || (await ign.checkAvailability(signal))) {
        return { adapter: ign, resolvedId: 'ign_mdt05' };
      }
    } catch {
      /* fall through */
    }
  }

  if (isInEurope(waypoints) && !isProviderOffline('opentopodata_eudem')) {
    return { adapter: adapters.opentopodata_eudem, resolvedId: 'opentopodata_eudem' };
  }

  if (!isProviderOffline('opentopodata')) {
    return { adapter: adapters.opentopodata, resolvedId: 'opentopodata' };
  }

  if (!isProviderOffline('free_elevation')) {
    return { adapter: adapters.free_elevation, resolvedId: 'free_elevation' };
  }

  if (!isProviderOffline('openelevation')) {
    return { adapter: adapters.openelevation, resolvedId: 'openelevation' };
  }

  return { adapter: adapters.opentopodata, resolvedId: 'opentopodata' };
}

/**
 * Generate a real elevation profile from waypoints using DEM providers.
 */
export async function generateProfile(
  routeName: string,
  waypointsList: LatLng[],
  providerId: string,
  qualityConfig: AnalysisQualityConfig,
  signal?: AbortSignal,
  sharedSamples?: LatLng[]
): Promise<ElevationProfile> {
  if (waypointsList.length < 2) {
    throw new ProviderError('Se necesitan al menos dos puntos', 'invalid');
  }

  // Validate coords
  for (const p of waypointsList) {
    if (
      !Number.isFinite(p.lat) ||
      !Number.isFinite(p.lng) ||
      p.lat < -90 ||
      p.lat > 90 ||
      p.lng < -180 ||
      p.lng > 180
    ) {
      throw new ProviderError('Coordenadas inválidas', 'invalid');
    }
  }

  const totalLenM = polylineLength(waypointsList);
  if (totalLenM > 500_000) {
    throw new ProviderError(
      'El recorrido supera el límite de 500 km. Divide el perfil en tramos más cortos.',
      'invalid'
    );
  }

  const stepM = resolveSampleSeparation(qualityConfig.mode, qualityConfig.sampleSeparation);
  const t0 = performance.now();

  const { adapter, resolvedId: initialResolvedId } = await selectProvider(
    providerId,
    waypointsList,
    signal
  );
  let resolvedId = initialResolvedId;
  const meta = { ...adapter.getMetadata() };

  let samples: LatLng[];
  let elevations: (number | null)[];
  let distancesFromProvider: number[] | undefined;
  let cacheStats: CacheStats = { hits: 0, misses: 0, written: 0 };
  let apiRequests = 0;
  let viaProxy = false;

  const tryNativeProfile = async () => {
    const proxied = await proxyProfile(resolvedId, waypointsList, stepM, signal);
    if (proxied.available) {
      viaProxy = true;
      apiRequests += proxied.apiRequests;
      return { points: proxied.points, distances: proxied.distances };
    }
    apiRequests += 1;
    return adapter.getProfile!(waypointsList, stepM, signal);
  };

  try {
    if (sharedSamples && sharedSamples.length >= 2) {
      samples = sharedSamples;
      if (signal?.aborted) throw new ProviderError('Cancelado', 'aborted');
      const r = await fetchElevationsWithCache(adapter, resolvedId, samples, signal);
      elevations = r.elevations;
      cacheStats = r.cacheStats;
      apiRequests = r.apiRequests;
      viaProxy = r.viaProxy;
    } else if (adapter.getProfile) {
      try {
        const native = await tryNativeProfile();
        if (native && native.points.length > 0) {
          samples = native.points.map((p) => ({ lat: p.lat, lng: p.lng }));
          elevations = native.points.map((p) => p.elevation);
          distancesFromProvider = native.distances;
          cacheStats = { hits: 0, misses: native.points.length, written: native.points.length };
          void setCachedElevations(
            cacheDatasetId(resolvedId, meta.model),
            native.points.map((p) => ({
              lat: p.lat,
              lng: p.lng,
              elevation: p.elevation,
              dataset: meta.model,
            }))
          );
        } else {
          throw new Error('empty native profile');
        }
      } catch (e) {
        if (signal?.aborted || (e instanceof ProviderError && e.code === 'aborted')) {
          throw e;
        }
        // Fallback to sampling + getElevations
        if (e instanceof ProviderError && e.code === 'out_of_coverage') {
          if (providerId === 'auto' || providerId === 'ign_mdt05') {
            const fallback = adapters.opentopodata;
            resolvedId = 'opentopodata';
            samples = samplePolylineAdaptive(waypointsList, stepM, { maxPoints: 400 });
            const r = await fetchElevationsWithCache(fallback, 'opentopodata', samples, signal);
            elevations = r.elevations;
            cacheStats = r.cacheStats;
            apiRequests += r.apiRequests;
            viaProxy = viaProxy || r.viaProxy;
            Object.assign(meta, fallback.getMetadata());
          } else {
            throw e;
          }
        } else {
          const maxSamples =
            resolvedId === 'opentopodata' || resolvedId === 'opentopodata_eudem' ? 400 : 500;
          samples = samplePolylineAdaptive(waypointsList, stepM, { maxPoints: maxSamples });
          const r = await fetchElevationsWithCache(adapter, resolvedId, samples, signal);
          elevations = r.elevations;
          cacheStats = r.cacheStats;
          apiRequests += r.apiRequests;
          viaProxy = viaProxy || r.viaProxy;
        }
      }
    } else {
      const maxSamples =
        resolvedId === 'opentopography'
          ? 25
          : resolvedId.startsWith('opentopodata')
            ? 400
            : 500;
      samples = samplePolylineAdaptive(waypointsList, stepM, { maxPoints: maxSamples });
      if (signal?.aborted) throw new ProviderError('Cancelado', 'aborted');
      const r = await fetchElevationsWithCache(adapter, resolvedId, samples, signal);
      elevations = r.elevations;
      cacheStats = r.cacheStats;
      apiRequests = r.apiRequests;
      viaProxy = r.viaProxy;
    }

    updateHealthEntry(resolvedId, {
      status: 'active',
      checkedAt: new Date().toISOString(),
      reason: undefined,
    });
  } catch (err) {
    if (err instanceof ProviderError && (err.code === 'timeout' || err.code === 'unavailable' || err.code === 'network')) {
      updateHealthEntry(resolvedId, {
        status: err.code === 'unavailable' ? 'offline' : 'degraded',
        checkedAt: new Date().toISOString(),
        reason: err.message,
      });
    }
    throw err;
  }

  // Ensure samples and elevations aligned
  if (!samples || samples.length === 0) {
    throw new ProviderError('No se obtuvieron muestras de elevación', 'unavailable');
  }

  // Build profile points (uses haversine distances unless provider gave them)
  let points: ProfilePoint[];
  if (distancesFromProvider && distancesFromProvider.length === elevations.length) {
    points = [];
    for (let i = 0; i < samples.length; i++) {
      const elev = elevations[i];
      if (elev == null || !Number.isFinite(elev)) continue;
      const distKm = (distancesFromProvider[i] ?? 0) / 1000;
      let slope = 0;
      if (points.length > 0) {
        const prev = points[points.length - 1];
        const dDist = (distKm - prev.distance) * 1000;
        if (dDist > 0.1) slope = ((elev - prev.elevation) / dDist) * 100;
      }
      points.push({
        distance: distKm,
        elevation: elev,
        lat: samples[i].lat,
        lng: samples[i].lng,
        slope,
      });
    }
  } else {
    points = buildProfilePoints(samples, elevations);
  }

  if (points.length < 2) {
    throw new ProviderError(
      'Cobertura insuficiente o sin datos de elevación para este recorrido',
      'no_coverage' as ProviderError['code']
    );
  }

  // Always keep a smoothed copy for chart comparison; stats use it only if smoothing is on
  const smoothedPoints = smoothElevations(points, 5);
  const statsSource = qualityConfig.smoothing ? smoothedPoints : points;
  const stats = computeStats(statsSource);
  const slopeDistribution = computeSlopeDistribution(statsSource);

  const origin = waypointsList[0];
  const destination = waypointsList[waypointsList.length - 1];

  const formattedWaypoints = waypointsList.map((wp, idx) => {
    // nearest profile point elevation
    let elev = 0;
    if (points.length) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < points.length; i++) {
        const d = haversineDistance(wp, points[i]);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      elev = points[best].elevation;
    }
    return {
      id: `wp_${idx}`,
      name:
        idx === 0
          ? 'Inicio'
          : idx === waypointsList.length - 1
            ? 'Fin'
            : `Punto ${idx}`,
      lat: wp.lat,
      lng: wp.lng,
      elevation: elev,
    };
  });

  const responseMs = Math.round(performance.now() - t0);

  return {
    id: generateId(),
    name: routeName || 'Perfil topográfico',
    origin,
    destination,
    waypoints: formattedWaypoints,
    points,
    smoothedPoints,
    stats: {
      totalDistance: stats.totalDistance,
      elevationGain: stats.elevationGain,
      elevationLoss: stats.elevationLoss,
      minElevation: stats.minElevation,
      maxElevation: stats.maxElevation,
      avgElevation: stats.avgElevation,
      startElevation: stats.startElevation,
      endElevation: stats.endElevation,
      avgSlope: stats.avgSlope,
      maxSlope: stats.maxSlope,
      minSlope: stats.minSlope,
      ascentPercent: stats.ascentPercent,
      descentPercent: stats.descentPercent,
      flatPercent: stats.flatPercent,
    },
    slopeDistribution,
    providerId: resolvedId,
    providerName: meta.name,
    modelName: meta.model,
    modelResolution: meta.resolution,
    sampleSeparationM: stepM,
    sampleCount: points.length,
    responseMs,
    fromCache: cacheStats.hits > 0 && cacheStats.misses === 0,
    cacheHits: cacheStats.hits,
    cacheMisses: cacheStats.misses,
    apiRequests,
    viaProxy,
    quality: qualityConfig.mode,
    createdAt: new Date().toISOString(),
  };
}

/** Expose last cache stats via module for UI (optional) */
export function formatCacheHint(stats: CacheStats): string {
  if (stats.hits + stats.misses === 0) return '';
  const total = stats.hits + stats.misses;
  const pct = Math.round((stats.hits / total) * 100);
  return `caché ${stats.hits}/${total} (${pct}%)`;
}


export interface CompareProvidersOptions {
  sameSampling?: boolean;
  signal?: AbortSignal;
}

/** Compare same route across multiple providers */
export async function compareProviders(
  waypoints: LatLng[],
  providerIds: string[],
  qualityConfig: AnalysisQualityConfig,
  options?: CompareProvidersOptions | AbortSignal
): Promise<ElevationProfile[]> {
  const signal = options instanceof AbortSignal ? options : options?.signal;
  const sameSampling = options instanceof AbortSignal ? false : Boolean(options?.sameSampling);
  const filteredIds = providerIds.filter((id) => id !== 'auto');
  if (filteredIds.length === 0) return [];

  const effectiveConfig: AnalysisQualityConfig = {
    ...qualityConfig,
    mode: qualityConfig.mode === 'custom' ? 'custom' : 'balanced',
  };

  let sharedSamples: LatLng[] | undefined;
  if (sameSampling) {
    const stepM = resolveSampleSeparation(effectiveConfig.mode, effectiveConfig.sampleSeparation);
    const maxPoints = filteredIds.includes('opentopography')
      ? 25
      : filteredIds.some((id) => id.startsWith('opentopodata'))
        ? 400
        : 500;
    sharedSamples = samplePolylineAdaptive(waypoints, stepM, { maxPoints });
  }

  const results: ElevationProfile[] = [];
  for (const id of filteredIds) {
    if (signal?.aborted) break;
    try {
      const p = await generateProfile(
        `Comparación · ${id}`,
        waypoints,
        id,
        effectiveConfig,
        signal,
        sharedSamples
      );
      results.push(p);
    } catch (e) {
      if (signal?.aborted) break;
      console.warn(`Comparison failed for ${id}`, e);
    }
  }
  return results;
}

// ---- Exports ----

/**
 * CSV tabular: cabecera maquina-legible en la primera fila y una fila por
 * punto de la traza, con su distancia respecto al origen y su altitud.
 * Columnas: index,distance_km,distance_m,elevation_m,lat,lng,slope_pct
 * (distance_km/distance_m = distancia acumulada desde el origen;
 *  elevation_m = altitud del punto en metros). Los valores totales se
 * conservan en XLSX (hoja Estadisticas), JSON (summary) y GeoJSON
 * (properties), porque unas lineas de metadatos previas romperian la
 * lectura tabular directa del CSV.
 */
export function exportToCsv(profile: ElevationProfile): string {
  const lines = ['index,distance_km,distance_m,elevation_m,lat,lng,slope_pct'];
  profile.points.forEach((p, i) => {
    lines.push(
      `${i},${p.distance.toFixed(4)},${(p.distance * 1000).toFixed(1)},${p.elevation.toFixed(2)},${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.slope.toFixed(2)}`
    );
  });
  return lines.join('\n');
}

export function exportToGpx(profile: ElevationProfile): string {
  const pts = profile.points
    .map(
      (p) =>
        `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">\n        <ele>${p.elevation.toFixed(1)}</ele>\n      </trkpt>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Elevation Profile Studio" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(profile.name)}</name>
    <time>${profile.createdAt}</time>
    <desc>${escapeXml(
      `provider=${profile.providerId}; model=${profile.modelName || ''}; resolution=${profile.modelResolution || ''}; samples=${profile.sampleCount ?? profile.points.length}; separation_m=${profile.sampleSeparationM ?? ''}`
    )}</desc>
    <keywords>${escapeXml(profile.providerId)}</keywords>
  </metadata>
  <trk>
    <name>${escapeXml(profile.name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>`;
}

/**
 * GeoJSON: un unico Feature LineString con coordenadas [lng, lat, altitud_m].
 * Los valores por punto van en properties como arrays alineados indice a
 * indice con geometry.coordinates: distances_km[i], distances_m[i] y
 * elevations_m[i] corresponden a coordinates[i]. Se evita un Feature Point
 * por nodo porque el importador de la propia app (parseGeoJson) recogería
 * tambien esos puntos y duplicaria la traza al reimportar el archivo; con
 * arrays, el roundtrip reproduce exactamente la LineString original y las
 * herramientas GIS leen un GeoJSON valido estandar. Los totales se
 * conservan en properties (totalDistanceKm, elevationGainM, ...).
 */
export function exportToGeoJson(profile: ElevationProfile): string {
  const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
  return JSON.stringify(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            name: profile.name,
            providerId: profile.providerId,
            providerName: profile.providerName,
            model: profile.modelName,
            resolution: profile.modelResolution,
            sampleSeparationM: profile.sampleSeparationM,
            sampleCount: profile.sampleCount,
            pointCount: profile.points.length,
            quality: profile.quality,
            totalDistanceKm: profile.stats.totalDistance,
            elevationGainM: profile.stats.elevationGain,
            elevationLossM: profile.stats.elevationLoss,
            minElevationM: profile.stats.minElevation,
            maxElevationM: profile.stats.maxElevation,
            avgElevationM: profile.stats.avgElevation,
            startElevationM: profile.stats.startElevation,
            endElevationM: profile.stats.endElevation,
            maxSlopePct: profile.stats.maxSlope,
            responseMs: profile.responseMs,
            createdAt: profile.createdAt,
            software: 'Elevation Profile Studio',
            units: { distance: 'km', distance_m: 'm', elevation: 'm' },
            // Alineados indice a indice con geometry.coordinates.
            distances_km: profile.points.map((p) => round(p.distance, 4)),
            distances_m: profile.points.map((p) => round(p.distance * 1000, 1)),
            elevations_m: profile.points.map((p) => round(p.elevation, 2)),
          },
          geometry: {
            type: 'LineString',
            coordinates: profile.points.map((p) => [p.lng, p.lat, p.elevation]),
          },
        },
      ],
    },
    null,
    2
  );
}

/**
 * JSON completo: conserva todos los campos del perfil (compatibilidad) y
 * explicita los valores por punto. Cada elemento de points lleva index,
 * distance_km y distance_m (distancia acumulada desde el origen),
 * elevation_m (altitud en metros), lat, lng y slope_pct, ademas de los
 * campos heredados distance (km), elevation (m) y slope (%). Los totales
 * quedan en stats (heredado) y resumidos en summary.
 */
export function exportToJson(profile: ElevationProfile): string {
  const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
  return JSON.stringify(
    {
      ...profile,
      units: { distance: 'km', distance_m: 'm', elevation: 'm', slope: '%' },
      summary: {
        pointCount: profile.points.length,
        totalDistanceKm: profile.stats.totalDistance,
        totalDistanceM: round(profile.stats.totalDistance * 1000, 1),
        elevationGainM: profile.stats.elevationGain,
        elevationLossM: profile.stats.elevationLoss,
        minElevationM: profile.stats.minElevation,
        maxElevationM: profile.stats.maxElevation,
        avgElevationM: profile.stats.avgElevation,
        startElevationM: profile.stats.startElevation,
        endElevationM: profile.stats.endElevation,
      },
      points: profile.points.map((p, i) => ({
        index: i,
        distance: p.distance,
        distance_km: round(p.distance, 4),
        distance_m: round(p.distance * 1000, 1),
        elevation: p.elevation,
        elevation_m: round(p.elevation, 2),
        lat: p.lat,
        lng: p.lng,
        slope: p.slope,
        slope_pct: round(p.slope, 2),
      })),
    },
    null,
    2
  );
}

export const IMPORT_MAX_BYTES = 8 * 1024 * 1024; // 8 MB
export const IMPORT_MAX_POINTS = 5000;
export const IMPORT_MAX_GEOJSON_DEPTH = 10;

/**
 * B5: rechaza JSON con anidamiento excesivo antes de parsearlo/procesarlo.
 * Escaneo lineal que ignora llaves dentro de cadenas (con escapes).
 * Nota GPX/KML: se mantiene el parseo por regex de etiquetas numéricas
 * (lat/lon y <coordinates>); no procesa entidades XML ni ejecuta marcado,
 * por lo que introducir un parser XML completo tendría más impacto y
 * superficie (entidades/XXE según el parser) que beneficio hoy. Revisar
 * si el formato de importación crece en complejidad.
 */
function assertJsonDepthWithinLimit(text: string, maxDepth: number): void {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') {
      depth++;
      if (depth > maxDepth) {
        throw new Error(`GeoJSON demasiado anidado (profundidad > ${maxDepth}).`);
      }
    } else if (ch === '}' || ch === ']') {
      depth = Math.max(0, depth - 1);
    }
  }
}
export const IMPORT_TARGET_POINTS = 400;

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** Extract lat/lon from a GPX point tag regardless of attribute order */
function gpxLatLng(tag: string): LatLng | null {
  const latM = /\blat=["']([-+\d.eE]+)["']/i.exec(tag);
  const lonM = /\blon=["']([-+\d.eE]+)["']/i.exec(tag);
  if (!latM || !lonM) return null;
  const lat = parseFloat(latM[1]);
  const lng = parseFloat(lonM[1]);
  if (!isValidCoord(lat, lng)) return null;
  return { lat, lng };
}

/** Parse GPX tracks / routes / waypoints (attribute order independent) */
export function parseGpx(text: string): LatLng[] {
  const pts: LatLng[] = [];
  // Prefer track points
  const trk = text.match(/<trkpt\b[^>]*>/gi) || [];
  for (const tag of trk) {
    const p = gpxLatLng(tag);
    if (p) pts.push(p);
  }
  if (pts.length < 2) {
    const rte = text.match(/<rtept\b[^>]*>/gi) || [];
    for (const tag of rte) {
      const p = gpxLatLng(tag);
      if (p) pts.push(p);
    }
  }
  if (pts.length < 2) {
    const wpt = text.match(/<wpt\b[^>]*>/gi) || [];
    for (const tag of wpt) {
      const p = gpxLatLng(tag);
      if (p) pts.push(p);
    }
  }
  return dedupeSequential(pts);
}

/** Parse GeoJSON LineString / MultiLineString / GeometryCollection / Feature(s) */
export function parseGeoJson(text: string): LatLng[] {
  assertJsonDepthWithinLimit(text, IMPORT_MAX_GEOJSON_DEPTH);
  const data = JSON.parse(text);
  const pts: LatLng[] = [];

  const addLine = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    for (const c of coords) {
      if (Array.isArray(c) && c.length >= 2 && typeof c[0] === 'number' && typeof c[1] === 'number') {
        const lng = Number(c[0]);
        const lat = Number(c[1]);
        if (isValidCoord(lat, lng)) pts.push({ lat, lng });
      }
    }
  };

  const handleGeom = (
    g: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null,
    depth = 0
  ) => {
    if (!g || !g.type || depth > IMPORT_MAX_GEOJSON_DEPTH) return;
    switch (g.type) {
      case 'LineString':
        addLine(g.coordinates);
        break;
      case 'MultiLineString':
        if (Array.isArray(g.coordinates)) {
          for (const line of g.coordinates) addLine(line);
        }
        break;
      case 'Point': {
        const c = g.coordinates as unknown[];
        if (Array.isArray(c) && c.length >= 2 && typeof c[0] === 'number' && typeof c[1] === 'number') {
          if (isValidCoord(c[1], c[0])) pts.push({ lat: c[1], lng: c[0] });
        }
        break;
      }
      case 'MultiPoint':
        addLine(g.coordinates);
        break;
      case 'GeometryCollection':
        if (Array.isArray(g.geometries)) {
          for (const sub of g.geometries)
            handleGeom(sub as { type?: string; coordinates?: unknown }, depth + 1);
        }
        break;
      default:
        break;
    }
  };

  if (data.type === 'FeatureCollection') {
    for (const f of data.features || []) handleGeom(f.geometry);
  } else if (data.type === 'Feature') {
    handleGeom(data.geometry);
  } else {
    handleGeom(data);
  }
  return dedupeSequential(pts);
}

/** KML / KMZ-like coordinate blocks (LineString, tracks) */
export function parseKml(text: string): LatLng[] {
  const pts: LatLng[] = [];
  const re = /<coordinates[^>]*>([\s\S]*?)<\/coordinates>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const block = m[1].trim();
    const pairs = block.split(/[\s\n\r]+/).filter(Boolean);
    for (const pair of pairs) {
      const parts = pair.split(',');
      if (parts.length >= 2) {
        const lng = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);
        if (isValidCoord(lat, lng)) {
          pts.push({ lat, lng });
        }
      }
    }
  }
  return dedupeSequential(pts);
}

function dedupeSequential(pts: LatLng[]): LatLng[] {
  if (pts.length === 0) return pts;
  const out: LatLng[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    if (Math.abs(prev.lat - pts[i].lat) > 1e-8 || Math.abs(prev.lng - pts[i].lng) > 1e-8) {
      out.push(pts[i]);
    }
  }
  return out;
}

/**
 * Downsample a dense track to ~targetPoints while preserving start/end
 * and roughly uniform distance along the path.
 */
export function downsampleTrack(pts: LatLng[], targetPoints = IMPORT_TARGET_POINTS): LatLng[] {
  if (pts.length <= targetPoints) return pts;
  const total = polylineLength(pts);
  if (total < 1) {
    const step = Math.ceil(pts.length / targetPoints);
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  }
  const stepM = total / (targetPoints - 1);
  const out: LatLng[] = [pts[0]];
  let acc = 0;
  let nextTarget = stepM;
  for (let i = 1; i < pts.length - 1; i++) {
    acc += haversineDistance(pts[i - 1], pts[i]);
    if (acc >= nextTarget) {
      out.push(pts[i]);
      nextTarget += stepM;
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export type ImportResult =
  | { ok: true; points: LatLng[]; originalCount: number; downsampled: boolean }
  | { ok: false; error: string };

/** Unified import with size limits and downsampling */
export async function importTrackFile(file: File): Promise<ImportResult> {
  if (file.size > IMPORT_MAX_BYTES) {
    return {
      ok: false,
      error: `Archivo demasiado grande (${(file.size / 1024 / 1024).toFixed(1)} MB). Máximo 8 MB.`,
    };
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'No se pudo leer el archivo.' };
  }
  if (!text || text.trim().length < 10) {
    return { ok: false, error: 'El archivo está vacío o es inválido.' };
  }

  const name = file.name.toLowerCase();
  let pts: LatLng[] = [];
  try {
    if (name.endsWith('.gpx') || text.includes('<gpx')) pts = parseGpx(text);
    else if (name.endsWith('.kml') || text.includes('<kml')) pts = parseKml(text);
    else if (
      name.endsWith('.geojson') ||
      name.endsWith('.json') ||
      text.trim().startsWith('{') ||
      text.trim().startsWith('[')
    ) {
      pts = parseGeoJson(text);
    } else {
      return { ok: false, error: 'Formato no soportado. Usa GPX, GeoJSON o KML.' };
    }
  } catch {
    return { ok: false, error: 'Error al interpretar el archivo (JSON/XML inválido).' };
  }

  if (pts.length < 2) {
    return { ok: false, error: 'No se encontró una geometría con al menos 2 puntos.' };
  }
  const originalCount = pts.length;
  let downsampled = false;
  if (pts.length > IMPORT_TARGET_POINTS) {
    pts = downsampleTrack(pts, IMPORT_TARGET_POINTS);
    downsampled = true;
  }
  return { ok: true, points: pts, originalCount, downsampled };
}

// Keep a thin mock for offline demos only (not used by default)
export function generateMockProfile(
  routeName: string,
  waypointsList: LatLng[],
  providerId: string,
  qualityConfig: AnalysisQualityConfig
): ElevationProfile {
  // Minimal fallback — real path is generateProfile
  const origin = waypointsList[0];
  const destination = waypointsList[waypointsList.length - 1];
  const samples = samplePolyline(waypointsList, resolveSampleSeparation(qualityConfig.mode, qualityConfig.sampleSeparation));
  const elevs = samples.map((_, i) => 1000 + Math.sin(i * 0.3) * 200);
  const points = buildProfilePoints(samples, elevs);
  const stats = computeStats(points);
  return {
    id: generateId(),
    name: routeName,
    origin,
    destination,
    waypoints: waypointsList.map((w, i) => ({
      id: `wp_${i}`,
      name: i === 0 ? 'Inicio' : i === waypointsList.length - 1 ? 'Fin' : `P${i}`,
      ...w,
      elevation: elevs[Math.min(i, elevs.length - 1)] || 0,
    })),
    points,
    stats: {
      ...stats,
    },
    slopeDistribution: computeSlopeDistribution(points),
    providerId,
    quality: qualityConfig.mode,
    createdAt: new Date().toISOString(),
  };
}
