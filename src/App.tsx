/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { MapView, type MapInteractionMode } from './components/MapView';
import { ElevationChart } from './components/ElevationChart';
import { StatsPanel } from './components/StatsPanel';
import { ToolsModal } from './components/ToolsModal';
import { DemComparisonModal } from './components/DemComparisonModal';
import { AboutModal } from './components/AboutModal';
import { SettingsModal } from './components/SettingsModal';
import { HistoryPanel } from './components/HistoryPanel';
import {
  ElevationProfile,
  AnalysisQualityConfig,
  LatLng,
  UnitSystem,
  AppStatus,
} from './types';
import {
  generateProfile,
  parseGpx,
  parseGeoJson,
  parseKml,
} from './services/elevationService';
import { ProviderError } from './services/providers/types';
import {
  loadSettings,
  saveSettings,
  defaultQualityConfig,
  saveProfileToHistory,
  type HistoryEntry,
} from './lib/storage';

function formatStatusMeta(profile: ElevationProfile): string {
  const parts = [
    profile.providerName || profile.providerId,
    profile.modelName,
    profile.modelResolution ? `res. ${profile.modelResolution}` : null,
    profile.sampleSeparationM != null ? `muestreo ${profile.sampleSeparationM} m` : null,
    profile.sampleCount != null ? `${profile.sampleCount} pts` : null,
    profile.responseMs != null ? `${profile.responseMs} ms` : null,
    profile.fromCache ? 'caché' : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

function actionableError(
  err: unknown
): { status: AppStatus; message: string; suggestAltProvider: boolean } {
  if (err instanceof ProviderError) {
    switch (err.code) {
      case 'quota':
        return {
          status: 'quota',
          message: `${err.message} Prueba otro proveedor o espera unos minutos.`,
          suggestAltProvider: true,
        };
      case 'out_of_coverage':
      case 'no_coverage':
        return {
          status: 'no_coverage',
          message: `${err.message} Cambia a Open Topo Data (SRTM) o modo Automático.`,
          suggestAltProvider: true,
        };
      case 'timeout':
      case 'unavailable':
        return {
          status: 'unavailable',
          message: `${err.message} Reintenta o selecciona un proveedor alternativo.`,
          suggestAltProvider: true,
        };
      case 'invalid':
        return { status: 'error', message: err.message, suggestAltProvider: false };
      default:
        return {
          status: 'error',
          message: err.message || 'Error al generar el perfil',
          suggestAltProvider: true,
        };
    }
  }
  if (err instanceof Error) {
    return { status: 'error', message: err.message, suggestAltProvider: true };
  }
  return { status: 'error', message: 'Error al generar el perfil', suggestAltProvider: true };
}

export default function App() {
  const saved = loadSettings();

  const [unitSystem, setUnitSystem] = useState<UnitSystem>(saved.unitSystem || 'metric');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(!!saved.isDarkMode);

  // Start empty unless user had a previous session with waypoints
  const [waypoints, setWaypoints] = useState<LatLng[]>(
    saved.lastWaypoints && saved.lastWaypoints.length >= 2 ? saved.lastWaypoints : []
  );

  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    saved.selectedProviderId || 'auto'
  );

  const [qualityConfig, setQualityConfig] = useState<AnalysisQualityConfig>(
    saved.qualityConfig
      ? { ...defaultQualityConfig(), ...saved.qualityConfig }
      : defaultQualityConfig()
  );

  const [activeProfile, setActiveProfile] = useState<ElevationProfile | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [status, setStatus] = useState<AppStatus>('idle');
  const [statusMessage, setStatusMessage] = useState(
    saved.lastWaypoints && saved.lastWaypoints.length >= 2
      ? 'Sesión anterior restaurada. Puedes generar el perfil o crear una nueva traza.'
      : 'Crea una nueva traza en el mapa o importa GPX / GeoJSON / KML.'
  );
  const [suggestAltProvider, setSuggestAltProvider] = useState(false);
  const [interactionMode, setInteractionMode] = useState<MapInteractionMode>('idle');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isChartExpanded, setIsChartExpanded] = useState(false);

  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isDemComparisonOpen, setIsDemComparisonOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waypointsRef = useRef(waypoints);
  waypointsRef.current = waypoints;
  const draftBeforeDrawRef = useRef<LatLng[]>([]);
  const lastPointAtRef = useRef(0);

  useEffect(() => {
    saveSettings({
      unitSystem,
      isDarkMode,
      selectedProviderId,
      qualityConfig,
      lastWaypoints: waypoints,
      lastRouteName: activeProfile?.name,
    });
  }, [unitSystem, isDarkMode, selectedProviderId, qualityConfig, waypoints, activeProfile?.name]);

  useEffect(() => {
    if (isDarkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDarkMode]);

  const handleGenerateProfile = useCallback(
    async (routeName?: string, providerOverride?: string) => {
      const wps = waypointsRef.current;
      if (wps.length < 2) {
        setStatus('error');
        setStatusMessage('Añade al menos dos puntos (nueva traza o importación).');
        setSuggestAltProvider(false);
        return;
      }

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const provider = providerOverride || selectedProviderId;
      setIsCalculating(true);
      setStatus('processing');
      setSuggestAltProvider(false);
      setStatusMessage('Consultando modelos digitales de elevación…');
      setInteractionMode('idle');

      try {
        const name = routeName || activeProfile?.name || 'Nueva traza';
        const profile = await generateProfile(name, wps, provider, qualityConfig, ac.signal);
        if (ac.signal.aborted) return;
        setActiveProfile(profile);
        setStatus('completed');
        setStatusMessage(formatStatusMeta(profile));
        setSuggestAltProvider(false);
        void saveProfileToHistory(profile, wps)
          .then(() => setHistoryRefresh((n) => n + 1))
          .catch((e) => console.warn('Historial no disponible', e));
      } catch (err) {
        if (ac.signal.aborted) return;
        console.error(err);
        const { status: st, message, suggestAltProvider: alt } = actionableError(err);
        setStatus(st);
        setStatusMessage(message);
        setSuggestAltProvider(alt);
      } finally {
        if (!ac.signal.aborted) setIsCalculating(false);
      }
    },
    [selectedProviderId, qualityConfig, activeProfile?.name]
  );

  const scheduleDebouncedCancel = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      if (isCalculating) {
        abortRef.current?.abort();
        setIsCalculating(false);
        setStatus('idle');
        setStatusMessage('Trazado modificado — genera de nuevo el perfil.');
      }
    }, 400);
  }, [isCalculating]);

  const setWaypointsDebounced = useCallback(
    (updater: React.SetStateAction<LatLng[]>) => {
      setWaypoints(updater);
      scheduleDebouncedCancel();
    },
    [scheduleDebouncedCancel]
  );

  /** Start a brand-new track on the map */
  const handleNewTrace = useCallback(() => {
    abortRef.current?.abort();
    setIsCalculating(false);
    draftBeforeDrawRef.current = waypointsRef.current;
    setWaypoints([]);
    setActiveProfile(null);
    setInteractionMode('draw');
    setStatus('idle');
    setStatusMessage('Modo dibujo: haz clic en el mapa para añadir vértices.');
    setSuggestAltProvider(false);
    setHoveredIndex(null);
  }, []);

  const handleAddDrawPoint = useCallback((latLng: LatLng) => {
    lastPointAtRef.current = Date.now();
    setWaypoints((prev) => [...prev, latLng]);
    setActiveProfile(null);
    const count = waypointsRef.current.length + 1;
    setStatusMessage(
      `Punto ${count} añadido. Continúa haciendo clic o pulsa «Terminar traza».`
    );
  }, []);

  const handleFinishDraw = useCallback(() => {
    // Si el fin viene de doble clic, el segundo clic acaba de añadir un punto: descartarlo
    let wps = waypointsRef.current;
    if (Date.now() - lastPointAtRef.current < 400 && wps.length > 2) {
      wps = wps.slice(0, -1);
      setWaypoints(wps);
      waypointsRef.current = wps;
    }
    if (wps.length < 2) {
      setStatus('error');
      setStatusMessage('Necesitas al menos 2 puntos para terminar la traza.');
      return;
    }
    setInteractionMode('idle');
    setStatus('idle');
    setStatusMessage(
      `Traza lista (${wps.length} puntos). Pulsa «Generar perfil topográfico» en el panel.`
    );
  }, []);

  const handleUndoPoint = useCallback(() => {
    setWaypoints((prev) => prev.slice(0, -1));
  }, []);

  const handleCancelDraw = useCallback(() => {
    setWaypoints(draftBeforeDrawRef.current);
    setInteractionMode('idle');
    setStatus('idle');
    setStatusMessage(
      draftBeforeDrawRef.current.length >= 2
        ? 'Dibujo cancelado. Se restauró el trazado anterior.'
        : 'Dibujo cancelado.'
    );
  }, []);

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const name = file.name.toLowerCase();
      let pts: LatLng[] = [];
      if (name.endsWith('.gpx')) pts = parseGpx(text);
      else if (name.endsWith('.geojson') || name.endsWith('.json')) pts = parseGeoJson(text);
      else if (name.endsWith('.kml')) pts = parseKml(text);
      else {
        setStatus('error');
        setStatusMessage('Formato no soportado. Usa GPX, GeoJSON o KML.');
        return;
      }
      if (pts.length < 2) {
        setStatus('error');
        setStatusMessage('El archivo no contiene una geometría con al menos 2 puntos.');
        return;
      }
      if (pts.length > 500) {
        const step = Math.ceil(pts.length / 400);
        pts = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
      }
      setInteractionMode('idle');
      setWaypoints(pts);
      setActiveProfile(null);
      abortRef.current?.abort();
      setIsCalculating(false);
      setStatus('idle');
      setStatusMessage(
        `Importados ${pts.length} puntos desde ${file.name}. Genera el perfil para analizar.`
      );
      setSuggestAltProvider(false);
    } catch {
      setStatus('error');
      setStatusMessage('No se pudo leer el archivo.');
    }
  };

  const handleLoadHistory = (entry: HistoryEntry) => {
    abortRef.current?.abort();
    setIsCalculating(false);
    setInteractionMode('idle');
    setWaypoints(entry.waypoints);
    setActiveProfile(entry.profile);
    setSelectedProviderId(entry.providerId || selectedProviderId);
    setStatus('completed');
    setStatusMessage(`Historial · ${formatStatusMeta(entry.profile)}`);
    setSuggestAltProvider(false);
  };

  const handleToggleUnits = () => {
    setUnitSystem((prev) => (prev === 'metric' ? 'imperial' : 'metric'));
  };

  const isDrawing = interactionMode === 'draw';
  const showStatusBar = true;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-950 font-sans antialiased text-slate-900 dark:text-slate-100 transition-colors">
      <Navbar
        unitSystem={unitSystem}
        onToggleUnits={handleToggleUnits}
        onOpenTools={() => setIsToolsOpen(true)}
        onOpenDemComparison={() => setIsDemComparisonOpen(true)}
        onOpenAbout={() => setIsAboutOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode(!isDarkMode)}
      />

      {showStatusBar && (
        <div
          className={`px-4 py-1.5 text-xs font-medium flex flex-wrap items-center gap-2 border-b ${
            status === 'error' ||
            status === 'no_coverage' ||
            status === 'quota' ||
            status === 'unavailable'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-900'
              : status === 'processing' || status === 'loading' || isDrawing
                ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-900'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900'
          }`}
        >
          {(status === 'processing' || status === 'loading') && (
            <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
          )}
          <span className="truncate flex-1 min-w-0">{statusMessage}</span>

          {suggestAltProvider && !isCalculating && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleGenerateProfile(activeProfile?.name)}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 text-[11px] font-semibold cursor-pointer"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedProviderId('auto');
                  void handleGenerateProfile(activeProfile?.name, 'auto');
                }}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 text-[11px] font-semibold cursor-pointer"
              >
                Auto
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedProviderId('opentopodata');
                  void handleGenerateProfile(activeProfile?.name, 'opentopodata');
                }}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 text-[11px] font-semibold cursor-pointer"
              >
                SRTM 30 m
              </button>
            </div>
          )}
        </div>
      )}

      {status === 'completed' && activeProfile && !isDrawing && (
        <div className="px-4 py-1 text-[11px] bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-0.5">
          <span>
            <strong className="text-slate-800 dark:text-slate-200">Proveedor:</strong>{' '}
            {activeProfile.providerName || activeProfile.providerId}
          </span>
          {activeProfile.modelResolution && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Resolución DEM:</strong>{' '}
              {activeProfile.modelResolution}
            </span>
          )}
          {activeProfile.sampleSeparationM != null && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Muestreo:</strong>{' '}
              {activeProfile.sampleSeparationM} m
            </span>
          )}
          {activeProfile.sampleCount != null && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Puntos:</strong>{' '}
              {activeProfile.sampleCount}
            </span>
          )}
          {activeProfile.responseMs != null && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Tiempo:</strong>{' '}
              {activeProfile.responseMs} ms
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col lg:flex-row flex-1 overflow-hidden relative min-h-0">
        <div
          className={`w-full lg:w-96 flex flex-col overflow-hidden shrink-0 border-r border-slate-200 dark:border-slate-800 ${
            isDrawing ? 'hidden lg:flex max-h-[40vh] lg:max-h-none' : 'h-auto lg:h-full'
          }`}
        >
          <div className="flex-1 overflow-y-auto min-h-0">
            <Sidebar
              waypoints={waypoints}
              setWaypoints={setWaypointsDebounced}
              selectedProviderId={selectedProviderId}
              setSelectedProviderId={setSelectedProviderId}
              qualityConfig={qualityConfig}
              setQualityConfig={setQualityConfig}
              onGenerateProfile={handleGenerateProfile}
              isCalculating={isCalculating}
              unitSystem={unitSystem}
              activeProfile={activeProfile}
              onImportFile={handleImportFile}
              onNewTrace={handleNewTrace}
              isDrawing={isDrawing}
              onFinishDraw={handleFinishDraw}
            />
            {!isDrawing && (
              <div className="px-4 pb-4">
                <HistoryPanel onLoad={handleLoadHistory} refreshToken={historyRefresh} />
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden relative">
          <MapView
            waypoints={waypoints}
            activeProfile={activeProfile}
            interactionMode={interactionMode}
            onAddPoint={handleAddDrawPoint}
            onFinishDraw={handleFinishDraw}
            onUndoPoint={handleUndoPoint}
            onCancelDraw={handleCancelDraw}
            hoveredIndex={hoveredIndex}
            expanded={isDrawing}
          />

          {/* Hide chart/stats while drawing so the map stays visible */}
          {!isDrawing && (
            <>
              <ElevationChart
                activeProfile={activeProfile}
                unitSystem={unitSystem}
                onHoverPoint={setHoveredIndex}
                isExpanded={isChartExpanded}
                onToggleExpand={() => setIsChartExpanded(!isChartExpanded)}
              />
              <StatsPanel activeProfile={activeProfile} unitSystem={unitSystem} />
            </>
          )}
        </div>
      </div>

      <ToolsModal
        isOpen={isToolsOpen}
        onClose={() => setIsToolsOpen(false)}
        activeProfile={activeProfile}
      />

      <DemComparisonModal
        isOpen={isDemComparisonOpen}
        onClose={() => setIsDemComparisonOpen(false)}
        waypoints={waypoints}
        qualityConfig={qualityConfig}
      />

      <AboutModal isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        unitSystem={unitSystem}
        onToggleUnits={handleToggleUnits}
      />
    </div>
  );
}
