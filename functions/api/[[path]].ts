/**
 * Optional Cloudflare Pages Function proxy.
 * Currently the frontend calls public DEM APIs directly (CORS-enabled).
 * Use this worker only if you need to hide API keys (e.g. OpenTopography)
 * or centralize rate limiting / caching.
 *
 * Example path: /api/elevation
 */
export async function onRequest(context: {
  request: Request;
  env: Record<string, string>;
}): Promise<Response> {
  return new Response(
    JSON.stringify({
      message:
        'Elevation Profile Studio API placeholder. DEM providers are called from the client. Configure server-side proxies here if needed.',
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
