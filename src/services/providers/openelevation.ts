import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';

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

  async checkAvailability(): Promise<boolean> {
    try {
      const res = await fetch(
        `${BASE}?locations=0,0`,
        { signal: AbortSignal.timeout(8000) }
      );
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
    // Prefer POST for batches
    const body = {
      locations: points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
    };

    let res: Response;
    try {
      res = await fetch(BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });
    } catch {
      throw new ProviderError('Open-Elevation: timeout o error de red', 'timeout');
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
