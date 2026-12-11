/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { MapView, type MapInteractionMode } from './components/MapView';
import { ElevationChart } from './components/ElevationChart';
import { StatsPanel } from './components/StatsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { Footer } from './components/Footer';
import { GripHorizontal, Map as MapIcon, ChartArea, RotateCcw } from 'lucide-react';

const ToolsModal = lazy(() =>
  import('./components/ToolsModal').then((m) => ({ default: m.ToolsModal }))
);
const DemComparisonModal = lazy(() =>
  import('./components/DemComparisonModal').then((m) => ({ default: m.DemComparisonModal }))
);
const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal }))
);
const PrivacyModal = lazy(() =>
  import('./components/PrivacyModal').then((m) => ({ default: m.PrivacyModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
import {
  ElevationProfile,
  AnalysisQualityConfig,
  LatLng,
  UnitSystem,
  AppStatus,
  ProviderHealth,
} from './types';
import {
  generateProfile,
  importTrackFile,
  routeLengthWarning,
  polylineLength,
  checkAllProvidersHealth,
  getProviderHealthSnapshot,
} from './services/elevationService';
import type { RangeStats, ChartExportApi } from './components/ElevationChart';
import type { ProfileStats } from './types';
import { ProviderError } from './services/providers/types';
import {
  loadSettings,
  saveSettings,
  defaultQualityConfig,
  saveProfileToHistory,
  type HistoryEntry,
} from './lib/storage';

function formatStatusMeta(profile: ElevationProfile): string {
  const cacheTotal = (profile.cacheHits ?? 0) + (profile.cacheMisses ?? 0);
  const parts = [
    profile.providerName || profile.providerId,
    profile.modelName,
    profile.modelResolution ? `res. ${profile.modelResolution}` : null,
    profile.sampleSeparationM != null ? `muestreo ${profile.sampleSeparationM} m` : null,
    profile.sampleCount != null ? `${profile.sampleCount} pts` : null,
    profile.responseMs != null ? `${profile.responseMs} ms` : null,
    cacheTotal > 0 ? `caché ${profile.cacheHits ?? 0}/${cacheTotal}` : null,
    profile.apiRequests != null ? `${profile.apiRequests} consultas API` : null,
    profile.viaProxy ? 'vía proxy' : null,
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
  // Reparto vertical mapa/perfil (% de alto para el mapa). Solo aplica
  // cuando hay perfil generado; sin perfil el mapa ocupa todo el área.
  const [mapSharePct, setMapSharePct] = useState(60);

  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isDemComparisonOpen, setIsDemComparisonOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [rangeStats, setRangeStats] = useState<ProfileStats | null>(null);
  const [rangeSlopeDistribution, setRangeSlopeDistribution] = useState<{
    flat: number;
    moderate: number;
    steep: number;
  } | null>(null);
  const [rangeKm, setRangeKm] = useState<{ startKm: number; endKm: number } | null>(null);
  const [lengthWarning, setLengthWarning] = useState<string | null>(null);
  const [providerHealth, setProviderHealth] = useState<Record<string, ProviderHealth>>(
    () => getProviderHealthSnapshot()
  );
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const chartExportRef = useRef<ChartExportApi | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCalculatingRef = useRef(isCalculating);
  isCalculatingRef.current = isCalculating;
  const waypointsRef = useRef(waypoints);
  waypointsRef.current = waypoints;
  const draftBeforeDrawRef = useRef<LatLng[]>([]);
  const lastPointAtRef = useRef(0);
  const splitAreaRef = useRef<HTMLDivElement | null>(null);
  const splitRafRef = useRef(0);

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

  useEffect(() => {
    if (waypoints.length < 2) {
      setLengthWarning(null);
      return;
    }
    setLengthWarning(routeLengthWarning(polylineLength(waypoints)));
  }, [waypoints]);

  const refreshHealth = useCallback(async (force = false, passive = false) => {
    setIsCheckingHealth(true);
    try {
      const next = await checkAllProvidersHealth(force, undefined, passive);
      setProviderHealth(next);
    } finally {
      setIsCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    // Passive check deferred after initial paint so LCP/CWV and DEM quotas are never impacted
    const timer = setTimeout(() => {
      void refreshHealth(false, true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [refreshHealth]);

  const handleGenerateProfile = useCallback(
    async (routeName?: string, providerOverride?: string, waypointsOverride?: LatLng[]) => {
      const wps = waypointsOverride || waypointsRef.current;
      if (wps.length < 2) {
        setStatus('error');
        setStatusMessage('Añade al menos dos puntos (nueva traza o importación).');
        setSuggestAltProvider(false);
        return;
      }

      const lenM = polylineLength(wps);
      const warn = routeLengthWarning(lenM);
      setLengthWarning(warn);
      if (lenM > 500_000) {
        setStatus('error');
        setStatusMessage(warn || 'Recorrido demasiado largo (máx. 500 km).');
        setSuggestAltProvider(false);
        return;
      }

      setRangeStats(null);
      setRangeSlopeDistribution(null);
      setRangeKm(null);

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
        setProviderHealth(getProviderHealthSnapshot());
        void saveProfileToHistory(profile, wps)
          .then(() => setHistoryRefresh((n) => n + 1))
          .catch((e) => console.warn('Historial no disponible', e));
      } catch (err) {
        if (ac.signal.aborted || (err instanceof ProviderError && err.code === 'aborted')) return;
        console.error(err);
        setProviderHealth(getProviderHealthSnapshot());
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
      if (isCalculatingRef.current) {
        abortRef.current?.abort();
        setIsCalculating(false);
        setStatus('idle');
        setStatusMessage('Trazado modificado — genera de nuevo el perfil.');
      }
    }, 400);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const setWaypointsDebounced = useCallback(
    (updater: React.SetStateAction<LatLng[]>) => {
      setWaypoints(updater);
      setActiveProfile(null);
      setRangeStats(null);
      setRangeSlopeDistribution(null);
      setRangeKm(null);
      setStatus('idle');
      setStatusMessage('Trazado modificado — genera de nuevo el perfil.');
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
    setRangeStats(null);
    setRangeSlopeDistribution(null);
    setRangeKm(null);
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

  const handleFinishDraw = useCallback((fromDoubleClick = false) => {
    // Si el fin viene de doble clic, el segundo clic acaba de añadir un punto: descartarlo
    let wps = waypointsRef.current;
    if (fromDoubleClick && Date.now() - lastPointAtRef.current < 400 && wps.length > 2) {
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
    const result = await importTrackFile(file);
    if (result.ok === false) {
      setStatus('error');
      setStatusMessage(result.error);
      setSuggestAltProvider(false);
      return;
    }
    setInteractionMode('idle');
    setWaypoints(result.points);
    setActiveProfile(null);
    setRangeStats(null);
    setRangeSlopeDistribution(null);
    setRangeKm(null);
    abortRef.current?.abort();
    setIsCalculating(false);
    setStatus('idle');
    const note = result.downsampled
      ? ` (reducido de ${result.originalCount} a ${result.points.length} vértices)`
      : '';
    setStatusMessage(
      `Importados ${result.points.length} puntos desde ${file.name}${note}. Genera el perfil para analizar.`
    );
    setSuggestAltProvider(false);
  };

  const handleLoadHistory = (entry: HistoryEntry) => {
    abortRef.current?.abort();
    setIsCalculating(false);
    setInteractionMode('idle');
    setWaypoints(entry.waypoints);
    setActiveProfile(entry.profile);
    setRangeStats(null);
    setRangeSlopeDistribution(null);
    setRangeKm(null);
    setSelectedProviderId(entry.providerId || selectedProviderId);
    setStatus('completed');
    setStatusMessage(`Historial · ${formatStatusMeta(entry.profile)}`);
    setSuggestAltProvider(false);
  };

  const handleMoveWaypoint = useCallback((index: number, latLng: LatLng) => {
    setWaypointsDebounced((prev) => {
      const next = [...prev];
      if (index < 0 || index >= next.length) return prev;
      next[index] = latLng;
      return next;
    });
    setActiveProfile(null);
    setRangeStats(null);
    setRangeSlopeDistribution(null);
    setRangeKm(null);
    setStatus('idle');
    setStatusMessage('Vértice movido. Genera de nuevo el perfil para actualizar elevaciones.');
  }, [setWaypointsDebounced]);

  const handleRangeStats = useCallback((range: RangeStats | null) => {
    if (!range) {
      setRangeStats(null);
      setRangeSlopeDistribution(null);
      setRangeKm(null);
      return;
    }
    setRangeStats(range.stats);
    setRangeSlopeDistribution(range.slopeDistribution);
    setRangeKm({ startKm: range.startKm, endKm: range.endKm });
  }, []);

  const rangeLabel = rangeKm
    ? unitSystem === 'imperial'
      ? `${(rangeKm.startKm * 0.621371).toFixed(2)}–${(rangeKm.endKm * 0.621371).toFixed(2)} mi`
      : `${rangeKm.startKm.toFixed(2)}–${rangeKm.endKm.toFixed(2)} km`
    : null;

  const handleToggleUnits = () => {
    setUnitSystem((prev) => (prev === 'metric' ? 'imperial' : 'metric'));
  };

  const isDrawing = interactionMode === 'draw';
  const showStatusBar = true;
  const hasProfile = !!activeProfile && activeProfile.points.length > 0;

  // Divisor horizontal mapa/perfil: pointer events + un setState por frame.
  // Sin librerías; Leaflet/ECharts se reajustan con ResizeObserver.
  const clampMapShare = (pct: number) => Math.min(75, Math.max(25, pct));
  const handleSplitterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (clientY: number) => {
      const rect = splitAreaRef.current?.getBoundingClientRect();
      if (!rect || rect.height === 0) return;
      const pct = clampMapShare(((clientY - rect.top) / rect.height) * 100);
      cancelAnimationFrame(splitRafRef.current);
      splitRafRef.current = requestAnimationFrame(() => setMapSharePct(pct));
    };
    move(e.clientY);
    const onMove = (ev: PointerEvent) => move(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const handleSplitterKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMapSharePct((v) => clampMapShare(v - step));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMapSharePct((v) => clampMapShare(v + step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setMapSharePct(60);
    }
  };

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
        providerHealth={providerHealth}
        isCheckingHealth={isCheckingHealth}
        onRefreshHealth={() => void refreshHealth(true)}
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

      {lengthWarning && !isDrawing && (
        <div className="px-4 py-1.5 text-xs font-medium bg-amber-50 text-amber-900 border-b border-amber-200 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-900">
          {lengthWarning}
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
          {(activeProfile.cacheHits != null || activeProfile.apiRequests != null) && (
            <span>
              <strong className="text-slate-800 dark:text-slate-200">Caché / Consultas:</strong>{' '}
              {activeProfile.cacheHits ?? 0} en caché · {activeProfile.cacheMisses ?? 0} sin caché ·{' '}
              {activeProfile.apiRequests ?? 0} peticiones API
              {activeProfile.viaProxy ? ' (proxy)' : ''}
            </span>
          )}
        </div>
      )}

      <main className="flex flex-col lg:flex-row flex-1 overflow-hidden relative min-h-0">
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
              onGenerateProfile={(name, wpsOverride) => void handleGenerateProfile(name, undefined, wpsOverride)}
              isCalculating={isCalculating}
              unitSystem={unitSystem}
              activeProfile={activeProfile}
              onImportFile={handleImportFile}
              onNewTrace={handleNewTrace}
              isDrawing={isDrawing}
              onFinishDraw={() => handleFinishDraw(false)}
              providerHealth={providerHealth}
              isCheckingHealth={isCheckingHealth}
              onRefreshHealth={() => void refreshHealth(true)}
            />
            {!isDrawing && (
              <div className="px-4 pb-4">
                <HistoryPanel
                  onLoad={handleLoadHistory}
                  refreshToken={historyRefresh}
                  unitSystem={unitSystem}
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden relative">
          {/* Área divisible mapa/perfil. Sin perfil generado (o dibujando)
              el mapa ocupa todo el alto; el perfil solo aparece al generarse. */}
          <div ref={splitAreaRef} className="flex-1 flex flex-col min-h-0 relative">
            <div
              className="min-h-0"
              style={
                hasProfile && !isDrawing
                  ? { flex: `0 0 ${mapSharePct}%` }
                  : { flex: '1 1 auto' }
              }
            >
              <MapView
                waypoints={waypoints}
                activeProfile={activeProfile}
                interactionMode={interactionMode}
                onAddPoint={handleAddDrawPoint}
                onFinishDraw={handleFinishDraw}
                onUndoPoint={handleUndoPoint}
                onCancelDraw={handleCancelDraw}
                onMoveWaypoint={handleMoveWaypoint}
                hoveredIndex={hoveredIndex}
                expanded={isDrawing}
              />
            </div>

            {hasProfile && !isDrawing && (
              <>
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Divisor entre mapa y perfil topográfico. Arrastra o usa las flechas arriba y abajo."
                  aria-valuemin={25}
                  aria-valuemax={75}
                  aria-valuenow={Math.round(mapSharePct)}
                  aria-valuetext={`Mapa ${Math.round(mapSharePct)}%, perfil ${100 - Math.round(mapSharePct)}%`}
                  tabIndex={0}
                  onPointerDown={handleSplitterPointerDown}
                  onKeyDown={handleSplitterKeyDown}
                  onDoubleClick={() => setMapSharePct(60)}
                  className="relative shrink-0 h-7 flex items-center justify-center bg-slate-100 dark:bg-slate-800 border-y border-slate-200 dark:border-slate-700 cursor-row-resize touch-none select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  title="Arrastra para repartir el alto entre mapa y perfil. Doble clic: restablecer."
                >
                  <GripHorizontal className="w-5 h-5 text-slate-400 dark:text-slate-500 pointer-events-none" />
                  <div className="absolute right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMapSharePct(75)}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      title="Mapa más grande"
                      aria-label="Mapa más grande"
                    >
                      <MapIcon className="w-3 h-3" /> Mapa
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapSharePct(25)}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      title="Perfil más grande"
                      aria-label="Perfil más grande"
                    >
                      <ChartArea className="w-3 h-3" /> Perfil
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapSharePct(60)}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      title="Restablecer reparto (mapa 60% / perfil 40%)"
                      aria-label="Restablecer reparto entre mapa y perfil"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  <ElevationChart
                    activeProfile={activeProfile}
                    unitSystem={unitSystem}
                    showSlopes={qualityConfig.showSlopes}
                    isDarkMode={isDarkMode}
                    onHoverPoint={setHoveredIndex}
                    isExpanded={mapSharePct <= 30}
                    onToggleExpand={() =>
                      setMapSharePct((v) => (v <= 30 ? 60 : 25))
                    }
                    onRangeStats={handleRangeStats}
                    exportApiRef={chartExportRef}
                  />
                </div>
              </>
            )}
          </div>

          {hasProfile && !isDrawing && (
            <StatsPanel
              activeProfile={activeProfile}
              unitSystem={unitSystem}
              showAdvancedStats={qualityConfig.showAdvancedStats}
              rangeStats={rangeStats}
              rangeSlopeDistribution={rangeSlopeDistribution}
              rangeLabel={rangeLabel}
            />
          )}
        </div>
      </main>

      <Footer
        onOpenAbout={() => setIsAboutOpen(true)}
        onOpenPrivacy={() => setIsPrivacyOpen(true)}
      />

      <Suspense fallback={null}>
        {isToolsOpen && (
          <ToolsModal
            isOpen={isToolsOpen}
            onClose={() => setIsToolsOpen(false)}
            activeProfile={activeProfile}
            chartExportRef={chartExportRef}
            onImportFile={handleImportFile}
          />
        )}

        {isDemComparisonOpen && (
          <DemComparisonModal
            isOpen={isDemComparisonOpen}
            onClose={() => setIsDemComparisonOpen(false)}
            waypoints={waypoints}
            qualityConfig={qualityConfig}
            providerHealth={providerHealth}
            unitSystem={unitSystem}
            isDarkMode={isDarkMode}
          />
        )}

        {isAboutOpen && (
          <AboutModal
            isOpen={isAboutOpen}
            onClose={() => setIsAboutOpen(false)}
            onOpenPrivacy={() => setIsPrivacyOpen(true)}
          />
        )}

        {isPrivacyOpen && (
          <PrivacyModal
            isOpen={isPrivacyOpen}
            onClose={() => setIsPrivacyOpen(false)}
          />
        )}

        {isSettingsOpen && (
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            unitSystem={unitSystem}
            onToggleUnits={handleToggleUnits}
          />
        )}
      </Suspense>
    </div>
  );
}
