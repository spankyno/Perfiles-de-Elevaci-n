import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';

const BASE = 'https://www.elevation-api.eu/v1/elevation';

export class ElevationApiEuAdapter implements DemAdapter {
  id = 'free_elevation';

  getMetadata(): ProviderMetadata {
    return {
      id: this.id,
      name: 'Free Elevation API (EU)',
      model: 'Copernicus DEM / Terrain',
      resolution: '~30 m',
      coverage: 'Global',
      available: true,
    };
  }

  async checkAvailability(): Promise<boolean> {
    try {
      const res = await fetch(`${BASE}/0/0?json`, {
        signal: AbortSignal.timeout(8000),
      });
      return res.ok || res.status === 501;
    } catch {
      return false;
    }
  }

  async getElevation(lat: number, lng: number): Promise<number | null> {
    try {
      const res = await fetch(`${BASE}/${lat}/${lng}?json`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      // can be number or { elevation: n }
      if (typeof data === 'number') return data;
      if (data && typeof data.elevation === 'number') return data.elevation;
      return null;
    } catch {
      throw new ProviderError('elevation-api.eu: timeout', 'timeout');
    }
  }

  async getElevations(points: LatLng[]): Promise<ElevationResult[]> {
    if (points.length === 0) return [];
    // Batch endpoint
    const pts = points.map((p) => [p.lat, p.lng]);
    // Limit batch size
    const BATCH = 40;
    const all: ElevationResult[] = [];

    for (let i = 0; i < points.length; i += BATCH) {
      const chunk = pts.slice(i, i + BATCH);
      const url = `${BASE}?pts=${encodeURIComponent(JSON.stringify(chunk))}`;
      let res: Response;
      try {
        res = await fetch(url, { signal: AbortSignal.timeout(45000) });
      } catch {
        throw new ProviderError('elevation-api.eu: timeout', 'timeout');
      }
      if (res.status === 429) {
        throw new ProviderError('elevation-api.eu: cuota excedida', 'quota', 429);
      }
      if (!res.ok) {
        throw new ProviderError(`elevation-api.eu: HTTP ${res.status}`, 'network', res.status);
      }
      const data = await res.json();
      // { results: [{ elevation, latitude, longitude }, ...] }
      const results = data.results || (Array.isArray(data) ? data : [data]);
      for (let j = 0; j < results.length; j++) {
        const r = results[j];
        const elev =
          typeof r === 'number'
            ? r
            : r?.elevation != null
              ? Number(r.elevation)
              : null;
        all.push({
          lat: r?.latitude ?? points[i + j]?.lat ?? 0,
          lng: r?.longitude ?? points[i + j]?.lng ?? 0,
          elevation: elev != null && Number.isFinite(elev) ? elev : null,
          dataset: 'elevation-api.eu',
        });
      }
    }
    return all;
  }
}
