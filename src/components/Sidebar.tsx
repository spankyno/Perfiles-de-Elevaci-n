/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  MapPin,
  Navigation,
  ArrowRightLeft,
  Plus,
  Sliders,
  Layers,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Compass,
  Info,
  Trash2,
  PlusCircle,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  ElevationProfile,
  AnalysisQualityConfig,
  LatLng,
  UnitSystem,
  ProviderHealth,
} from '../types';
import { DEM_PROVIDERS, PRESET_ROUTES, polylineLength } from '../services/elevationService';

interface SidebarProps {
  waypoints: LatLng[];
  setWaypoints: React.Dispatch<React.SetStateAction<LatLng[]>>;
  selectedProviderId: string;
  setSelectedProviderId: (id: string) => void;
  qualityConfig: AnalysisQualityConfig;
  setQualityConfig: React.Dispatch<React.SetStateAction<AnalysisQualityConfig>>;
  onGenerateProfile: (routeName?: string, waypointsOverride?: LatLng[]) => void;
  isCalculating: boolean;
  unitSystem: UnitSystem;
  activeProfile: ElevationProfile | null;
  onImportFile?: (file: File) => void;
  onNewTrace?: () => void;
  isDrawing?: boolean;
  onFinishDraw?: () => void;
  providerHealth?: Record<string, ProviderHealth>;
  isCheckingHealth?: boolean;
  onRefreshHealth?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  waypoints,
  setWaypoints,
  selectedProviderId,
  setSelectedProviderId,
  qualityConfig,
  setQualityConfig,
  onGenerateProfile,
  isCalculating,
  unitSystem,
  activeProfile,
  onImportFile,
  onNewTrace,
  isDrawing = false,
  onFinishDraw,
  providerHealth = {},
  isCheckingHealth = false,
  onRefreshHealth,
}) => {
  const [collapsedSections, setCollapsedSections] = useState({
    definition: false,
    provider: false,
    quality: false,
    options: false,
  });

  const [selectedPresetIndex, setSelectedPresetIndex] = useState<number>(0);

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const estimatedKm = activeProfile
    ? activeProfile.stats.totalDistance
    : waypoints.length >= 2
      ? polylineLength(waypoints) / 1000
      : null;

  const toggleSection = (key: keyof typeof collapsedSections) => {
    setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }))
  };

  const handleSwap = () => {
    if (waypoints.length < 2) return;
    const reversed = [...waypoints].reverse();
    setWaypoints(reversed);
  };

  const handlePresetSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const idx = Number(e.target.value);
    setSelectedPresetIndex(idx);
    const preset = PRESET_ROUTES[idx];
    if (preset) {
      setWaypoints([preset.origin, preset.destination]);
    }
  };

  const handleRemoveWaypoint = (index: number) => {
    setWaypoints(waypoints.filter((_, i) => i !== index));
  };

  const currentProvider = DEM_PROVIDERS.find(p => p.id === selectedProviderId) || DEM_PROVIDERS[0];
  const currentHealth = selectedProviderId === 'auto' ? undefined : providerHealth[selectedProviderId];
  const isSelectedOffline = currentHealth?.status === 'offline';
  const resolvedStatus = currentHealth?.status ?? currentProvider.status;
  const statusColor =
    resolvedStatus === 'active'
      ? 'text-emerald-600'
      : resolvedStatus === 'degraded'
        ? 'text-amber-600'
        : resolvedStatus === 'checking'
          ? 'text-sky-600'
          : 'text-rose-600';
  const statusText =
    resolvedStatus === 'active'
      ? 'activo'
      : resolvedStatus === 'degraded'
        ? 'degradado'
        : resolvedStatus === 'checking'
          ? 'comprobando…'
          : 'offline';

  return (
    <aside className="w-full lg:w-96 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-y-auto select-none shrink-0 shadow-xs">
      {/* Primary actions: new trace / import */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Empezar
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNewTrace?.()}
            disabled={isCalculating}
            className={`flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 transition-colors ${
              isDrawing
                ? 'bg-blue-700 text-white ring-2 ring-blue-300'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            Nueva traza
          </button>
          {onImportFile && (
            <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-400 rounded-xl cursor-pointer transition-colors shadow-xs">
              <Plus className="w-4 h-4" />
              Importar
              <input
                type="file"
                accept=".gpx,.geojson,.json,.kml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          {isDrawing
            ? 'Haz clic en el mapa para añadir vértices. Termina con el botón del mapa, doble clic o Enter.'
            : 'Dibuja en el mapa o carga GPX / GeoJSON / KML. Las rutas demo están más abajo.'}
        </p>
        {isDrawing && onFinishDraw && (
          <button
            type="button"
            onClick={onFinishDraw}
            disabled={waypoints.length < 2}
            className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            Terminar traza ({waypoints.length} pts)
          </button>
        )}
        <details className="text-xs">
          <summary className="cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium">
            Rutas de demostración
          </summary>
          <div className="flex gap-2 mt-2">
            <select
              value={selectedPresetIndex}
              onChange={handlePresetSelect}
              className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-800 dark:text-slate-100"
            >
              {PRESET_ROUTES.map((route, i) => (
                <option key={i} value={i}>
                  {route.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const preset = PRESET_ROUTES[selectedPresetIndex];
                const pts = [preset.origin, preset.destination];
                setWaypoints(pts);
                onGenerateProfile(preset.name, pts);
              }}
              disabled={isCalculating}
              className="px-3 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 shrink-0 flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Cargar
            </button>
          </div>
        </details>
      </div>

      <div className="p-4 space-y-4">
        {/* 1. Definición del perfil (Múltiples puntos / carretera) */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <button
            onClick={() => toggleSection('definition')}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-slate-800 dark:text-slate-100 text-xs uppercase tracking-wider cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>1. Definición del Trazado ({waypoints.length} puntos)</span>
            </div>
            {collapsedSections.definition ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
          </button>

          {!collapsedSections.definition && (
            <div className="p-4 space-y-3.5 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Puntos del recorrido</span>
                <button
                  type="button"
                  onClick={() => onNewTrace?.()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer flex items-center gap-1.5"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{isDrawing ? 'Dibujando…' : 'Dibujar en mapa'}</span>
                </button>
              </div>
              {waypoints.length === 0 && (
                <p className="text-slate-400 dark:text-slate-500 text-[11px] py-2 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                  Sin puntos. Usa «Nueva traza» o importa un archivo.
                </p>
              )}

              {/* Waypoints list */}
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {waypoints.map((wp, index) => {
                  const isStart = index === 0;
                  const isEnd = index === waypoints.length - 1;
                  const label = isStart ? 'Origen (Inicio)' : isEnd ? 'Destino (Fin)' : `Punto ${index}`;
                  const badgeColor = isStart
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : isEnd
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300';

                  return (
                    <div key={index} className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badgeColor} shrink-0`}>
                          {index + 1}
                        </span>
                        <div className="truncate">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">{label}</div>
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                          </div>
                        </div>
                      </div>

                      <button
                          type="button"
                          onClick={() => handleRemoveWaypoint(index)}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors cursor-pointer shrink-0"
                          title="Eliminar punto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                    </div>
                  );
                })}
              </div>

              {/* Swap Button */}
              <div className="flex justify-center pt-1">
                <button
                  onClick={handleSwap}
                  className="flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-full font-medium transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 shadow-2xs"
                  title="Invertir sentido de la ruta"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 rotate-90" />
                  <span>Invertir sentido del trazado</span>
                </button>
              </div>

              {/* Distancia calculada */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span className="text-slate-500 dark:text-slate-400">Distancia acumulada estimada:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                  {estimatedKm != null ? `${(estimatedKm * distFactor).toFixed(1)} ${distUnit}` : '—'}
                </span>
              </div>

              {/* Botón principal Generar Perfil */}
              <button
                onClick={() => onGenerateProfile()}
                disabled={isCalculating || isSelectedOffline}
                className="w-full mt-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isCalculating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Calculando modelo DEM...</span>
                  </>
                ) : (
                  <>
                    <Navigation className="w-4 h-4" />
                    <span>Generar perfil topográfico</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* 2. Fuente de elevación */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <button
            onClick={() => toggleSection('provider')}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-slate-800 dark:text-slate-100 text-xs uppercase tracking-wider cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>2. Fuente de elevación (DEM)</span>
            </div>
            {collapsedSections.provider ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
          </button>

          {!collapsedSections.provider && (
            <div className="p-4 space-y-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-500 dark:text-slate-400 font-medium">Proveedor de Modelos DEM</label>
                  {onRefreshHealth && (
                    <button
                      type="button"
                      onClick={onRefreshHealth}
                      disabled={isCheckingHealth}
                      className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:text-blue-700 font-medium cursor-pointer disabled:opacity-50"
                      title="Comprobar estado de proveedores"
                    >
                      <RefreshCw className={`w-3 h-3 ${isCheckingHealth ? 'animate-spin' : ''}`} />
                      <span>Comprobar</span>
                    </button>
                  )}
                </div>
                <select
                  value={selectedProviderId}
                  onChange={e => setSelectedProviderId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  {DEM_PROVIDERS.map(prov => {
                    const h = prov.id === 'auto' ? undefined : providerHealth[prov.id];
                    const offline = h?.status === 'offline';
                    const suffix = offline
                      ? prov.requiresServerKey
                        ? ' (sin clave servidor)'
                        : ' (offline)'
                      : h?.status === 'degraded'
                        ? ' (lento)'
                        : '';
                    return (
                      <option key={prov.id} value={prov.id} disabled={offline}>
                        {prov.name}{suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              {isSelectedOffline && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-800 dark:text-rose-200 text-[11px] space-y-1.5">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>
                      Este proveedor está marcado como <strong>offline</strong>
                      {currentHealth?.reason ? ` (${currentHealth.reason})` : ''}.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedProviderId('auto')}
                    className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                  >
                    Cambiar a Automático
                  </button>
                </div>
              )}

              {/* Provider Info Card */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-200 font-medium gap-2">
                  <span className="truncate">{currentProvider.model}</span>
                  <span className={`flex items-center gap-1 ${statusColor} text-[11px] shrink-0`}>
                    <CheckCircle2 className="w-3 h-3" />
                    {statusText}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/50 dark:border-slate-700">
                  <div>Resolución: <strong className="text-slate-700 dark:text-slate-200">{currentProvider.resolution}</strong></div>
                  <div>Cobertura: <strong className="text-slate-700 dark:text-slate-200">{currentProvider.coverage}</strong></div>
                  <div>Tipo: <strong className="text-slate-700 dark:text-slate-200">{currentProvider.type}</strong></div>
                  <div>
                    Latencia:{' '}
                    <strong className="text-slate-700 dark:text-slate-200 font-mono">
                      {currentHealth?.latencyMs != null ? `${currentHealth.latencyMs} ms` : currentProvider.latency}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Calidad del análisis */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <button
            onClick={() => toggleSection('quality')}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-slate-800 dark:text-slate-100 text-xs uppercase tracking-wider cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>3. Calidad del análisis</span>
            </div>
            {collapsedSections.quality ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
          </button>

          {!collapsedSections.quality && (
            <div className="p-4 space-y-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(['fast', 'balanced', 'precise', 'custom'] as const).map(mode => {
                  const label =
                    mode === 'fast'
                      ? 'Rápido (100 m)'
                      : mode === 'balanced'
                        ? 'Equilibrado (30 m)'
                        : mode === 'precise'
                          ? 'Preciso (10 m)'
                          : 'Personalizado';
                  const isSelected = qualityConfig.mode === mode;
                  return (
                    <button
                      type="button"
                      key={mode}
                      onClick={() => setQualityConfig(prev => ({ ...prev, mode }))}
                      className={`py-2 px-2.5 rounded-lg font-medium transition-all cursor-pointer text-center border ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300 shadow-2xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {qualityConfig.mode === 'custom' && (
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">Separación de muestreo</span>
                    <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                      {qualityConfig.sampleSeparation} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={500}
                    step={5}
                    value={qualityConfig.sampleSeparation}
                    onChange={(e) =>
                      setQualityConfig((prev) => ({
                        ...prev,
                        sampleSeparation: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              )}

              {/* Discreet note */}
              <div className="flex items-start gap-1.5 p-2.5 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 rounded-lg text-amber-800 dark:text-amber-200 text-[11px]">
                <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>Nota: La separación entre muestras configurada no equivale a la resolución nativa del DEM seleccionado.</span>
              </div>
            </div>
          )}
        </div>

        {/* 4. Opciones adicionales */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <button
            onClick={() => toggleSection('options')}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-slate-800 dark:text-slate-100 text-xs uppercase tracking-wider cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>4. Opciones adicionales</span>
            </div>
            {collapsedSections.options ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
          </button>

          {!collapsedSections.options && (
            <div className="p-4 space-y-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100">
                <input
                  type="checkbox"
                  checked={qualityConfig.smoothing}
                  onChange={e => setQualityConfig(prev => ({ ...prev, smoothing: e.target.checked }))}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <span>Suavizado del perfil (Filtro de media móvil)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100">
                <input
                  type="checkbox"
                  checked={qualityConfig.showSlopes}
                  onChange={e => setQualityConfig(prev => ({ ...prev, showSlopes: e.target.checked }))}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <span>Mostrar pendientes en gráfico</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100">
                <input
                  type="checkbox"
                  checked={qualityConfig.showAdvancedStats}
                  onChange={e => setQualityConfig(prev => ({ ...prev, showAdvancedStats: e.target.checked }))}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <span>Mostrar estadísticas avanzadas y distribución</span>
              </label>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
