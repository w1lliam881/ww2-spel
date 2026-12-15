import { z } from 'zod';
import { sourceIdSchema } from './fact';

export const SOURCE_KINDS = ['dataset', 'primary', 'scholarly', 'reference', 'wikimedia'] as const;
export const COMMERCIAL_USE = ['allowed', 'not_allowed', 'unclear'] as const;

export const sourceSchema = z.strictObject({
  id: sourceIdSchema,
  title: z.string(),
  author: z.string().optional(),
  publisher: z.string().optional(),
  year: z.number().int().optional(),
  url: z.string().optional(),
  kind: z.enum(SOURCE_KINDS),
  /** True if we ship data derived from this source. */
  redistributed: z.boolean(),
  license: z
    .strictObject({
      name: z.string(),
      url: z.string(),
      verifiedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      evidence: z.string(),
      commercialUse: z.enum(COMMERCIAL_USE),
    })
    .optional(),
  /** The date a web source was read, as YYYY-MM-DD (ruling R33); it must be a real calendar date. */
  accessed: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, 'not a calendar date')
    .optional(),
  /** Text for the credits screen. */
  credit: z.string().optional(),
});
export type Source = z.infer<typeof sourceSchema>;
