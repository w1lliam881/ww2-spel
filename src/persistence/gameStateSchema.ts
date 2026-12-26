/**
 * Strict zod schema of GameState v1, mirroring docs/architecture/gamestate-v1.md (the authority).
 * It checks the shape and the documented invariants of an untrusted state, so that a loaded state
 * behaves like one built by `createInitialState` and `advance`.
 *
 * `polities` and `regions` are checked by hand rather than with `z.record`: zod's record output is
 * built by assignment, which drops an own `__proto__` key (JSON.parse creates one) instead of
 * rejecting it. Their key order is never checked; only that their keys are exactly the id lists.
 */
import { z } from 'zod';
import { legalStatusSchema } from '../content/schema/polity';
import { regionDataSchema } from '../content/schema/region';
import { compareIds, EVENT_LOG_MAX, parseIsoDate, type GameState } from '../engine';
import type { Command, CommandLogEntry, Effect, EventEntry, Factor, Modifier, PolityState, RegionState } from '../engine';

const RESERVED_IDS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
/** A canonical array index: JS orders such keys numerically, not by code units. */
const INTEGER_LIKE = /^(?:0|[1-9][0-9]*)$/;
/** Exclusive bound of `populationRemainder` (person × ppm / 12, below one person a year at 1 ppm). */
const REMAINDER_BOUND = 12_000_000;

const entityId = z
  .string()
  .min(1)
  .refine((id) => !RESERVED_IDS.has(id), 'reserved id')
  .refine((id) => !INTEGER_LIKE.test(id), 'integer-like id');

/** Sorted by UTF-16 code units and unique. */
const sortedIds = z
  .array(entityId)
  .refine((ids) => ids.every((id, i) => i === 0 || compareIds(ids[i - 1]!, id) < 0), 'must be sorted and unique');

const int = z.int();
const nonNegativeInt = z.int().min(0);
const isoDate = z.string().refine((d) => {
  try {
    parseIsoDate(d);
    return true;
  } catch {
    return false;
  }
}, 'not a real YYYY-MM-DD date');

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * An ordinary object of `value`s keyed by entity id. Reserved keys are rejected before any assignment,
 * so the output is an ordinary object whose own keys are exactly the input's.
 */
function idRecord<T extends z.ZodType>(value: T) {
  return z.unknown().transform((input, ctx): Record<string, z.output<T>> => {
    if (!isPlainObject(input)) {
      ctx.addIssue({ code: 'custom', message: 'expected an object keyed by id' });
      return z.NEVER;
    }
    const out: Record<string, z.output<T>> = {};
    for (const key of Object.keys(input)) {
      if (RESERVED_IDS.has(key)) {
        ctx.addIssue({ code: 'custom', message: `reserved key ${key}`, path: [key] });
        continue;
      }
      const parsed = value.safeParse(input[key]);
      if (parsed.success) out[key] = parsed.data;
      else for (const issue of parsed.error.issues) ctx.addIssue({ ...issue, path: [key, ...issue.path] } as z.core.$ZodRawIssue);
    }
    return out;
  });
}

const polityStateSchema = z
  .strictObject({
    id: entityId,
    legalStatus: legalStatusSchema.nullable(),
    overlords: z.array(z.string()),
    playable: z.boolean(),
    population: nonNegativeInt.nullable(),
    populationGrowthPpm: int.nullable(),
    populationRemainder: int.gt(-REMAINDER_BOUND).lt(REMAINDER_BOUND),
  })
  .refine((p) => (p.population === null) === (p.populationGrowthPpm === null), 'population and growth must be null together')
  .refine((p) => p.population !== null || p.populationRemainder === 0, 'remainder must be 0 when not simulated');

const regionStateSchema = z.strictObject({
  id: entityId,
  kind: regionDataSchema.shape.kind,
  owner: z.string().nullable(),
  controller: z.string().nullable(),
  claims: z.array(z.string()),
});

const modifierSchema = z.strictObject({
  id: z.string(),
  target: z.string(),
  stat: z.string(),
  op: z.enum(['add', 'mul']),
  value: int,
  source: z.string(),
  expires: int.nullable(),
});

const factorSchema = z.strictObject({ id: z.string(), value: z.number(), source: z.string() });
const effectSchema = z.strictObject({ target: z.string(), stat: z.string(), from: z.number(), to: z.number() });
const eventEntrySchema = z.strictObject({
  seq: nonNegativeInt,
  tick: int.min(1),
  type: z.string(),
  subjects: z.array(z.string()),
  factors: z.array(factorSchema),
  effects: z.array(effectSchema),
});

const commandSchema = z.strictObject({ type: z.literal('debug.mark'), issuer: z.string(), label: z.string() });
const commandLogEntrySchema = z.strictObject({ tick: int.min(1), command: commandSchema });

export const gameStateSchema = z
  .strictObject({
    formatVersion: z.literal(1),
    scenarioId: z.string(),
    dataVersion: z.string(),
    seed: nonNegativeInt.max(2 ** 32 - 1),
    tick: nonNegativeInt,
    date: isoDate,
    playerPolity: z.string().nullable(),
    polityIds: sortedIds,
    regionIds: sortedIds,
    polities: idRecord(polityStateSchema),
    regions: idRecord(regionStateSchema),
    modifiers: z.array(modifierSchema),
    eventLog: z.array(eventEntrySchema).max(EVENT_LOG_MAX),
    commandLog: z.array(commandLogEntrySchema),
  })
  .superRefine((s, ctx) => {
    const fail = (message: string, ...path: (string | number)[]) => ctx.addIssue({ code: 'custom', message, path });

    const checkKeys = (name: 'polities' | 'regions', ids: string[], records: Record<string, { id: string }>) => {
      if (Object.keys(records).length !== ids.length || !ids.every((id) => Object.hasOwn(records, id))) {
        fail(`keys must be exactly the ids of ${name === 'polities' ? 'polityIds' : 'regionIds'}`, name);
        return;
      }
      for (const id of ids) if (records[id]!.id !== id) fail('id must equal its key', name, id, 'id');
    };
    checkKeys('polities', s.polityIds, s.polities);
    checkKeys('regions', s.regionIds, s.regions);

    const isPolity = (id: string) => Object.hasOwn(s.polities, id);
    if (s.playerPolity !== null && !(isPolity(s.playerPolity) && s.polities[s.playerPolity]!.playable)) {
      fail('must be a playable polity', 'playerPolity');
    }
    for (const id of s.polityIds) {
      const p = s.polities[id];
      p?.overlords.forEach((o, i) => isPolity(o) || fail('unknown polity', 'polities', id, 'overlords', i));
    }
    for (const id of s.regionIds) {
      const r = s.regions[id];
      if (!r) continue;
      if (r.owner !== null && !isPolity(r.owner)) fail('unknown polity', 'regions', id, 'owner');
      if (r.controller !== null && !isPolity(r.controller)) fail('unknown polity', 'regions', id, 'controller');
      r.claims.forEach((c, i) => isPolity(c) || fail('unknown polity', 'regions', id, 'claims', i));
    }

    s.modifiers.forEach((m, i) => {
      if (i > 0 && compareIds(s.modifiers[i - 1]!.id, m.id) >= 0) fail('must be sorted by unique id', 'modifiers', i, 'id');
      if (m.expires !== null && m.expires <= s.tick) fail('must expire after the current tick', 'modifiers', i, 'expires');
    });

    s.eventLog.forEach((e, i) => {
      const prev = s.eventLog[i - 1];
      if (prev && e.seq !== prev.seq + 1) fail('must be one more than the previous seq', 'eventLog', i, 'seq');
      if (e.tick > s.tick || (prev && e.tick < prev.tick)) fail('must not decrease or lie after the state tick', 'eventLog', i, 'tick');
    });
    s.commandLog.forEach((c, i) => {
      const prev = s.commandLog[i - 1];
      if (c.tick > s.tick || (prev && c.tick < prev.tick)) fail('must not decrease or lie after the state tick', 'commandLog', i, 'tick');
    });
  });

// Compile-time check that the schema follows the types: its output is a `GameState`, and every object
// in it has exactly the keys of the matching type. (Its value domains may be narrower, e.g. legalStatus.)
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type GameStateSchemaMatchesTypes = [
  Assert<z.output<typeof gameStateSchema> extends GameState ? true : false>,
  Assert<Exact<keyof z.output<typeof gameStateSchema>, keyof GameState>>,
  Assert<Exact<keyof z.output<typeof polityStateSchema>, keyof PolityState>>,
  Assert<Exact<keyof z.output<typeof regionStateSchema>, keyof RegionState>>,
  Assert<Exact<z.output<typeof modifierSchema>, Modifier>>,
  Assert<Exact<z.output<typeof eventEntrySchema>, EventEntry>>,
  Assert<Exact<z.output<typeof factorSchema>, Factor>>,
  Assert<Exact<z.output<typeof effectSchema>, Effect>>,
  Assert<Exact<z.output<typeof commandLogEntrySchema>, CommandLogEntry>>,
  Assert<Exact<z.output<typeof commandSchema>, Command>>,
];
