import { z } from 'zod';
import { localizedTextSchema, sourceIdSchema } from './fact';
import { polityIdSchema } from './polity';

export const REGION_ID_PATTERN = /^R_[A-Z0-9_]+$/;
export const regionIdSchema = z.string().regex(REGION_ID_PATTERN);
export type RegionId = string;

export const regionDataSchema = z.strictObject({
  id: regionIdSchema,
  kind: z.enum(['territory', 'disputed_zone', 'undefined_zone']),
  /** Geographic name (e.g. 'Gran Chaco'); a region is never a polity. */
  geoName: localizedTextSchema.optional(),
  owner: polityIdSchema.nullable(),
  controller: polityIdSchema.nullable(),
  claims: z.array(polityIdSchema),
  boundaryBasis: z.enum(['historical', 'approximate', 'constructed']),
  sources: z.array(sourceIdSchema),
  note: z.string().optional(),
});
export type RegionData = z.infer<typeof regionDataSchema>;
