import { describe, expect, it } from 'vitest';

import { mentionedHandles, segmentComment } from '@features/comments/comment-text';

describe('segmentComment', () => {
  const known = new Set(['tomas', 'mira']);

  it('finds links and known mentions', () => {
    expect(segmentComment('Ask @Tomas, see https://example.com/x.', known)).toEqual([
      { type: 'text', text: 'Ask ' },
      { type: 'mention', text: '@Tomas', handle: 'tomas' },
      { type: 'text', text: ', see ' },
      { type: 'link', text: 'https://example.com/x', href: 'https://example.com/x' },
      { type: 'text', text: '.' },
    ]);
  });

  it('leaves unknown handles, emails and unsafe schemes as text', () => {
    const text = 'mail me@tomas.com or @ghost, javascript:alert(1)';
    expect(segmentComment(text, known)).toEqual([{ type: 'text', text }]);
  });

  it('caps mentions at five', () => {
    expect(mentionedHandles('@aaa @bbb @ccc @ddd @eee @fff')).toEqual([
      'aaa',
      'bbb',
      'ccc',
      'ddd',
      'eee',
    ]);
  });
});
