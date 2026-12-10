/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, ShieldCheck, ExternalLink, Mail } from 'lucide-react';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="privacy-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>Política de Privacidad</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Última actualización: 25/11/2026
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar Política de Privacidad"
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <article className="p-6 overflow-y-auto space-y-5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-1.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              1. Responsable del tratamiento
            </h3>
            <p>El responsable del tratamiento de los datos personales es:</p>
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Aitor Sánchez Gutiérrez
            </p>
            <div className="flex flex-wrap gap-4 pt-1">
              <a
                href="mailto:blog.cottage627@passinbox.com"
                className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                <Mail className="w-3.5 h-3.5" />
                blog.cottage627@passinbox.com
              </a>
              <a
                href="https://aitorsanchez.pages.dev/contacto/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                https://aitorsanchez.pages.dev/contacto
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              2. Datos que recogemos
            </h3>
            <p>
              Cuando visitas este sitio web, se recoge la siguiente información mediante el script de
              analítica privada alojado en Cloudflare Workers:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Dirección IP</li>
              <li>Navegador y sistema operativo (extraídos del User-Agent)</li>
              <li>URL de la página visitada</li>
              <li>Fecha y hora de la visita / última actividad</li>
              <li>
                Identificador de sesión generado a partir de un hash (SHA-256 de{' '}
                <code>app_id + IP + User-Agent</code>)
              </li>
            </ul>
            <p>
              No se recogen nombres, correos electrónicos, datos de formularios ni ninguna otra
              información identificativa directa, salvo que el usuario la facilite voluntariamente a
              través de formularios de contacto u otros medios.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              3. Finalidad del tratamiento
            </h3>
            <p>Los datos se tratan exclusivamente con las siguientes finalidades:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Elaborar estadísticas de uso del sitio web (número de visitas, páginas más vistas,
                navegadores, sistemas operativos y países de origen).
              </li>
              <li>Detectar y prevenir abusos o usos indebidos.</li>
              <li>Mejorar el funcionamiento y la experiencia del sitio.</li>
            </ul>
            <p>No se utilizan con fines publicitarios ni se venden a terceros.</p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              4. Base legal
            </h3>
            <p>
              El tratamiento se basa en el <strong>interés legítimo</strong> del responsable (artículo
              6.1.f del RGPD) para conocer el uso de su sitio web y mejorar el servicio, siempre que no
              prevalezcan los derechos e intereses del interesado.
            </p>
            <p>
              Si en el futuro se implementara un banner de cookies o se solicitara consentimiento
              explícito, se indicará en esta política.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              5. Conservación de los datos
            </h3>
            <p>
              Los datos de visitas se conservan durante el tiempo necesario para cumplir las
              finalidades descritas y, como máximo, <strong>24 meses</strong> desde la última
              actividad registrada. Transcurrido ese plazo se eliminan o se anonimizan de forma
              irreversible.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              6. Destinatarios y encargados del tratamiento
            </h3>
            <p>
              Los datos se almacenan y procesan en la infraestructura de{' '}
              <strong>Cloudflare, Inc.</strong> (Workers y base de datos D1), que actúa como
              encargado del tratamiento.
            </p>
            <p>
              Cloudflare cuenta con las garantías adecuadas conforme al RGPD (incluidas Cláusulas
              Contractuales Tipo y medidas de seguridad técnicas y organizativas). No se ceden datos a
              otros terceros, salvo obligación legal.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              7. Transferencias internacionales
            </h3>
            <p>
              Cloudflare tiene servidores en Estados Unidos y en otros países. Las transferencias se
              realizan con las garantías previstas en el RGPD (Cláusulas Contractuales Tipo de la
              Comisión Europea y demás medidas complementarias).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              8. Derechos de los interesados
            </h3>
            <p>Puedes ejercer en cualquier momento los siguientes derechos:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Acceso</li>
              <li>Rectificación</li>
              <li>Supresión («derecho al olvido»)</li>
              <li>Limitación del tratamiento</li>
              <li>Oposición</li>
              <li>Portabilidad</li>
            </ul>
            <p>
              Para ejercerlos, envía un correo a{' '}
              <a
                href="mailto:blog.cottage627@passinbox.com"
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                blog.cottage627@passinbox.com
              </a>{' '}
              indicando el derecho que deseas ejercer y aportando la información necesaria para
              localizar tus datos (por ejemplo, la dirección IP o el periodo aproximado de la visita).
            </p>
            <p>
              También tienes derecho a presentar una reclamación ante la Agencia Española de
              Protección de Datos (
              <a
                href="https://www.aepd.es/"
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                www.aepd.es
              </a>
              ).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              9. Cookies y tecnologías similares
            </h3>
            <p>
              Este sitio utiliza un script de seguimiento propio que se carga desde el dominio del
              panel de analítica. Este script no instala cookies de terceros ni realiza seguimiento
              publicitario.
            </p>
            <p>
              Si el navegador tiene activado el bloqueo de scripts o se utiliza una extensión de
              privacidad, el seguimiento puede no ejecutarse. Las rutas, historial y ajustes del visor
              se guardan exclusivamente en el almacenamiento local de tu navegador (
              <code>localStorage</code> e <code>IndexedDB</code>).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              10. Seguridad
            </h3>
            <p>
              Se aplican medidas técnicas y organizativas adecuadas para proteger los datos contra el
              acceso no autorizado, la pérdida o la alteración (incluyendo el uso de API keys de alta
              entropía, sentencias preparadas, rate limiting y cabeceras de seguridad).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              11. Cambios en la política
            </h3>
            <p>
              Nos reservamos el derecho a modificar esta Política de Privacidad para adaptarla a
              cambios legislativos o de funcionamiento. La versión actualizada se publicará en esta
              misma página con la fecha de la última revisión.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
};
