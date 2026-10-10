/** `https://www.instagram.com/mira/?igsh=…` reads as `instagram.com/mira`. */
export const shortAddress = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/$/, '');
