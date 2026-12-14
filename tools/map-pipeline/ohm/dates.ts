/**
 * Date validity of OpenHistoricalMap features.
 *
 * OHM `start_date` / `end_date` use ISO 8601 calendar dates at day, month or year precision
 * (`1936-01-01`, `1936-01`, `1936`), with negative years for BCE. A feature is valid on a day when
 * `start_date ≤ day < end_date`. A missing `end_date` means the feature is still valid; a missing or
 * unparseable `start_date` (or an unparseable `end_date`) makes it invalid.
 *
 * Imprecise dates are read as the period they name. A start is satisfied when the period begins on or
 * before the day; an end is satisfied when the period ends on or after the day. When such a period
 * contains the day itself, the outcome depends on information OHM does not have, so the feature is
 * kept and reported as `ambiguous` for the curation step to decide.
 */

export type DateCheck = { valid: boolean; ambiguous: boolean };

/** A date as the closed range of day keys (`year*10000 + month*100 + day`) that it may denote. */
export type DatePeriod = { lo: number; hi: number; precise: boolean };

const DATE_RE = /^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

const key = (year: number, month: number, day: number): number => year * 10000 + month * 100 + day;

/** Parses an OHM date at year, month or day precision; returns null for anything else. */
export function parseOhmDate(value: string): DatePeriod | null {
  const m = DATE_RE.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === undefined) return { lo: key(year, 1, 1), hi: key(year, 12, 31), precise: false };
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (m[3] === undefined) return { lo: key(year, month, 1), hi: key(year, month, 31), precise: false };
  const day = Number(m[3]);
  if (day < 1 || day > 31) return null;
  return { lo: key(year, month, day), hi: key(year, month, day), precise: true };
}

const INVALID: DateCheck = { valid: false, ambiguous: false };

/** Whether a feature with these tags exists on `isoDay` (a full `YYYY-MM-DD` date). */
export function isValidOn(tags: Record<string, string>, isoDay: string): DateCheck {
  const target = parseOhmDate(isoDay);
  if (!target?.precise) throw new Error(`isValidOn: target day must be a full YYYY-MM-DD date, got "${isoDay}"`);
  const day = target.lo;

  const startRaw = tags['start_date'];
  if (startRaw === undefined) return INVALID;
  const start = parseOhmDate(startRaw);
  if (!start || start.lo > day) return INVALID;
  let ambiguous = !start.precise && start.hi >= day;

  const endRaw = tags['end_date'];
  if (endRaw !== undefined) {
    const end = parseOhmDate(endRaw);
    if (!end || end.hi < day) return INVALID;
    if (end.lo <= day) {
      // The end period reaches the day: certain end on/before the day if precise, unknown otherwise.
      if (end.precise) return INVALID;
      ambiguous = true;
    }
  }
  return { valid: true, ambiguous };
}
