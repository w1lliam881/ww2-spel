/**
 * Proleptic Gregorian calendar on ISO `YYYY-MM-DD` strings, using only integer arithmetic
 * (Howard Hinnant's days-from-civil algorithms). Day numbers count from 1970-01-01.
 */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function daysFromCivil(y: number, m: number, d: number): number {
  const year = m <= 2 ? y - 1 : y; // years start in March, so the leap day comes last
  const era = Math.floor(year / 400);
  const yoe = year - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(days: number): { y: number; m: number; d: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

function format({ y, m, d }: { y: number; m: number; d: number }): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Throws unless `date` is a real calendar date written as `YYYY-MM-DD`. */
export function parseIsoDate(date: string): { y: number; m: number; d: number } {
  const match = ISO_DATE.exec(date);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    // An impossible day or month rolls over to another date, so it does not survive the round trip.
    if (m >= 1 && m <= 12 && format(civilFromDays(daysFromCivil(y, m, d))) === date) return { y, m, d };
  }
  throw new Error(`invalid date: ${date}`);
}

function dayNumber(date: string): number {
  const { y, m, d } = parseIsoDate(date);
  return daysFromCivil(y, m, d);
}

export function addDays(date: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error(`days must be an integer: ${days}`);
  return format(civilFromDays(dayNumber(date) + days));
}

/** 0 = Monday ... 6 = Sunday. */
export function dayOfWeek(date: string): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  // Day number 0 (1970-01-01) was a Thursday, i.e. 3.
  return ((((dayNumber(date) + 3) % 7) + 7) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

export function isFirstOfMonth(date: string): boolean {
  return parseIsoDate(date).d === 1;
}

/** Signed number of days from `a` to `b`. */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}
