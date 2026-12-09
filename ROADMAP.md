# Hoja de ruta — Elevation Profile Studio

Ordenada por impacto / esfuerzo. Actualizada al implementar mejoras.

**Leyenda:** ✅ implementado · 🔲 pendiente · ⏸ pospuesto

---

## Fase 1 — Estabilidad y experiencia básica ✅

| # | Mejora | Estado |
|---|--------|--------|
| 1.1 | Persistencia de ajustes en `localStorage` (unidades, tema, proveedor, calidad, último trazado) | ✅ |
| 1.2 | Historial local de perfiles (IndexedDB): guardar, listar, renombrar, borrar, duplicar, recargar | ✅ |
| 1.3 | Debounce al editar waypoints + cancelación de peticiones en curso | ✅ |
| 1.4 | Mensajes de error accionables (cuota, cobertura, timeout) con reintento / Auto / SRTM | ✅ |
| 1.5 | Metadatos visibles: proveedor, modelo, resolución DEM, muestreo, nº puntos, tiempo, modo | ✅ |

**Archivos clave:** `src/lib/storage.ts`, `src/components/HistoryPanel.tsx`, `src/App.tsx`

---

## Fase 2 — Perfil y visualización

| # | Mejora | Estado |
|---|--------|--------|
| 2.1 | Gráfico: perfil original + suavizado superpuestos (toggle) | 🔲 |
| 2.2 | Selección de tramo en el gráfico → estadísticas del intervalo | 🔲 |
| 2.3 | Marcadores arrastrables + edición de vértices fiable en el mapa | 🔲 |
| 2.4 | Muestreo adaptativo en recorridos largos | 🔲 |
| 2.5 | Avisos y feedback en perfiles >100–500 km | 🔲 |

---

## Fase 3 — Exportación e importación

| # | Mejora | Estado |
|---|--------|--------|
| 3.1 | Export PNG del gráfico (ECharts / canvas) | 🔲 |
| 3.2 | Export XLSX (muestras + estadísticas) | 🔲 |
| 3.3 | PDF simple (perfil + stats) | 🔲 |
| 3.4 | Importación robusta (tracks densos, MultiLineString, límites de tamaño) | 🔲 parcial (downsample básico existe) |
| 3.5 | Metadatos completos en todas las exportaciones | 🔲 parcial (JSON/GeoJSON ya incluyen varios campos) |

---

## Fase 4 — Caché, cuotas y backend ligero

| # | Mejora | Estado |
|---|--------|--------|
| 4.1 | Caché de elevaciones en IndexedDB | 🔲 |
| 4.2 | Cola y rate-limit centralizados por proveedor | 🔲 parcial (Open Topo Data) |
| 4.3 | Cloudflare Worker proxy opcional (API keys) | 🔲 placeholder |
| 4.4 | Indicador «datos de caché / nº de consultas» | 🔲 |
| 4.5 | Health-check de proveedores y desactivar offline | 🔲 |

---

## Fase 5 — Comparador DEM y calidad

| # | Mejora | Estado |
|---|--------|--------|
| 5.1 | Superponer curvas de varios DEM en el mismo gráfico | 🔲 |
| 5.2 | Métricas de diferencia (Δ media, RMSE, máx.) | 🔲 |
| 5.3 | Alineación por distancia acumulada al comparar | 🔲 |
| 5.4 | Modo «mismo muestreo» entre proveedores | 🔲 |

*Nota: el modal de comparación ya ejecuta análisis multi-proveedor y muestra tabla de estadísticas.*

---

## Fase 6 — Pulido y despliegue

| # | Mejora | Estado |
|---|--------|--------|
| 6.1 | Tests manuales documentados | 🔲 |
| 6.2 | README de limitaciones + checklist Cloudflare | ✅ parcial |
| 6.3 | CI simple (`lint` + `build`) | 🔲 |
| 6.4 | PWA opcional (UI + historial offline) | 🔲 |

---

## Orden de implementación recomendado (restante)

```
2.1 original vs suavizado en chart
3.1 PNG del gráfico
4.1 caché IndexedDB de elevaciones
3.2 XLSX
5.1–5.2 comparador visual + diferencias
2.2 stats por tramo
4.3 Worker opcional (si se usa API key)
3.3 PDF
2.4 muestreo adaptativo
```

---

## Pospuesto

- Cloudflare D1 / cuentas de usuario  
- OpenTopography de pago como dependencia principal  
- Rediseño visual de la UI  
- Backend completo de geoprocesamiento  

---

## Criterio de «hecho» por fase

| Fase | Criterio |
|------|----------|
| 1 | Recargas y reintentos sin fricción; historial local operativo |
| 2 | Análisis de tramos y suavizado visibles |
| 3 | Exportar informe usable fuera de la app |
| 4 | Varias sesiones al día sin agotar cuotas |
| 5 | Comparar DEM con números y curvas |
| 6 | Desplegable, documentada y comprobable |
