import {
  ElevationProfile,
  DemProvider,
  AnalysisQualityConfig,
  LatLng,
  ProfilePoint,
  ElevationResult,
} from '../types';
import {
  samplePolyline,
  buildProfilePoints,
  smoothElevations,
  computeStats,
  computeSlopeDistribution,
  isInSpain,
  isInEurope,
  generateId,
  haversineDistance,
  polylineLength,
} from '../lib/geo';
import { DemAdapter, ProviderError } from './providers/types';
import { IgnMdt05Adapter } from './providers/ign';
import { OpenTopoDataAdapter } from './providers/opentopodata';
import { OpenElevationAdapter } from './providers/openelevation';
import { ElevationApiEuAdapter } from './providers/elevationapi';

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
};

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
  waypoints: LatLng[]
): Promise<{ adapter: DemAdapter; resolvedId: string }> {
  if (providerId !== 'auto' && adapters[providerId]) {
    return { adapter: adapters[providerId], resolvedId: providerId };
  }

  // Auto cascade
  if (isInSpain(waypoints)) {
    try {
      const ign = adapters.ign_mdt05;
      if (await ign.checkAvailability()) {
        return { adapter: ign, resolvedId: 'ign_mdt05' };
      }
    } catch {
      /* fall through */
    }
  }

  if (isInEurope(waypoints)) {
    try {
      const eu = adapters.opentopodata_eudem;
      // Don't hammer availability; try once
      return { adapter: eu, resolvedId: 'opentopodata_eudem' };
    } catch {
      /* fall through */
    }
  }

  // Global default: Open Topo Data SRTM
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
  signal?: AbortSignal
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

  const { adapter, resolvedId } = await selectProvider(providerId, waypointsList);
  const meta = adapter.getMetadata();

  let samples: LatLng[];
  let elevations: (number | null)[];
  let distancesFromProvider: number[] | undefined;

  // Prefer native profile endpoint (IGN)
  if (adapter.getProfile) {
    try {
      const native = await adapter.getProfile(waypointsList, stepM);
      if (native && native.points.length > 0) {
        samples = native.points.map((p) => ({ lat: p.lat, lng: p.lng }));
        elevations = native.points.map((p) => p.elevation);
        distancesFromProvider = native.distances;
      } else {
        throw new Error('empty native profile');
      }
    } catch (e) {
      // Fallback to sampling + getElevations
      if (e instanceof ProviderError && e.code === 'out_of_coverage') {
        // try next provider in auto mode
        if (providerId === 'auto' || providerId === 'ign_mdt05') {
          const fallback = adapters.opentopodata;
          samples = samplePolyline(waypointsList, stepM);
          const results = await fallback.getElevations(samples);
          elevations = results.map((r) => r.elevation);
          // override resolved
          Object.assign(meta, fallback.getMetadata());
          // continue below
        } else {
          throw e;
        }
      } else {
        samples = samplePolyline(waypointsList, stepM);
        // Cap sample count for free APIs
        const maxSamples = resolvedId === 'opentopodata' || resolvedId === 'opentopodata_eudem' ? 400 : 800;
        if (samples.length > maxSamples) {
          const factor = Math.ceil(samples.length / maxSamples);
          samples = samples.filter((_, i) => i % factor === 0 || i === samples.length - 1);
        }
        const results = await adapter.getElevations(samples);
        elevations = results.map((r) => r.elevation);
      }
    }
  } else {
    samples = samplePolyline(waypointsList, stepM);
    const maxSamples =
      resolvedId.startsWith('opentopodata') ? 400 : resolvedId === 'openelevation' ? 500 : 600;
    if (samples.length > maxSamples) {
      const factor = Math.ceil(samples.length / maxSamples);
      samples = samples.filter((_, i) => i % factor === 0 || i === samples.length - 1);
    }
    if (signal?.aborted) throw new ProviderError('Cancelado', 'unknown');
    const results = await adapter.getElevations(samples);
    elevations = results.map((r) => r.elevation);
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

  let smoothedPoints: ProfilePoint[] | undefined;
  if (qualityConfig.smoothing) {
    smoothedPoints = smoothElevations(points, 5);
  }

  const statsSource = smoothedPoints && qualityConfig.smoothing ? smoothedPoints : points;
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
    quality: qualityConfig.mode,
    createdAt: new Date().toISOString(),
  };
}

/** Compare same route across multiple providers */
export async function compareProviders(
  waypoints: LatLng[],
  providerIds: string[],
  qualityConfig: AnalysisQualityConfig
): Promise<ElevationProfile[]> {
  const results: ElevationProfile[] = [];
  for (const id of providerIds) {
    if (id === 'auto') continue;
    try {
      const p = await generateProfile(`Comparación · ${id}`, waypoints, id, {
        ...qualityConfig,
        mode: qualityConfig.mode === 'custom' ? 'custom' : 'balanced',
      });
      results.push(p);
    } catch (e) {
      console.warn(`Comparison failed for ${id}`, e);
    }
  }
  return results;
}

// ---- Exports ----

export function exportToCsv(profile: ElevationProfile): string {
  const lines = [
    'index,distance_km,elevation_m,lat,lng,slope_pct',
  ];
  profile.points.forEach((p, i) => {
    lines.push(
      `${i},${p.distance.toFixed(4)},${p.elevation.toFixed(2)},${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.slope.toFixed(2)}`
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
  </metadata>
  <trk>
    <name>${escapeXml(profile.name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>`;
}

export function exportToGeoJson(profile: ElevationProfile): string {
  return JSON.stringify(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            name: profile.name,
            provider: profile.providerId,
            model: profile.modelName,
            resolution: profile.modelResolution,
            totalDistanceKm: profile.stats.totalDistance,
            elevationGainM: profile.stats.elevationGain,
            elevationLossM: profile.stats.elevationLoss,
            minElevationM: profile.stats.minElevation,
            maxElevationM: profile.stats.maxElevation,
            sampleCount: profile.sampleCount,
            createdAt: profile.createdAt,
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

export function exportToJson(profile: ElevationProfile): string {
  return JSON.stringify(profile, null, 2);
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Parse simple GPX track/route into waypoints */
export function parseGpx(text: string): LatLng[] {
  const pts: LatLng[] = [];
  const re = /<trkpt[^>]*\slat=["']([-\d.]+)["'][^>]*\slon=["']([-\d.]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    pts.push({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });
  }
  if (pts.length < 2) {
    const re2 = /<rtept[^>]*\slat=["']([-\d.]+)["'][^>]*\slon=["']([-\d.]+)["'][^>]*>/gi;
    while ((m = re2.exec(text))) {
      pts.push({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });
    }
  }
  if (pts.length < 2) {
    // wpt
    const re3 = /<wpt[^>]*\slat=["']([-\d.]+)["'][^>]*\slon=["']([-\d.]+)["'][^>]*>/gi;
    while ((m = re3.exec(text))) {
      pts.push({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });
    }
  }
  return pts;
}

/** Parse GeoJSON LineString / MultiLineString / FeatureCollection */
export function parseGeoJson(text: string): LatLng[] {
  const data = JSON.parse(text);
  const pts: LatLng[] = [];

  const addCoords = (coords: number[][]) => {
    for (const c of coords) {
      if (Array.isArray(c) && c.length >= 2) {
        pts.push({ lat: c[1], lng: c[0] });
      }
    }
  };

  const handleGeom = (g: { type: string; coordinates: unknown }) => {
    if (!g) return;
    if (g.type === 'LineString') addCoords(g.coordinates as number[][]);
    else if (g.type === 'MultiLineString') {
      for (const line of g.coordinates as number[][][]) addCoords(line);
    } else if (g.type === 'Point') {
      const c = g.coordinates as number[];
      pts.push({ lat: c[1], lng: c[0] });
    }
  };

  if (data.type === 'FeatureCollection') {
    for (const f of data.features || []) handleGeom(f.geometry);
  } else if (data.type === 'Feature') {
    handleGeom(data.geometry);
  } else {
    handleGeom(data);
  }
  return pts;
}

/** Very light KML LineString extractor */
export function parseKml(text: string): LatLng[] {
  const pts: LatLng[] = [];
  const re = /<coordinates[^>]*>([\s\S]*?)<\/coordinates>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const block = m[1].trim();
    const pairs = block.split(/[\s\n]+/).filter(Boolean);
    for (const pair of pairs) {
      const parts = pair.split(',');
      if (parts.length >= 2) {
        const lng = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) pts.push({ lat, lng });
      }
    }
  }
  return pts;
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
