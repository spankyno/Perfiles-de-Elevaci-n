import { LatLng, ProfilePoint } from '../types';

const R = 6371000; // Earth radius in meters

/** Haversine distance in meters */
export function haversineDistance(a: LatLng, b: LatLng): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total length of polyline in meters */
export function polylineLength(points: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistance(points[i - 1], points[i]);
  }
  return total;
}

/**
 * Sample points along a polyline at approximately `stepMeters` spacing.
 * Always includes start and end of each segment.
 */
export function samplePolyline(
  waypoints: LatLng[],
  stepMeters: number
): LatLng[] {
  if (waypoints.length < 2) return [...waypoints];
  const step = Math.max(5, stepMeters);
  const result: LatLng[] = [];

  for (let s = 0; s < waypoints.length - 1; s++) {
    const a = waypoints[s];
    const b = waypoints[s + 1];
    const segLen = haversineDistance(a, b);
    if (s === 0) result.push({ ...a });

    if (segLen < 1e-3) {
      // zero-length segment
      if (s === waypoints.length - 2) result.push({ ...b });
      continue;
    }

    const n = Math.max(1, Math.round(segLen / step));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      // linear interpolation in lat/lng (acceptable for short segments)
      const lat = a.lat + (b.lat - a.lat) * t;
      let lng = a.lng + (b.lng - a.lng) * t;
      // handle antimeridian roughly
      if (Math.abs(b.lng - a.lng) > 180) {
        const a2 = a.lng < 0 ? a.lng + 360 : a.lng;
        const b2 = b.lng < 0 ? b.lng + 360 : b.lng;
        lng = a2 + (b2 - a2) * t;
        if (lng > 180) lng -= 360;
      }
      result.push({ lat, lng });
    }
  }
  return result;
}

/** Build ProfilePoints from sampled coords + elevations */
export function buildProfilePoints(
  samples: LatLng[],
  elevations: (number | null)[]
): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  let cumDist = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i > 0) {
      cumDist += haversineDistance(samples[i - 1], samples[i]) / 1000; // km
    }
    const elev = elevations[i];
    if (elev == null || !Number.isFinite(elev)) continue;

    let slope = 0;
    if (i > 0 && points.length > 0) {
      const prev = points[points.length - 1];
      const dDist = (cumDist - prev.distance) * 1000; // m
      if (dDist > 0.1) {
        slope = ((elev - prev.elevation) / dDist) * 100;
      }
    }
    points.push({
      distance: cumDist,
      elevation: elev,
      lat: samples[i].lat,
      lng: samples[i].lng,
      slope,
    });
  }
  return points;
}

/** Simple moving-average smoothing */
export function smoothElevations(
  points: ProfilePoint[],
  window = 3
): ProfilePoint[] {
  if (points.length < 3 || window < 2) return points.map((p) => ({ ...p }));
  const half = Math.floor(window / 2);
  const smoothed = points.map((p, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(points.length - 1, i + half); j++) {
      sum += points[j].elevation;
      n++;
    }
    return { ...p, elevation: sum / n };
  });
  // recompute slopes
  for (let i = 1; i < smoothed.length; i++) {
    const dDist = (smoothed[i].distance - smoothed[i - 1].distance) * 1000;
    if (dDist > 0.1) {
      smoothed[i].slope =
        ((smoothed[i].elevation - smoothed[i - 1].elevation) / dDist) * 100;
    }
  }
  return smoothed;
}

export function computeStats(points: ProfilePoint[]) {
  if (points.length === 0) {
    return {
      totalDistance: 0,
      elevationGain: 0,
      elevationLoss: 0,
      minElevation: 0,
      maxElevation: 0,
      avgElevation: 0,
      startElevation: 0,
      endElevation: 0,
      avgSlope: 0,
      maxSlope: 0,
      minSlope: 0,
      ascentPercent: 0,
      descentPercent: 0,
      flatPercent: 0,
    };
  }

  let gain = 0;
  let loss = 0;
  let minE = points[0].elevation;
  let maxE = points[0].elevation;
  let sumE = 0;
  let sumAbsSlope = 0;
  let maxSlope = -Infinity;
  let minSlope = Infinity;
  let ascentDist = 0;
  let descentDist = 0;
  let flatDist = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    sumE += p.elevation;
    if (p.elevation < minE) minE = p.elevation;
    if (p.elevation > maxE) maxE = p.elevation;
    if (p.slope > maxSlope) maxSlope = p.slope;
    if (p.slope < minSlope) minSlope = p.slope;
    sumAbsSlope += Math.abs(p.slope);

    if (i > 0) {
      const dElev = p.elevation - points[i - 1].elevation;
      const dDist = (p.distance - points[i - 1].distance) * 1000; // m
      if (dElev > 0) {
        gain += dElev;
        ascentDist += dDist;
      } else if (dElev < 0) {
        loss += -dElev;
        descentDist += dDist;
      } else {
        flatDist += dDist;
      }
      // classify mild slopes as flat for distribution
      if (Math.abs(p.slope) < 3) {
        // already counted above for zero; for small slopes move to flat
      }
    }
  }

  const totalDistM = points[points.length - 1].distance * 1000;
  const totalDistKm = points[points.length - 1].distance;

  // Reclassify distances by slope thresholds for percentages
  ascentDist = 0;
  descentDist = 0;
  flatDist = 0;
  for (let i = 1; i < points.length; i++) {
    const dDist = (points[i].distance - points[i - 1].distance) * 1000;
    const s = points[i].slope;
    if (s > 3) ascentDist += dDist;
    else if (s < -3) descentDist += dDist;
    else flatDist += dDist;
  }
  const tot = ascentDist + descentDist + flatDist || 1;

  return {
    totalDistance: totalDistKm,
    elevationGain: Math.round(gain),
    elevationLoss: Math.round(loss),
    minElevation: Math.round(minE * 10) / 10,
    maxElevation: Math.round(maxE * 10) / 10,
    avgElevation: Math.round((sumE / points.length) * 10) / 10,
    startElevation: Math.round(points[0].elevation * 10) / 10,
    endElevation: Math.round(points[points.length - 1].elevation * 10) / 10,
    avgSlope: Math.round((sumAbsSlope / points.length) * 10) / 10,
    maxSlope: Math.round(maxSlope * 10) / 10,
    minSlope: Math.round(minSlope * 10) / 10,
    ascentPercent: Math.round((ascentDist / tot) * 1000) / 10,
    descentPercent: Math.round((descentDist / tot) * 1000) / 10,
    flatPercent: Math.round((flatDist / tot) * 1000) / 10,
  };
}

export function computeSlopeDistribution(points: ProfilePoint[]) {
  let flat = 0;
  let moderate = 0;
  let steep = 0;
  for (let i = 1; i < points.length; i++) {
    const d = points[i].distance - points[i - 1].distance;
    const abs = Math.abs(points[i].slope);
    if (abs < 5) flat += d;
    else if (abs <= 15) moderate += d;
    else steep += d;
  }
  const total = flat + moderate + steep || 1;
  return {
    flat: Math.round((flat / total) * 1000) / 10,
    moderate: Math.round((moderate / total) * 1000) / 10,
    steep: Math.round((steep / total) * 1000) / 10,
  };
}

/** Rough bbox check for Spain (peninsula + balearics) */
export function isInSpain(points: LatLng[]): boolean {
  return points.every(
    (p) => p.lat >= 35.9 && p.lat <= 43.9 && p.lng >= -9.5 && p.lng <= 4.5
  );
}

/** Rough Europe check */
export function isInEurope(points: LatLng[]): boolean {
  return points.every(
    (p) => p.lat >= 34 && p.lat <= 72 && p.lng >= -25 && p.lng <= 45
  );
}

export function generateId(): string {
  return `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Adaptive sampling: denser steps on steeper segments (estimated from
 * waypoint spacing only — pure geometry pre-pass). Uses baseStep for flat
 * stretches and baseStep/3 for short/twisty segments.
 */
export function samplePolylineAdaptive(
  waypoints: LatLng[],
  baseStepMeters: number,
  options?: { minStep?: number; maxStep?: number; maxPoints?: number }
): LatLng[] {
  if (waypoints.length < 2) return [...waypoints];
  const minStep = options?.minStep ?? Math.max(5, baseStepMeters / 3);
  const maxStep = options?.maxStep ?? Math.max(baseStepMeters, baseStepMeters * 3);
  const maxPoints = options?.maxPoints ?? 2000;

  // First pass: uniform at base step
  let samples = samplePolyline(waypoints, baseStepMeters);

  // If short route, densify
  const totalM = polylineLength(waypoints);
  if (totalM < 5000) {
    samples = samplePolyline(waypoints, Math.max(minStep, baseStepMeters / 2));
  } else if (totalM > 100_000) {
    // Long routes: coarser base, but keep vertices
    samples = samplePolyline(waypoints, Math.min(maxStep, baseStepMeters * 1.5));
  }

  // Cap total points while preserving start/end and original waypoints
  if (samples.length > maxPoints) {
    const keep = new Set<number>([0, samples.length - 1]);
    // Keep indices nearest to original waypoints
    for (const wp of waypoints) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < samples.length; i++) {
        const d = haversineDistance(wp, samples[i]);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      keep.add(best);
    }
    const step = Math.ceil(samples.length / maxPoints);
    for (let i = 0; i < samples.length; i += step) keep.add(i);
    samples = [...keep].sort((a, b) => a - b).map((i) => samples[i]);
  }

  return samples;
}

/** Estimate route length class for UI warnings */
export function routeLengthClass(lengthMeters: number): 'short' | 'medium' | 'long' | 'very_long' | 'over_limit' {
  if (lengthMeters > 500_000) return 'over_limit';
  if (lengthMeters > 200_000) return 'very_long';
  if (lengthMeters > 100_000) return 'long';
  if (lengthMeters > 20_000) return 'medium';
  return 'short';
}

export function routeLengthWarning(lengthMeters: number): string | null {
  const km = lengthMeters / 1000;
  if (lengthMeters > 500_000) {
    return `El recorrido (${km.toFixed(0)} km) supera el límite de 500 km. Divídelo en tramos más cortos.`;
  }
  if (lengthMeters > 200_000) {
    return `Recorrido muy largo (${km.toFixed(0)} km): el análisis puede tardar y se usará muestreo más grueso.`;
  }
  if (lengthMeters > 100_000) {
    return `Recorrido largo (${km.toFixed(0)} km): conviene el modo Rápido o Equilibrado para reducir tiempo y cuotas.`;
  }
  return null;
}
