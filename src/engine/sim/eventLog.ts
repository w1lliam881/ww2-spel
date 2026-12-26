import type { EventEntry } from '../core/types';

/** Retention rule: the event log keeps the newest `EVENT_LOG_MAX` entries; the oldest are dropped first. */
export const EVENT_LOG_MAX = 5000;

/**
 * Appends a frozen copy of `e` to `log` in place, stamping the next `seq` (one past the newest entry,
 * or 0) and `tick`. Entries are frozen because successive states share them (see `advance`).
 */
export function appendEvent(log: EventEntry[], tick: number, e: Omit<EventEntry, 'seq' | 'tick'>): void {
  const last = log[log.length - 1];
  log.push(
    Object.freeze({
      seq: last ? last.seq + 1 : 0,
      tick,
      type: e.type,
      subjects: Object.freeze([...e.subjects]) as string[],
      factors: Object.freeze(e.factors.map((f) => Object.freeze({ ...f }))) as EventEntry['factors'],
      effects: Object.freeze(e.effects.map((x) => Object.freeze({ ...x }))) as EventEntry['effects'],
    }),
  );
}

/** Drops the oldest entries in place until at most `EVENT_LOG_MAX` remain. */
export function trimEventLog(log: EventEntry[]): void {
  if (log.length > EVENT_LOG_MAX) log.splice(0, log.length - EVENT_LOG_MAX);
}
