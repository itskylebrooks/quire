import { describe, expect, it } from 'vitest';

import { buildExcerpt, excerptLine } from '@features/posts/excerpt';

const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('buildExcerpt', () => {
  it('keeps blocks apart with a blank line and skips non-text blocks', () => {
    const doc = {
      type: 'doc',
      content: [para('First.'), { type: 'horizontalRule' }, para('Second.')],
    };
    expect(buildExcerpt(doc)).toBe('First.\n\nSecond.');
  });

  it('puts list items on their own lines and leaves out headings', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Heading' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [para('One.')] },
            { type: 'listItem', content: [para('Two.')] },
          ],
        },
      ],
    };
    expect(buildExcerpt(doc)).toBe('One.\nTwo.');
  });

  it('cuts long text at a word boundary with an ellipsis', () => {
    const doc = { type: 'doc', content: [para('one two three four five six seven')] };
    expect(buildExcerpt(doc, 16)).toBe('one two three…');
  });

  it('does not double punctuation before the ellipsis', () => {
    const doc = {
      type: 'doc',
      content: [para('Street names changed twice. Then the river moved too.')],
    };
    expect(buildExcerpt(doc, 32)).toBe('Street names changed twice…');
  });

  it('keeps a poem’s lines and stanzas, and ends on a whole line', () => {
    const stanza = (...lines: string[]) => ({
      type: 'paragraph',
      content: lines.flatMap((text, index) => [
        ...(index > 0 ? [{ type: 'hardBreak' }] : []),
        { type: 'text', text },
      ]),
    });
    const doc = {
      type: 'doc',
      content: [
        stanza(
          'Als die Sonne durch die Wolken schien,',
          'Als die Hoffnung nicht verloren war.',
          'Alles Gute, das mit mir geschieht,',
          'Ist dank dir für immer da.',
        ),
        stanza(
          'Auf den Bergen weht ’n strenger Wind,',
          'In die Stadt dringt Sehnsucht ein.',
          'Alles Schlechte, das mit mir geschieht,',
          'Geht dank dir schon bald vorbei.',
        ),
      ],
    };
    expect(buildExcerpt(doc)).toBe(
      [
        'Als die Sonne durch die Wolken schien,',
        'Als die Hoffnung nicht verloren war.',
        'Alles Gute, das mit mir geschieht,',
        'Ist dank dir für immer da.',
        '',
        'Auf den Bergen weht ’n strenger Wind…',
      ].join('\n'),
    );
  });

  it('collapses spaces within a line and drops empty lines', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '  One   line ' },
            { type: 'hardBreak' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Two' },
          ],
        },
      ],
    };
    expect(buildExcerpt(doc)).toBe('One line\nTwo');
  });

  it('flattens to one line for meta descriptions', () => {
    expect(excerptLine('One line\nTwo\n\nThree')).toBe('One line Two Three');
  });

  it('handles empty documents', () => {
    expect(buildExcerpt({ type: 'doc', content: [] })).toBe('');
  });
});
