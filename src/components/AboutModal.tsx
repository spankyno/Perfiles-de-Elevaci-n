/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Mountain, ExternalLink, ShieldCheck, Code2, Globe, User } from 'lucide-react';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Mountain className="w-5 h-5 text-blue-600" />
            <span>Acerca de Elevation Profile Studio</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body - Bento Grid Asimétrico */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Stack Tecnológico */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-blue-600 font-semibold text-xs uppercase tracking-wider">
                <Code2 className="w-4 h-4" />
                <span>Stack Tecnológico GIS</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Desarrollado con React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet para cartografía interactiva y Apache ECharts para perfiles altimétricos de alta precisión.
              </p>
            </div>

            {/* Card 2: Privacidad y Datos */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-600 font-semibold text-xs uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                <span>Privacidad y Seguridad</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Procesamiento geoespacial optimizado en cliente y pasarelas DEM seguras. Sus datos de rutas y perfiles se mantienen confidenciales.
              </p>
            </div>
          </div>

          {/* Links Section */}
          <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 space-y-3">
            <div className="text-xs font-semibold text-blue-900 uppercase tracking-wider">
              Enlaces y Ecosistema de Aitor Sánchez
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <a
                href="https://aitorsanchez.pages.dev/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white border border-blue-200/60 rounded-lg text-blue-700 hover:bg-blue-600 hover:text-white transition-all shadow-2xs font-medium"
              >
                <span>Blog Oficial</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href="https://aitorhub.vercel.app/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white border border-blue-200/60 rounded-lg text-blue-700 hover:bg-blue-600 hover:text-white transition-all shadow-2xs font-medium"
              >
                <span>Aitor Hub</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href="https://aitorsanchez.pages.dev/contacto/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-2.5 bg-white border border-blue-200/60 rounded-lg text-blue-700 hover:bg-blue-600 hover:text-white transition-all shadow-2xs font-medium"
              >
                <span>Contacto</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Copyright Footer */}
          <div className="pt-3 border-t border-slate-200 text-center text-xs text-slate-500">
            Autor: <strong>Aitor Sánchez Gutiérrez</strong>. &copy; 2026 - Todos los derechos reservados.
          </div>
        </div>
      </div>
    </div>
  );
};
