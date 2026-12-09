import { LatLng, ElevationResult, ProviderMetadata } from '../../types';

export interface DemAdapter {
  id: string;
  getMetadata(): ProviderMetadata;
  checkAvailability(signal?: AbortSignal): Promise<boolean>;
  getElevation(lat: number, lng: number, signal?: AbortSignal): Promise<number | null>;
  getElevations(points: LatLng[], signal?: AbortSignal): Promise<ElevationResult[]>;
  /** Optional native profile endpoint (e.g. IGN elevationProfile) */
  getProfile?(
    waypoints: LatLng[],
    sampleSeparationMeters: number,
    signal?: AbortSignal
  ): Promise<{
    points: ElevationResult[];
    distances?: number[];
  } | null>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public code:
      | 'timeout'
      | 'quota'
      | 'unavailable'
      | 'out_of_coverage'
      | 'no_coverage'
      | 'invalid'
      | 'network'
      | 'aborted'
      | 'unknown',
    public status?: number
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
