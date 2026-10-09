import 'server-only';

const USER_AGENT = 'QuireImport/1.0 (+https://quire.blog)';

export class ImportFetchError extends Error {}

/**
 * GET over HTTPS from an allowed host only, following at most three redirects (each checked
 * against the allowlist), with a time limit and a size cap. This is what stands between
 * user-supplied links and the server's network.
 */
export async function fetchAllowed(
  input: string,
  allowHost: (host: string) => boolean,
  {
    maxBytes,
    accept,
    timeoutMs = 15_000,
  }: { maxBytes: number; accept: string; timeoutMs?: number },
): Promise<{ bytes: Uint8Array; contentType: string }> {
  let url = new URL(input);
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== 'https:' || url.port || !allowHost(url.hostname.toLowerCase())) {
      throw new ImportFetchError('blocked');
    }
    const response = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: { 'user-agent': USER_AGENT, accept },
      cache: 'no-store',
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new ImportFetchError('redirect');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new ImportFetchError(`status ${response.status}`);
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > maxBytes) throw new ImportFetchError('too-large');

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ImportFetchError('too-large');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { bytes, contentType: response.headers.get('content-type') ?? '' };
  }
  throw new ImportFetchError('redirects');
}
