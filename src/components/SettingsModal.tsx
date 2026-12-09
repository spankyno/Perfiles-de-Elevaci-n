/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Settings, Sliders } from 'lucide-react';
import { UnitSystem } from '../types';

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
  if (!isOpen) return null;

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

          <div className="pt-3 border-t border-slate-100">
            <label className="block font-semibold text-slate-800 mb-2">Caché y Almacenamiento DEM</label>
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-slate-600">Almacenar teselas DEM en caché local</span>
              <span className="font-mono text-emerald-600 font-medium">Activo (14.2 MB)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
