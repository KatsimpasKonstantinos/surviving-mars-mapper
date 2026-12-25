import { createElement, Fragment, type ReactNode } from 'react';
import { createStore, readStorage, writeStorage } from '../data/store';
import { formatBreakthroughName } from '../helper/BreakthroughTiers';
import { de, type Text } from './de';
import { deBreakthroughs } from './deBreakthroughs';

/**
 * Languages. English is written directly in the code: `t('Reset filters')`. Its German
 * version is in de.ts, and breakthroughs are in deBreakthroughs.ts.
 */

export const LANGUAGES = [
  { id: 'en', short: 'EN', name: 'English' },
  { id: 'de', short: 'DE', name: 'Deutsch' },
] as const;

export type Lang = (typeof LANGUAGES)[number]['id'];

const LOCALES: Record<Lang, string> = { en: 'en-US', de: 'de-DE' };

function createTranslate(lang: Lang) {
  const lookup = (text: string) =>
    lang === 'de' && Object.hasOwn(de, text) ? de[text as Text] : text;

  /** Translates a text and fills in its `{values}` */
  const t = (text: Text, values: Record<string, string | number> = {}): string =>
    lookup(text).replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));

  return Object.assign(t, {
    lang,
    /** Like t(), with elements (links, bold text) as values */
    rich: (text: Text, values: Record<string, ReactNode>): ReactNode =>
      lookup(text)
        .split(/\{(\w+)\}/)
        .map((part, i) => createElement(Fragment, { key: i }, i % 2 ? values[part] : part)),
    /** Values from the site data (site names, terrain); unknown ones stay as they are */
    data: lookup,
    /** Name of a breakthrough */
    tech: (id: string) =>
      (lang === 'de' && deBreakthroughs[id]?.name) || formatBreakthroughName(id),
    number: (n: number, decimals = 0) =>
      n.toLocaleString(LOCALES[lang], {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    /** "3rd", "3." */
    ordinal: (n: number) => (lang === 'de' ? `${n}.` : (['1st', '2nd', '3rd'][n - 1] ?? `${n}th`)),
  });
}

export type Translate = ReturnType<typeof createTranslate>;

/** One fixed function per language, so a changed language also renews memoized results */
export const TRANSLATE: Record<Lang, Translate> = {
  en: createTranslate('en'),
  de: createTranslate('de'),
};

const STORAGE_KEY = 'language';

const store = createStore<Lang>(readStorage(STORAGE_KEY) === 'de' ? 'de' : 'en');

export function setLanguage(lang: Lang) {
  store.set(lang);
  writeStorage(STORAGE_KEY, lang);
}

export const useTranslate = (): Translate => TRANSLATE[store.useValue()];
