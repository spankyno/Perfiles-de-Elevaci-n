/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback } from 'react';
import { X, Settings, Trash2, ShieldCheck, RefreshCw } from 'lucide-react';
import { UnitSystem } from '../types';
import { clearElevationCache, elevationCacheCount } from '../lib/elevationCache';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  unitSystem: UnitSystem;
  onToggleUnits: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  unitSystem,
  onToggleUnits,
}) => {
  const [cacheCount, setCacheCount] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadCacheCount = useCallback(async () => {
    const count = await elevationCacheCount();
    setCacheCount(count);
  }, []);

  useEffect(() => {
    if (isOpen) void loadCacheCount();
  }, [isOpen, loadCacheCount]);

  if (!isOpen) return null;

  const handleClearCache = async () => {
    setClearing(true);
    try {
      await clearElevationCache();
      await loadCacheCount();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600" />
            <span>Configuración del Estudio</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-800 mb-2">Sistema de Unidades</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  if (unitSystem !== 'metric') onToggleUnits();
                }}
                className={`py-2.5 px-4 rounded-xl border font-medium transition-all cursor-pointer ${
                  unitSystem === 'metric'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Métrico (Metros / Kilómetros)
              </button>
              <button
                onClick={() => {
                  if (unitSystem !== 'imperial') onToggleUnits();
                }}
                className={`py-2.5 px-4 rounded-xl border font-medium transition-all cursor-pointer ${
                  unitSystem === 'imperial'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Imperial (Pies / Millas)
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <label className="block font-semibold text-slate-800">Caché y Almacenamiento DEM (IndexedDB)</label>
            <div className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div className="min-w-0">
                <div className="text-slate-700 font-medium">Muestras en caché local</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {cacheCount === null
                    ? 'Calculando…'
                    : `${cacheCount.toLocaleString()} puntos · TTL 30 días`}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadCacheCount()}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                  title="Actualizar contador"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  disabled={clearing || !cacheCount}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {clearing ? 'Vaciando…' : 'Vaciar'}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2 p-3 bg-emerald-50/70 rounded-xl border border-emerald-200/70 text-emerald-900 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Las claves de API privadas (como OpenTopography) nunca se guardan ni se exponen en el
                navegador: se inyectan únicamente en el Worker del servidor (<code>/api/elevation</code>).
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
