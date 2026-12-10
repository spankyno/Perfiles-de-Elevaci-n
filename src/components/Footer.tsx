/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface FooterProps {
  onOpenAbout: () => void;
  onOpenPrivacy: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenAbout, onOpenPrivacy }) => {
  return (
    <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-2 text-[11px] text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0 select-none">
      <div className="text-center sm:text-left">
        Autor: <strong className="text-slate-800 dark:text-slate-200">Aitor Sánchez Gutiérrez</strong>.
        {' '}&copy; 2026 - Todos los derechos reservados.
      </div>

      <nav
        aria-label="Enlaces del pie de página"
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-medium"
      >
        <button
          type="button"
          onClick={onOpenAbout}
          className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          Acerca de
        </button>
        <a
          href="https://aitorsanchez.pages.dev/"
          target="_blank"
          rel="noreferrer"
          className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
        >
          Blog
        </a>
        <a
          href="https://aitorhub.vercel.app/"
          target="_blank"
          rel="noreferrer"
          className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
        >
          Aitor Hub
        </a>
        <a
          href="https://aitorsanchez.pages.dev/contacto/"
          target="_blank"
          rel="noreferrer"
          className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
        >
          Contacto
        </a>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          Privacidad
        </button>
      </nav>
    </footer>
  );
};
