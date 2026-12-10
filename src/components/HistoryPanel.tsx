/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  History,
  Trash2,
  Copy,
  Pencil,
  FolderOpen,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import {
  listHistory,
  deleteHistoryEntry,
  renameHistoryEntry,
  duplicateHistoryEntry,
  type HistoryEntry,
} from '../lib/storage';

import { UnitSystem } from '../types';

interface HistoryPanelProps {
  onLoad: (entry: HistoryEntry) => void;
  refreshToken?: number;
  unitSystem?: UnitSystem;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  onLoad,
  refreshToken = 0,
  unitSystem = 'metric',
}) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listHistory(40);
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoaded(true);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [refreshToken, reload]);

  const distUnit = unitSystem === 'imperial' ? 'mi' : 'km';
  const distFactor = unitSystem === 'imperial' ? 0.621371 : 1;
  const eleUnit = unitSystem === 'imperial' ? 'ft' : 'm';
  const eleFactor = unitSystem === 'imperial' ? 3.28084 : 1;

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este perfil del historial local?')) return;
    await deleteHistoryEntry(id);
    await reload();
  };

  const handleDuplicate = async (id: string) => {
    await duplicateHistoryEntry(id);
    await reload();
  };

  const startRename = (entry: HistoryEntry) => {
    setEditingId(entry.id);
    setEditName(entry.name);
  };

  const commitRename = async () => {
    if (!editingId) return;
    const name = editName.trim();
    if (name) await renameHistoryEntry(editingId, name);
    setEditingId(null);
    await reload();
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-slate-800 dark:text-slate-100 text-xs uppercase tracking-wider cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Historial local ({loaded ? items.length : '…'})</span>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2 max-h-64 overflow-y-auto text-xs">
          <div className="flex items-center justify-between mb-1">
            <span className="text-slate-500 dark:text-slate-400">Guardado en este navegador (IndexedDB)</span>
            <button
              type="button"
              onClick={() => void reload()}
              className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
              title="Actualizar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {loading && items.length === 0 && (
            <p className="text-slate-400 py-2 text-center">Cargando…</p>
          )}

          {!loading && items.length === 0 && (
            <p className="text-slate-400 dark:text-slate-500 py-3 text-center">
              Aún no hay perfiles guardados. Se añaden automáticamente al generar un análisis.
            </p>
          )}

          {items.map((entry) => (
            <div
              key={entry.id}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 space-y-1.5"
            >
              {editingId === entry.id ? (
                <div className="flex gap-1">
                  <input
                    className="flex-1 px-2 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded text-xs"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename();
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void commitRename()}
                    className="px-2 py-1 bg-blue-600 text-white rounded text-[11px] cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <div className="font-medium text-slate-800 dark:text-slate-100 truncate" title={entry.name}>
                  {entry.name}
                </div>
              )}

              <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                <div>
                  {entry.providerName || entry.providerId}
                  {entry.modelResolution ? ` · ${entry.modelResolution}` : ''}
                </div>
                <div className="font-mono">
                  {(entry.statsSummary.totalDistance * distFactor).toFixed(1)} {distUnit} · +
                  {Math.round(entry.statsSummary.elevationGain * eleFactor)} {eleUnit} / −
                  {Math.round(entry.statsSummary.elevationLoss * eleFactor)} {eleUnit}
                </div>
                <div className="text-slate-400 dark:text-slate-500">
                  {new Date(entry.updatedAt).toLocaleString()}
                </div>
              </div>

              <div className="flex items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => onLoad(entry)}
                  className="flex-1 flex items-center justify-center gap-1 px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                  title="Cargar perfil"
                >
                  <FolderOpen className="w-3 h-3" />
                  Cargar
                </button>
                <button
                  type="button"
                  onClick={() => startRename(entry)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded cursor-pointer"
                  title="Renombrar"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDuplicate(entry.id)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded cursor-pointer"
                  title="Duplicar"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(entry.id)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                  title="Eliminar"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
