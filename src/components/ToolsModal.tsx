/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  Download,
  FileText,
  Database,
  Share2,
  Image as ImageIcon,
  Table,
} from 'lucide-react';
import { ElevationProfile } from '../types';
import {
  exportToCsv,
  exportToGpx,
  exportToGeoJson,
  exportToJson,
} from '../services/elevationService';
import {
  exportToXlsxBlob,
  XLSX_MIME,
  profileFileBase,
  downloadBlob,
} from '../lib/exportFormats';
import type { ChartExportApi } from './ElevationChart';

interface ToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProfile: ElevationProfile | null;
  chartExportRef?: React.MutableRefObject<ChartExportApi | null>;
  onImportFile?: (file: File) => void;
}

export const ToolsModal: React.FC<ToolsModalProps> = ({
  isOpen,
  onClose,
  activeProfile,
  chartExportRef,
  onImportFile,
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>('export');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const base = activeProfile ? profileFileBase(activeProfile) : 'perfil';

  const flash = (msg: string) => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setStatusMsg(msg);
    flashTimerRef.current = setTimeout(() => {
      flashTimerRef.current = null;
      setStatusMsg(null);
    }, 2800);
  };

  const handleExportCsv = () => {
    if (!activeProfile) return;
    downloadBlob(exportToCsv(activeProfile), `${base}_elevation.csv`, 'text/csv;charset=utf-8');
    flash('CSV descargado: una fila por punto, con distancia y altitud.');
  };

  const handleExportGpx = () => {
    if (!activeProfile) return;
    downloadBlob(exportToGpx(activeProfile), `${base}.gpx`, 'application/gpx+xml');
    flash('GPX descargado.');
  };

  const handleExportGeoJson = () => {
    if (!activeProfile) return;
    downloadBlob(
      exportToGeoJson(activeProfile),
      `${base}.geojson`,
      'application/geo+json'
    );
    flash('GeoJSON descargado: distancia y altitud por punto en properties.');
  };

  const handleExportJson = () => {
    if (!activeProfile) return;
    downloadBlob(exportToJson(activeProfile), `${base}_full.json`, 'application/json');
    flash('JSON descargado: puntos con distancia y altitud, mas resumen total.');
  };

  const handleExportXlsx = () => {
    if (!activeProfile) return;
    downloadBlob(
      exportToXlsxBlob(activeProfile),
      `${base}_analisis.xlsx`,
      XLSX_MIME
    );
    flash('Excel (.xlsx) descargado: hojas Puntos, Estadisticas y Metadatos.');
  };

  const handleExportPng = () => {
    if (!activeProfile) return;
    const ok = chartExportRef?.current?.exportPng(`${base}_perfil.png`);
    if (ok) flash('PNG del gráfico descargado.');
    else
      flash(
        'No se pudo exportar el gráfico. Genera un perfil y asegúrate de que el gráfico esté visible.'
      );
  };

  const handleFile = (file: File | undefined) => {
    if (!file || !onImportFile) return;
    onImportFile(file);
    flash(`Importando «${file.name}»…`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Importación y exportación</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 dark:text-slate-400 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 px-6 gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`py-3 text-sm font-semibold border-b-2 cursor-pointer ${
              activeTab === 'export'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            Exportar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`py-3 text-sm font-semibold border-b-2 cursor-pointer ${
              activeTab === 'import'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            Importar
          </button>
        </div>

        <div className="p-6">
          {statusMsg && (
            <div className="mb-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-lg text-xs font-medium">
              {statusMsg}
            </div>
          )}

          {activeTab === 'export' ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Las exportaciones incluyen metadatos del proveedor, resolución del DEM, muestreo y
                estadísticas. Requieren un perfil generado.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">CSV</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">Muestras + metadatos en cabecera</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportGpx}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <Download className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">GPX</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">Track con elevaciones</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportGeoJson}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <Share2 className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">GeoJSON</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">LineString 3D + propiedades</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportJson}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <Database className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">JSON completo</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">Perfil, stats y metadatos</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportXlsx}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <Table className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Excel (.xlsx)</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                      Hojas: estadísticas, muestras, metadatos
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportPng}
                  disabled={!activeProfile}
                  className="p-3.5 bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-xl flex items-center gap-3 cursor-pointer disabled:opacity-50 text-left"
                >
                  <ImageIcon className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">PNG del gráfico</div>
                    <div className="text-slate-500 dark:text-slate-400 text-[11px]">Imagen del perfil altimétrico</div>
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Importa GPX, GeoJSON o KML (máx. 8 MB). Los tracks densos se reducen de forma
                uniforme para mantener el rendimiento (~400 vértices).
              </p>

              <div
                className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center bg-slate-50/50 dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  handleFile(f);
                }}
              >
                <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  Arrastra un archivo o haz clic para seleccionar
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">.gpx · .geojson · .json · .kml</div>
                <button
                  type="button"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium cursor-pointer"
                >
                  Seleccionar archivo
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".gpx,.geojson,.json,.kml,application/gpx+xml,application/geo+json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
