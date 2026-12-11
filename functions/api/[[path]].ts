/**
 * Cloudflare Pages Function — Elevation Proxy & API Key Protection.
 *
 * Security rules:
 * - Strict provider allowlist (never an open proxy accepting arbitrary URLs).
 * - Restrictive CORS validation (same-origin, localhost dev, or env.ALLOWED_ORIGINS).
 * - Payload size limits & coordinate validation.
 * - Per-IP and per-provider rate limiting.
 * - Server-only secret injection (env.OPEN_TOPOGRAPHY_API_KEY) — never exposed to the client.
 */

interface Env {
  OPEN_TOPOGRAPHY_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
  /** 'development' permite localhost en CORS; en producción, 'production'. */
  ENVIRONMENT?: string;
}

interface LatLng {
  lat: number;
  lng: number;
}

interface ElevationResult {
  lat: number;
  lng: number;
  elevation: number | null;
  dataset?: string;
}

type ProviderId =
  | 'ign_mdt05'
  | 'opentopodata'
  | 'opentopodata_eudem'
  | 'openelevation'
  | 'free_elevation'
  | 'opentopography';

const ALLOWED_PROVIDERS = new Set<ProviderId>([
  'ign_mdt05',
  'opentopodata',
  'opentopodata_eudem',
  'openelevation',
  'free_elevation',
  'opentopography',
]);

const MAX_BODY_BYTES = 64 * 1024;
const MAX_POINTS = 500;
const MAX_OPENTOPOGRAPHY_POINTS = 25;
const IP_WINDOW_MS = 60_000;
const IP_MAX_REQUESTS = 40;
const HEALTH_CACHE_TTL_MS = 45_000;
// A3/M3: techo global por aislado, además del límite por IP. Sigue siendo
// en memoria por aislado (sin KV/Durable Objects, menor impacto de
// despliegue): no es un límite global entre aislados; para abuso
// distribuido serio, Cloudflare Rate Limiting/WAF o KV/DO delante.
const GLOBAL_WINDOW_MS = 60_000;
const GLOBAL_MAX_REQUESTS = 600;
const PRODUCTION_ORIGIN = 'https://perfil-elevacion.pages.dev';

const ipHits = new Map<string, number[]>();
const upstreamLastCall = new Map<string, number>();
let globalHits: number[] = [];
let healthInFlight: Promise<HealthSnapshot> | null = null;
let lastHealthProbeAt = 0;

interface HealthSnapshot {
  checkedAt: number;
  providers: Record<
    string,
    { status: 'active' | 'degraded' | 'offline'; latencyMs?: number; reason?: string; configured?: boolean }
  >;
}

let cachedHealth: HealthSnapshot | null = null;

function isOriginAllowed(origin: string | null, requestUrl: URL, env: Env): boolean {
  if (!origin) return true; // same-origin navigation or non-browser client
  if (origin === requestUrl.origin) return true;

  // B3: localhost solo en desarrollo explícito.
  if (env.ENVIRONMENT === 'development') {
    try {
      const parsed = new URL(origin);
      if (
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
        (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }

  // Dominio de producción exacto, más los orígenes configurados en
  // ALLOWED_ORIGINS (en Cloudflare: https://perfil-elevacion.pages.dev).
  const extra = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return origin === PRODUCTION_ORIGIN || extra.includes(origin);
}

function baseHeaders(origin: string | null, allowed: boolean): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (origin && allowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '3600';
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
  allowed: boolean,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...baseHeaders(origin, allowed),
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((t) => now - t < IP_WINDOW_MS);
  if (prev.length >= IP_MAX_REQUESTS) {
    ipHits.set(ip, prev);
    return false;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  if (ipHits.size > 2000) {
    // Opportunistic cleanup
    for (const [k, v] of ipHits.entries()) {
      if (v.every((t) => now - t >= IP_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return true;
}

function checkGlobalRateLimit(): boolean {
  const now = Date.now();
  globalHits = globalHits.filter((t) => now - t < GLOBAL_WINDOW_MS);
  if (globalHits.length >= GLOBAL_MAX_REQUESTS) return false;
  globalHits.push(now);
  return true;
}

async function paceUpstream(bucket: string, minIntervalMs: number): Promise<void> {
  const now = Date.now();
  const last = upstreamLastCall.get(bucket) || 0;
  const wait = minIntervalMs - (now - last);
  if (wait > 0) {
    await new Promise((r) => setTimeout(r, wait));
  }
  upstreamLastCall.set(bucket, Date.now());
}

function validatePoints(raw: unknown, maxLen: number): LatLng[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxLen) return null;
  const out: LatLng[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const lat = Number((item as LatLng).lat);
    const lng = Number((item as LatLng).lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }
    out.push({ lat, lng });
  }
  return out;
}

async function readJsonLimited(request: Request): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const lenHeader = request.headers.get('Content-Length');
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Payload demasiado grande (máx. 64 KB).' };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Payload demasiado grande (máx. 64 KB).' };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Cuerpo JSON inválido.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'JSON mal formado.' };
  }
}

class UpstreamError extends Error {
  constructor(
    message: string,
    public code: 'timeout' | 'quota' | 'out_of_coverage' | 'unavailable' | 'network',
    public status: number
  ) {
    super(message);
  }
}

async function fetchIgnElevations(points: LatLng[]): Promise<{ results: ElevationResult[]; apiRequests: number }> {
  const BATCH = 50;
  const all: ElevationResult[] = [];
  let apiRequests = 0;

  for (let i = 0; i < points.length; i += BATCH) {
    await paceUpstream('ign_idee', 200);
    const chunk = points.slice(i, i + BATCH);
    const geom = JSON.stringify({
      type: 'FeatureCollection',
      features: chunk.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: {},
      })),
    });

    apiRequests++;
    let res: Response;
    try {
      res = await fetch('https://api-processes.idee.es/processes/getElevation/execution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          inputs: { geom, formato: 'geojson', crs: 4326, withCoord: true },
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new UpstreamError('IGN MDT05: timeout o error de red', 'timeout', 504);
    }

    if (res.status === 429) {
      throw new UpstreamError('IGN MDT05: límite de peticiones alcanzado', 'quota', 429);
    }
    if (!res.ok) {
      throw new UpstreamError(`IGN MDT05: error HTTP ${res.status}`, 'network', 502);
    }

    const data = (await res.json()) as { values?: unknown[] };
    const values = data.values || [];
    for (let j = 0; j < values.length; j++) {
      const v = values[j];
      if (Array.isArray(v) && v.length >= 3) {
        const elev = Number(v[2]);
        all.push({
          lat: Number(v[1]),
          lng: Number(v[0]),
          elevation: Number.isFinite(elev) && elev > -9000 ? elev : null,
          dataset: 'MDT05',
        });
      } else if (typeof v === 'number') {
        all.push({
          lat: chunk[j]?.lat ?? 0,
          lng: chunk[j]?.lng ?? 0,
          elevation: v > -9000 ? v : null,
          dataset: 'MDT05',
        });
      } else {
        all.push({
          lat: chunk[j]?.lat ?? 0,
          lng: chunk[j]?.lng ?? 0,
          elevation: null,
          dataset: 'MDT05',
        });
      }
    }
  }
  return { results: all, apiRequests };
}

async function fetchIgnProfile(
  waypoints: LatLng[],
  sampleSeparationM: number
): Promise<{ points: ElevationResult[]; distances?: number[]; apiRequests: number }> {
  await paceUpstream('ign_idee', 200);
  const distance = Math.max(5, Math.min(5000, Math.round(sampleSeparationM || 30)));
  const geom = JSON.stringify({
    type: 'FeatureCollection',
    features: waypoints.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: {},
    })),
  });

  let res: Response;
  try {
    res = await fetch('https://api-processes.idee.es/processes/elevationProfile/execution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        inputs: {
          geom,
          formato: 'geojson',
          crs: 4326,
          distance,
          withCoord: true,
          withDistances: true,
        },
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new UpstreamError('IGN elevationProfile: timeout', 'timeout', 504);
  }

  if (!res.ok) {
    if (res.status >= 400 && res.status < 500) {
      throw new UpstreamError(
        'IGN MDT05: recorrido fuera de cobertura o parámetros inválidos',
        'out_of_coverage',
        422
      );
    }
    throw new UpstreamError(`IGN elevationProfile: HTTP ${res.status}`, 'network', 502);
  }

  const data = (await res.json()) as { values?: unknown[]; distancias_sub?: number[] };
  const points: ElevationResult[] = [];
  for (const v of data.values || []) {
    if (Array.isArray(v) && v.length >= 3) {
      const elev = Number(v[2]);
      points.push({
        lng: Number(v[0]),
        lat: Number(v[1]),
        elevation: Number.isFinite(elev) && elev > -9000 ? elev : null,
        dataset: 'MDT05',
      });
    }
  }
  if (points.length === 0) {
    throw new UpstreamError(
      'IGN MDT05: sin datos de elevación (posible fuera de cobertura)',
      'out_of_coverage',
      422
    );
  }
  return { points, distances: data.distancias_sub, apiRequests: 1 };
}

async function fetchOpenTopoDataElevations(
  points: LatLng[],
  dataset: 'srtm30m' | 'eudem25m'
): Promise<{ results: ElevationResult[]; apiRequests: number }> {
  const MAX_PER_REQ = 100;
  const all: ElevationResult[] = [];
  let apiRequests = 0;

  for (let i = 0; i < points.length; i += MAX_PER_REQ) {
    await paceUpstream('opentopodata_api', 1100);
    const chunk = points.slice(i, i + MAX_PER_REQ);
    const locs = chunk.map((p) => `${p.lat},${p.lng}`).join('|');
    apiRequests++;

    let res: Response;
    try {
      res = await fetch(
        `https://api.opentopodata.org/v1/${dataset}?locations=${encodeURIComponent(locs)}&interpolation=bilinear`,
        { signal: AbortSignal.timeout(25_000) }
      );
    } catch {
      throw new UpstreamError('Open Topo Data: timeout o error de red', 'timeout', 504);
    }

    if (res.status === 429) {
      throw new UpstreamError(
        'Open Topo Data: límite de peticiones alcanzado (1 req/s, 1000/día)',
        'quota',
        429
      );
    }
    if (!res.ok) {
      throw new UpstreamError(`Open Topo Data: error HTTP ${res.status}`, 'network', 502);
    }

    const data = (await res.json()) as {
      status?: string;
      results?: { location?: { lat: number; lng: number }; elevation: number | null; dataset?: string }[];
    };
    if (data.status !== 'OK' || !Array.isArray(data.results)) {
      throw new UpstreamError('Open Topo Data: respuesta inválida', 'network', 502);
    }

    for (const r of data.results) {
      all.push({
        lat: r.location?.lat ?? 0,
        lng: r.location?.lng ?? 0,
        elevation: r.elevation != null ? Number(r.elevation) : null,
        dataset: r.dataset || dataset,
      });
    }
  }
  return { results: all, apiRequests };
}

async function fetchOpenElevation(points: LatLng[]): Promise<{ results: ElevationResult[]; apiRequests: number }> {
  await paceUpstream('openelevation_api', 400);
  let res: Response;
  try {
    res = await fetch('https://api.open-elevation.com/api/v1/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        locations: points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
      }),
      signal: AbortSignal.timeout(35_000),
    });
  } catch {
    throw new UpstreamError('Open-Elevation: timeout o error de red', 'timeout', 504);
  }

  if (res.status === 429) {
    throw new UpstreamError('Open-Elevation: cuota excedida', 'quota', 429);
  }
  if (!res.ok) {
    throw new UpstreamError(`Open-Elevation: HTTP ${res.status}`, 'network', 502);
  }

  const data = (await res.json()) as {
    results?: { latitude: number; longitude: number; elevation: number | null }[];
  };
  return {
    apiRequests: 1,
    results: (data.results || []).map((r) => ({
      lat: r.latitude,
      lng: r.longitude,
      elevation: r.elevation != null && Number.isFinite(r.elevation) ? Number(r.elevation) : null,
      dataset: 'open-elevation',
    })),
  };
}

async function fetchElevationApiEu(points: LatLng[]): Promise<{ results: ElevationResult[]; apiRequests: number }> {
  const BATCH = 40;
  const all: ElevationResult[] = [];
  let apiRequests = 0;

  for (let i = 0; i < points.length; i += BATCH) {
    await paceUpstream('elevation_api_eu', 350);
    const chunk = points.slice(i, i + BATCH).map((p) => [p.lat, p.lng]);
    const url = `https://www.elevation-api.eu/v1/elevation?pts=${encodeURIComponent(JSON.stringify(chunk))}`;
    apiRequests++;

    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(35_000) });
    } catch {
      throw new UpstreamError('elevation-api.eu: timeout', 'timeout', 504);
    }

    if (res.status === 429) {
      throw new UpstreamError('elevation-api.eu: cuota excedida', 'quota', 429);
    }
    if (!res.ok) {
      throw new UpstreamError(`elevation-api.eu: HTTP ${res.status}`, 'network', 502);
    }

    const data = (await res.json()) as { results?: unknown[] } | unknown[];
    const results = Array.isArray(data) ? data : data.results || [data];
    for (let j = 0; j < results.length; j++) {
      const r = results[j] as number | { elevation?: number; latitude?: number; longitude?: number };
      const elev =
        typeof r === 'number' ? r : r?.elevation != null ? Number(r.elevation) : null;
      all.push({
        lat: (typeof r === 'object' && r?.latitude) || points[i + j]?.lat || 0,
        lng: (typeof r === 'object' && r?.longitude) || points[i + j]?.lng || 0,
        elevation: elev != null && Number.isFinite(elev) ? elev : null,
        dataset: 'elevation-api.eu',
      });
    }
  }
  return { results: all, apiRequests };
}

/**
 * Server-only OpenTopography endpoint.
 * Injects env.OPEN_TOPOGRAPHY_API_KEY without ever exposing it to the browser.
 */
async function fetchOpenTopography(
  points: LatLng[],
  apiKey: string | undefined,
  dataset: string
): Promise<{ results: ElevationResult[]; apiRequests: number }> {
  if (!apiKey) {
    throw new UpstreamError(
      'OpenTopography requiere OPEN_TOPOGRAPHY_API_KEY configurada en el servidor.',
      'unavailable',
      503
    );
  }
  if (points.length > MAX_OPENTOPOGRAPHY_POINTS) {
    throw new UpstreamError(
      `OpenTopography admite como máximo ${MAX_OPENTOPOGRAPHY_POINTS} puntos por petición proxy.`,
      'quota',
      400
    );
  }

  const safeDataset = /^(COP30|COP90|SRTMGL1|SRTMGL3|NASADEM|AW3D30)$/.test(dataset)
    ? dataset
    : 'COP30';

  const results: ElevationResult[] = [];
  let apiRequests = 0;

  for (const p of points) {
    await paceUpstream('opentopography_api', 250);
    apiRequests++;
    // M6 verificado en el código real: la clave viene solo de
    // env.OPEN_TOPOGRAPHY_API_KEY (servidor) y la API de OpenTopography
    // la exige como parámetro de query. Nunca registrar upstreamUrl en
    // logs ni devolverla al cliente.
    const upstreamUrl =
      `https://portal.opentopography.org/API/v1/elevation` +
      `?longitude=${encodeURIComponent(String(p.lng))}` +
      `&latitude=${encodeURIComponent(String(p.lat))}` +
      `&dataset=${safeDataset}` +
      `&API_Key=${encodeURIComponent(apiKey)}`;

    let res: Response;
    try {
      res = await fetch(upstreamUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new UpstreamError('OpenTopography: timeout de conexión', 'timeout', 504);
    }

    if (res.status === 401 || res.status === 403) {
      throw new UpstreamError('OpenTopography: credencial de servidor rechazada', 'unavailable', 502);
    }
    if (res.status === 429) {
      throw new UpstreamError('OpenTopography: cuota del servidor alcanzada', 'quota', 429);
    }
    if (!res.ok) {
      throw new UpstreamError(`OpenTopography: error HTTP ${res.status}`, 'network', 502);
    }

    const payload = (await res.json()) as
      | number
      | { elevation?: number | null; results?: { elevation?: number | null }[] };
    const elevRaw =
      typeof payload === 'number'
        ? payload
        : payload?.elevation !== undefined
          ? payload.elevation
          : payload?.results?.[0]?.elevation;

    results.push({
      lat: p.lat,
      lng: p.lng,
      elevation: elevRaw != null && Number.isFinite(Number(elevRaw)) ? Number(elevRaw) : null,
      dataset: safeDataset,
    });
  }

  return { results, apiRequests };
}

async function probe(
  id: string,
  url: string,
  okStatuses: number[] = [200]
): Promise<{ status: 'active' | 'degraded' | 'offline'; latencyMs: number; reason?: string }> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const latencyMs = Date.now() - t0;
    if (okStatuses.includes(res.status) || res.ok) {
      return { status: latencyMs > 3500 ? 'degraded' : 'active', latencyMs };
    }
    if (res.status === 429) {
      return { status: 'degraded', latencyMs, reason: 'Cuota temporal' };
    }
    return { status: 'offline', latencyMs, reason: `HTTP ${res.status}` };
  } catch {
    return {
      status: 'offline',
      latencyMs: Date.now() - t0,
      reason: `Sin respuesta (${id})`,
    };
  }
}

async function probeProviders(env: Env): Promise<HealthSnapshot> {
  const hasOtKey = Boolean(env.OPEN_TOPOGRAPHY_API_KEY && env.OPEN_TOPOGRAPHY_API_KEY.trim());
  const [ign, otd, oe, eu] = await Promise.all([
    probe('ign_mdt05', 'https://api-processes.idee.es/processes/getElevation?f=json'),
    probe('opentopodata', 'https://api.opentopodata.org/v1/srtm30m?locations=0,0'),
    probe('openelevation', 'https://api.open-elevation.com/api/v1/lookup?locations=0,0'),
    probe('free_elevation', 'https://www.elevation-api.eu/v1/elevation/0/0?json', [200, 501]),
  ]);
  cachedHealth = {
    checkedAt: Date.now(),
    providers: {
      ign_mdt05: ign,
      opentopodata: otd,
      opentopodata_eudem: otd,
      openelevation: oe,
      free_elevation: eu,
      opentopography: hasOtKey
        ? { status: 'active', configured: true }
        : { status: 'offline', configured: false, reason: 'Sin OPEN_TOPOGRAPHY_API_KEY en servidor' },
    },
  };
  return cachedHealth;
}

async function handleHealth(env: Env, force: boolean, passive: boolean): Promise<HealthSnapshot> {
  const now = Date.now();
  // A3: force=1 ya no salta la ventana mínima entre sondeos. Solo sondea
  // si la caché caducó; dentro de la ventana devuelve la caché.
  if (cachedHealth && now - cachedHealth.checkedAt < HEALTH_CACHE_TTL_MS) {
    return cachedHealth;
  }
  if (force && cachedHealth && now - lastHealthProbeAt < HEALTH_CACHE_TTL_MS) {
    return cachedHealth;
  }

  const hasOtKey = Boolean(env.OPEN_TOPOGRAPHY_API_KEY && env.OPEN_TOPOGRAPHY_API_KEY.trim());

  // Passive mode returns cached or server-configured status without burning upstream DEM quotas
  if (passive && !force) {
    return {
      checkedAt: now,
      providers: {
        ign_mdt05: { status: 'active' as const },
        opentopodata: { status: 'active' as const },
        opentopodata_eudem: { status: 'active' as const },
        openelevation: { status: 'active' as const },
        free_elevation: { status: 'active' as const },
        opentopography: hasOtKey
          ? { status: 'active' as const, configured: true }
          : {
              status: 'offline' as const,
              configured: false,
              reason: 'Sin OPEN_TOPOGRAPHY_API_KEY en servidor',
            },
      },
    };
  }

  // A3: single-flight por ventana — peticiones concurrentes comparten un
  // único sondeo a los 4 proveedores en vez de amplificarlo.
  if (!healthInFlight) {
    lastHealthProbeAt = now;
    healthInFlight = probeProviders(env).finally(() => {
      healthInFlight = null;
    });
  }
  return healthInFlight;
}

export async function onRequest(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const allowedOrigin = isOriginAllowed(origin, url, env);

  if (!allowedOrigin) {
    return jsonResponse({ error: 'Origen no autorizado.' }, 403, origin, false);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: baseHeaders(origin, true) });
  }

  const subPath = url.pathname.replace(/^\/api\/?/, '');

  // A3: rate limit por IP y techo global ANTES de /api/health (y del resto).
  if (!checkIpRateLimit(getClientIp(request)) || !checkGlobalRateLimit()) {
    return jsonResponse(
      { error: 'Demasiadas peticiones. Espera un minuto.', code: 'quota' },
      429,
      origin,
      true,
      { 'Retry-After': '60' }
    );
  }

  if (subPath === 'health' && request.method === 'GET') {
    const force = url.searchParams.get('force') === '1';
    const passive = url.searchParams.get('passive') === '1';
    const snapshot = await handleHealth(env, force, passive);
    return jsonResponse(
      {
        ok: true,
        checkedAt: new Date(snapshot.checkedAt).toISOString(),
        providers: snapshot.providers,
      },
      200,
      origin,
      true
    );
  }

  if (subPath === 'elevation' && request.method === 'POST') {
    const parsed = await readJsonLimited(request);
    if (parsed.ok === false) {
      return jsonResponse({ error: parsed.error, code: 'invalid' }, parsed.status, origin, true);
    }

    const provider = String(parsed.data.provider || '') as ProviderId;
    if (!ALLOWED_PROVIDERS.has(provider)) {
      return jsonResponse({ error: 'Proveedor no permitido.', code: 'invalid' }, 400, origin, true);
    }

    const points = validatePoints(parsed.data.points, MAX_POINTS);
    if (!points) {
      return jsonResponse(
        { error: `Lista de puntos inválida (1–${MAX_POINTS} coordenadas válidas).`, code: 'invalid' },
        400,
        origin,
        true
      );
    }

    const dataset = typeof parsed.data.dataset === 'string' ? parsed.data.dataset : 'COP30';

    try {
      let out: { results: ElevationResult[]; apiRequests: number };
      switch (provider) {
        case 'ign_mdt05':
          out = await fetchIgnElevations(points);
          break;
        case 'opentopodata':
          out = await fetchOpenTopoDataElevations(points, 'srtm30m');
          break;
        case 'opentopodata_eudem':
          out = await fetchOpenTopoDataElevations(points, 'eudem25m');
          break;
        case 'openelevation':
          out = await fetchOpenElevation(points);
          break;
        case 'free_elevation':
          out = await fetchElevationApiEu(points);
          break;
        case 'opentopography':
          out = await fetchOpenTopography(points, env.OPEN_TOPOGRAPHY_API_KEY, dataset);
          break;
      }

      return jsonResponse(
        {
          provider,
          results: out.results,
          apiRequests: out.apiRequests,
          proxied: true,
        },
        200,
        origin,
        true
      );
    } catch (err) {
      if (err instanceof UpstreamError) {
        return jsonResponse({ error: err.message, code: err.code }, err.status, origin, true);
      }
      return jsonResponse({ error: 'Error interno del proxy DEM.', code: 'unknown' }, 502, origin, true);
    }
  }

  if (subPath === 'profile' && request.method === 'POST') {
    const parsed = await readJsonLimited(request);
    if (parsed.ok === false) {
      return jsonResponse({ error: parsed.error, code: 'invalid' }, parsed.status, origin, true);
    }

    const provider = String(parsed.data.provider || '');
    if (provider !== 'ign_mdt05') {
      return jsonResponse(
        { error: 'Solo ign_mdt05 soporta perfil nativo en /api/profile.', code: 'invalid' },
        400,
        origin,
        true
      );
    }

    const waypoints = validatePoints(parsed.data.waypoints, 200);
    if (!waypoints || waypoints.length < 2) {
      return jsonResponse(
        { error: 'Se requieren entre 2 y 200 waypoints válidos.', code: 'invalid' },
        400,
        origin,
        true
      );
    }

    const sampleSeparationM = Number(parsed.data.sampleSeparationM) || 30;

    try {
      const out = await fetchIgnProfile(waypoints, sampleSeparationM);
      return jsonResponse(
        {
          provider,
          points: out.points,
          distances: out.distances,
          apiRequests: out.apiRequests,
          proxied: true,
        },
        200,
        origin,
        true
      );
    } catch (err) {
      if (err instanceof UpstreamError) {
        return jsonResponse({ error: err.message, code: err.code }, err.status, origin, true);
      }
      return jsonResponse({ error: 'Error interno del proxy de perfil.', code: 'unknown' }, 502, origin, true);
    }
  }

  return jsonResponse({ error: 'Ruta de API no encontrada.' }, 404, origin, true);
}
