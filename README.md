# Elevation Profile Studio

Aplicación web GIS profesional para generar **perfiles topográficos reales** a partir de modelos digitales de elevación (DEM) gratuitos.

Conserva la interfaz original (React + TypeScript + Vite + Tailwind + Leaflet + Apache ECharts) y sustituye los datos simulados por consultas reales a proveedores DEM.

## Características

- Perfil entre dos puntos o polilínea multipunto
- Proveedores DEM (adaptadores modulares):
  - **IGN / IDEE MDT05** (España) — proceso OGC `elevationProfile` y `getElevation`
  - **Open Topo Data** — SRTM 30 m y EU-DEM 25 m
  - **Open-Elevation**
  - **elevation-api.eu**
- Selección automática por geografía (España → IGN; Europa → EU-DEM; resto → SRTM)
- Modos de precisión: Rápido / Equilibrado / Preciso / Personalizado
- Estadísticas: distancia, desnivel +, desnivel −, min/max/media, pendientes, distribución
- Gráfico ECharts sincronizado con el mapa
- Mapa Leaflet (OSM / OpenTopoMap)
- Importación GPX, GeoJSON, KML
- Exportación CSV, GPX, GeoJSON, JSON completo, Excel (`.xlsx`) y PNG del gráfico. CSV, XLSX, GeoJSON y JSON incluyen por cada punto su distancia desde el origen (`distance_km`/`distance_m`) y su altitud (`elevation_m`), además de los valores totales
- Comparador multi-DEM visual y métrico (curvas superpuestas, alineación por distancia acumulada, Δ media, RMSE, dif. máx. y modo mismo muestreo)
- Tema claro / oscuro completo (paneles, modales y gráficos ECharts)
- Sin registro obligatorio y sin APIs de pago

## Requisitos

- Node.js 20+ (o Bun)
- Navegador moderno con soporte `fetch` y `AbortSignal.timeout`

## Instalación

```bash
cd elevation-profile-studio
npm install
npm run dev
```

Abre `http://localhost:3000`.

## Construcción

```bash
npm run build
npm run preview
```

Salida en `dist/`.

## Despliegue en Cloudflare Pages

1. Conecta el repositorio o sube la carpeta del proyecto.
2. **Build command:** `npm run build`
3. **Build output directory:** `dist`
4. Framework preset: Vite (opcional)
5. Las Functions en `functions/api/[[path]].ts` se despliegan automáticamente en `/api/elevation`, `/api/profile` y `/api/health`.

### Secretos y variables de servidor (opcional)

La aplicación **funciona sin ninguna API key** utilizando proveedores públicos gratuitos (IGN MDT05, Open Topo Data, Open-Elevation y Free Elevation API).

Si deseas habilitar **OpenTopography (COP30)** a través del proxy `/api/elevation`:

1. En el panel de **Cloudflare Pages → Settings → Environment variables** (o mediante `wrangler pages secret put OPEN_TOPOGRAPHY_API_KEY`), define el secreto `OPEN_TOPOGRAPHY_API_KEY`.
2. En producción configura `ALLOWED_ORIGINS=https://perfil-elevacion.pages.dev` (dominio exacto) y `ENVIRONMENT=production`. Solo con `ENVIRONMENT=development` se permite además `localhost`/`127.0.0.1` en CORS.
3. **Nunca** uses el prefijo `VITE_` ni guardes claves en `src/` o en el navegador: el Worker inyecta la clave únicamente en las peticiones salientes del servidor.

## Arquitectura

```
src/
  components/     # UI (MapView, ElevationChart, Sidebar, modals…)
  services/
    elevationService.ts   # Motor de perfiles, auto-selección, health-check, export/import
    proxyClient.ts        # Cliente same-origin (/api/elevation, /api/profile, /api/health)
    providers/            # Adaptadores DEM (DemAdapter)
  lib/
    geo.ts                # Haversine, muestreo adaptativo, stats, smoothing
    demComparison.ts      # Alineación por distancia y métricas (Δ media, RMSE, máx.)
    elevationCache.ts     # Caché IndexedDB por punto (TTL 30 días)
    rateLimiter.ts        # Cola y rate-limit centralizados por proveedor
  App.tsx                 # Estado global y orquestación
functions/api/            # Cloudflare Pages Function (proxy seguro + inyección de API keys)
```

Cada proveedor implementa:

- `getElevation` / `getElevations`
- `getProfile` (opcional, nativo IGN)
- `getMetadata` / `checkAvailability`

## Limitaciones de los servicios gratuitos

| Proveedor | Notas |
|-----------|--------|
| IGN MDT05 | Cobertura España peninsular y Baleares. Timeouts largos en recorridos densos. |
| Open Topo Data | ~1 petición/s, ~1000/día en API pública, máx. 100 ubicaciones/petición. |
| Open-Elevation | Servicio comunitario; puede tener latencia o límites variables. |
| elevation-api.eu | Cuotas públicas; puede desactivarse si deja de estar disponible. |

La separación de muestreo (5–100 m) **no** equivale a la resolución del DEM. El UI muestra resolución del modelo y número de muestras.

## Licencia

Código de la aplicación: Apache-2.0 (según cabeceras de origen).

Datos de elevación: sujetos a las condiciones de cada proveedor (IGN, OpenTopography/OpenTopoData, etc.).

## Hoja de ruta

Ver [ROADMAP.md](./ROADMAP.md). Las **Fases 1, 2, 3, 4 y 5** junto con el soporte completo de modo oscuro están implementadas. Las mejoras adicionales descartadas (PDF, edición avanzada en polilínea, `.kmz`, tests automatizados/CI, geocoding y PWA) figuran documentadas en la sección «Pospuesto / Descartado» de `ROADMAP.md`.
