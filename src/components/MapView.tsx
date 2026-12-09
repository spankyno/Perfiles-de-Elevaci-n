/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LatLng, ElevationProfile } from '../types';
import { Layers, LocateFixed, Compass, Map as MapIcon, PlusCircle } from 'lucide-react';

interface MapViewProps {
  waypoints: LatLng[];
  activeProfile: ElevationProfile | null;
  pickingMode: 'origin' | 'destination' | 'waypoint' | null;
  onPickCoordinate: (latLng: LatLng) => void;
  hoveredIndex: number | null;
}

export const MapView: React.FC<MapViewProps> = ({
  waypoints,
  activeProfile,
  pickingMode,
  onPickCoordinate,
  hoveredIndex,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const hoverMarkerRef = useRef<L.CircleMarker | null>(null);

  const [mapLayer, setMapLayer] = useState<'osm' | 'topo' | 'satellite'>('topo');
  const [cursorCoords, setCursorCoords] = useState<LatLng>(waypoints[0] || { lat: 40.7842, lng: -4.0178 });

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialCenter = waypoints[0] || { lat: 40.7842, lng: -4.0178 };
    const map = L.map(mapContainerRef.current, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: 13,
      zoomControl: false,
    });

    // Add zoom control top-right
    L.control.zoom({ position: 'topright' }).addTo(map);

    const topoLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>'
    });

    topoLayer.addTo(map);
    mapInstanceRef.current = map;

    const markersGroup = L.layerGroup().addTo(map);
    markersGroupRef.current = markersGroup;

    // Track mouse coordinates
    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Math.round(e.latlng.lat * 10000) / 10000,
        lng: Math.round(e.latlng.lng * 10000) / 10000,
      });
    });

    // Click handler for picking waypoints
    map.on('click', (e: L.LeafletMouseEvent) => {
      onPickCoordinate({
        lat: Math.round(e.latlng.lat * 10000) / 10000,
        lng: Math.round(e.latlng.lng * 10000) / 10000,
      });
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Switch map tile layers
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    map.eachLayer(layer => {
      if (layer instanceof L.TileLayer) {
        map.removeLayer(layer);
      }
    });

    if (mapLayer === 'topo') {
      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: 'Map data &copy; OpenStreetMap contributors, SRTM'
      }).addTo(map);
    } else if (mapLayer === 'osm') {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
    } else {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 18,
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, swisstopo, and the GIS User Community'
      }).addTo(map);
    }
  }, [mapLayer]);

  // Update markers and route polyline when waypoints or activeProfile changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersGroupRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    // Render all waypoints
    waypoints.forEach((wp, index) => {
      const isStart = index === 0;
      const isEnd = index === waypoints.length - 1;
      const bgColor = isStart ? '#16a34a' : isEnd ? '#dc2626' : '#2563eb';
      const labelText = isStart ? 'Inicio' : isEnd ? 'Fin' : `${index + 1}`;

      const icon = L.divIcon({
        className: 'custom-map-marker',
        html: `<div style="background-color: ${bgColor}; width: 22px; height: 22px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; color: white; font-size: 10px; font-weight: bold;">${labelText}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });

      L.marker([wp.lat, wp.lng], { icon })
        .bindPopup(`<b>${isStart ? 'Origen (Inicio)' : isEnd ? 'Destino (Fin)' : `Punto de Ruta ${index}`}</b><br/>Lat: ${wp.lat}, Lng: ${wp.lng}`)
        .addTo(markersGroup);
    });

    // Polyline connecting waypoints
    const latlngs = waypoints.map(wp => [wp.lat, wp.lng] as [number, number]);
    if (polylineRef.current) {
      polylineRef.current.remove();
    }

    const polyline = L.polyline(latlngs, {
      color: '#2563eb',
      weight: 4,
      opacity: 0.85,
      dashArray: '8, 6'
    }).addTo(map);
    polylineRef.current = polyline;

    if (latlngs.length > 0) {
      map.fitBounds(polyline.getBounds(), { padding: [60, 60] });
    }
  }, [waypoints]);

  // Handle chart hover synchronization cursor on map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !activeProfile) return;

    if (hoveredIndex !== null && activeProfile.points[hoveredIndex]) {
      const pt = activeProfile.points[hoveredIndex];
      if (!hoverMarkerRef.current) {
        hoverMarkerRef.current = L.circleMarker([pt.lat, pt.lng], {
          radius: 8,
          color: '#ffffff',
          weight: 2,
          fillColor: '#ea580c',
          fillOpacity: 1
        }).addTo(map);
      } else {
        hoverMarkerRef.current.setLatLng([pt.lat, pt.lng]);
      }
    } else {
      if (hoverMarkerRef.current) {
        hoverMarkerRef.current.remove();
        hoverMarkerRef.current = null;
      }
    }
  }, [hoveredIndex, activeProfile]);

  const handleCenterRoute = () => {
    const map = mapInstanceRef.current;
    if (!map || waypoints.length === 0) return;
    if (polylineRef.current) {
      map.fitBounds(polylineRef.current.getBounds(), { padding: [60, 60] });
    } else {
      map.setView([waypoints[0].lat, waypoints[0].lng], 13);
    }
  };

  const isCrosshair = pickingMode === 'waypoint';

  return (
    <div className={`relative w-full h-full min-h-[380px] bg-slate-100 flex-1 overflow-hidden ${isCrosshair ? 'cursor-crosshair' : ''}`}>
      {/* Map Container */}
      <div ref={mapContainerRef} className={`w-full h-full z-10 ${isCrosshair ? 'cursor-crosshair' : ''}`} />

      {/* Picking mode indicator banner with (+) symbol */}
      {isCrosshair && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-emerald-600 text-white px-5 py-2.5 rounded-full shadow-lg text-xs font-semibold flex items-center gap-2.5 animate-bounce pointer-events-none">
          <PlusCircle className="w-4 h-4 text-white animate-spin" />
          <span>Modo Agregar Puntos (+): Haga clic en el mapa para añadir un punto al trazado de la carretera</span>
        </div>
      )}

      {/* Map Floating Toolbar */}
      <div className="absolute top-4 right-4 z-20 flex flex-col gap-2 bg-white/90 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 shadow-md">
        <button
          onClick={() => setMapLayer('topo')}
          className={`p-2 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'topo' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Mapa Topográfico"
        >
          <Compass className="w-4 h-4" />
          <span className="hidden sm:inline">Topo</span>
        </button>

        <button
          onClick={() => setMapLayer('osm')}
          className={`p-2 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'osm' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="OpenStreetMap"
        >
          <MapIcon className="w-4 h-4" />
          <span className="hidden sm:inline">OSM</span>
        </button>

        <button
          onClick={() => setMapLayer('satellite')}
          className={`p-2 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'satellite' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Satélite Esri"
        >
          <Layers className="w-4 h-4" />
          <span className="hidden sm:inline">Satélite</span>
        </button>

        <div className="border-t border-slate-200 my-0.5" />

        <button
          onClick={handleCenterRoute}
          className="p-2 rounded-lg text-xs text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer flex items-center gap-1.5"
          title="Centrar recorrido"
        >
          <LocateFixed className="w-4 h-4 text-blue-600" />
          <span className="hidden sm:inline">Centrar</span>
        </button>
      </div>

      {/* Coordinate Indicator Footer Bar */}
      <div className="absolute bottom-3 left-3 z-20 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-200/80 shadow-xs flex items-center gap-4 text-[11px] font-mono text-slate-600">
        <div>Lat: <strong className="text-slate-800">{cursorCoords.lat}</strong></div>
        <div>Lng: <strong className="text-slate-800">{cursorCoords.lng}</strong></div>
        <div className="hidden sm:block text-slate-400">| Puntos: {waypoints.length}</div>
      </div>
    </div>
  );
};
