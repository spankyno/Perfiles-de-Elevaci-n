/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ElevationProfile, UnitSystem, ProfileStats } from '../types';
import { Ruler, TrendingUp, TrendingDown, Mountain, Activity, BarChart3 } from 'lucide-react';

interface StatsPanelProps {
  activeProfile: ElevationProfile | null;
  unitSystem: UnitSystem;
  showAdvancedStats?: boolean;
  /** When set, shows stats for a selected chart range instead of full profile */
  rangeStats?: ProfileStats | null;
  rangeSlopeDistribution?: { flat: number; moderate: number; steep: number } | null;
  rangeLabel?: string | null;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  activeProfile,
  unitSystem,
  showAdvancedStats = true,
  rangeStats = null,
  rangeSlopeDistribution = null,
  rangeLabel = null,
}) => {
  const empty = {
    totalDistance: 0,
    elevationGain: 0,
    elevationLoss: 0,
    minElevation: 0,
    maxElevation: 0,
    avgElevation: 0,
    startElevation: 0,
    endElevation: 0,
    avgSlope: 0,
    maxSlope: 0,
    minSlope: 0,
    ascentPercent: 0,
    descentPercent: 0,
    flatPercent: 0,
  };
  const stats: ProfileStats = rangeStats
    ? { ...empty, ...rangeStats }
    : activeProfile
      ? activeProfile.stats
      : empty;
  const isRange = !!rangeStats;

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const eleUnit = unitSystem === 'imperial' ? 'ft' : 'm';
  const eleFactor = unitSystem === 'imperial' ? 3.28084 : 1;

  const slopeDist = isRange && rangeSlopeDistribution
    ? rangeSlopeDistribution
    : activeProfile
      ? activeProfile.slopeDistribution
      : { flat: 0, moderate: 0, steep: 0 };

  return (
    <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-3 py-1.5 select-none shrink-0 shadow-xs">
      {isRange && (
        <div className="mb-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-2 py-0.5 inline-flex">
          Estadísticas del tramo seleccionado{rangeLabel ? `: ${rangeLabel}` : ''}
        </div>
      )}
      <div
        className={`grid grid-cols-2 sm:grid-cols-3 ${
          showAdvancedStats ? 'lg:grid-cols-8' : 'lg:grid-cols-5'
        } gap-2`}
      >
        {/* Distancia Total */}
        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
            <Ruler className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            <span>Distancia</span>
          </div>
          <div className="text-[13px] leading-4 font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
            {(stats.totalDistance * distFactor).toFixed(1)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{distUnit}</span>
          </div>
        </div>

        {/* Desnivel Positivo */}
        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
            <TrendingUp className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Desnivel +</span>
          </div>
          <div className="text-[13px] leading-4 font-bold text-emerald-700 dark:text-emerald-400 font-mono tracking-tight">
            +{Math.round(stats.elevationGain * eleFactor)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{eleUnit}</span>
          </div>
        </div>

        {/* Desnivel Negativo */}
        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
            <TrendingDown className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>Desnivel -</span>
          </div>
          <div className="text-[13px] leading-4 font-bold text-amber-700 dark:text-amber-400 font-mono tracking-tight">
            -{Math.round(stats.elevationLoss * eleFactor)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{eleUnit}</span>
          </div>
        </div>

        {/* Altitud Mínima */}
        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
            <Mountain className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            <span>Alt. Mínima</span>
          </div>
          <div className="text-[13px] leading-4 font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
            {Math.round(stats.minElevation * eleFactor)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{eleUnit}</span>
          </div>
        </div>

        {/* Altitud Máxima */}
        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
            <Mountain className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            <span>Alt. Máxima</span>
          </div>
          <div className="text-[13px] leading-4 font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
            {Math.round(stats.maxElevation * eleFactor)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{eleUnit}</span>
          </div>
        </div>

        {showAdvancedStats && (
          <>
            {/* Altitud Media */}
            <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
                <Activity className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>Alt. Media</span>
              </div>
              <div className="text-[13px] leading-4 font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
                {Math.round(stats.avgElevation * eleFactor)} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{eleUnit}</span>
              </div>
            </div>

            {/* Pendiente Media */}
            <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
                <BarChart3 className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                <span>Pendiente Media</span>
              </div>
              <div className="text-[13px] leading-4 font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
                {stats.avgSlope}%
              </div>
            </div>

            {/* Pendiente Máxima */}
            <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-100 dark:border-slate-700/70 flex flex-col justify-between">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[10px] leading-3">
                <BarChart3 className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                <span>Pendiente Máx.</span>
              </div>
              <div className="text-[13px] leading-4 font-bold text-rose-700 dark:text-rose-400 font-mono tracking-tight">
                {stats.maxSlope}%
              </div>
            </div>
          </>
        )}
      </div>

      {/* Slope Distribution Bar */}
      {showAdvancedStats && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]">
          <div className="font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">Distribución de Pendientes:</div>
          <div className="flex-1 w-full max-w-2xl flex h-1.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 shadow-inner">
            <div
              style={{ width: `${slopeDist.flat}%` }}
              className="bg-emerald-500 h-full"
              title={`Llano (<5%): ${slopeDist.flat}%`}
            />
            <div
              style={{ width: `${slopeDist.moderate}%` }}
              className="bg-amber-500 h-full"
              title={`Moderado (5-15%): ${slopeDist.moderate}%`}
            />
            <div
              style={{ width: `${slopeDist.steep}%` }}
              className="bg-rose-600 h-full"
              title={`Empinado (>15%): ${slopeDist.steep}%`}
            />
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-600 dark:text-slate-400 font-medium">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Llano (&lt;5%)</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-500" /> Moderado (5-15%)</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-600" /> Empinado (&gt;15%)</span>
          </div>
        </div>
      )}
    </div>
  );
};
