/**
 * Same-origin client for Cloudflare Pages Functions (/api/elevation, /api/profile, /api/health).
 * Never sends or stores API keys in the browser.
 */

import type { ElevationResult, LatLng, ProviderHealth } from '../types';
import { createRequestSignal, enqueueProviderRequest } from '../lib/rateLimiter';
import { ProviderError } from './providers/types';

function isProxyMissingResponse(res: Response): boolean {
  if (res.status === 404 || res.status === 405) return true;
  const ct = res.headers.get('Content-Type') || '';
  return ct.includes('text/html');
}

function mapProxyErrorCode(code: unknown, status: number): ProviderError['code'] {
  if (
    code === 'timeout' ||
    code === 'quota' ||
    code === 'unavailable' ||
    code === 'out_of_coverage' ||
    code === 'no_coverage' ||
    code === 'invalid' ||
    code === 'network' ||
    code === 'aborted'
  ) {
    return code;
  }
  if (status === 429) return 'quota';
  if (status === 504) return 'timeout';
  if (status === 503) return 'unavailable';
  if (status === 400) return 'invalid';
  return 'network';
}

export async function proxyElevations(
  provider: string,
  points: LatLng[],
  signal?: AbortSignal
): Promise<
  | { available: true; results: ElevationResult[]; apiRequests: number }
  | { available: false }
> {
  if (points.length === 0) return { available: true, results: [], apiRequests: 0 };

  const chunkSize = provider === 'opentopography' ? 25 : 500;
  const allResults: ElevationResult[] = [];
  let totalApiRequests = 0;

  for (let i = 0; i < points.length; i += chunkSize) {
    if (signal?.aborted) throw new ProviderError('Petición cancelada', 'aborted');
    const chunk = points.slice(i, i + chunkSize);

    const req = createRequestSignal(65_000, signal);
    try {
      const res = await enqueueProviderRequest(
        provider,
        () =>
          fetch('/api/elevation', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ provider, points: chunk }),
            signal: req.signal,
          }),
        req.signal
      );

      if (isProxyMissingResponse(res)) {
        return { available: false };
      }

      const data = (await res.json()) as {
        results?: ElevationResult[];
        apiRequests?: number;
        error?: string;
        code?: string;
      };

      if (!res.ok) {
        throw new ProviderError(
          data.error || `Error del proxy DEM (${res.status})`,
          mapProxyErrorCode(data.code, res.status),
          res.status
        );
      }

      if (Array.isArray(data.results)) allResults.push(...data.results);
      totalApiRequests += data.apiRequests ?? 1;
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new ProviderError('Petición cancelada', 'aborted');
      }
      throw new ProviderError('Error de red al contactar /api/elevation', 'network');
    } finally {
      req.cleanup();
    }
  }

  return {
    available: true,
    results: allResults,
    apiRequests: totalApiRequests,
  };
}

export async function proxyProfile(
  provider: string,
  waypoints: LatLng[],
  sampleSeparationM: number,
  signal?: AbortSignal
): Promise<
  | { available: true; points: ElevationResult[]; distances?: number[]; apiRequests: number }
  | { available: false }
> {
  const req = createRequestSignal(100_000, signal);
  try {
    const res = await enqueueProviderRequest(
      provider,
      () =>
        fetch('/api/profile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ provider, waypoints, sampleSeparationM }),
          signal: req.signal,
        }),
      req.signal
    );

    if (isProxyMissingResponse(res)) {
      return { available: false };
    }

    const data = (await res.json()) as {
      points?: ElevationResult[];
      distances?: number[];
      apiRequests?: number;
      error?: string;
      code?: string;
    };

    if (!res.ok) {
      throw new ProviderError(
        data.error || `Error del proxy de perfil (${res.status})`,
        mapProxyErrorCode(data.code, res.status),
        res.status
      );
    }

    return {
      available: true,
      points: Array.isArray(data.points) ? data.points : [],
      distances: data.distances,
      apiRequests: data.apiRequests ?? 1,
    };
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new ProviderError('Petición cancelada', 'aborted');
    }
    throw new ProviderError('Error de red al contactar /api/profile', 'network');
  } finally {
    req.cleanup();
  }
}

export async function proxyHealth(
  force = false,
  signal?: AbortSignal,
  passive = false
): Promise<{ checkedAt: string; providers: Record<string, ProviderHealth> } | null> {
  const req = createRequestSignal(10_000, signal);
  try {
    const qs = new URLSearchParams();
    if (force) qs.set('force', '1');
    if (passive) qs.set('passive', '1');
    const query = qs.toString();
    const res = await fetch(`/api/health${query ? `?${query}` : ''}`, {
      headers: { Accept: 'application/json' },
      signal: req.signal,
    });
    if (isProxyMissingResponse(res) || !res.ok) return null;

    const data = (await res.json()) as {
      ok?: boolean;
      checkedAt?: string;
      providers?: Record<
        string,
        { status: ProviderHealth['status']; latencyMs?: number; reason?: string; configured?: boolean }
      >;
    };
    if (!data.providers) return null;

    const checkedAt = data.checkedAt || new Date().toISOString();
    const out: Record<string, ProviderHealth> = {};
    for (const [id, info] of Object.entries(data.providers)) {
      out[id] = {
        id,
        status: info.status,
        latencyMs: info.latencyMs,
        reason: info.reason,
        configured: info.configured,
        checkedAt,
      };
    }
    return { checkedAt, providers: out };
  } catch {
    return null;
  } finally {
    req.cleanup();
  }
}
