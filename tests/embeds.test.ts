import { describe, expect, it } from 'vitest';

import {
  embedHeightFromMessage,
  embedSrc,
  parseEmbed,
  validEmbed,
} from '@features/embeds/providers';

describe('parseEmbed', () => {
  it('reads supported links', () => {
    expect(parseEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      start: 65,
    });
    expect(parseEmbed('https://youtu.be/dQw4w9WgXcQ')).toMatchObject({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://youtube.com/shorts/dQw4w9WgXcQ')).toMatchObject({
      id: 'dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://vimeo.com/76979871')).toEqual({ provider: 'vimeo', id: '76979871' });
    expect(parseEmbed('https://x.com/someone/status/1790000000000000000')).toEqual({
      provider: 'x',
      id: '1790000000000000000',
    });
    expect(parseEmbed('https://twitter.com/someone/status/123')).toEqual({
      provider: 'x',
      id: '123',
    });
    expect(parseEmbed('https://t.me/durov/142')).toEqual({
      provider: 'telegram',
      id: '142',
      extra: 'durov',
    });
    expect(parseEmbed('https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT')).toEqual({
      provider: 'spotify',
      id: '4cOdK2wGLETKBW3PvgPWqT',
      extra: 'track',
    });
  });

  it('rejects everything else', () => {
    for (const bad of [
      'https://evil.example/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'javascript:alert(1)',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>',
      'https://t.me/durov',
      'https://t.me/joinchat/12345',
      'https://open.spotify.com/user/abc',
      'not a url',
    ]) {
      expect(parseEmbed(bad)).toBeNull();
    }
  });
});

describe('validEmbed and embedSrc', () => {
  it('rebuilds frame addresses only from validated parts', () => {
    expect(embedSrc(validEmbed({ provider: 'youtube', id: 'dQw4w9WgXcQ', start: 65 })!)).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=65',
    );
    expect(validEmbed({ provider: 'youtube', id: '../../evil' })).toBeNull();
    expect(validEmbed({ provider: 'telegram', id: '1', extra: 'a/b' })).toBeNull();
    expect(validEmbed({ provider: 'iframe', id: 'x' })).toBeNull();
    expect(validEmbed({ provider: 'youtube', id: 'dQw4w9WgXcQ', start: -5 })).toBeNull();
  });
});

describe('embedHeightFromMessage', () => {
  const tweet = (height: unknown) =>
    JSON.stringify({ 'twttr.embed': { method: 'twttr.private.resize', params: [{ height }] } });

  it('reads X and Telegram resize messages from their own origins', () => {
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', tweet(612.5))).toBe(613);
    expect(
      embedHeightFromMessage('telegram', 'https://t.me', '{"event":"resize","height":417}'),
    ).toBe(417);
    expect(
      embedHeightFromMessage('telegram', 'https://t.me', { event: 'resize', height: 300 }),
    ).toBe(300);
  });

  it('ignores other origins, providers and shapes', () => {
    expect(embedHeightFromMessage('x', 'https://evil.example', tweet(600))).toBeNull();
    expect(
      embedHeightFromMessage('telegram', 'https://platform.twitter.com', tweet(600)),
    ).toBeNull();
    expect(embedHeightFromMessage('youtube', 'https://www.youtube-nocookie.com', '{}')).toBeNull();
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', 'not json')).toBeNull();
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', tweet('600'))).toBeNull();
    expect(
      embedHeightFromMessage('telegram', 'https://t.me', '{"event":"other","height":5}'),
    ).toBeNull();
  });

  it('clamps absurd heights', () => {
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', tweet(1e9))).toBe(3000);
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', tweet(-5))).toBe(80);
    expect(embedHeightFromMessage('x', 'https://platform.twitter.com', tweet(Infinity))).toBeNull();
  });
});
