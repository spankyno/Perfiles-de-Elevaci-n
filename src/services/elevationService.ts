import { ElevationProfile, DemProvider, AnalysisQualityConfig, LatLng } from '../types';

export const DEM_PROVIDERS: DemProvider[] = [
  {
    id: 'auto',
    name: 'Automático (Recomendado)',
    model: 'Multi-DEM Optimal Router',
    resolution: '10m - 30m adaptativo',
    coverage: 'Global / Multi-fuente',
    status: 'active',
    type: 'Smart Cascade REST',
    latency: '45ms'
  },
  {
    id: 'ign_mdt05',
    name: 'IGN MDT05 (España)',
    model: 'Modelo Digital de Elevaciones 5m',
    resolution: '5 metros',
    coverage: 'Península y Baleares',
    status: 'active',
    type: 'OGC WCS / REST',
    latency: '110ms'
  },
  {
    id: 'opentopodata',
    name: 'Open Topo Data',
    model: 'SRTM / ETOPO1 / EU-DEM',
    resolution: '30 metros',
    coverage: 'Global',
    status: 'active',
    type: 'REST API v1',
    latency: '180ms'
  },
  {
    id: 'opentopography',
    name: 'OpenTopography',
    model: 'ALOS World 3D / Copernicus GLO-30',
    resolution: '30 metros',
    coverage: 'Global (NASA/JAXA)',
    status: 'active',
    type: 'REST / GeoTIFF',
    latency: '240ms'
  },
  {
    id: 'openelevation',
    name: 'Open-Elevation',
    model: 'SRTM v3 / GEBCO',
    resolution: '90 metros',
    coverage: 'Global',
    status: 'active',
    type: 'REST API',
    latency: '150ms'
  },
  {
    id: 'free_elevation',
    name: 'Free Elevation API',
    model: 'Global Terrain Mesh',
    resolution: '30 metros',
    coverage: 'Global',
    status: 'active',
    type: 'JSON Endpoint',
    latency: '95ms'
  }
];

export const PRESET_ROUTES: { name: string; description: string; origin: LatLng; destination: LatLng; pointsCount: number }[] = [
  {
    name: 'Puerto de Navacerrada - Bola del Mundo (Guadarrama)',
    description: 'Rjeta clásica de montaña en el Sistema Central (Madrid/Segovia)',
    origin: { lat: 40.7842, lng: -4.0178 },
    destination: { lat: 40.7915, lng: -3.9742 },
    pointsCount: 45
  },
  {
    name: 'Travesía Aneto - Maladeta (Pirineos)',
    description: 'Ascenso técnico por crestas y morrenas glaciares',
    origin: { lat: 42.6399, lng: 0.6558 },
    destination: { lat: 42.6281, lng: 0.6472 },
    pointsCount: 60
  },
  {
    name: 'Chamonix - Aiguille du Midi (Alpes)',
    description: 'Perfil alpino de gran desnivel vertical continuo',
    origin: { lat: 45.9237, lng: 8.6865 },
    destination: { lat: 45.8872, lng: 6.8844 },
    pointsCount: 50
  },
  {
    name: 'Grand Canyon South Rim to Colorado River',
    description: 'Descenso profundo por el cañón con curvas en zig-zag',
    origin: { lat: 36.0544, lng: -112.1401 },
    destination: { lat: 36.1012, lng: -112.0935 },
    pointsCount: 75
  }
];

export function generateMockProfile(
  routeName: string,
  waypointsList: LatLng[],
  providerId: string,
  qualityConfig: AnalysisQualityConfig
): ElevationProfile {
  const origin = waypointsList[0];
  const destination = waypointsList[waypointsList.length - 1];
  
  const totalSegments = waypointsList.length - 1;
  const pointsPerSegment = Math.max(10, Math.floor((qualityConfig.mode === 'precise' ? 80 : qualityConfig.mode === 'balanced' ? 50 : 30) / Math.max(1, totalSegments)));
  
  const points: { distance: number; elevation: number; lat: number; lng: number; slope: number }[] = [];
  let cumulativeDist = 0;
  let elevationGain = 0;
  let elevationLoss = 0;
  let minElev = 99999;
  let maxElev = -99999;
  let elevSum = 0;

  const R = 6371; // Earth radius in km

  for (let s = 0; s < totalSegments; s++) {
    const segStart = waypointsList[s];
    const segEnd = waypointsList[s+1];
    
    // Segment distance
    const dLat = (segEnd.lat - segStart.lat) * (Math.PI / 180);
    const dLng = (segEnd.lng - segStart.lng) * (Math.PI / 180);
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(segStart.lat * (Math.PI/180)) * Math.cos(segEnd.lat * (Math.PI/180)) * 
      Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const segDist = R * c;

    const count = pointsPerSegment;
    for (let i = 0; i <= count; i++) {
      if (s > 0 && i === 0) continue; // avoid duplicate point at segment junctions
      const fraction = i / count;
      const lat = segStart.lat + (segEnd.lat - segStart.lat) * fraction;
      const lng = segStart.lng + (segEnd.lng - segStart.lng) * fraction;
      
      const pointDist = cumulativeDist + (segDist * fraction);

      // Realistic noise based on distance index
      const globalIdx = (s * pointsPerSegment) + i;
      const noise = Math.sin(globalIdx * 0.6) * 130 + Math.cos(globalIdx * 0.25) * 220;
      let elevation = Math.round(1300 + noise + (pointDist * 25 * Math.sin(pointDist * 0.5)));

      if (qualityConfig.smoothing && points.length > 0) {
        elevation = Math.round((elevation + points[points.length - 1].elevation) / 2);
      }

      if (elevation < minElev) minElev = elevation;
      if (elevation > maxElev) maxElev = elevation;
      elevSum += elevation;

      if (points.length > 0) {
        const diff = elevation - points[points.length - 1].elevation;
        if (diff > 0) elevationGain += diff;
        else elevationLoss += Math.abs(diff);
      }

      const prevPt = points.length > 0 ? points[points.length - 1] : null;
      const slope: number = prevPt ? Math.round(((elevation - prevPt.elevation) / Math.max(0.01, (pointDist - prevPt.distance) * 1000)) * 100 * 10) / 10 : 0;

      points.push({
        distance: Math.round(pointDist * 100) / 100,
        elevation,
        lat,
        lng,
        slope
      });
    }
    cumulativeDist += segDist;
  }

  const estimatedTotalDist = Math.round(cumulativeDist * 10) / 10;
  const avgElevation = Math.round(elevSum / Math.max(1, points.length));
  const avgSlope = Math.round((Math.abs(elevationGain - elevationLoss) / Math.max(1, estimatedTotalDist * 1000)) * 100 * 10) / 10;
  const maxSlope = points.length > 0 ? Math.min(45, Math.max(...points.map(p => Math.abs(p.slope)))) : 0;

  // Slope distribution
  let flatKm = 0;
  let moderateKm = 0;
  let steepKm = 0;
  for (let i = 1; i < points.length; i++) {
    const segDist = points[i].distance - points[i-1].distance;
    const absSlope = Math.abs(points[i].slope);
    if (absSlope < 5) flatKm += segDist;
    else if (absSlope <= 15) moderateKm += segDist;
    else steepKm += segDist;
  }

  const formattedWaypoints = waypointsList.map((wp, idx) => ({
    id: `wp_${idx}`,
    name: idx === 0 ? 'Inicio (Origen)' : idx === waypointsList.length - 1 ? 'Destino (Fin)' : `Punto de Ruta ${idx}`,
    lat: wp.lat,
    lng: wp.lng,
    elevation: points[Math.min(points.length - 1, Math.floor((idx / (waypointsList.length - 1)) * (points.length - 1)))]?.elevation || 1200
  }));

  return {
    id: `prof_${Date.now()}`,
    name: routeName,
    origin,
    destination,
    waypoints: formattedWaypoints,
    points,
    stats: {
      totalDistance: estimatedTotalDist,
      elevationGain: Math.round(elevationGain),
      elevationLoss: Math.round(elevationLoss),
      minElevation: minElev,
      maxElevation: maxElev,
      avgElevation,
      avgSlope,
      maxSlope
    },
    slopeDistribution: {
      flat: Math.round(flatKm * 10) / 10,
      moderate: Math.round(moderateKm * 10) / 10,
      steep: Math.round(steepKm * 10) / 10
    },
    providerId,
    quality: qualityConfig.mode,
    createdAt: new Date().toISOString()
  };
}

export function exportToCsv(profile: ElevationProfile): string {
  let csv = 'Distancia(km),Elevacion(m),Latitud,Longitud,Pendiente(%)\n';
  profile.points.forEach(p => {
    csv += `${p.distance},${p.elevation},${p.lat},${p.lng},${p.slope}\n`;
  });
  return csv;
}

export function exportToGpx(profile: ElevationProfile): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Elevation Profile Studio - Aitor Sanchez">
  <metadata>
    <name>${profile.name}</name>
    <time>${profile.createdAt}</time>
  </metadata>
  <trk>
    <name>${profile.name}</name>
    <trkseg>
${profile.points.map(p => `      <trkpt lat="${p.lat}" lon="${p.lng}">
        <ele>${p.elevation}</ele>
      </trkpt>`).join('\n')}
    </trkseg>
  </trk>
</gpx>`;
}

export function exportToGeoJson(profile: ElevationProfile): string {
  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          name: profile.name,
          totalDistanceKm: profile.stats.totalDistance,
          elevationGainM: profile.stats.elevationGain,
          elevationLossM: profile.stats.elevationLoss,
          provider: profile.providerId
        },
        geometry: {
          type: 'LineString',
          coordinates: profile.points.map(p => [p.lng, p.lat, p.elevation])
        }
      }
    ]
  };
  return JSON.stringify(geojson, null, 2);
}
