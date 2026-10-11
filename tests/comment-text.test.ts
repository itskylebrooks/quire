import { describe, expect, it } from 'vitest';

import { segmentComment } from '@features/comments/comment-text';

describe('segmentComment', () => {
  const mentions = { tomas: 'tomas', mira: 'mira-writes', lost: null };

  it('finds links and settled mentions', () => {
    expect(segmentComment('Ask @Tomas, see https://example.com/x.', mentions)).toEqual([
      { type: 'text', text: 'Ask ' },
      { type: 'mention', handle: 'tomas' },
      { type: 'text', text: ', see ' },
      { type: 'link', text: 'https://example.com/x', href: 'https://example.com/x' },
      { type: 'text', text: '.' },
    ]);
  });

  it('shows the current handle, and a deleted account as such', () => {
    expect(segmentComment('@mira and @lost were here', mentions)).toEqual([
      { type: 'mention', handle: 'mira-writes' },
      { type: 'text', text: ' and ' },
      { type: 'mention', handle: null },
      { type: 'text', text: ' were here' },
    ]);
  });

  it('leaves unknown handles, emails and unsafe schemes as text', () => {
    const text = 'mail me@tomas.com or @ghost, @constructor, javascript:alert(1)';
    expect(segmentComment(text, mentions)).toEqual([{ type: 'text', text }]);
  });
});
