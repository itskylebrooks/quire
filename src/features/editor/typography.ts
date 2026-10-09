const NBSP = '\u00A0';

export type TypographyLanguage = 'ru' | 'en';

const QUOTES: Record<TypographyLanguage, { open: string; close: string }> = {
  ru: { open: '«', close: '»' },
  en: { open: '“', close: '”' },
};

/** Russian when Cyrillic letters outnumber Latin ones. */
export function detectLanguage(text: string): TypographyLanguage {
  const cyrillic = text.match(/[а-яё]/gi)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return cyrillic > latin ? 'ru' : 'en';
}

const OPENS_AFTER = /[\s([{—–-]/;

/**
 * Screen typography for a run of text: proper quotes, em dashes, ellipses and apostrophes,
 * plus non-breaking spaces after short Russian words. `before` is the character preceding
 * the run (for text split across formatting marks), used to decide open vs. close quotes.
 */
export function typographText(
  text: string,
  language: TypographyLanguage = detectLanguage(text),
  before = '',
): string {
  const quotes = QUOTES[language];
  let result = text
    .replace(/\.{3}/g, '…')
    // A hyphen or double hyphen standing alone between words is a dash.
    .replace(/(\S)[ \u00A0]+-{1,2}[ \u00A0]+/g, language === 'ru' ? `$1${NBSP}— ` : '$1 — ')
    .replace(/^-{1,2} /gm, '— ')
    // Apostrophes inside words.
    .replace(/([\p{L}\d])'(?=\p{L})/gu, '$1’');

  let previous = before;
  result = [...result]
    .map((char) => {
      if (char === '"') {
        const opens = previous === '' || OPENS_AFTER.test(previous) || previous === quotes.open;
        char = opens ? quotes.open : quotes.close;
      }
      previous = char;
      return char;
    })
    .join('');

  if (language === 'ru') {
    // Glue one- and two-letter words (prepositions, conjunctions) to the next word.
    // Run twice so chains like "и в доме" are fully handled.
    const shortWord = /(^|[\s\u00A0«(])([а-яё]{1,2}) (?=\S)/giu;
    result = result.replace(shortWord, `$1$2${NBSP}`).replace(shortWord, `$1$2${NBSP}`);
  }
  return result;
}
