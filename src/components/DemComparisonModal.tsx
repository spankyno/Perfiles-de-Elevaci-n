/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Layers, CheckCircle2, AlertCircle } from 'lucide-react';
import { DEM_PROVIDERS } from '../services/elevationService';

interface DemComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DemComparisonModal: React.FC<DemComparisonModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-600" />
            <span>Comparativa de Modelos Digitales de Elevación (DEM)</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-600">
            Compare las especificaciones técnicas, resolución espacial y cobertura de los distintos proveedores de modelos de elevación integrados en el estudio.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DEM_PROVIDERS.slice(1).map(provider => (
              <div key={provider.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 text-sm">{provider.name}</span>
                  <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {provider.status}
                  </span>
                </div>
                <div className="text-xs text-slate-500 space-y-1">
                  <div>Modelo DEM: <strong className="text-slate-700">{provider.model}</strong></div>
                  <div>Resolución espacial: <strong className="text-slate-700">{provider.resolution}</strong></div>
                  <div>Cobertura geográfica: <strong className="text-slate-700">{provider.coverage}</strong></div>
                  <div>Tipo de servicio: <strong className="text-slate-700">{provider.type}</strong></div>
                  <div>Latencia estimada: <strong className="text-slate-700 font-mono">{provider.latency}</strong></div>
                </div>
                <button
                  onClick={() => {
                    alert(`Modelo ${provider.name} seleccionado para comparación.`);
                    onClose();
                  }}
                  className="w-full mt-2 py-1.5 bg-white hover:bg-blue-50 text-blue-600 border border-slate-200 hover:border-blue-300 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                >
                  Superponer perfil DEM
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
