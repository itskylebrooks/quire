/**
 * How long a file may take to reach storage before Quire gives up: 20 seconds, plus a second per
 * 100 KB (a slow phone connection). Photos are shrunk before they go, so most finish in seconds;
 * an upload that can't connect would otherwise spin forever.
 */
export function uploadTimeoutMs(bytes: number): number {
  return 20_000 + Math.ceil(bytes / 100_000) * 1000;
}

/** The bytes a request body sends, when it's a file or a form holding files. */
function bodySize(body: unknown): number | null {
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body.size;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let size = 0;
    for (const [, value] of body) if (value instanceof Blob) size += value.size;
    return size;
  }
  return null;
}

/**
 * Fetch for the browser's Supabase client: uploads to storage get a time limit (above); every
 * other request is left as it is.
 */
export const fetchWithUploadTimeout: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const size = url.includes('/storage/v1/object/') ? bodySize(init?.body) : null;
  if (size === null) return fetch(input, init);
  const limit = AbortSignal.timeout(uploadTimeoutMs(size));
  // AbortSignal.any is newer than the rest (Safari 17.4); without it the time limit alone counts.
  const signal =
    init?.signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([init.signal, limit])
      : limit;
  return fetch(input, { ...init, signal });
};

/** Whether an upload failed because it ran out of time (the error storage-js hands back). */
export function timedOut(error: unknown): boolean {
  const original = (error as { originalError?: unknown } | null)?.originalError;
  return original instanceof DOMException && original.name === 'TimeoutError';
}
