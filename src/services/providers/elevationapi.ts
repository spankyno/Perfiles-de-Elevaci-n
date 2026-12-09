import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';
import { createRequestSignal, enqueueProviderRequest } from '../../lib/rateLimiter';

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

  async checkAvailability(signal?: AbortSignal): Promise<boolean> {
    const req = createRequestSignal(8000, signal);
    try {
      const res = await enqueueProviderRequest(
        this.id,
        () => fetch(`${BASE}/0/0?json`, { signal: req.signal }),
        req.signal
      );
      return res.ok || res.status === 501;
    } catch {
      return false;
    } finally {
      req.cleanup();
    }
  }

  async getElevation(lat: number, lng: number, signal?: AbortSignal): Promise<number | null> {
    const req = createRequestSignal(15000, signal);
    try {
      const res = await enqueueProviderRequest(
        this.id,
        () => fetch(`${BASE}/${lat}/${lng}?json`, { signal: req.signal }),
        req.signal
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (typeof data === 'number') return data;
      if (data && typeof data.elevation === 'number') return data.elevation;
      return null;
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new ProviderError('Petición cancelada', 'aborted');
      }
      throw new ProviderError('elevation-api.eu: timeout', 'timeout');
    } finally {
      req.cleanup();
    }
  }

  async getElevations(points: LatLng[], signal?: AbortSignal): Promise<ElevationResult[]> {
    if (points.length === 0) return [];
    const pts = points.map((p) => [p.lat, p.lng]);
    const BATCH = 40;
    const all: ElevationResult[] = [];

    for (let i = 0; i < points.length; i += BATCH) {
      if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
      const chunk = pts.slice(i, i + BATCH);
      const url = `${BASE}?pts=${encodeURIComponent(JSON.stringify(chunk))}`;
      const req = createRequestSignal(45000, signal);
      let res: Response;
      try {
        res = await enqueueProviderRequest(
          this.id,
          () => fetch(url, { signal: req.signal }),
          req.signal
        );
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
          throw new ProviderError('Petición cancelada', 'aborted');
        }
        throw new ProviderError('elevation-api.eu: timeout', 'timeout');
      } finally {
        req.cleanup();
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
