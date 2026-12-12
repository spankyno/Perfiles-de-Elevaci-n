/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  X,
  Mountain,
  ExternalLink,
  ShieldCheck,
  Code2,
  Layers,
  Sparkles,
  User,
  FileSpreadsheet,
} from 'lucide-react';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrivacy?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  isOpen,
  onClose,
  onOpenPrivacy,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2
            id="about-modal-title"
            className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <Mountain className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Acerca de Elevation Profile Studio</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar Acerca de"
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Asymmetric Bento Grid Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Vídeo de uso con pantallas reales de la aplicación */}
          <figure className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 shadow-sm">
            <video
              controls
              preload="none"
              playsInline
              poster="/videos/perfiles-de-elevacion-poster.jpg"
              width={1280}
              height={720}
              className="w-full h-auto aspect-video block"
              aria-label="Vídeo: cómo usar Perfiles de Elevación en 53 segundos"
            >
              <source src="/videos/perfiles-de-elevacion-como-usarlo.mp4" type="video/mp4" />
              <track
                kind="subtitles"
                src="/videos/perfiles-de-elevacion-subtitulos.vtt"
                srcLang="es"
                label="Español"
                default
              />
              Tu navegador no puede reproducir este vídeo.{' '}
              <a href="/videos/perfiles-de-elevacion-como-usarlo.mp4">
                Descargar el vídeo (53 s)
              </a>
            </video>
            <figcaption className="px-4 py-2.5 bg-slate-900/95 text-[11px] text-slate-300 border-t border-slate-800">
              Cómo usar Perfiles de Elevación en 53 segundos: importa tu ruta, genera el
              perfil y exporta el resultado.
            </figcaption>
          </figure>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Bento Hero Visual (7 cols): og-image.png adapted cleanly */}
            <div className="md:col-span-7 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 flex flex-col justify-between shadow-sm">
              <img
                src="/og-image.png"
                alt="Elevation Profile Studio — Analiza, visualiza y comparte el perfil de elevación de tus rutas"
                width={1200}
                height={630}
                loading="lazy"
                decoding="async"
                className="w-full h-auto aspect-[1200/630] object-cover block"
              />
              <div className="px-4 py-2.5 bg-slate-900/95 text-[11px] text-slate-300 flex items-center justify-between gap-2 border-t border-slate-800">
                <span>Visor GIS topográfico con modelos digitales reales (DEM)</span>
                <span className="font-mono text-blue-400 shrink-0">v1.0 · Web GIS</span>
              </div>
            </div>

            {/* Bento Stack Tecnológico (5 cols) */}
            <div className="md:col-span-5 p-4 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold text-xs uppercase tracking-wider">
                  <Code2 className="w-4 h-4" />
                  <span>Stack Tecnológico GIS</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Arquitectura moderna en cliente con <strong>React 19</strong>,{' '}
                  <strong>TypeScript</strong>, <strong>Vite</strong> y{' '}
                  <strong>Tailwind CSS v4</strong>, combinada con{' '}
                  <strong>Leaflet</strong> para cartografía interactiva,{' '}
                  <strong>Apache ECharts</strong> para perfiles altimétricos y{' '}
                  <strong>Cloudflare Pages Functions</strong> como proxy seguro en el edge.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                {['React 19', 'TypeScript', 'Leaflet', 'ECharts', 'Tailwind v4', 'IndexedDB', 'CF Workers'].map(
                  (tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    >
                      {tag}
                    </span>
                  )
                )}
              </div>
            </div>

            {/* Bento Características clave (8 cols) */}
            <div className="md:col-span-8 p-4 bg-gradient-to-br from-blue-50/80 to-indigo-50/40 dark:from-blue-950/30 dark:to-slate-900 rounded-2xl border border-blue-200/70 dark:border-blue-900/60 space-y-3">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-semibold text-xs uppercase tracking-wider">
                <Sparkles className="w-4 h-4" />
                <span>Características principales</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <div className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Fuentes DEM reales
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    IGN MDT05 (5 m España), EU-DEM (25 m Europa), SRTM (30 m global),
                    Open-Elevation y Free Elevation API con selección automática y caché local.
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Análisis, comparación y exportación
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Dibujo de precisión, estadísticas por tramo, suavizado, comparador multi-DEM
                    (Δ media y RMSE), importación GPX/GeoJSON/KML y exportación XLSX, PNG, GPX,
                    GeoJSON y CSV.
                  </p>
                </div>
              </div>
            </div>

            {/* Bento Privacidad y Seguridad (4 cols) */}
            <div className="md:col-span-4 p-4 bg-emerald-50/70 dark:bg-emerald-950/25 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold text-xs uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Privacidad y Datos</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Las rutas, ajustes e historial permanecen en tu navegador (<code>localStorage</code> /{' '}
                  <code>IndexedDB</code>). Sin cookies publicitarias ni claves privadas en cliente.
                </p>
              </div>
              {onOpenPrivacy && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrivacy();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-700 transition-colors text-xs font-semibold cursor-pointer"
                >
                  Leer Política de Privacidad
                </button>
              )}
            </div>
          </div>

          {/* Bento Autor y Enlaces */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Autor y Ecosistema · Aitor Sánchez Gutiérrez</span>
              </div>
              <a
                href="https://perfil-elevacion.pages.dev/"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline"
              >
                https://perfil-elevacion.pages.dev/
              </a>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <a
                href="https://aitorsanchez.pages.dev/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 transition-all shadow-2xs font-medium"
              >
                <span>Blog Oficial</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href="https://aitorhub.vercel.app/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 transition-all shadow-2xs font-medium"
              >
                <span>Aitor Hub</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href="https://aitorsanchez.pages.dev/contacto/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 transition-all shadow-2xs font-medium"
              >
                <span>Contacto</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Copyright Footer */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            Autor: <strong>Aitor Sánchez Gutiérrez</strong>. &copy; 2026 - Todos los derechos reservados.
          </div>
        </div>
      </div>
    </div>
  );
};
