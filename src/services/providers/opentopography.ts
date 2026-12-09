import type { ElevationResult, LatLng, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';
import { proxyElevations } from '../proxyClient';

/**
 * OpenTopography adapter — STRICTLY server-proxied (/api/elevation).
 * Never stores or sends any API key from the browser.
 */
export class OpenTopographyAdapter implements DemAdapter {
  id = 'opentopography';

  getMetadata(): ProviderMetadata {
    return {
      id: this.id,
      name: 'OpenTopography (Copernicus 30 m)',
      model: 'COP30 — vía proxy seguro',
      resolution: '30 m',
      coverage: 'Global (requiere clave en servidor)',
      available: true,
    };
  }

  async checkAvailability(): Promise<boolean> {
    // Only available via /api/health & /api/elevation when server secret is set
    return false;
  }

  async getElevation(lat: number, lng: number, signal?: AbortSignal): Promise<number | null> {
    const res = await this.getElevations([{ lat, lng }], signal);
    return res[0]?.elevation ?? null;
  }

  async getElevations(points: LatLng[], signal?: AbortSignal): Promise<ElevationResult[]> {
    const res = await proxyElevations(this.id, points, signal);
    if (!res.available) {
      throw new ProviderError(
        'OpenTopography requiere el Worker /api/elevation con OPEN_TOPOGRAPHY_API_KEY en el servidor.',
        'unavailable'
      );
    }
    return res.results;
  }
}
