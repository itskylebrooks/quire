import { describe, expect, it } from 'vitest';

import { detectLanguage, typographText } from '@features/editor/typography';

const NBSP = ' ';

describe('typographText', () => {
  it('uses guillemets and a glued dash for Russian', () => {
    expect(typographText('Он сказал "привет" - и ушёл...', 'ru')).toBe(
      `Он${NBSP}сказал «привет»${NBSP}— и${NBSP}ушёл…`,
    );
  });

  it('uses curly quotes and apostrophes for English', () => {
    expect(typographText(`She said "it's fine" - really`, 'en')).toBe(
      'She said “it’s fine” — really',
    );
  });

  it('glues chains of short Russian words', () => {
    expect(typographText('и в доме', 'ru')).toBe(`и${NBSP}в${NBSP}доме`);
  });

  it('decides quote direction from the preceding run', () => {
    expect(typographText('" end', 'en', 'word')).toBe('” end');
    expect(typographText('"start', 'en', ' ')).toBe('“start');
  });

  it('leaves hyphenated words alone', () => {
    expect(typographText('well-known e-mail', 'en')).toBe('well-known e-mail');
  });
});

describe('detectLanguage', () => {
  it('detects Russian and English', () => {
    expect(detectLanguage('Привет, мир')).toBe('ru');
    expect(detectLanguage('Hello world')).toBe('en');
  });
});
