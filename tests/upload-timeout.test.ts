import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchWithUploadTimeout,
  timedOut,
  uploadTimeoutMs,
} from '../src/shared/lib/supabase/upload-timeout';

afterEach(() => vi.restoreAllMocks());

const STORAGE = 'http://127.0.0.1:54321/storage/v1/object/images/me/photo.jpg';

describe('upload time limits', () => {
  it('give an upload 20 seconds, and a second more per 100 KB', () => {
    expect(uploadTimeoutMs(0)).toBe(20_000);
    expect(uploadTimeoutMs(100_000)).toBe(21_000);
    expect(uploadTimeoutMs(2_000_000)).toBe(40_000);
    expect(uploadTimeoutMs(10 * 1024 * 1024)).toBe(125_000);
  });

  it('put a limit on uploads to storage, sized by the files in the form', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', new Blob([new Uint8Array(250_000)], { type: 'image/jpeg' }));
    await fetchWithUploadTimeout(STORAGE, { method: 'POST', body });
    expect(timeout).toHaveBeenCalledWith(23_000);
    expect(fetched.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  });

  it('keep the caller’s own signal working alongside', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const mine = new AbortController();
    await fetchWithUploadTimeout(STORAGE, {
      method: 'POST',
      body: new Blob(['x']),
      signal: mine.signal,
    });
    const signal = fetched.mock.calls[0]![1]!.signal!;
    expect(signal.aborted).toBe(false);
    mine.abort();
    expect(signal.aborted).toBe(true);
  });

  it('leave every other request alone', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const init = { method: 'POST', body: JSON.stringify({ a: 1 }) };
    await fetchWithUploadTimeout('http://127.0.0.1:54321/rest/v1/posts', init);
    await fetchWithUploadTimeout(`${STORAGE}?download`, { method: 'GET' });
    expect(fetched.mock.calls[0]![1]).toBe(init);
    expect(fetched.mock.calls[1]![1]!.signal).toBeUndefined();
  });

  it('tell a timeout from any other failure', () => {
    const late = { originalError: new DOMException('signal timed out', 'TimeoutError') };
    expect(timedOut(late)).toBe(true);
    expect(timedOut({ originalError: new TypeError('Failed to fetch') })).toBe(false);
    expect(timedOut({ message: 'Payload too large', statusCode: '413' })).toBe(false);
    expect(timedOut(null)).toBe(false);
  });
});
