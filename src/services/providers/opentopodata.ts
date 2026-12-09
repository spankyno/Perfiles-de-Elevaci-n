import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';

const BASE = 'https://api.opentopodata.org/v1';
const MAX_PER_REQUEST = 100;
const MIN_INTERVAL_MS = 1100; // respect ~1 req/s

let lastCall = 0;

async function rateLimit() {
  const now = Date.now();
  const wait = MIN_INTERVAL_MS - (now - lastCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

export class OpenTopoDataAdapter implements DemAdapter {
  id = 'opentopodata';
  private dataset: string;

  constructor(dataset: string = 'srtm30m') {
    this.dataset = dataset;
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

  async checkAvailability(): Promise<boolean> {
    try {
      await rateLimit();
      const res = await fetch(`${BASE}/srtm30m?locations=0,0`, {
        signal: AbortSignal.timeout(8000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async getElevation(lat: number, lng: number): Promise<number | null> {
    const results = await this.getElevations([{ lat, lng }]);
    return results[0]?.elevation ?? null;
  }

  async getElevations(points: LatLng[]): Promise<ElevationResult[]> {
    if (points.length === 0) return [];
    const all: ElevationResult[] = [];

    for (let i = 0; i < points.length; i += MAX_PER_REQUEST) {
      const chunk = points.slice(i, i + MAX_PER_REQUEST);
      const locs = chunk.map((p) => `${p.lat},${p.lng}`).join('|');
      await rateLimit();

      let res: Response;
      try {
        res = await fetch(
          `${BASE}/${this.dataset}?locations=${encodeURIComponent(locs)}&interpolation=bilinear`,
          { signal: AbortSignal.timeout(30000) }
        );
      } catch (e) {
        throw new ProviderError(
          'Open Topo Data: timeout o error de red',
          'timeout'
        );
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
