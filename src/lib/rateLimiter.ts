/**
 * Centralized per-provider request queue and rate limiter.
 * Serializes and paces requests per upstream host/provider so concurrent
 * calls (e.g. DEM comparison, rapid edits, health checks) respect quotas.
 */

export interface RateLimitPolicy {
  /** Shared bucket key (multiple provider IDs can share one upstream quota) */
  bucket: string;
  /** Minimum delay between request starts in milliseconds */
  minIntervalMs: number;
  /** Maximum concurrent in-flight requests for this bucket */
  maxConcurrency: number;
}

const DEFAULT_POLICY: RateLimitPolicy = {
  bucket: 'default',
  minIntervalMs: 300,
  maxConcurrency: 2,
};

const POLICIES: Record<string, RateLimitPolicy> = {
  ign_mdt05: { bucket: 'ign_idee', minIntervalMs: 250, maxConcurrency: 2 },
  opentopodata: { bucket: 'opentopodata_api', minIntervalMs: 1150, maxConcurrency: 1 },
  opentopodata_eudem: { bucket: 'opentopodata_api', minIntervalMs: 1150, maxConcurrency: 1 },
  openelevation: { bucket: 'openelevation_api', minIntervalMs: 500, maxConcurrency: 1 },
  free_elevation: { bucket: 'elevation_api_eu', minIntervalMs: 400, maxConcurrency: 2 },
  opentopography: { bucket: 'opentopography_api', minIntervalMs: 1000, maxConcurrency: 1 },
};

interface QueuedTask {
  run: () => Promise<void>;
  reject: (err: unknown) => void;
  signal?: AbortSignal;
}

interface BucketState {
  active: number;
  lastStartedAt: number;
  queue: QueuedTask[];
  timer: ReturnType<typeof setTimeout> | null;
}

const buckets = new Map<string, BucketState>();

function getBucket(bucket: string): BucketState {
  let state = buckets.get(bucket);
  if (!state) {
    state = { active: 0, lastStartedAt: 0, queue: [], timer: null };
    buckets.set(bucket, state);
  }
  return state;
}

export function getProviderPolicy(providerId: string): RateLimitPolicy {
  return POLICIES[providerId] || { ...DEFAULT_POLICY, bucket: providerId };
}

function abortError(): Error {
  const err = new Error('Petición cancelada');
  err.name = 'AbortError';
  return err;
}

function pump(bucketName: string, policy: RateLimitPolicy): void {
  const state = getBucket(bucketName);
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }

  while (state.queue.length > 0 && state.active < policy.maxConcurrency) {
    const next = state.queue[0];
    if (next.signal?.aborted) {
      state.queue.shift();
      next.reject(abortError());
      continue;
    }

    const now = Date.now();
    const waitMs = policy.minIntervalMs - (now - state.lastStartedAt);
    if (waitMs > 0) {
      state.timer = setTimeout(() => {
        state.timer = null;
        pump(bucketName, policy);
      }, waitMs);
      return;
    }

    state.queue.shift();
    state.active++;
    state.lastStartedAt = Date.now();

    void next.run().finally(() => {
      state.active = Math.max(0, state.active - 1);
      pump(bucketName, policy);
    });
  }
}

/**
 * Enqueue an async operation under the provider's centralized rate-limit policy.
 * Rejects immediately if `signal` is already aborted or aborts while queued.
 */
export function enqueueProviderRequest<T>(
  providerId: string,
  task: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(abortError());
  }

  const policy = getProviderPolicy(providerId);
  const state = getBucket(policy.bucket);

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const onAbort = () => {
      if (settled) return;
      settled = true;
      const idx = state.queue.indexOf(entry);
      if (idx !== -1) state.queue.splice(idx, 1);
      reject(abortError());
    };

    const entry: QueuedTask = {
      signal,
      reject: (err) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
      run: async () => {
        if (settled) return;
        if (signal?.aborted) {
          entry.reject(abortError());
          return;
        }
        try {
          const res = await task();
          if (!settled) {
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            resolve(res);
          }
        } catch (err) {
          if (!settled) {
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            reject(err);
          }
        }
      },
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    state.queue.push(entry);
    pump(policy.bucket, policy);
  });
}

/** Combine a timeout with an optional external AbortSignal (broad browser support). */
export function createRequestSignal(
  timeoutMs: number,
  external?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Timeout')), timeoutMs);

  const onExternalAbort = () => {
    controller.abort(external?.reason ?? abortError());
  };

  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      controller.abort(external.reason ?? abortError());
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export function getRateLimiterSnapshot(): Record<string, { active: number; queued: number }> {
  const out: Record<string, { active: number; queued: number }> = {};
  for (const [k, v] of buckets.entries()) {
    out[k] = { active: v.active, queued: v.queue.length };
  }
  return out;
}
