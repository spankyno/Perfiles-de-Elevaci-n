import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';
import { createRequestSignal, enqueueProviderRequest } from '../../lib/rateLimiter';

const BASE = 'https://api.open-elevation.com/api/v1/lookup';

export class OpenElevationAdapter implements DemAdapter {
  id = 'openelevation';

  getMetadata(): ProviderMetadata {
    return {
      id: this.id,
      name: 'Open-Elevation',
      model: 'SRTM / Terrain',
      resolution: '~30–90 m',
      coverage: 'Global',
      available: true,
    };
  }

  async checkAvailability(signal?: AbortSignal): Promise<boolean> {
    const req = createRequestSignal(8000, signal);
    try {
      const res = await enqueueProviderRequest(
        this.id,
        () => fetch(`${BASE}?locations=0,0`, { signal: req.signal }),
        req.signal
      );
      return res.ok;
    } catch {
      return false;
    } finally {
      req.cleanup();
    }
  }

  async getElevation(lat: number, lng: number, signal?: AbortSignal): Promise<number | null> {
    const results = await this.getElevations([{ lat, lng }], signal);
    return results[0]?.elevation ?? null;
  }

  async getElevations(points: LatLng[], signal?: AbortSignal): Promise<ElevationResult[]> {
    if (points.length === 0) return [];
    if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
    const body = {
      locations: points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
    };

    const req = createRequestSignal(45000, signal);
    let res: Response;
    try {
      res = await enqueueProviderRequest(
        this.id,
        () =>
          fetch(BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
            signal: req.signal,
          }),
        req.signal
      );
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new ProviderError('Petición cancelada', 'aborted');
      }
      throw new ProviderError('Open-Elevation: timeout o error de red', 'timeout');
    } finally {
      req.cleanup();
    }

    if (res.status === 429) {
      throw new ProviderError('Open-Elevation: cuota excedida', 'quota', 429);
    }
    if (!res.ok) {
      throw new ProviderError(`Open-Elevation: HTTP ${res.status}`, 'network', res.status);
    }

    const data = await res.json();
    const results = data.results || [];
    return results.map((r: { latitude: number; longitude: number; elevation: number | null }) => ({
      lat: r.latitude,
      lng: r.longitude,
      elevation: r.elevation != null && Number.isFinite(r.elevation) ? Number(r.elevation) : null,
      dataset: 'open-elevation',
    }));
  }
}
