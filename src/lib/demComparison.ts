/**
 * Multi-DEM comparison helpers:
 * - Cumulative distance alignment (linear interpolation)
 * - Difference metrics (mean delta, RMSE, max absolute difference)
 */

import type { ElevationProfile, ProfilePoint } from '../types';

export interface ComparisonMetrics {
  providerId: string;
  isReference: boolean;
  matchedPoints: number;
  meanDeltaM: number;
  rmseM: number;
  maxAbsDiffM: number;
}

export interface AlignedDemSeries {
  providerId: string;
  label: string;
  color: string;
  elevationsM: (number | null)[];
}

export interface AlignedComparisonResult {
  referenceId: string;
  distancesKm: number[];
  series: AlignedDemSeries[];
  metrics: Record<string, ComparisonMetrics>;
}

const SERIES_COLORS = [
  '#2563eb', // blue
  '#ea580c', // orange
  '#16a34a', // green
  '#9333ea', // purple
  '#db2777', // pink
  '#0891b2', // cyan
];

/**
 * Linearly interpolate elevation at `targetKm` along cumulative-distance-sorted `points`.
 * Returns null if `targetKm` lies outside the profile's distance span.
 */
export function interpolateElevationAtDistance(
  points: ProfilePoint[],
  targetKm: number
): number | null {
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const eps = 1e-6;
  if (targetKm < first.distance - eps || targetKm > last.distance + eps) return null;
  if (targetKm <= first.distance + eps) return first.elevation;
  if (targetKm >= last.distance - eps) return last.elevation;

  // Binary search for the segment containing targetKm
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].distance <= targetKm) lo = mid;
    else hi = mid;
  }

  const a = points[lo];
  const b = points[hi];
  const span = b.distance - a.distance;
  if (span <= 1e-9) return a.elevation;
  const t = (targetKm - a.distance) / span;
  return a.elevation + (b.elevation - a.elevation) * t;
}

/**
 * Align multiple elevation profiles onto the reference profile's cumulative distance axis
 * and compute Δ media, RMSE and max absolute difference against the reference.
 */
export function buildAlignedComparison(
  profiles: ElevationProfile[],
  preferredReferenceId?: string
): AlignedComparisonResult | null {
  if (profiles.length === 0) return null;

  const ref =
    (preferredReferenceId && profiles.find((p) => p.providerId === preferredReferenceId)) ||
    profiles[0];

  if (!ref.points.length) return null;

  const distancesKm = ref.points.map((p) => p.distance);
  const series: AlignedDemSeries[] = [];
  const metrics: Record<string, ComparisonMetrics> = {};

  profiles.forEach((profile, idx) => {
    const isRef = profile.providerId === ref.providerId;
    const label = profile.providerName || profile.providerId;
    const color = SERIES_COLORS[idx % SERIES_COLORS.length];

    const elevationsM = distancesKm.map((d, i) =>
      isRef ? ref.points[i].elevation : interpolateElevationAtDistance(profile.points, d)
    );

    series.push({
      providerId: profile.providerId,
      label,
      color,
      elevationsM,
    });

    if (isRef) {
      metrics[profile.providerId] = {
        providerId: profile.providerId,
        isReference: true,
        matchedPoints: distancesKm.length,
        meanDeltaM: 0,
        rmseM: 0,
        maxAbsDiffM: 0,
      };
    } else {
      let sumDelta = 0;
      let sumSq = 0;
      let maxAbs = 0;
      let count = 0;

      for (let i = 0; i < distancesKm.length; i++) {
        const e = elevationsM[i];
        if (e == null || !Number.isFinite(e)) continue;
        const delta = e - ref.points[i].elevation;
        sumDelta += delta;
        sumSq += delta * delta;
        const abs = Math.abs(delta);
        if (abs > maxAbs) maxAbs = abs;
        count++;
      }

      metrics[profile.providerId] = {
        providerId: profile.providerId,
        isReference: false,
        matchedPoints: count,
        meanDeltaM: count > 0 ? Math.round((sumDelta / count) * 100) / 100 : 0,
        rmseM: count > 0 ? Math.round(Math.sqrt(sumSq / count) * 100) / 100 : 0,
        maxAbsDiffM: Math.round(maxAbs * 100) / 100,
      };
    }
  });

  return {
    referenceId: ref.providerId,
    distancesKm,
    series,
    metrics,
  };
}
