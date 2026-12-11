/**
 * Utilidades compartidas de escape/neutralización (B1, B2).
 * Una sola implementación para todas las exportaciones.
 */

/** Escapa un valor para contenido o atributos XML (incluida la comilla simple). */
export function escapeXml(s: string): string {
  return s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Neutraliza la inyección de fórmulas CSV (B1): si el valor, tras espacios o
 * tabuladores iniciales, empieza por =, +, - o @, antepone una comilla simple.
 * También elimina saltos de línea para que un nombre no pueda inyectar una
 * fila nueva en las líneas de metadatos del CSV.
 */
export function neutralizeCsvValue(value: unknown): string {
  const text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  return /^[ \t]*[=+\-@]/.test(text) ? `'${text}` : text;
}
