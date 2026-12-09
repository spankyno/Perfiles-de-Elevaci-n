import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';
import { createRequestSignal, enqueueProviderRequest } from '../../lib/rateLimiter';

const BASE = 'https://api.opentopodata.org/v1';
const MAX_PER_REQUEST = 100;

export class OpenTopoDataAdapter implements DemAdapter {
  id = 'opentopodata';
  private dataset: string;

  constructor(dataset: string = 'srtm30m') {
    this.dataset = dataset;
    this.id = dataset === 'eudem25m' ? 'opentopodata_eudem' : 'opentopodata';
  }

  getMetadata(): ProviderMetadata {
    const map: Record<string, { model: string; resolution: string; coverage: string }> = {
      srtm30m: { model: 'SRTM 30m', resolution: '30 m', coverage: 'Lat -60° to 60°' },
      eudem25m: { model: 'EU-DEM 25m', resolution: '25 m', coverage: 'Europe' },
      mapzen: { model: 'Mapzen Terrain', resolution: '~30 m', coverage: 'Global' },
      aster30m: { model: 'ASTER GDEM 30m', resolution: '30 m', coverage: 'Global' },
      srtm90m: { model: 'SRTM 90m', resolution: '90 m', coverage: 'Lat -60° to 60°' },
    };
    const m = map[this.dataset] || map.srtm30m;
    return {
      id: this.id,
      name: 'Open Topo Data',
      model: m.model,
      resolution: m.resolution,
      coverage: m.coverage,
      available: true,
    };
  }

  async checkAvailability(signal?: AbortSignal): Promise<boolean> {
    const req = createRequestSignal(8000, signal);
    try {
      const res = await enqueueProviderRequest(
        this.id,
        () => fetch(`${BASE}/srtm30m?locations=0,0`, { signal: req.signal }),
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
    const all: ElevationResult[] = [];

    for (let i = 0; i < points.length; i += MAX_PER_REQUEST) {
      if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
      const chunk = points.slice(i, i + MAX_PER_REQUEST);
      const locs = chunk.map((p) => `${p.lat},${p.lng}`).join('|');

      const req = createRequestSignal(30000, signal);
      let res: Response;
      try {
        res = await enqueueProviderRequest(
          this.id,
          () =>
            fetch(
              `${BASE}/${this.dataset}?locations=${encodeURIComponent(locs)}&interpolation=bilinear`,
              { signal: req.signal }
            ),
          req.signal
        );
      } catch (e) {
        if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) {
          throw new ProviderError('Petición cancelada', 'aborted');
        }
        throw new ProviderError(
          'Open Topo Data: timeout o error de red',
          'timeout'
        );
      } finally {
        req.cleanup();
      }

      if (res.status === 429) {
        throw new ProviderError(
          'Open Topo Data: límite de peticiones alcanzado (1 req/s, 1000/día)',
          'quota',
          429
        );
      }
      if (!res.ok) {
        throw new ProviderError(
          `Open Topo Data: error HTTP ${res.status}`,
          'network',
          res.status
        );
      }

      const data = await res.json();
      if (data.status !== 'OK' || !Array.isArray(data.results)) {
        throw new ProviderError('Open Topo Data: respuesta inválida', 'unknown');
      }

      for (const r of data.results) {
        all.push({
          lat: r.location?.lat ?? 0,
          lng: r.location?.lng ?? 0,
          elevation: r.elevation != null ? Number(r.elevation) : null,
          dataset: r.dataset || this.dataset,
        });
      }
    }
    return all;
  }
}
