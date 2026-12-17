/**
 * Date validity of OpenHistoricalMap features.
 *
 * OHM `start_date` / `end_date` use ISO 8601 calendar dates at day, month or year precision
 * (`1936-01-01`, `1936-01`, `1936`), with 4-digit years and a leading `-` for BCE (proleptic
 * Gregorian, year 0 exists). Values are trimmed first. A feature is valid on a day when
 * `start_date ≤ day < end_date`. A missing `end_date` means the feature is still valid; a missing or
 * unparseable `start_date` (or an unparseable `end_date`) makes it invalid.
 *
 * Imprecise dates are read as the period they name. A start is satisfied when the period begins on or
 * before the day; an end is satisfied when the period ends on or after the day. When such a period
 * contains the day itself, the outcome depends on information OHM does not have, so the feature is
 * kept and reported as `ambiguous` for the curation step to decide.
 *
 * EDTF extensions are never dropped as unparseable:
 * - A qualified date (`~` approximate, `?` uncertain, `%` both, before or after the value) is decided
 *   on its base date read as imprecise; when the result is valid it is always `ambiguous`. A base that
 *   clearly excludes the day (e.g. start `~1950` for 1936) still makes the feature invalid.
 * - Forms without a single base date (`..` open ranges, `[...]` / `{...}` sets, `/` intervals,
 *   `X` unspecified digits) cannot be decided here: such a date is satisfied and `ambiguous`.
 */

export type DateCheck = { valid: boolean; ambiguous: boolean };

/** A date as the closed range of day keys (`year*10000 + month*100 + day`) that it may denote. */
export type DatePeriod = { lo: number; hi: number; precise: boolean };

const DATE_RE = /^(-?\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const QUALIFIED_RE = /^[~?%]?(-?\d{4}(?:-\d{2}(?:-\d{2})?)?)[~?%]?$/;
const EDTF_UNDECIDABLE_RE = /^[-\d.[\]{},/Xx~?% ]+$/;

const key = (year: number, month: number, day: number): number => year * 10000 + month * 100 + day;

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Parses a plain ISO date at year, month or day precision (trimmed); returns null for anything else. */
export function parseOhmDate(value: string): DatePeriod | null {
  const m = DATE_RE.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === undefined) return { lo: key(year, 1, 1), hi: key(year, 12, 31), precise: false };
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (m[3] === undefined) return { lo: key(year, month, 1), hi: key(year, month, daysInMonth(year, month)), precise: false };
  const day = Number(m[3]);
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { lo: key(year, month, day), hi: key(year, month, day), precise: true };
}

/** A tag value read for the validity check: a period, an EDTF form that cannot be decided, or junk. */
type Reading = { kind: 'period'; period: DatePeriod; qualified: boolean } | { kind: 'undecidable' } | { kind: 'invalid' };

function read(value: string): Reading {
  const plain = parseOhmDate(value);
  if (plain) return { kind: 'period', period: plain, qualified: false };
  const v = value.trim();
  const q = QUALIFIED_RE.exec(v);
  if (q && /[~?%]/.test(v)) {
    const base = parseOhmDate(q[1]!);
    return base ? { kind: 'period', period: { ...base, precise: false }, qualified: true } : { kind: 'invalid' };
  }
  if (EDTF_UNDECIDABLE_RE.test(v) && /\.\.|[[\]{}/Xx]/.test(v) && /\d/.test(v)) return { kind: 'undecidable' };
  return { kind: 'invalid' };
}

/** Whether a date tag value is parseable for {@link isValidOn} (plain ISO or a recognised EDTF form). */
export function isReadableDate(value: string): boolean {
  return read(value).kind !== 'invalid';
}

const INVALID: DateCheck = { valid: false, ambiguous: false };

/** Whether a feature with these tags exists on `isoDay` (a full, real `YYYY-MM-DD` date). */
export function isValidOn(tags: Record<string, string>, isoDay: string): DateCheck {
  const target = parseOhmDate(isoDay);
  if (!target?.precise) throw new Error(`isValidOn: target day must be a full YYYY-MM-DD date, got "${isoDay}"`);
  const day = target.lo;
  let ambiguous = false;

  const startRaw = tags['start_date'];
  if (startRaw === undefined) return INVALID;
  const start = read(startRaw);
  if (start.kind === 'invalid') return INVALID;
  if (start.kind === 'undecidable') ambiguous = true;
  else {
    if (start.period.lo > day) return INVALID;
    if (start.qualified || (!start.period.precise && start.period.hi >= day)) ambiguous = true;
  }

  const endRaw = tags['end_date'];
  if (endRaw !== undefined) {
    const end = read(endRaw);
    if (end.kind === 'invalid') return INVALID;
    if (end.kind === 'undecidable') ambiguous = true;
    else {
      if (end.period.hi < day) return INVALID;
      if (end.period.lo <= day) {
        // The end period reaches the day: a certain end on/before the day if precise, unknown otherwise.
        if (end.period.precise) return INVALID;
        ambiguous = true;
      }
      if (end.qualified) ambiguous = true;
    }
  }
  return { valid: true, ambiguous };
}
