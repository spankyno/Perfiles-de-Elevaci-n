import { LatLng, ElevationResult, ProviderMetadata } from '../../types';

export interface DemAdapter {
  id: string;
  getMetadata(): ProviderMetadata;
  checkAvailability(): Promise<boolean>;
  getElevation(lat: number, lng: number): Promise<number | null>;
  getElevations(points: LatLng[]): Promise<ElevationResult[]>;
  /** Optional native profile endpoint (e.g. IGN elevationProfile) */
  getProfile?(
    waypoints: LatLng[],
    sampleSeparationMeters: number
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
      | 'unknown',
    public status?: number
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
