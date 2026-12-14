import { z } from 'zod';

export const CONFIDENCES = ['verified', 'estimated', 'gameplay', 'unknown'] as const;
export const confidenceSchema = z.enum(CONFIDENCES);
export type Confidence = z.infer<typeof confidenceSchema>;

export const SOURCE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const sourceIdSchema = z.string().regex(SOURCE_ID_PATTERN);
export type SourceId = string;

/** Wikidata item id, e.g. `Q183`. */
export const QID_PATTERN = /^Q[1-9][0-9]*$/;
export const qidSchema = z.string().regex(QID_PATTERN);

export const localizedTextSchema = z.strictObject({ en: z.string(), sv: z.string().optional() });
export type LocalizedText = { en: string; sv?: string };

/** A historical value with its sources and confidence. `value` is null exactly when confidence is 'unknown'. */
export type Fact<T> = { value: T | null; confidence: Confidence; sources: SourceId[]; note?: string };

/** Shape of a Fact; the confidence rules (source counts, notes) are enforced by `validateBundle`. */
export function factSchema<T extends z.ZodType>(value: T) {
  return z.strictObject({
    value: value.nullable(),
    confidence: confidenceSchema,
    sources: z.array(sourceIdSchema),
    note: z.string().optional(),
  });
}
