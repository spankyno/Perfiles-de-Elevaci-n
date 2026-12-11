/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LatLng, ElevationProfile } from '../types';
import {
  Layers,
  LocateFixed,
  Compass,
  Map as MapIcon,
  Check,
  Undo2,
  X,
  MousePointerClick,
} from 'lucide-react';

export type MapInteractionMode = 'idle' | 'draw';

interface MapViewProps {
  waypoints: LatLng[];
  activeProfile: ElevationProfile | null;
  interactionMode: MapInteractionMode;
  onAddPoint: (latLng: LatLng) => void;
  onFinishDraw: (fromDoubleClick?: boolean) => void;
  onUndoPoint: () => void;
  onCancelDraw: () => void;
  /** Drag vertex in idle mode */
  onMoveWaypoint?: (index: number, latLng: LatLng) => void;
  hoveredIndex: number | null;
  /** When true, map claims more vertical space (drawing) */
  expanded?: boolean;
}

export const MapView: React.FC<MapViewProps> = ({
  waypoints,
  activeProfile,
  interactionMode,
  onAddPoint,
  onFinishDraw,
  onUndoPoint,
  onCancelDraw,
  onMoveWaypoint,
  hoveredIndex,
  expanded = false,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const hoverMarkerRef = useRef<L.CircleMarker | null>(null);
  const previewLineRef = useRef<L.Polyline | null>(null);
  const skipNextFitBoundsRef = useRef(false);

  // Stable refs for event handlers (avoid stale closures)
  const onAddPointRef = useRef(onAddPoint);
  const onFinishDrawRef = useRef(onFinishDraw);
  const onMoveWaypointRef = useRef(onMoveWaypoint);
  const interactionModeRef = useRef(interactionMode);
  const waypointsRef = useRef(waypoints);
  onAddPointRef.current = onAddPoint;
  onFinishDrawRef.current = onFinishDraw;
  onMoveWaypointRef.current = onMoveWaypoint;
  interactionModeRef.current = interactionMode;
  waypointsRef.current = waypoints;

  const [mapLayer, setMapLayer] = useState<'osm' | 'topo' | 'satellite'>('topo');
  const [cursorCoords, setCursorCoords] = useState<LatLng>({ lat: 40.4, lng: -3.7 });

  // Initialize map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [40.4, -3.7],
      zoom: 6,
      zoomControl: false,
      doubleClickZoom: false, // we use dblclick to finish drawing
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution:
        'Map data: © OpenStreetMap, SRTM | Style: © OpenTopoMap',
    }).addTo(map);

    mapInstanceRef.current = map;
    markersGroupRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Math.round(e.latlng.lat * 1e6) / 1e6,
        lng: Math.round(e.latlng.lng * 1e6) / 1e6,
      });

      // Rubber-band preview while drawing
      if (interactionModeRef.current === 'draw' && waypointsRef.current.length > 0) {
        const last = waypointsRef.current[waypointsRef.current.length - 1];
        const latlngs: [number, number][] = [
          [last.lat, last.lng],
          [e.latlng.lat, e.latlng.lng],
        ];
        if (!previewLineRef.current) {
          previewLineRef.current = L.polyline(latlngs, {
            color: '#2563eb',
            weight: 1.5,
            opacity: 0.6,
            dashArray: '4, 6',
            interactive: false,
          }).addTo(map);
        } else {
          previewLineRef.current.setLatLngs(latlngs);
        }
      } else if (previewLineRef.current) {
        previewLineRef.current.remove();
        previewLineRef.current = null;
      }
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (interactionModeRef.current !== 'draw') return;
      onAddPointRef.current({
        lat: Math.round(e.latlng.lat * 1e6) / 1e6,
        lng: Math.round(e.latlng.lng * 1e6) / 1e6,
      });
    });

    map.on('dblclick', (e: L.LeafletMouseEvent) => {
      if (interactionModeRef.current !== 'draw') return;
      L.DomEvent.stop(e);
      onFinishDrawRef.current(true);
    });

    // Fix size after mount and whenever the layout resizes the map
    // (splitter drag, profile panel appearing/disappearing, window resize).
    // ResizeObserver + rAF: como mucho un invalidateSize por frame.
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => map.invalidateSize());
    });
    observer.observe(mapContainerRef.current);
    requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      markersGroupRef.current = null;
      polylineRef.current = null;
      previewLineRef.current = null;
    };
  }, []);

  // Toggle precision crosshair class directly on Leaflet container while drawing
  useEffect(() => {
    const container = mapInstanceRef.current?.getContainer();
    if (!container) return;
    if (interactionMode === 'draw') {
      container.classList.add('map-draw-mode');
    } else {
      container.classList.remove('map-draw-mode');
    }
  }, [interactionMode]);

  // Invalidate size when expanded / layout changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = setTimeout(() => map.invalidateSize(), 80);
    return () => clearTimeout(t);
  }, [expanded, interactionMode]);

  // Tile layers
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) map.removeLayer(layer);
    });

    if (mapLayer === 'topo') {
      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: '© OpenStreetMap, SRTM, OpenTopoMap',
      }).addTo(map);
    } else if (mapLayer === 'osm') {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(map);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          attribution: 'Tiles © Esri',
        }
      ).addTo(map);
    }
  }, [mapLayer]);

  // Markers + polyline from waypoints
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersGroupRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    const isDrawMode = interactionMode === 'draw';
    if (!isDrawMode && previewLineRef.current) {
      previewLineRef.current.remove();
      previewLineRef.current = null;
    }
    const draggable = !isDrawMode && !!onMoveWaypointRef.current;

    waypoints.forEach((wp, index) => {
      const isStart = index === 0;
      const isEnd = index === waypoints.length - 1 && waypoints.length > 1;
      const bgColor = isStart ? '#16a34a' : isEnd && !isDrawMode ? '#dc2626' : '#2563eb';
      const labelText = isStart ? 'A' : isEnd && !isDrawMode ? 'B' : String(index + 1);

      const icon = isDrawMode
        ? L.divIcon({
            className: 'custom-map-marker',
            html: `<div style="background:${bgColor};width:10px;height:10px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);pointer-events:none"></div>`,
            iconSize: [10, 10],
            iconAnchor: [5, 5],
          })
        : L.divIcon({
            className: 'custom-map-marker',
            html: `<div style="background:${bgColor};width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;font-family:system-ui,sans-serif;cursor:${draggable ? 'grab' : 'pointer'}">${labelText}</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });

      const marker = L.marker([wp.lat, wp.lng], {
        icon,
        zIndexOffset: 100 + index,
        draggable,
        interactive: !isDrawMode,
        autoPan: true,
      });
      if (!isDrawMode) {
        // M5: nunca pasar texto controlado por el usuario a bindPopup/divIcon
        // (Leaflet 1.9.4, CVE-2025-69993 latente). Solo constantes y números.
        marker.bindPopup(
          `<b>${isStart ? 'Inicio' : isEnd ? 'Fin' : `Punto ${index + 1}`}</b><br/>${wp.lat.toFixed(6)}, ${wp.lng.toFixed(6)}${draggable ? '<br/><i>Arrastra para mover</i>' : ''}`
        );
      }
      if (draggable) {
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          skipNextFitBoundsRef.current = true;
          onMoveWaypointRef.current?.(index, {
            lat: Math.round(ll.lat * 1e6) / 1e6,
            lng: Math.round(ll.lng * 1e6) / 1e6,
          });
        });
        // Live update polyline while dragging
        marker.on('drag', () => {
          const ll = marker.getLatLng();
          if (polylineRef.current) {
            const latlngs = polylineRef.current.getLatLngs() as L.LatLng[];
            if (Array.isArray(latlngs) && latlngs[index]) {
              latlngs[index] = ll;
              polylineRef.current.setLatLngs(latlngs);
            }
          }
        });
      }
      marker.addTo(markersGroup);
    });

    if (polylineRef.current) {
      polylineRef.current.remove();
      polylineRef.current = null;
    }

    if (waypoints.length >= 2) {
      const latlngs = waypoints.map((wp) => [wp.lat, wp.lng] as [number, number]);
      polylineRef.current = L.polyline(latlngs, {
        color: '#2563eb',
        weight: isDrawMode ? 2.5 : 4,
        opacity: 0.9,
        dashArray: isDrawMode ? '6, 6' : undefined,
        interactive: !isDrawMode,
      }).addTo(map);
    }

    // During draw: keep the viewport still so nearby clicks stay exact; only pan if outside view.
    if (waypoints.length === 0) return;

    if (isDrawMode) {
      const last = waypoints[waypoints.length - 1];
      const z = map.getZoom();
      if (z < 11) {
        map.setView([last.lat, last.lng], 12, { animate: true });
      } else if (!map.getBounds().pad(-0.08).contains([last.lat, last.lng])) {
        map.panTo([last.lat, last.lng], { animate: true });
      }
    } else if (skipNextFitBoundsRef.current) {
      skipNextFitBoundsRef.current = false;
    } else if (waypoints.length >= 2 && polylineRef.current) {
      map.fitBounds(polylineRef.current.getBounds(), { padding: [48, 48], maxZoom: 14 });
    } else if (waypoints.length === 1) {
      map.setView([waypoints[0].lat, waypoints[0].lng], 12);
    }
  }, [waypoints, interactionMode]);

  // Chart hover marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !activeProfile) return;

    if (hoveredIndex !== null && activeProfile.points[hoveredIndex]) {
      const pt = activeProfile.points[hoveredIndex];
      if (!hoverMarkerRef.current) {
        hoverMarkerRef.current = L.circleMarker([pt.lat, pt.lng], {
          radius: 8,
          color: '#fff',
          weight: 2,
          fillColor: '#ea580c',
          fillOpacity: 1,
        }).addTo(map);
      } else {
        hoverMarkerRef.current.setLatLng([pt.lat, pt.lng]);
      }
    } else if (hoverMarkerRef.current) {
      hoverMarkerRef.current.remove();
      hoverMarkerRef.current = null;
    }
  }, [hoveredIndex, activeProfile]);

  // Keyboard: Enter finish, Backspace undo, Esc cancel
  useEffect(() => {
    if (interactionMode !== 'draw') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onFinishDraw(false);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancelDraw();
      } else if (e.key === 'Backspace' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        onUndoPoint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [interactionMode, onFinishDraw, onCancelDraw, onUndoPoint]);

  const isDraw = interactionMode === 'draw';
  const canFinish = waypoints.length >= 2;

  return (
    <div
      className={`relative w-full h-full min-h-0 bg-slate-100 dark:bg-slate-950 overflow-hidden ${
        isDraw ? 'cursor-crosshair' : ''
      }`}
    >
      <div ref={mapContainerRef} className="w-full h-full z-10 absolute inset-0" />

      {/* Drawing toolbar — primary way to finish */}
      {isDraw && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[min(96vw,520px)] pointer-events-none">
          <div className="bg-blue-600 text-white px-4 py-2 rounded-full shadow-lg text-xs font-semibold flex items-center gap-2 pointer-events-none">
            <MousePointerClick className="w-4 h-4 shrink-0" />
            <span>
              Clic para añadir puntos · Doble clic o «Terminar» para cerrar la traza
              {waypoints.length > 0 ? ` (${waypoints.length})` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onUndoPoint}
              disabled={waypoints.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Deshacer
            </button>
            <button
              type="button"
              onClick={() => onFinishDraw(false)}
              disabled={!canFinish}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Terminar traza
            </button>
            <button
              type="button"
              onClick={onCancelDraw}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-md hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
          </div>
          <p className="text-[10px] text-slate-600 dark:text-slate-300 bg-white/90 dark:bg-slate-900/90 px-2 py-0.5 rounded-md shadow-sm">
            Atajos: Enter = terminar · Retroceso = deshacer · Esc = cancelar
          </p>
        </div>
      )}

      {/* Layer toolbar */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-md">
        <button
          type="button"
          onClick={() => setMapLayer('topo')}
          className={`p-2 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'topo' ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="Topográfico"
        >
          <Compass className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setMapLayer('osm')}
          className={`p-2 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'osm' ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="OSM"
        >
          <MapIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setMapLayer('satellite')}
          className={`p-2 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1.5 ${
            mapLayer === 'satellite' ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="Satélite"
        >
          <Layers className="w-4 h-4" />
        </button>
        <div className="border-t border-slate-200 dark:border-slate-700 my-0.5" />
        <button
          type="button"
          onClick={() => {
            const map = mapInstanceRef.current;
            if (!map || waypoints.length === 0) return;
            if (polylineRef.current) {
              map.fitBounds(polylineRef.current.getBounds(), { padding: [48, 48] });
            } else {
              map.setView([waypoints[0].lat, waypoints[0].lng], 13);
            }
          }}
          className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          title="Centrar"
        >
          <LocateFixed className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        </button>
      </div>

      <div className="absolute bottom-3 left-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-xs flex items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
        <div>
          Lat: <strong className="text-slate-800 dark:text-slate-100">{cursorCoords.lat}</strong>
        </div>
        <div>
          Lng: <strong className="text-slate-800 dark:text-slate-100">{cursorCoords.lng}</strong>
        </div>
        <div className="text-slate-400 dark:text-slate-500">| {waypoints.length} pts</div>
        {isDraw && <div className="text-blue-600 dark:text-blue-400 font-semibold">Dibujando</div>}
      </div>
    </div>
  );
};
