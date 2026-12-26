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

/** A signed whole number: "+1,234", "−56" (the locale's minus), "0". */
export function formatSignedNumber(n: number, lang: string): string {
  return new Intl.NumberFormat(INTL_LOCALE[lang] ?? INTL_LOCALE.en, { signDisplay: 'exceptZero' }).format(n);
}

/** An annual rate given in parts per million, as a signed percentage with two decimals: 5718 → "+0.57%". */
export function formatRatePpm(ppm: number, lang: string): string {
  return new Intl.NumberFormat(INTL_LOCALE[lang] ?? INTL_LOCALE.en, {
    style: 'percent',
    signDisplay: 'exceptZero',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(ppm / 1_000_000);
}

/** A wall-clock ISO time in the player's own time zone, e.g. "25 Dec 2026, 10:00". */
export function formatWallTime(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(INTL_LOCALE[lang] ?? INTL_LOCALE.en, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}
