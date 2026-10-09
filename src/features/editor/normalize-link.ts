/**
 * Turns what an author typed into a safe link, or null when it cannot be one. Allowed:
 * http(s), mailto, site paths (/...) and anchors (#...). A bare domain ("example.com/x") gets
 * https://. Everything else, including javascript: and data: links, is rejected.
 */
export function normalizeLink(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 2000 || /[\s<>"]/.test(value)) return null;
  // Protocol-relative (//host) and backslash tricks are ambiguous; ask for a full address.
  if (value.startsWith('//') || value.includes('\\')) return null;
  if (/^#[\w-]+$/.test(value)) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(value)) return value;

  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.toString();
  } catch {
    return null;
  }
}
