/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Mountain, Layers, FileSpreadsheet, Settings, HelpCircle, Activity, Sun, Moon, RefreshCw } from 'lucide-react';
import { ProviderHealth, UnitSystem } from '../types';

interface NavbarProps {
  unitSystem: UnitSystem;
  onToggleUnits: () => void;
  onOpenTools: () => void;
  onOpenDemComparison: () => void;
  onOpenAbout: () => void;
  onOpenSettings: () => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  providerHealth?: Record<string, ProviderHealth>;
  isCheckingHealth?: boolean;
  onRefreshHealth?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  unitSystem,
  onToggleUnits,
  onOpenTools,
  onOpenDemComparison,
  onOpenAbout,
  onOpenSettings,
  isDarkMode,
  onToggleTheme,
  providerHealth = {},
  isCheckingHealth = false,
  onRefreshHealth,
}) => {
  const publicIds = ['ign_mdt05', 'opentopodata', 'opentopodata_eudem', 'openelevation', 'free_elevation'];
  const statuses = publicIds.map((id) => providerHealth[id]?.status || 'checking');
  const activeCount = statuses.filter((s) => s === 'active').length;
  const degradedCount = statuses.filter((s) => s === 'degraded').length;
  const offlineCount = statuses.filter((s) => s === 'offline').length;

  const badgeStyle = isCheckingHealth
    ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200/60 dark:border-sky-800 text-sky-700 dark:text-sky-300'
    : activeCount === 0 && offlineCount === publicIds.length
      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/60 dark:border-rose-800 text-rose-700 dark:text-rose-300'
      : degradedCount > 0 || offlineCount > 0
        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/60 dark:border-amber-800 text-amber-700 dark:text-amber-300'
        : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/60 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400';

  const badgeText = isCheckingHealth
    ? 'Comprobando DEM…'
    : activeCount === 0 && offlineCount === publicIds.length
      ? 'Sin conexión DEM'
      : degradedCount > 0 || offlineCount > 0
        ? `Servicio Parcial (${activeCount}/${publicIds.length})`
        : `Servicio Activo (${activeCount}/${publicIds.length})`;
  return (
    <header className="flex items-center justify-between gap-8 px-6 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 select-none shrink-0 z-30 shadow-xs transition-colors">
      {/* Zone 1: Single text element wordmark */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-9 h-9 bg-blue-600 text-white rounded-lg shadow-xs">
          <Mountain className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Elevation Profile Studio
          </h1>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Análisis Topográfico Profesional &middot; GIS Studio
          </p>
        </div>
      </div>

      {/* Zone 2: 4-5 clean single-line text navigation links */}
      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
        <button
          onClick={onOpenTools}
          className="flex items-center gap-1.5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <span>Importar / Exportar</span>
        </button>
        <button
          onClick={onOpenDemComparison}
          className="flex items-center gap-1.5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Layers className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <span>Comparativa DEM</span>
        </button>
        <button
          onClick={onOpenAbout}
          className="flex items-center gap-1.5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <HelpCircle className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          <span>Acerca de</span>
        </button>
      </nav>

      {/* Zone 3: 1 primary action & utility controls */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onRefreshHealth}
          title="Comprobar disponibilidad de proveedores DEM"
          className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 border rounded-full text-xs font-medium cursor-pointer transition-colors ${badgeStyle}`}
        >
          {isCheckingHealth ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Activity className="w-3.5 h-3.5" />
          )}
          <span>{badgeText}</span>
        </button>

        <button
          onClick={onToggleTheme}
          className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title={isDarkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        >
          {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          onClick={onToggleUnits}
          className="px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
          title="Cambiar sistema de unidades"
        >
          {unitSystem === 'metric' ? 'Métrico (m/km)' : 'Imperial (ft/mi)'}
        </button>

        <button
          onClick={onOpenSettings}
          className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          title="Configuración"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
