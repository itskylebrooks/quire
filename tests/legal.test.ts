import { describe, expect, it } from 'vitest';

import { OPERATOR, TERMS_VERSION } from '@features/legal/operator';
import { LEGAL_LOCALES, legalLocaleFor, legalText } from '@features/legal/texts';
import { LOCALES } from '@i18n/locales';

describe('legal texts', () => {
  it('exist in every legal language, for every page', () => {
    for (const locale of LEGAL_LOCALES) {
      for (const page of ['terms', 'privacy', 'rules', 'impressum'] as const) {
        expect(typeof legalText(locale, page), `${locale}/${page}`).toBe('function');
      }
    }
  });

  it('fall back to English for the other interface languages', () => {
    for (const locale of LOCALES) {
      const shown = legalLocaleFor(locale);
      expect(shown).toBe(locale === 'de' ? 'de' : 'en');
    }
  });

  it('version the Terms by the date they took effect', () => {
    expect(TERMS_VERSION).toBe(OPERATOR.effective);
    expect(OPERATOR.effective).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(new Date(OPERATOR.effective).getTime())).toBe(false);
    // The database accepts letters, digits, dots and dashes, 40 characters at most.
    expect(TERMS_VERSION).toMatch(/^[0-9A-Za-z.-]{1,40}$/);
  });

  it('name both contact points', () => {
    expect(OPERATOR.dsa.users).toBe(OPERATOR.contact);
    expect(OPERATOR.dsa.authorities).toBe(OPERATOR.abuse);
  });
});
