/**
 * Curation rules: the reviewable, sourced edits that turn the OHM snapshot into game regions.
 * `applyRules` (curate/applyRules.ts) validates every rule list with {@link parseRules}.
 */
import { z } from 'zod';
import { sourceIdSchema } from '../../../src/content/schema/fact';
import { polityIdSchema } from '../../../src/content/schema/polity';
import { regionIdSchema } from '../../../src/content/schema/region';

/** The widest ring gap `closeRings` may bridge (ruling R24). */
export const MAX_CLOSE_RINGS_GAP_KM = 1;
/** The longest dangling spur `closeRings` may trim (ruling R28). */
export const MAX_CLOSE_RINGS_SPUR_KM = 1;

const sources = z.array(sourceIdSchema).min(1, 'cite at least one source');
const text = z.string().trim().min(1, 'must not be empty');
const ohmRelation = z.number().int().positive();
const lon = z.number().min(-180).max(180);
const lat = z.number().min(-90).max(90);
const lonLat = z.tuple([lon, lat]);

const assign = z.strictObject({ op: z.literal('assign'), ohmRelation, polity: polityIdSchema, sources, note: text.optional() });

const drop = z.strictObject({ op: z.literal('drop'), ohmRelation, reason: text, sources });

const closeRings = z.strictObject({
  op: z.literal('closeRings'),
  ohmRelation,
  /** The widest gap between two ring ends that may be joined; 0 allows none. */
  maxGapKm: z.number().min(0).max(MAX_CLOSE_RINGS_GAP_KM),
  /** The longest dangling way (dead-end overshoot) that may be trimmed; 0 allows none. */
  maxSpurKm: z.number().min(0).max(MAX_CLOSE_RINGS_SPUR_KM),
  sources,
  note: text,
});

const splitParts = z
  .strictObject({
    op: z.literal('splitParts'),
    polity: polityIdSchema,
    /** [minLon, minLat, maxLon, maxLat]; a part moves when its centroid is inside (edges included). */
    bbox: z.tuple([lon, lat, lon, lat]),
    newPolity: polityIdSchema,
    sources,
  })
  .refine((r) => r.bbox[0] < r.bbox[2] && r.bbox[1] < r.bbox[3], { message: 'bbox must be [minLon, minLat, maxLon, maxLat] with min < max', path: ['bbox'] })
  .refine((r) => r.polity !== r.newPolity, { message: 'newPolity must differ from polity', path: ['newPolity'] });

const subtract = z
  .strictObject({ op: z.literal('subtract'), from: polityIdSchema, minus: z.array(polityIdSchema).min(1), reason: text })
  .refine((r) => !r.minus.includes(r.from), { message: 'a polity cannot be subtracted from itself', path: ['minus'] });

const zoneGeometry = z.union([
  z.strictObject({
    overlapOf: z.tuple([polityIdSchema, polityIdSchema]).refine(([a, b]) => a !== b, { message: 'overlapOf needs two different polities' }),
  }),
  z.strictObject({ gapNear: lonLat }),
  z.strictObject({ file: text }),
]);

const zone = z.strictObject({
  op: z.literal('zone'),
  id: regionIdSchema,
  kind: z.enum(['disputed_zone', 'undefined_zone']),
  geometry: zoneGeometry,
  owner: polityIdSchema.nullable(),
  controller: polityIdSchema.nullable(),
  claims: z.array(polityIdSchema),
  sources,
  note: text,
});

const assignGap = z.strictObject({ op: z.literal('assignGap'), near: lonLat, polity: polityIdSchema, sources, note: text });

const carve = z
  .strictObject({
    op: z.literal('carve'),
    from: polityIdSchema,
    polity: polityIdSchema,
    /** Natural Earth admin-1 `adm1_code` values, e.g. `CHN-1756` (Xinjiang). */
    admin1: z.array(text).min(1),
    extraFile: text.optional(),
    boundaryBasis: z.literal('approximate'),
    sources,
    note: text,
  })
  .refine((r) => r.from !== r.polity, { message: 'polity must differ from from', path: ['polity'] });

export const ruleSchema = z.discriminatedUnion('op', [assign, drop, closeRings, splitParts, subtract, zone, assignGap, carve]);
export const rulesSchema = z.array(ruleSchema);

export type Rule = z.infer<typeof ruleSchema>;
export type RuleOp = Rule['op'];

/** `rules[3].geometry.overlapOf[1]` style path for an issue. */
function issuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, k) => (typeof k === 'number' ? `${acc}[${k}]` : `${acc}.${String(k)}`), 'rules');
}

/** Validates a rule list; throws one error listing every problem with its path. */
export function parseRules(input: unknown): Rule[] {
  const result = rulesSchema.safeParse(input);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  ${issuePath(i.path)}: ${i.message}`);
  throw new Error(`invalid rules:\n${lines.join('\n')}`);
}
