import type { ComponentType } from 'react';

import type { Locale } from '@i18n/locales';

import * as de from './texts/de';
import * as en from './texts/en';

export type LegalPageKey = 'terms' | 'privacy' | 'rules' | 'impressum';

/** The languages the legal texts exist in; every other interface language reads the English. */
export const LEGAL_LOCALES = ['en', 'de'] as const;
export type LegalLocale = (typeof LEGAL_LOCALES)[number];

const TEXTS: Record<LegalLocale, Record<LegalPageKey, ComponentType>> = {
  en: { terms: en.Terms, privacy: en.Privacy, rules: en.Rules, impressum: en.Impressum },
  de: { terms: de.Terms, privacy: de.Privacy, rules: de.Rules, impressum: de.Impressum },
};

export const isLegalLocale = (locale: string): locale is LegalLocale =>
  (LEGAL_LOCALES as readonly string[]).includes(locale);

/** The language a legal page is shown in for an interface language. */
export const legalLocaleFor = (locale: Locale): LegalLocale =>
  isLegalLocale(locale) ? locale : 'en';

export const legalText = (locale: LegalLocale, page: LegalPageKey) => TEXTS[locale][page];
