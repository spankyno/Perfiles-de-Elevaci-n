/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, Layers, CheckCircle2, Loader2 } from 'lucide-react';
import {
  DEM_PROVIDERS,
  compareProviders,
} from '../services/elevationService';
import { AnalysisQualityConfig, ElevationProfile, LatLng, ProviderHealth } from '../types';

interface DemComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  waypoints?: LatLng[];
  qualityConfig?: AnalysisQualityConfig;
  providerHealth?: Record<string, ProviderHealth>;
}

export const DemComparisonModal: React.FC<DemComparisonModalProps> = ({
  isOpen,
  onClose,
  waypoints = [],
  qualityConfig,
  providerHealth = {},
}) => {
  const [selected, setSelected] = useState<string[]>(['opentopodata', 'openelevation']);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<ElevationProfile[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runComparison = async () => {
    const activeSelected = selected.filter((id) => providerHealth[id]?.status !== 'offline');
    if (waypoints.length < 2) {
      setError('Define un trazado con al menos 2 puntos antes de comparar.');
      return;
    }
    if (activeSelected.length < 1) {
      setError('Selecciona al menos un proveedor activo.');
      return;
    }
    setRunning(true);
    setError(null);
    setResults([]);
    try {
      const cfg: AnalysisQualityConfig = qualityConfig || {
        mode: 'balanced',
        sampleSeparation: 50,
        modelResolution: '30m',
        interpolation: 'bilinear',
        smoothing: false,
        showSlopes: true,
        showSamples: false,
        showAdvancedStats: true,
      };
      const profiles = await compareProviders(waypoints, activeSelected, cfg);
      setResults(profiles);
      if (profiles.length === 0) {
        setError('Ningún proveedor devolvió datos para este recorrido.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error en la comparación');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden border border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-600" />
            <span>Comparativa de Modelos DEM</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-600">
            Calcula el mismo trazado con varios proveedores y compara desniveles, altitudes y resolución.
            Respeta las cuotas de las APIs públicas (puede tardar).
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {DEM_PROVIDERS.filter((p) => p.id !== 'auto').map((provider) => {
              const health = providerHealth[provider.id];
              const isOffline = health?.status === 'offline';
              const isChecked = !isOffline && selected.includes(provider.id);
              return (
                <label
                  key={provider.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    isOffline
                      ? 'border-slate-200 bg-slate-100/80 opacity-60 cursor-not-allowed'
                      : isChecked
                        ? 'border-blue-500 bg-blue-50/50 cursor-pointer'
                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={isOffline}
                      checked={isChecked}
                      onChange={() => !isOffline && toggle(provider.id)}
                    />
                    <div className="text-xs space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">{provider.name}</span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            isOffline
                              ? 'bg-rose-100 text-rose-700'
                              : health?.status === 'degraded'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isOffline ? 'offline' : health?.status === 'degraded' ? 'lento' : 'activo'}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        {provider.model} · {provider.resolution}
                      </div>
                      <div className="text-slate-400">
                        {isOffline && health?.reason ? health.reason : provider.coverage}
                      </div>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <button
            onClick={runComparison}
            disabled={running}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Comparando proveedores…
              </>
            ) : (
              'Ejecutar comparación'
            )}
          </button>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs">
              {error}
            </div>
          )}

          {results.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left p-2.5 font-semibold">Proveedor</th>
                    <th className="text-right p-2.5 font-semibold">Resolución</th>
                    <th className="text-right p-2.5 font-semibold">Puntos</th>
                    <th className="text-right p-2.5 font-semibold">Min (m)</th>
                    <th className="text-right p-2.5 font-semibold">Max (m)</th>
                    <th className="text-right p-2.5 font-semibold">+ (m)</th>
                    <th className="text-right p-2.5 font-semibold">− (m)</th>
                    <th className="text-right p-2.5 font-semibold">ms</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="p-2.5 font-medium text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {r.providerName || r.providerId}
                        </span>
                      </td>
                      <td className="p-2.5 text-right text-slate-600">
                        {r.modelResolution || '—'}
                      </td>
                      <td className="p-2.5 text-right font-mono">{r.sampleCount}</td>
                      <td className="p-2.5 text-right font-mono">
                        {r.stats.minElevation}
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        {r.stats.maxElevation}
                      </td>
                      <td className="p-2.5 text-right font-mono text-emerald-700">
                        +{r.stats.elevationGain}
                      </td>
                      <td className="p-2.5 text-right font-mono text-amber-700">
                        −{r.stats.elevationLoss}
                      </td>
                      <td className="p-2.5 text-right font-mono text-slate-500">
                        {r.responseMs ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
