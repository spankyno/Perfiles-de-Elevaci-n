import { LatLng, ElevationResult, ProviderMetadata } from '../../types';
import { DemAdapter, ProviderError } from './types';
import { createRequestSignal, enqueueProviderRequest } from '../../lib/rateLimiter';

const BASE = 'https://api-processes.idee.es/processes';

function isAbortError(err: unknown, external?: AbortSignal): boolean {
  return !!external?.aborted || (err instanceof Error && err.name === 'AbortError');
}

export class IgnMdt05Adapter implements DemAdapter {
  id = 'ign_mdt05';

  getMetadata(): ProviderMetadata {
    return {
      id: this.id,
      name: 'IGN MDT05 (España)',
      model: 'MDT05 — Modelo Digital del Terreno 5 m',
      resolution: '5 m',
      coverage: 'Península Ibérica y Baleares',
      available: true,
    };
  }

  async checkAvailability(signal?: AbortSignal): Promise<boolean> {
    const req = createRequestSignal(8000, signal);
    try {
      const res = await enqueueProviderRequest(
        this.id,
        () => fetch(`${BASE}/getElevation?f=json`, { signal: req.signal }),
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
    const BATCH = 50;
    const all: ElevationResult[] = [];

    for (let i = 0; i < points.length; i += BATCH) {
      if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
      const chunk = points.slice(i, i + BATCH);
      const features = chunk.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: {},
      }));
      const geom = JSON.stringify({
        type: 'FeatureCollection',
        features,
      });

      const req = createRequestSignal(60000, signal);
      let res: Response;
      try {
        res = await enqueueProviderRequest(
          this.id,
          () =>
            fetch(`${BASE}/getElevation/execution`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                inputs: {
                  geom,
                  formato: 'geojson',
                  crs: 4326,
                  withCoord: true,
                },
              }),
              signal: req.signal,
            }),
          req.signal
        );
      } catch (err) {
        if (isAbortError(err, signal)) throw new ProviderError('Petición cancelada', 'aborted');
        throw new ProviderError('IGN MDT05: timeout o error de red', 'timeout');
      } finally {
        req.cleanup();
      }

      if (!res.ok) {
        throw new ProviderError(
          `IGN MDT05: error HTTP ${res.status}`,
          res.status === 429 ? 'quota' : 'network',
          res.status
        );
      }

      const data = await res.json();
      // values can be [[lng,lat,elev], ...] or [elev, ...]
      const values: unknown[] = data.values || [];
      for (let j = 0; j < values.length; j++) {
        const v = values[j];
        if (Array.isArray(v) && v.length >= 3) {
          const elev = Number(v[2]);
          all.push({
            lat: Number(v[1]),
            lng: Number(v[0]),
            elevation: Number.isFinite(elev) && elev > -9000 ? elev : null,
            dataset: 'MDT05',
          });
        } else if (typeof v === 'number') {
          all.push({
            lat: chunk[j]?.lat ?? 0,
            lng: chunk[j]?.lng ?? 0,
            elevation: v > -9000 ? v : null,
            dataset: 'MDT05',
          });
        } else {
          all.push({
            lat: chunk[j]?.lat ?? 0,
            lng: chunk[j]?.lng ?? 0,
            elevation: null,
            dataset: 'MDT05',
          });
        }
      }
    }
    return all;
  }

  /** Native elevationProfile process — preferred for line profiles in Spain */
  async getProfile(
    waypoints: LatLng[],
    sampleSeparationMeters: number,
    signal?: AbortSignal
  ): Promise<{ points: ElevationResult[]; distances?: number[] } | null> {
    if (waypoints.length < 2) return null;
    if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
    const distance = Math.max(5, Math.min(5000, Math.round(sampleSeparationMeters)));

    const features = waypoints.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: {},
    }));
    const geom = JSON.stringify({
      type: 'FeatureCollection',
      features,
    });

    const req = createRequestSignal(120000, signal);
    let res: Response;
    try {
      res = await enqueueProviderRequest(
        this.id,
        () =>
          fetch(`${BASE}/elevationProfile/execution`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              inputs: {
                geom,
                formato: 'geojson',
                crs: 4326,
                distance,
                withCoord: true,
                withDistances: true,
              },
            }),
            signal: req.signal,
          }),
        req.signal
      );
    } catch (err) {
      if (isAbortError(err, signal)) throw new ProviderError('Petición cancelada', 'aborted');
      throw new ProviderError('IGN elevationProfile: timeout', 'timeout');
    } finally {
      req.cleanup();
    }

    if (!res.ok) {
      // Might be out of coverage
      if (res.status >= 400 && res.status < 500) {
        throw new ProviderError(
          'IGN MDT05: recorrido fuera de cobertura o parámetros inválidos',
          'out_of_coverage',
          res.status
        );
      }
      throw new ProviderError(`IGN elevationProfile: HTTP ${res.status}`, 'network', res.status);
    }

    const data = await res.json();
    const values: unknown[] = data.values || [];
    const distances: number[] | undefined = data.distancias_sub;

    const points: ElevationResult[] = [];
    for (const v of values) {
      if (Array.isArray(v) && v.length >= 3) {
        const elev = Number(v[2]);
        points.push({
          lng: Number(v[0]),
          lat: Number(v[1]),
          elevation: Number.isFinite(elev) && elev > -9000 ? elev : null,
          dataset: 'MDT05',
        });
      }
    }

    if (points.length === 0) {
      throw new ProviderError(
        'IGN MDT05: sin datos de elevación (posible fuera de cobertura)',
        'out_of_coverage'
      );
    }

    return { points, distances };
  }
}
