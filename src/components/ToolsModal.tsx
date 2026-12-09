/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, Upload, Download, FileText, Check, Database, Share2, Printer } from 'lucide-react';
import { ElevationProfile } from '../types';
import { exportToCsv, exportToGpx, exportToGeoJson, exportToJson } from '../services/elevationService';

interface ToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProfile: ElevationProfile | null;
}

export const ToolsModal: React.FC<ToolsModalProps> = ({ isOpen, onClose, activeProfile }) => {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>('export');
  const [copied, setCopied] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownloadFile = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!activeProfile) return;
    const csv = exportToCsv(activeProfile);
    handleDownloadFile(csv, `${activeProfile.name.toLowerCase().replace(/\s+/g, '_')}_elevation.csv`, 'text/csv');
  };

  const handleExportGpx = () => {
    if (!activeProfile) return;
    const gpx = exportToGpx(activeProfile);
    handleDownloadFile(gpx, `${activeProfile.name.toLowerCase().replace(/\s+/g, '_')}.gpx`, 'application/gpx+xml');
  };

  const handleExportGeoJson = () => {
    if (!activeProfile) return;
    const json = exportToGeoJson(activeProfile);
    handleDownloadFile(json, `${activeProfile.name.toLowerCase().replace(/\s+/g, '_')}.geojson`, 'application/json');
  };

  const handleExportJson = () => {
    if (!activeProfile) return;
    const json = exportToJson(activeProfile);
    handleDownloadFile(json, `${activeProfile.name.toLowerCase().replace(/\s+/g, '_')}_full.json`, 'application/json');
  };

  const handleSimulatedImport = (type: string) => {
    setImportStatus(
      `Usa el control «Importar GPX / GeoJSON / KML» del panel lateral para cargar un archivo real (${type}).`
    );
    setTimeout(() => setImportStatus(null), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            <span>Herramientas de Importación y Exportación GIS</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50/50 px-6 gap-6">
          <button
            onClick={() => setActiveTab('export')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'export' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Exportar Resultados
          </button>
          <button
            onClick={() => setActiveTab('import')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'import' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Importar Archivos de Ruta
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {activeTab === 'export' ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Exporte el perfil topográfico activo y las estadísticas del terreno en formatos geoespaciales estándar o informes técnicos.
              </p>

              {importStatus && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
                  {importStatus}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <button
                  onClick={handleExportCsv}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 rounded-xl flex items-center gap-3 transition-all cursor-pointer disabled:opacity-50 text-left"
                >
                  <FileText className="w-5 h-5 text-blue-600 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900">Exportar CSV</div>
                    <div className="text-slate-500 text-[11px]">Distancia, altitud, coordenadas y pendientes</div>
                  </div>
                </button>

                <button
                  onClick={handleExportGpx}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 rounded-xl flex items-center gap-3 transition-all cursor-pointer disabled:opacity-50 text-left"
                >
                  <Download className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900">Exportar GPX</div>
                    <div className="text-slate-500 text-[11px]">Track GPS con elevaciones incrustadas</div>
                  </div>
                </button>

                <button
                  onClick={handleExportGeoJson}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 rounded-xl flex items-center gap-3 transition-all cursor-pointer disabled:opacity-50 text-left"
                >
                  <Share2 className="w-5 h-5 text-purple-600 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900">Exportar GeoJSON</div>
                    <div className="text-slate-500 text-[11px]">FeatureCollection estándar SIG</div>
                  </div>
                </button>

                <button
                  onClick={handleExportJson}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 rounded-xl flex items-center gap-3 transition-all cursor-pointer disabled:opacity-50 text-left"
                >
                  <Database className="w-5 h-5 text-rose-600 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900">Exportar JSON completo</div>
                    <div className="text-slate-500 text-[11px]">Perfil, estadísticas y metadatos del proveedor</div>
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Arrastre o seleccione archivos geográficos compatibles para generar automáticamente su perfil de elevación.
              </p>

              {importStatus && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
                  {importStatus}
                </div>
              )}

              <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center bg-slate-50/50 hover:bg-slate-50 transition-colors">
                <Upload className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-800 mb-1">
                  Importar GPX, KML o GeoJSON
                </div>
                <div className="text-[11px] text-slate-500 mb-4">
                  Soporta ficheros de tracks, rutas y waypoints GPS
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    onClick={() => handleSimulatedImport('GPX')}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Seleccionar GPX
                  </button>
                  <button
                    onClick={() => handleSimulatedImport('KML')}
                    className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Seleccionar KML
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
