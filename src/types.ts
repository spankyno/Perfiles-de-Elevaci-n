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
  elevation: number; // meters (or feet if converted)
  lat: number;
  lng: number;
  slope: number; // percentage
}

export interface ElevationProfile {
  id: string;
  name: string;
  origin: LatLng;
  destination: LatLng;
  waypoints: Waypoint[];
  points: ProfilePoint[];
  stats: {
    totalDistance: number; // km
    elevationGain: number; // m
    elevationLoss: number; // m
    minElevation: number; // m
    maxElevation: number; // m
    avgElevation: number; // m
    avgSlope: number; // %
    maxSlope: number; // %
  };
  slopeDistribution: {
    flat: number; // km or % (< 5%)
    moderate: number; // 5% - 15%
    steep: number; // > 15%
  };
  providerId: string;
  quality: 'fast' | 'balanced' | 'precise' | 'custom';
  createdAt: string;
}

export interface DemProvider {
  id: string;
  name: string;
  model: string;
  resolution: string;
  coverage: string;
  status: 'active' | 'degraded' | 'offline';
  type: string;
  latency: string;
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
