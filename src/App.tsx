/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { MapView } from './components/MapView';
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
  PRESET_ROUTES,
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

  const [waypoints, setWaypoints] = useState<LatLng[]>(
    saved.lastWaypoints && saved.lastWaypoints.length >= 2
      ? saved.lastWaypoints
      : [PRESET_ROUTES[0].origin, PRESET_ROUTES[0].destination]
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
  const [isCalculating, setIsCalculating] = useState<boolean>(false);
  const [status, setStatus] = useState<AppStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [suggestAltProvider, setSuggestAltProvider] = useState(false);
  const [pickingMode, setPickingMode] = useState<'origin' | 'destination' | 'waypoint' | null>(
    null
  );
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isChartExpanded, setIsChartExpanded] = useState<boolean>(false);

  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isDemComparisonOpen, setIsDemComparisonOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const initialLoadDone = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waypointsRef = useRef(waypoints);
  waypointsRef.current = waypoints;

  // Persist settings whenever they change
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
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const handleGenerateProfile = useCallback(
    async (routeName?: string, providerOverride?: string) => {
      const wps = waypointsRef.current;
      if (wps.length < 2) {
        setStatus('error');
        setStatusMessage('Añade al menos dos puntos (origen y destino).');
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

      try {
        const name = routeName || activeProfile?.name || 'Estudio topográfico';
        const profile = await generateProfile(name, wps, provider, qualityConfig, ac.signal);
        if (ac.signal.aborted) return;
        setActiveProfile(profile);
        setStatus('completed');
        setStatusMessage(formatStatusMeta(profile));
        setSuggestAltProvider(false);

        // Auto-save to history (non-blocking)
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

  /** Debounced regenerate when geometry changes after first load (optional auto-refresh off by default — user clicks generate).
   * Debounce is used to coalesce rapid waypoint edits before any auto action; manual generate cancels prior requests. */
  const scheduleDebouncedCancel = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      // Cancel any in-flight request when geometry is still being edited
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

  // Initial profile on mount (once), after settings restored
  useEffect(() => {
    if (initialLoadDone.current) return;
    initialLoadDone.current = true;
    const name = saved.lastRouteName || PRESET_ROUTES[0].name;
    void handleGenerateProfile(name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePickCoordinate = (latLng: LatLng) => {
    if (pickingMode === 'origin') {
      setWaypointsDebounced((prev) => {
        const next = [...prev];
        next[0] = latLng;
        return next;
      });
      setPickingMode(null);
    } else if (pickingMode === 'destination') {
      setWaypointsDebounced((prev) => {
        const next = [...prev];
        if (next.length < 2) next.push(latLng);
        else next[next.length - 1] = latLng;
        return next;
      });
      setPickingMode(null);
    } else if (pickingMode === 'waypoint') {
      setWaypointsDebounced((prev) => {
        if (prev.length <= 1) return [...prev, latLng];
        const updated = [...prev];
        updated.splice(updated.length - 1, 0, latLng);
        return updated;
      });
      setPickingMode(null);
    }
  };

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
        setSuggestAltProvider(false);
        return;
      }
      if (pts.length < 2) {
        setStatus('error');
        setStatusMessage('El archivo no contiene una geometría con al menos 2 puntos.');
        setSuggestAltProvider(false);
        return;
      }
      if (pts.length > 500) {
        const step = Math.ceil(pts.length / 400);
        pts = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
      }
      setWaypoints(pts);
      abortRef.current?.abort();
      setIsCalculating(false);
      setStatus('idle');
      setStatusMessage(`Importados ${pts.length} puntos desde ${file.name}. Genera el perfil para analizar.`);
      setSuggestAltProvider(false);
    } catch {
      setStatus('error');
      setStatusMessage('No se pudo leer el archivo.');
      setSuggestAltProvider(false);
    }
  };

  const handleLoadHistory = (entry: HistoryEntry) => {
    abortRef.current?.abort();
    setIsCalculating(false);
    setWaypoints(entry.waypoints);
    setActiveProfile(entry.profile);
    setSelectedProviderId(entry.providerId || selectedProviderId);
    setStatus('completed');
    setStatusMessage(`Historial · ${formatStatusMeta(entry.profile)}`);
    setSuggestAltProvider(false);
  };

  const handleRetrySame = () => {
    void handleGenerateProfile(activeProfile?.name);
  };

  const handleRetryAuto = () => {
    setSelectedProviderId('auto');
    void handleGenerateProfile(activeProfile?.name, 'auto');
  };

  const handleRetryOpenTopo = () => {
    setSelectedProviderId('opentopodata');
    void handleGenerateProfile(activeProfile?.name, 'opentopodata');
  };

  const handleToggleUnits = () => {
    setUnitSystem((prev) => (prev === 'metric' ? 'imperial' : 'metric'));
  };

  const showStatusBar =
    status !== 'idle' || !!statusMessage || isCalculating || !!activeProfile;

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

      {/* Status bar — always shows meta when profile exists; actionable on errors */}
      {showStatusBar && (
        <div
          className={`px-4 py-1.5 text-xs font-medium flex flex-wrap items-center gap-2 border-b ${
            status === 'error' || status === 'no_coverage' || status === 'quota' || status === 'unavailable'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-900'
              : status === 'processing' || status === 'loading'
                ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-900'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900'
          }`}
        >
          {(status === 'processing' || status === 'loading') && (
            <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
          )}
          <span className="truncate flex-1 min-w-0">{statusMessage || status}</span>

          {suggestAltProvider && !isCalculating && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleRetrySame}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 hover:bg-white text-[11px] font-semibold cursor-pointer"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={handleRetryAuto}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 hover:bg-white text-[11px] font-semibold cursor-pointer"
              >
                Auto
              </button>
              <button
                type="button"
                onClick={handleRetryOpenTopo}
                className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/50 border border-current/20 hover:bg-white text-[11px] font-semibold cursor-pointer"
              >
                SRTM 30 m
              </button>
            </div>
          )}
        </div>
      )}

      {/* Analysis metadata strip when completed */}
      {status === 'completed' && activeProfile && (
        <div className="px-4 py-1 text-[11px] bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-0.5">
          <span>
            <strong className="text-slate-800 dark:text-slate-200">Proveedor:</strong>{' '}
            {activeProfile.providerName || activeProfile.providerId}
          </span>
          {activeProfile.modelName && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Modelo:</strong>{' '}
              {activeProfile.modelName}
            </span>
          )}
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
          <span>
            <strong className="text-slate-800 dark:text-slate-200">Modo:</strong>{' '}
            {activeProfile.quality}
          </span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row flex-1 overflow-hidden relative">
        <div className="w-full lg:w-96 flex flex-col h-full overflow-hidden shrink-0 border-r border-slate-200 dark:border-slate-800">
          <div className="flex-1 overflow-y-auto">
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
              pickingMode={pickingMode}
              setPickingMode={setPickingMode}
              onImportFile={handleImportFile}
            />
            <div className="px-4 pb-4">
              <HistoryPanel onLoad={handleLoadHistory} refreshToken={historyRefresh} />
            </div>
          </div>
        </div>

        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          <MapView
            waypoints={waypoints}
            activeProfile={activeProfile}
            pickingMode={pickingMode}
            onPickCoordinate={handlePickCoordinate}
            hoveredIndex={hoveredIndex}
          />

          <ElevationChart
            activeProfile={activeProfile}
            unitSystem={unitSystem}
            onHoverPoint={setHoveredIndex}
            isExpanded={isChartExpanded}
            onToggleExpand={() => setIsChartExpanded(!isChartExpanded)}
          />

          <StatsPanel activeProfile={activeProfile} unitSystem={unitSystem} />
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
