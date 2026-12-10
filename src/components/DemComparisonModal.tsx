/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { X, Layers, CheckCircle2, Loader2 } from 'lucide-react';
import {
  DEM_PROVIDERS,
  compareProviders,
} from '../services/elevationService';
import { buildAlignedComparison } from '../lib/demComparison';
import {
  AnalysisQualityConfig,
  ElevationProfile,
  LatLng,
  ProviderHealth,
  UnitSystem,
} from '../types';

interface DemComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  waypoints?: LatLng[];
  qualityConfig?: AnalysisQualityConfig;
  providerHealth?: Record<string, ProviderHealth>;
  unitSystem?: UnitSystem;
  isDarkMode?: boolean;
}

export const DemComparisonModal: React.FC<DemComparisonModalProps> = ({
  isOpen,
  onClose,
  waypoints = [],
  qualityConfig,
  providerHealth = {},
  unitSystem = 'metric',
  isDarkMode = false,
}) => {
  const [selected, setSelected] = useState<string[]>(['opentopodata', 'openelevation']);
  const [sameSampling, setSameSampling] = useState(true);
  const [referenceId, setReferenceId] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<ElevationProfile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      setRunning(false);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen]);

  const aligned = useMemo(() => {
    if (results.length === 0) return null;
    return buildAlignedComparison(results, referenceId || undefined);
  }, [results, referenceId]);

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const eleUnit = unitSystem === 'imperial' ? 'ft' : 'm';
  const eleFactor = unitSystem === 'imperial' ? 3.28084 : 1;

  // Render superimposed comparison chart
  useEffect(() => {
    if (!isOpen || !aligned || !chartContainerRef.current) {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
      return;
    }

    if (!chartRef.current) {
      chartRef.current = echarts.init(chartContainerRef.current);
    }
    const chart = chartRef.current;

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);

    const textColor = isDarkMode ? '#cbd5e1' : '#64748b';
    const gridLineColor = isDarkMode ? '#1e293b' : '#f1f5f9';
    const axisLineColor = isDarkMode ? '#334155' : '#cbd5e1';

    const allVals: number[] = [];
    const echartsSeries: echarts.SeriesOption[] = aligned.series.map((s) => {
      const converted = s.elevationsM.map((v) => {
        if (v == null) return null;
        const val = Math.round(v * eleFactor * 10) / 10;
        allVals.push(val);
        return val;
      });
      return {
        name: s.label,
        type: 'line',
        smooth: false,
        symbol: 'none',
        connectNulls: true,
        itemStyle: { color: s.color },
        lineStyle: {
          width: s.providerId === aligned.referenceId ? 2.5 : 2,
          type: s.providerId === aligned.referenceId ? 'solid' : 'dashed',
        },
        data: converted,
      };
    });

    const minY = allVals.length ? Math.floor(Math.min(...allVals) * 0.96) : 0;
    const maxY = allVals.length ? Math.ceil(Math.max(...allVals) * 1.04) : 100;

    chart.setOption(
      {
        backgroundColor: 'transparent',
        legend: {
          top: 2,
          textStyle: { fontSize: 11, color: isDarkMode ? '#e2e8f0' : '#334155' },
        },
        tooltip: {
          trigger: 'axis',
          backgroundColor: isDarkMode ? '#0f172a' : '#ffffff',
          borderColor: isDarkMode ? '#334155' : '#e2e8f0',
          textStyle: { color: isDarkMode ? '#f1f5f9' : '#0f172a', fontSize: 11 },
          formatter: (params: unknown) => {
            const arr = params as {
              dataIndex: number;
              seriesName: string;
              value: number | null;
              color: string;
            }[];
            if (!arr?.length) return '';
            const idx = arr[0].dataIndex;
            const dKm = aligned.distancesKm[idx] ?? 0;
            const refSeries = aligned.series.find((s) => s.providerId === aligned.referenceId);
            const refM = refSeries?.elevationsM[idx] ?? null;

            let html = `<div style="font-size:11px"><b>Distancia:</b> ${(dKm * distFactor).toFixed(2)} ${distUnit}<br/>`;
            for (const item of arr) {
              const rawM = aligned.series.find((s) => s.label === item.seriesName)?.elevationsM[idx];
              const deltaStr =
                rawM != null && refM != null && item.seriesName !== refSeries?.label
                  ? ` <span style="opacity:.75">(Δ ${(rawM - refM) >= 0 ? '+' : ''}${((rawM - refM) * eleFactor).toFixed(1)} ${eleUnit})</span>`
                  : item.seriesName === refSeries?.label
                    ? ' <span style="opacity:.75">(ref.)</span>'
                    : '';
              const valStr = item.value != null ? `${Math.round(item.value)} ${eleUnit}` : '—';
              html += `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${item.color};margin-right:6px"></span><b>${item.seriesName}:</b> ${valStr}${deltaStr}<br/>`;
            }
            html += '</div>';
            return html;
          },
        },
        grid: { top: 34, bottom: 28, left: 54, right: 18 },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: aligned.distancesKm,
          axisLine: { lineStyle: { color: axisLineColor } },
          axisLabel: {
            formatter: (val: string) => `${(Number(val) * distFactor).toFixed(1)} ${distUnit}`,
            fontSize: 10,
            color: textColor,
          },
          splitLine: { show: true, lineStyle: { color: gridLineColor } },
        },
        yAxis: {
          type: 'value',
          min: minY,
          max: maxY,
          axisLine: { show: true, lineStyle: { color: axisLineColor } },
          axisLabel: {
            formatter: (val: number) => `${val} ${eleUnit}`,
            fontSize: 10,
            color: textColor,
          },
          splitLine: { show: true, lineStyle: { color: gridLineColor } },
        },
        series: echartsSeries,
      },
      true
    );
    chart.resize();

    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, aligned, distFactor, distUnit, eleFactor, eleUnit, isDarkMode]);

  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
    };
  }, []);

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
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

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
      const profiles = await compareProviders(waypoints, activeSelected, cfg, {
        sameSampling,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      setResults(profiles);
      if (profiles.length > 0) {
        setReferenceId((prev) =>
          profiles.some((p) => p.providerId === prev) ? prev : profiles[0].providerId
        );
      } else {
        setError('Ningún proveedor devolvió datos para este recorrido.');
      }
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Error en la comparación');
    } finally {
      if (!ac.signal.aborted) setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Comparativa de Modelos DEM</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Compara curvas superpuestas, desniveles y métricas de diferencia (Δ media, RMSE, máx.)
              sobre el mismo trazado.
            </p>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer shrink-0 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <input
                type="checkbox"
                checked={sameSampling}
                onChange={(e) => setSameSampling(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Mismo muestreo entre proveedores</span>
            </label>
          </div>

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
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/40 opacity-60 cursor-not-allowed'
                      : isChecked
                        ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 cursor-pointer'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer'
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
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {provider.name}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            isOffline
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : health?.status === 'degraded'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {isOffline ? 'offline' : health?.status === 'degraded' ? 'lento' : 'activo'}
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {provider.model} · {provider.resolution}
                      </div>
                      <div className="text-slate-400 dark:text-slate-500">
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
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-lg text-xs">
              {error}
            </div>
          )}

          {results.length > 0 && aligned && (
            <div className="space-y-4">
              {results.length >= 2 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Curvas superpuestas (alineadas por distancia acumulada)
                  </span>
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <span>Modelo de referencia:</span>
                    <select
                      value={aligned.referenceId}
                      onChange={(e) => setReferenceId(e.target.value)}
                      className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-800 dark:text-slate-100 font-medium"
                    >
                      {results.map((r) => (
                        <option key={r.providerId} value={r.providerId}>
                          {r.providerName || r.providerId}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50/50 dark:bg-slate-950/50">
                <div ref={chartContainerRef} className="w-full h-64" />
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">Proveedor</th>
                      <th className="text-right p-2.5 font-semibold">Resolución</th>
                      <th className="text-right p-2.5 font-semibold">Pts</th>
                      <th className="text-right p-2.5 font-semibold">Min ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">Max ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">+ ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">− ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">Δ media ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">RMSE ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">Máx |Δ| ({eleUnit})</th>
                      <th className="text-right p-2.5 font-semibold">ms</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r) => {
                      const m = aligned.metrics[r.providerId];
                      const seriesInfo = aligned.series.find((s) => s.providerId === r.providerId);
                      return (
                        <tr
                          key={r.id}
                          className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                        >
                          <td className="p-2.5 font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: seriesInfo?.color || '#2563eb' }}
                              />
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{r.providerName || r.providerId}</span>
                            </span>
                          </td>
                          <td className="p-2.5 text-right text-slate-600 dark:text-slate-400">
                            {r.modelResolution || '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono">{r.sampleCount}</td>
                          <td className="p-2.5 text-right font-mono">
                            {Math.round(r.stats.minElevation * eleFactor)}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {Math.round(r.stats.maxElevation * eleFactor)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                            +{Math.round(r.stats.elevationGain * eleFactor)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                            −{Math.round(r.stats.elevationLoss * eleFactor)}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {m?.isReference
                              ? 'Ref.'
                              : m
                                ? `${m.meanDeltaM >= 0 ? '+' : ''}${(m.meanDeltaM * eleFactor).toFixed(1)}`
                                : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {m?.isReference ? '—' : m ? (m.rmseM * eleFactor).toFixed(1) : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {m?.isReference ? '—' : m ? (m.maxAbsDiffM * eleFactor).toFixed(1) : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono text-slate-500 dark:text-slate-400">
                            {r.responseMs ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
