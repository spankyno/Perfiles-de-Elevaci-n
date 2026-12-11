/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ElevationProfile, UnitSystem, ProfilePoint } from '../types';
import { Maximize2, RotateCcw } from 'lucide-react';
import { computeStats, computeSlopeDistribution } from '../lib/geo';

export interface RangeStats {
  startIndex: number;
  endIndex: number;
  startKm: number;
  endKm: number;
  stats: ReturnType<typeof computeStats>;
  slopeDistribution: ReturnType<typeof computeSlopeDistribution>;
}

export interface ChartExportApi {
  exportPng: (filename?: string) => boolean;
}

interface ElevationChartProps {
  activeProfile: ElevationProfile | null;
  unitSystem: UnitSystem;
  showSlopes?: boolean;
  isDarkMode?: boolean;
  onHoverPoint: (index: number | null) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onRangeStats?: (range: RangeStats | null) => void;
  exportApiRef?: React.MutableRefObject<ChartExportApi | null>;
}

export const ElevationChart: React.FC<ElevationChartProps> = ({
  activeProfile,
  unitSystem,
  showSlopes = true,
  isDarkMode = false,
  onHoverPoint,
  isExpanded,
  onToggleExpand,
  onRangeStats,
  exportApiRef,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);
  const onHoverRef = useRef(onHoverPoint);
  const onRangeRef = useRef(onRangeStats);
  const isDarkRef = useRef(isDarkMode);
  onHoverRef.current = onHoverPoint;
  onRangeRef.current = onRangeStats;
  isDarkRef.current = isDarkMode;

  const [showSmoothed, setShowSmoothed] = useState(true);
  const [showOriginal, setShowOriginal] = useState(true);
  const [rangeInfo, setRangeInfo] = useState<{
    startKm: number;
    endKm: number;
    gainM: number;
    lossM: number;
  } | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;

    // ResizeObserver: el gráfico sigue al divisor mapa/perfil sin escuchar
    // resize global; se limita a un resize por frame.
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => chart.resize());
    });
    observer.observe(chartRef.current);

    chart.on('updateAxisPointer', (event: unknown) => {
      const ev = event as { axesInfo?: { value?: number }[] };
      if (ev?.axesInfo?.[0] && typeof ev.axesInfo[0].value === 'number') {
        onHoverRef.current(ev.axesInfo[0].value);
      }
    });

    chart.on('globalout', () => onHoverRef.current(null));

    chart.on('brushEnd', (params: unknown) => {
      const p = params as {
        areas?: { coordRange?: number[] | number[][] }[];
      };
      const area = p?.areas?.[0];
      if (!area || !chartInstanceRef.current) {
        setRangeInfo(null);
        onRangeRef.current?.(null);
        return;
      }
      // coordRange for category axis: [startIndex, endIndex]
      let start = 0;
      let end = 0;
      const cr = area.coordRange;
      if (Array.isArray(cr) && cr.length >= 2) {
        if (typeof cr[0] === 'number') {
          start = Math.min(cr[0] as number, cr[1] as number);
          end = Math.max(cr[0] as number, cr[1] as number);
        } else if (Array.isArray(cr[0])) {
          const a = (cr[0] as number[])[0];
          const b = (cr[1] as number[])[0];
          start = Math.min(a, b);
          end = Math.max(a, b);
        }
      }
      start = Math.max(0, Math.floor(start));
      end = Math.ceil(end);

      const profile = (chartInstanceRef.current as echarts.ECharts & { __profile?: ElevationProfile })
        .__profile;
      if (!profile?.points?.length) return;
      end = Math.min(end, profile.points.length - 1);
      if (end <= start) {
        setRangeInfo(null);
        onRangeRef.current?.(null);
        return;
      }

      const slice = profile.points.slice(start, end + 1);
      // Rebase distances for interval stats display
      const base = slice[0].distance;
      const normalized: ProfilePoint[] = slice.map((pt) => ({
        ...pt,
        distance: pt.distance - base,
      }));
      const stats = computeStats(normalized);
      const slopeDistribution = computeSlopeDistribution(normalized);
      // Restore absolute segment length
      stats.totalDistance = slice[slice.length - 1].distance - slice[0].distance;

      setRangeInfo({
        startKm: slice[0].distance,
        endKm: slice[slice.length - 1].distance,
        gainM: stats.elevationGain,
        lossM: stats.elevationLoss,
      });
      onRangeRef.current?.({
        startIndex: start,
        endIndex: end,
        startKm: slice[0].distance,
        endKm: slice[slice.length - 1].distance,
        stats,
        slopeDistribution,
      });
    });

    if (exportApiRef) {
      exportApiRef.current = {
        exportPng: (filename = 'elevation-profile.png') => {
          const c = chartInstanceRef.current;
          if (!c) return false;
          try {
            const url = c.getDataURL({
              type: 'png',
              pixelRatio: 2,
              backgroundColor: isDarkRef.current ? '#0f172a' : '#ffffff',
            });
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            return true;
          } catch {
            return false;
          }
        },
      };
    }

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      if (exportApiRef) exportApiRef.current = null;
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, [exportApiRef]);

  useEffect(() => {
    const chart = chartInstanceRef.current;
    if (!chart) return;

    if (!activeProfile || activeProfile.points.length === 0) {
      (chart as echarts.ECharts & { __profile?: ElevationProfile }).__profile = undefined;
      chart.setOption(
        {
          backgroundColor: 'transparent',
          title: {
            text: 'Genera un perfil para ver el gráfico de elevación',
            left: 'center',
            top: 'center',
            textStyle: { color: isDarkMode ? '#64748b' : '#94a3b8', fontSize: 13, fontWeight: 'normal' },
          },
          series: [],
          xAxis: { show: false },
          yAxis: { show: false },
          brush: undefined,
        },
        true
      );
      setRangeInfo(null);
      onRangeRef.current?.(null);
      return;
    }

    (chart as echarts.ECharts & { __profile?: ElevationProfile }).__profile = activeProfile;

    const unitFactor = unitSystem === 'imperial' ? 3.28084 : 1;
    const unitLabel = unitSystem === 'imperial' ? 'ft' : 'm';
    const dFactor = unitSystem === 'imperial' ? 0.621371 : 1;
    const dUnit = unitSystem === 'imperial' ? 'mi' : 'km';

    const distances = activeProfile.points.map((p) => p.distance);
    const elevations = activeProfile.points.map((p) =>
      Math.round(p.elevation * unitFactor * 10) / 10
    );
    const slopes = activeProfile.points.map((p) => Math.round(p.slope * 10) / 10);

    const smoothedSrc =
      activeProfile.smoothedPoints && activeProfile.smoothedPoints.length === activeProfile.points.length
        ? activeProfile.smoothedPoints
        : null;
    const smoothedElev = smoothedSrc
      ? smoothedSrc.map((p) => Math.round(p.elevation * unitFactor * 10) / 10)
      : null;

    const allElev = [...elevations, ...(smoothedElev || [])];
    const minEle = Math.min(...allElev);
    const maxEle = Math.max(...allElev);

    const series: echarts.SeriesOption[] = [];

    if (showOriginal) {
      series.push({
        name: 'Original',
        type: 'line',
        smooth: false,
        symbol: 'none',
        sampling: 'lttb',
        itemStyle: { color: '#2563eb' },
        lineStyle: { width: showSmoothed && smoothedElev ? 1.5 : 2.5, opacity: 0.95 },
        areaStyle:
          showSmoothed && smoothedElev
            ? undefined
            : {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(37, 99, 235, 0.35)' },
                  { offset: 1, color: 'rgba(37, 99, 235, 0.02)' },
                ]),
              },
        data: elevations,
        markPoint: {
          data: [
            { type: 'max', name: 'Máx', itemStyle: { color: '#dc2626' } },
            { type: 'min', name: 'Mín', itemStyle: { color: '#16a34a' } },
          ],
          label: {
            fontSize: 10,
            formatter: (param: { value?: unknown }) => `${param.value} ${unitLabel}`,
          },
        },
      });
    }

    if (showSmoothed && smoothedElev) {
      series.push({
        name: 'Suavizado',
        type: 'line',
        smooth: true,
        symbol: 'none',
        sampling: 'lttb',
        itemStyle: { color: '#ea580c' },
        lineStyle: { width: 2.5, type: 'solid' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(234, 88, 12, 0.25)' },
            { offset: 1, color: 'rgba(234, 88, 12, 0.02)' },
          ]),
        },
        data: smoothedElev,
      });
    }

    // If only smoothed requested but none available, show original
    if (series.length === 0) {
      series.push({
        name: 'Elevación',
        type: 'line',
        data: elevations,
        symbol: 'none',
        itemStyle: { color: '#2563eb' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(37, 99, 235, 0.35)' },
            { offset: 1, color: 'rgba(37, 99, 235, 0.02)' },
          ]),
        },
      });
    }

    if (showSlopes) {
      series.push({
        name: 'Pendiente (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbol: 'none',
        sampling: 'lttb',
        itemStyle: { color: '#9333ea' },
        lineStyle: { width: 1.2, opacity: 0.45, type: 'dashed' },
        data: slopes,
      });
    }

    const axisText = isDarkMode ? '#94a3b8' : '#64748b';
    const axisLine = isDarkMode ? '#334155' : '#cbd5e1';
    const splitLine = isDarkMode ? '#1e293b' : '#f1f5f9';

    chart.setOption(
      {
        backgroundColor: 'transparent',
        title: { show: false },
        legend: {
          show: series.length > 1,
          top: 0,
          right: 80,
          textStyle: { fontSize: 11, color: isDarkMode ? '#cbd5e1' : '#334155' },
        },
        tooltip: {
          trigger: 'axis',
          backgroundColor: isDarkMode ? '#0f172a' : '#ffffff',
          borderColor: isDarkMode ? '#334155' : '#e2e8f0',
          textStyle: { color: isDarkMode ? '#f1f5f9' : '#0f172a', fontSize: 11 },
          axisPointer: { type: 'cross', label: { backgroundColor: '#1e293b', fontSize: 11 } },
          formatter: (params: unknown) => {
            const arr = params as { dataIndex: number; seriesName: string; value: number }[];
            if (!arr?.[0]) return '';
            const dataIndex = arr[0].dataIndex;
            const point = activeProfile.points[dataIndex];
            if (!point) return '';
            const smoothPt = smoothedSrc?.[dataIndex];
            let html = `<div style="font-size:11px;padding:4px">
              <b>Distancia:</b> ${(point.distance * dFactor).toFixed(2)} ${dUnit}<br/>
              <b>Altitud:</b> ${Math.round(point.elevation * unitFactor)} ${unitLabel}<br/>`;
            if (smoothPt && showSmoothed) {
              html += `<b>Suavizado:</b> ${Math.round(smoothPt.elevation * unitFactor)} ${unitLabel}<br/>`;
            }
            if (showSlopes) {
              html += `<b>Pendiente:</b> ${point.slope.toFixed(1)}%<br/>`;
            }
            html += `<span style="color:${isDarkMode ? '#94a3b8' : '#64748b'};font-size:10px">${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}</span>
            </div>`;
            return html;
          },
        },
        brush: {
          toolbox: ['lineX', 'clear'],
          xAxisIndex: 0,
          brushLink: 'all',
          brushStyle: {
            borderWidth: 1,
            color: 'rgba(37, 99, 235, 0.12)',
            borderColor: 'rgba(37, 99, 235, 0.6)',
          },
          throttleType: 'debounce',
          throttleDelay: 200,
        },
        toolbox: {
          right: 8,
          top: 0,
          itemSize: 14,
          iconStyle: { borderColor: axisText },
          feature: {
            brush: {
              type: ['lineX', 'clear'],
              title: {
                lineX: 'Seleccionar tramo',
                clear: 'Quitar selección',
              },
            },
          },
        },
        grid: { top: 36, bottom: 36, left: 55, right: showSlopes ? 46 : 24, containLabel: false },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: distances,
          axisLine: { lineStyle: { color: axisLine } },
          axisLabel: {
            formatter: (val: string) => `${(Number(val) * dFactor).toFixed(1)} ${dUnit}`,
            fontSize: 10,
            color: axisText,
          },
          splitLine: { show: true, lineStyle: { color: splitLine } },
        },
        yAxis: [
          {
            type: 'value',
            min: Math.floor(minEle * 0.95),
            max: Math.ceil(maxEle * 1.05),
            axisLine: { show: true, lineStyle: { color: axisLine } },
            axisLabel: {
              formatter: (val: number) => `${val} ${unitLabel}`,
              fontSize: 10,
              color: axisText,
            },
            splitLine: { show: true, lineStyle: { color: splitLine } },
          },
          {
            type: 'value',
            show: showSlopes,
            axisLine: { show: false },
            axisLabel: {
              formatter: (val: number) => `${val}%`,
              fontSize: 10,
              color: isDarkMode ? '#c084fc' : '#9333ea',
            },
            splitLine: { show: false },
          },
        ],
        dataZoom: [{ type: 'inside', start: 0, end: 100 }],
        series,
      },
      true
    );

    chart.resize();
  }, [activeProfile, unitSystem, showOriginal, showSmoothed, showSlopes, isDarkMode]);

  useEffect(() => {
    chartInstanceRef.current?.resize();
  }, [isExpanded]);

  const hasSmoothed =
    !!activeProfile?.smoothedPoints &&
    activeProfile.smoothedPoints.length === activeProfile.points.length;

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const eleUnit = unitSystem === 'imperial' ? 'ft' : 'm';
  const eleFactor = unitSystem === 'imperial' ? 3.28084 : 1;

  const rangeLabel = rangeInfo
    ? `Tramo ${(rangeInfo.startKm * distFactor).toFixed(2)}–${(rangeInfo.endKm * distFactor).toFixed(2)} ${distUnit} · +${Math.round(rangeInfo.gainM * eleFactor)} ${eleUnit} / −${Math.round(rangeInfo.lossM * eleFactor)} ${eleUnit}`
    : null;

  return (
    <div
      className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col relative h-full min-h-0"
    >
      <div className="flex items-center justify-between px-3 py-1 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-800 select-none gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Perfil topográfico
          </span>
          {activeProfile && (
            <span className="text-[11px] px-2 py-0.5 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 rounded-md font-medium border border-blue-200/60 dark:border-blue-800/60 truncate max-w-[180px]">
              {activeProfile.name}
            </span>
          )}
          {rangeLabel && (
            <span className="text-[11px] px-2 py-0.5 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 rounded-md font-medium border border-amber-200/60 dark:border-amber-800/60 truncate">
              {rangeLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeProfile && (
            <>
              <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOriginal}
                  onChange={(e) => setShowOriginal(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Original
              </label>
              <label
                className={`flex items-center gap-1 text-[11px] cursor-pointer ${
                  hasSmoothed ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'
                }`}
                title={
                  hasSmoothed
                    ? 'Perfil suavizado (filtro de media móvil)'
                    : 'No hay datos suavizados disponibles en este perfil'
                }
              >
                <input
                  type="checkbox"
                  checked={showSmoothed && hasSmoothed}
                  disabled={!hasSmoothed}
                  onChange={(e) => setShowSmoothed(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600"
                />
                Suavizado
              </label>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              chartInstanceRef.current?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
              chartInstanceRef.current?.dispatchAction({ type: 'brush', command: 'clear' });
              setRangeInfo(null);
              onRangeRef.current?.(null);
            }}
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Restablecer zoom y selección"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 cursor-pointer"
            title={isExpanded ? 'Reducir' : 'Ampliar'}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={chartRef} className="w-full flex-1 min-h-0" />
      <p className="absolute bottom-1 left-2 text-[10px] text-slate-400 dark:text-slate-500 pointer-events-none">
        Herramienta «Seleccionar tramo» en la esquina del gráfico para estadísticas de un intervalo
      </p>
    </div>
  );
};
