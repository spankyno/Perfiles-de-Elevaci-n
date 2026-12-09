/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { ElevationProfile, UnitSystem } from '../types';
import { Maximize2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

interface ElevationChartProps {
  activeProfile: ElevationProfile | null;
  unitSystem: UnitSystem;
  onHoverPoint: (index: number | null) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

export const ElevationChart: React.FC<ElevationChartProps> = ({
  activeProfile,
  unitSystem,
  onHoverPoint,
  isExpanded,
  onToggleExpand,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;

    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);

    // Tooltip event callback to sync with map marker
    chart.on('updateAxisPointer', (event: any) => {
      if (event && event.axesInfo && event.axesInfo[0]) {
        const dataIndex = event.axesInfo[0].value;
        if (typeof dataIndex === 'number' && !isNaN(dataIndex)) {
          onHoverPoint(dataIndex);
        }
      }
    });

    chart.on('mouseout', () => {
      onHoverPoint(null);
    });

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartInstanceRef.current;
    if (!chart) return;

    if (!activeProfile || activeProfile.points.length === 0) {
      chart.setOption({
        title: {
          text: 'Genera o selecciona un perfil topográfico para visualizar el gráfico DEM',
          left: 'center',
          top: 'center',
          textStyle: {
            color: '#94a3b8',
            fontSize: 13,
            fontWeight: 'normal',
          },
        },
      });
      return;
    }

    const unitFactor = unitSystem === 'imperial' ? 3.28084 : 1; // meters to feet if imperial
    const unitLabel = unitSystem === 'imperial' ? 'ft' : 'm';

    const distances = activeProfile.points.map(p => p.distance);
    const elevations = activeProfile.points.map(p => Math.round(p.elevation * unitFactor));

    const minEle = Math.min(...elevations);
    const maxEle = Math.max(...elevations);

    const option: echarts.EChartsOption = {
      title: {
        show: false,
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'cross',
          label: {
            backgroundColor: '#1e293b',
            fontSize: 11,
          },
        },
        formatter: (params: any) => {
          if (!params || !params[0]) return '';
          const param = params[0];
          const dataIndex = param.dataIndex;
          const point = activeProfile.points[dataIndex];
          if (!point) return '';
          return `
            <div style="font-family: Inter, sans-serif; font-size: 11px; padding: 4px;">
              <b>Distancia:</b> ${point.distance} km<br/>
              <b>Altitud:</b> ${Math.round(point.elevation * unitFactor)} ${unitLabel}<br/>
              <b>Pendiente:</b> ${point.slope}%<br/>
              <span style="color: #64748b; font-size: 10px;">Lat: ${point.lat}, Lng: ${point.lng}</span>
            </div>
          `;
        },
      },
      grid: {
        top: 30,
        bottom: 30,
        left: 55,
        right: 30,
        containLabel: false,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: distances,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: {
          formatter: (val: string) => `${val} km`,
          fontSize: 10,
          color: '#64748b',
        },
        splitLine: { show: true, lineStyle: { color: '#f1f5f9' } },
      },
      yAxis: {
        type: 'value',
        min: Math.floor(minEle * 0.95),
        max: Math.ceil(maxEle * 1.05),
        axisLine: { show: true, lineStyle: { color: '#cbd5e1' } },
        axisLabel: {
          formatter: (val: number) => `${val} ${unitLabel}`,
          fontSize: 10,
          color: '#64748b',
        },
        splitLine: { show: true, lineStyle: { color: '#f1f5f9' } },
      },
      dataZoom: [
        {
          type: 'inside',
          start: 0,
          end: 100,
        },
      ],
      series: [
        {
          name: 'Elevación',
          type: 'line',
          smooth: true,
          symbol: 'none',
          sampling: 'lttb',
          itemStyle: {
            color: '#2563eb',
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(37, 99, 235, 0.35)' },
              { offset: 1, color: 'rgba(37, 99, 235, 0.02)' },
            ]),
          },
          data: elevations,
          markPoint: {
            data: [
              { type: 'max', name: 'Máxima', itemStyle: { color: '#dc2626' } },
              { type: 'min', name: 'Mínima', itemStyle: { color: '#16a34a' } },
            ],
            label: {
              fontSize: 10,
              formatter: (param: any) => `${param.value} ${unitLabel}`,
            },
          },
        },
      ],
    };

    chart.setOption(option, true);
  }, [activeProfile, unitSystem]);

  return (
    <div className={`bg-white border-t border-slate-200 flex flex-col transition-all duration-300 relative shrink-0 ${isExpanded ? 'h-[500px]' : 'h-64'}`}>
      {/* Chart Header Bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b border-slate-100 select-none">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Perfil Topográfico de Elevación
          </span>
          <span className="text-[11px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-medium border border-blue-200/60">
            {activeProfile ? activeProfile.name : 'Sin perfil activo'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              if (chartInstanceRef.current) {
                chartInstanceRef.current.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
              }
            }}
            className="p-1.5 hover:bg-slate-200 rounded text-slate-600 transition-colors cursor-pointer"
            title="Restablecer zoom del gráfico"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onToggleExpand}
            className="p-1.5 hover:bg-slate-200 rounded text-slate-600 transition-colors cursor-pointer"
            title={isExpanded ? 'Reducir gráfico' : 'Ampliar gráfico'}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div ref={chartRef} className="w-full flex-1" />
    </div>
  );
};
