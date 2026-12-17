import type { LocalizedText } from '../content/schema';

export function localize(text: LocalizedText, lang: string): string {
  return (text as Record<string, string | undefined>)[lang] ?? text.en;
}

const INTL_LOCALE: Record<string, string> = { en: 'en-GB', sv: 'sv-SE' };

export function formatGameDate(iso: string, lang: string): string {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(INTL_LOCALE[lang] ?? INTL_LOCALE.en, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatNumber(n: number, lang: string): string {
  return new Intl.NumberFormat(INTL_LOCALE[lang] ?? INTL_LOCALE.en).format(n);
}
