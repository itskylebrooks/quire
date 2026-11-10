import { describe, expect, it } from 'vitest';

import {
  activeMention,
  highlightMentions,
  insertMention,
  segmentComment,
  writtenMentions,
} from '@features/comments/comment-text';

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

describe('writtenMentions', () => {
  it('keeps the first five distinct handles, lowercased', () => {
    expect(writtenMentions('@Ana @ben @ana @cyd @dee @eve @fay')).toEqual([
      'ana',
      'ben',
      'cyd',
      'dee',
      'eve',
    ]);
  });

  it('skips emails and links', () => {
    expect(writtenMentions('me@tomas.com https://x.com/@mira @ok-yes')).toEqual(['ok-yes']);
  });
});

describe('highlightMentions', () => {
  it('marks known handles, keeping the text as typed', () => {
    const segments = highlightMentions('Hi @Ana and @ghost!', new Set(['ana']));
    expect(segments).toEqual([
      { text: 'Hi ', mention: false },
      { text: '@Ana', mention: true },
      { text: ' and @ghost!', mention: false },
    ]);
    expect(segments.map((s) => s.text).join('')).toBe('Hi @Ana and @ghost!');
  });

  it('marks only what will count: the first five handles written', () => {
    const body = '@aaa @bbb @ccc @ddd @eee @fff';
    const known = new Set(['aaa', 'fff']);
    expect(highlightMentions(body, known).filter((s) => s.mention)).toEqual([
      { text: '@aaa', mention: true },
    ]);
  });
});

describe('activeMention', () => {
  it('finds the handle being typed', () => {
    expect(activeMention('Hey @an', 7)).toEqual({ start: 4, end: 7, query: 'an' });
    expect(activeMention('@', 1)).toEqual({ start: 0, end: 1, query: '' });
  });

  it('takes the whole handle when the caret is inside it', () => {
    expect(activeMention('Hey @anna!', 6)).toEqual({ start: 4, end: 9, query: 'anna' });
  });

  it('ignores emails, finished words and text after a space', () => {
    expect(activeMention('me@an', 5)).toBeNull();
    expect(activeMention('@anna is', 8)).toBeNull();
    expect(activeMention('no at here', 5)).toBeNull();
  });
});

describe('insertMention', () => {
  it('puts the picked handle in, with a space and the caret after it', () => {
    const body = 'Hey @an';
    const active = activeMention(body, body.length)!;
    expect(insertMention(body, active, 'anna')).toEqual({ body: 'Hey @anna ', caret: 10 });
  });

  it('replaces the whole handle and keeps a space that is there', () => {
    const body = 'Hey @ann there';
    const active = activeMention(body, 6)!;
    expect(insertMention(body, active, 'anna')).toEqual({ body: 'Hey @anna there', caret: 10 });
  });
});
