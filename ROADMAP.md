# Hoja de ruta — Elevation Profile Studio

Ordenada por impacto / esfuerzo. Actualizada al implementar mejoras.

**Leyenda:** ✅ implementado · 🔲 pendiente · ⏸ pospuesto

---

## Fase 1 — Estabilidad y experiencia básica ✅

| \# | Mejora | Estado |
| --- | --- | --- |
| 1.1 | Persistencia de ajustes en `localStorage` (unidades, tema, proveedor, calidad, último trazado) | ✅ |
| 1.2 | Historial local de perfiles (IndexedDB): guardar, listar, renombrar, borrar, duplicar, recargar | ✅ |
| 1.3 | Debounce al editar waypoints + cancelación de peticiones en curso | ✅ |
| 1.4 | Mensajes de error accionables (cuota, cobertura, timeout) con reintento / Auto / SRTM | ✅ |
| 1.5 | Metadatos visibles: proveedor, modelo, resolución DEM, muestreo, nº puntos, tiempo, modo | ✅ |

**Archivos clave:** `src/lib/storage.ts`, `src/components/HistoryPanel.tsx`, `src/App.tsx`

---

## Fase 2 — Perfil y visualización ✅

| \# | Mejora | Estado |
| --- | --- | --- |
| 2.1 | Gráfico: perfil original + suavizado superpuestos (toggle) | ✅ |
| 2.2 | Selección de tramo en el gráfico → estadísticas del intervalo | ✅ |
| 2.3 | Marcadores arrastrables + edición de vértices fiable en el mapa | ✅ |
| 2.4 | Muestreo adaptativo en recorridos largos | ✅ |
| 2.5 | Avisos y feedback en perfiles &gt;100–500 km | ✅ |

---

## Fase 3 — Exportación e importación ✅

| \# | Mejora | Estado |
| --- | --- | --- |
| 3.1 | Export PNG del gráfico (ECharts / canvas) | ✅ |
| 3.2 | Export XLSX (muestras + estadísticas + metadatos) | ✅ (`src/lib/exportFormats.ts`) |
| 3.3 | PDF simple (perfil + stats) | ⏸ descartado (no se va a implementar) |
| 3.4 | Importación robusta (tracks densos, MultiLineString, límites de tamaño) | ✅ |
| 3.5 | Metadatos completos en todas las exportaciones | ✅ |

---

## Fase 4 — Caché, cuotas, backend ligero y seguridad de claves ✅

| \# | Mejora | Estado |
| --- | --- | --- |
| 4.1 | Caché de elevaciones en IndexedDB | ✅ |
| 4.2 | Cola y rate-limit centralizados por proveedor | ✅ (`src/lib/rateLimiter.ts`) |
| 4.3 | Cloudflare Worker / Pages Function como proxy de elevación | ✅ (`functions/api/[[path]].ts`) |
| **4.6** | **Protección de API keys (nunca en el navegador)** | **✅** |
| 4.4 | Indicador «datos de caché / nº de consultas» | ✅ |
| 4.5 | Health-check de proveedores y desactivar offline | ✅ |

**4.1:** `src/lib/elevationCache.ts` — clave `dataset|lat|lng` (4 decimales), TTL 30 días, tope ~50k entradas, aciertos/fallos en UI.

### Detalle 4.6 — Seguridad de la API key

Objetivo: que **ningún usuario ni el código del frontend puedan ver ni extraer** claves de proveedores (p. ej. OpenTopography).

Reglas de implementación:

1. **Nunca** poner API keys en:
   - código fuente del frontend (`src/`)
   - variables `VITE_*` (se embeben en el bundle)
   - `localStorage` / IndexedDB del cliente
   - respuestas JSON al navegador
2. Guardar claves solo como **secretos de entorno del servidor** (Cloudflare Pages / Workers: `OPEN_TOPOGRAPHY_API_KEY`, etc.).
3. El navegador llama únicamente a **rutas propias** (`/api/elevation`, `/api/profile`, …).
4. El Worker:
   - valida origen (CORS restrictivo), tamaño de payload y rate limit
   - inyecta la API key en la petición saliente al proveedor
   - no reenvía la clave ni cabeceras sensibles en la respuesta
5. No construir un **proxy abierto** que acepte URLs arbitrarias.
6. Documentar en README: dónde configurar el secreto y que la app sigue funcionando **sin key** con proveedores públicos (IGN, Open Topo Data, Open-Elevation).

**Criterio de hecho 4.6:** inspeccionar el bundle y las peticiones de red del cliente no revela ninguna API key; solo el Worker en el edge tiene acceso al secreto.

---

## Fase 5 — Comparador DEM y calidad ✅

| \# | Mejora | Estado |
| --- | --- | --- |
| 5.1 | Superponer curvas de varios DEM en el mismo gráfico | ✅ |
| 5.2 | Métricas de diferencia (Δ media, RMSE, máx.) | ✅ |
| 5.3 | Alineación por distancia acumulada al comparar | ✅ |
| 5.4 | Modo «mismo muestreo» entre proveedores | ✅ |

*Implementado en `src/lib/demComparison.ts`, `src/services/elevationService.ts` y `src/components/DemComparisonModal.tsx`.*

---

## Fase 6 — Pulido y despliegue

| \# | Mejora | Estado |
| --- | --- | --- |
| 6.1 | Tests manuales documentados | 🔲 |
| 6.2 | README de limitaciones + checklist Cloudflare | ✅ parcial |
| 6.3 | CI simple (`lint` + `build`) | ⏸ descartado |
| 6.4 | PWA opcional (UI + historial offline) | ⏸ pospuesto |
| 6.5 | Auditoría rápida: no hay secretos en el repo ni en el cliente | ✅ (verificada en Fase 4.6) |
| 6.6 | Coherencia visual completa en modo oscuro (paneles, modales y ECharts) | ✅ |

---

## Orden de implementación recomendado (restante)

```
6.1 tests manuales documentados
```

---

## Pospuesto / Descartado (no se va a implementar)

- Exportación a PDF (3.3 — descartada; cubierta con PNG + XLSX + CSV/GPX/GeoJSON)
- Edición avanzada de geometría sobre la polilínea del mapa (insertar vértices intermedios o borrado contextual)
- Importación `.kmz` y separación de segmentos discontinuos en `MultiLineString`
- Batería de tests automatizados (`vitest`) y CI simple (`6.3`)
- Buscador geográfico / geocoding en el mapa
- PWA opcional (`6.4`)
- Cloudflare D1 / cuentas de usuario
- OpenTopography de pago como dependencia principal
- Rediseño visual de la UI
- Backend completo de geoprocesamiento

---

## Criterio de «hecho» por fase

| Fase | Criterio |
| --- | --- |
| 1 | Recargas y reintentos sin fricción; historial local operativo ✅ |
| 2 | Análisis de tramos y suavizado visibles ✅ |
| 3 | Exportar informe usable fuera de la app ✅ (PNG/XLSX/CSV/GPX/GeoJSON; PDF descartado) |
| 4 | Varias sesiones al día sin agotar cuotas; **API keys solo en el servidor** ✅ |
| 5 | Comparar DEM con números y curvas ✅ |
| 6 | Desplegable, documentada y comprobable (modo oscuro completo ✅; resto opcional descartado) |
