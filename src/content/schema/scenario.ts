import { z } from 'zod';
import { localizedTextSchema } from './fact';
import type { PolityData, PolityId } from './polity';
import { polityDataSchema } from './polity';
import type { RegionData, RegionId } from './region';
import { regionDataSchema } from './region';
import type { Source } from './source';
import { sourceSchema } from './source';
import type { SourceId } from './fact';

export const scenarioManifestSchema = z.strictObject({
  id: z.string(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dataVersion: z.string(),
  title: localizedTextSchema,
});
export type ScenarioManifest = z.infer<typeof scenarioManifestSchema>;

/**
 * A credit line the map data requires, from the OHM snapshot's provenance (license-policy rules).
 * `displayOnMap` lines must be visible at the foot of the map; all of them go on the credits screen.
 */
export const mapAttributionSchema = z.strictObject({
  ruleId: z.string(),
  licenseId: z.string(),
  text: z.string(),
  displayOnMap: z.boolean(),
  verified: z.boolean(),
});
export type MapAttribution = z.infer<typeof mapAttributionSchema>;

export type ScenarioBundle = {
  manifest: ScenarioManifest;
  sources: Record<SourceId, Source>;
  polities: Record<PolityId, PolityData>;
  regions: Record<RegionId, RegionData>;
  topology: unknown;
  /** Added by build:data from the OHM provenance; absent in data/ itself. */
  attributions?: MapAttribution[];
};

export const scenarioBundleSchema = z.strictObject({
  manifest: scenarioManifestSchema,
  sources: z.record(z.string(), sourceSchema),
  polities: z.record(z.string(), polityDataSchema),
  regions: z.record(z.string(), regionDataSchema),
  topology: z.unknown(),
  attributions: z.array(mapAttributionSchema).optional(),
});

export type ValidationIssue = { severity: 'error' | 'warning'; path: string; message: string };
