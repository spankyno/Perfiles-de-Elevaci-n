export type UnitSystem = 'metric' | 'imperial';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Waypoint extends LatLng {
  id: string;
  name: string;
  elevation: number;
}

export interface ProfilePoint {
  distance: number; // km
  elevation: number; // meters
  lat: number;
  lng: number;
  slope: number; // percentage
}

export interface ElevationResult {
  lat: number;
  lng: number;
  elevation: number | null;
  dataset?: string;
}

export interface ProviderMetadata {
  id: string;
  name: string;
  model: string;
  resolution: string;
  coverage: string;
  available: boolean;
}

export interface ProfileStats {
  totalDistance: number; // km
  elevationGain: number; // m
  elevationLoss: number; // m
  minElevation: number; // m
  maxElevation: number; // m
  avgElevation: number; // m
  startElevation: number; // m
  endElevation: number; // m
  avgSlope: number; // %
  maxSlope: number; // %
  minSlope: number; // %
  ascentPercent: number;
  descentPercent: number;
  flatPercent: number;
}

export interface ElevationProfile {
  id: string;
  name: string;
  origin: LatLng;
  destination: LatLng;
  waypoints: Waypoint[];
  points: ProfilePoint[];
  /** Optional smoothed copy (does not replace original points) */
  smoothedPoints?: ProfilePoint[];
  stats: ProfileStats;
  slopeDistribution: {
    flat: number; // % of distance
    moderate: number;
    steep: number;
  };
  providerId: string;
  providerName?: string;
  modelName?: string;
  modelResolution?: string;
  sampleSeparationM?: number;
  sampleCount?: number;
  fromCache?: boolean;
  cacheHits?: number;
  cacheMisses?: number;
  apiRequests?: number;
  viaProxy?: boolean;
  responseMs?: number;
  quality: 'fast' | 'balanced' | 'precise' | 'custom';
  createdAt: string;
  error?: string;
}

export type ProviderStatus = 'active' | 'degraded' | 'offline' | 'checking';

export interface ProviderHealth {
  id: string;
  status: ProviderStatus;
  latencyMs?: number;
  checkedAt?: string;
  reason?: string;
  configured?: boolean;
}

export interface DemProvider {
  id: string;
  name: string;
  model: string;
  resolution: string;
  coverage: string;
  status: ProviderStatus;
  type: string;
  latency: string;
  requiresServerKey?: boolean;
}

export interface AnalysisQualityConfig {
  mode: 'fast' | 'balanced' | 'precise' | 'custom';
  sampleSeparation: number; // meters
  modelResolution: string;
  interpolation: 'bilinear' | 'bicubic' | 'nearest';
  smoothing: boolean;
  showSlopes: boolean;
  showSamples: boolean;
  showAdvancedStats: boolean;
}

export type AppStatus =
  | 'idle'
  | 'loading'
  | 'processing'
  | 'completed'
  | 'error'
  | 'no_coverage'
  | 'quota'
  | 'unavailable';
