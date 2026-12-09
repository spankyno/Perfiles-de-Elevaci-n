/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ElevationProfile, UnitSystem } from '../types';
import { Ruler, TrendingUp, TrendingDown, Mountain, Activity, BarChart3 } from 'lucide-react';

interface StatsPanelProps {
  activeProfile: ElevationProfile | null;
  unitSystem: UnitSystem;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({ activeProfile, unitSystem }) => {
  const stats = activeProfile ? activeProfile.stats : {
    totalDistance: 12.4,
    elevationGain: 840,
    elevationLoss: 320,
    minElevation: 1250,
    maxElevation: 2090,
    avgElevation: 1670,
    avgSlope: 6.8,
    maxSlope: 24.5
  };

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const eleUnit = unitSystem === 'imperial' ? 'ft' : 'm';
  const eleFactor = unitSystem === 'imperial' ? 3.28084 : 1;

  const slopeDist = activeProfile ? activeProfile.slopeDistribution : { flat: 5.2, moderate: 5.6, steep: 1.6 };

  return (
    <div className="bg-white border-t border-slate-200 px-6 py-4 select-none shrink-0 shadow-xs">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4">
        {/* Distancia Total */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <Ruler className="w-3.5 h-3.5 text-blue-600" />
            <span>Distancia</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tracking-tight">
            {(stats.totalDistance * distFactor).toFixed(1)} <span className="text-xs font-normal text-slate-500">{distUnit}</span>
          </div>
        </div>

        {/* Desnivel Positivo */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span>Desnivel +</span>
          </div>
          <div className="text-lg font-bold text-emerald-700 font-mono tracking-tight">
            +{Math.round(stats.elevationGain * eleFactor)} <span className="text-xs font-normal text-slate-500">{eleUnit}</span>
          </div>
        </div>

        {/* Desnivel Negativo */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
            <span>Desnivel -</span>
          </div>
          <div className="text-lg font-bold text-amber-700 font-mono tracking-tight">
            -{Math.round(stats.elevationLoss * eleFactor)} <span className="text-xs font-normal text-slate-500">{eleUnit}</span>
          </div>
        </div>

        {/* Altitud Mínima */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <Mountain className="w-3.5 h-3.5 text-blue-600" />
            <span>Alt. Mínima</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tracking-tight">
            {Math.round(stats.minElevation * eleFactor)} <span className="text-xs font-normal text-slate-500">{eleUnit}</span>
          </div>
        </div>

        {/* Altitud Máxima */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <Mountain className="w-3.5 h-3.5 text-blue-600" />
            <span>Alt. Máxima</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tracking-tight">
            {Math.round(stats.maxElevation * eleFactor)} <span className="text-xs font-normal text-slate-500">{eleUnit}</span>
          </div>
        </div>

        {/* Altitud Media */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <Activity className="w-3.5 h-3.5 text-blue-600" />
            <span>Alt. Media</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tracking-tight">
            {Math.round(stats.avgElevation * eleFactor)} <span className="text-xs font-normal text-slate-500">{eleUnit}</span>
          </div>
        </div>

        {/* Pendiente Media */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <BarChart3 className="w-3.5 h-3.5 text-purple-600" />
            <span>Pendiente Media</span>
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tracking-tight">
            {stats.avgSlope}%
          </div>
        </div>

        {/* Pendiente Máxima */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1">
            <BarChart3 className="w-3.5 h-3.5 text-rose-600" />
            <span>Pendiente Máx.</span>
          </div>
          <div className="text-lg font-bold text-rose-700 font-mono tracking-tight">
            {stats.maxSlope}%
          </div>
        </div>
      </div>

      {/* Slope Distribution Bar */}
      <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="font-semibold text-slate-700 whitespace-nowrap">Distribución de Pendientes:</div>
        <div className="flex-1 w-full max-w-2xl flex h-3 rounded-full overflow-hidden bg-slate-100 shadow-inner">
          <div
            style={{ width: `${(slopeDist.flat / stats.totalDistance) * 100}%` }}
            className="bg-emerald-500 h-full"
            title={`Llano (<5%): ${slopeDist.flat} ${distUnit}`}
          />
          <div
            style={{ width: `${(slopeDist.moderate / stats.totalDistance) * 100}%` }}
            className="bg-amber-500 h-full"
            title={`Moderado (5-15%): ${slopeDist.moderate} ${distUnit}`}
          />
          <div
            style={{ width: `${stats.totalDistance > 0 ? (slopeDist.steep / stats.totalDistance) * 100 : 0}%` }}
            className="bg-rose-600 h-full"
            title={`Empinado (>15%): ${slopeDist.steep} ${distUnit}`}
          />
        </div>
        <div className="flex items-center gap-4 text-[11px] text-slate-600 font-medium">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Llano (&lt;5%)</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Moderado (5-15%)</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Empinado (&gt;15%)</span>
        </div>
      </div>
    </div>
  );
};
