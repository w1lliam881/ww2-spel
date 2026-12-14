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

export type ScenarioBundle = {
  manifest: ScenarioManifest;
  sources: Record<SourceId, Source>;
  polities: Record<PolityId, PolityData>;
  regions: Record<RegionId, RegionData>;
  topology: unknown;
};

export const scenarioBundleSchema = z.strictObject({
  manifest: scenarioManifestSchema,
  sources: z.record(z.string(), sourceSchema),
  polities: z.record(z.string(), polityDataSchema),
  regions: z.record(z.string(), regionDataSchema),
  topology: z.unknown(),
});

export type ValidationIssue = { severity: 'error' | 'warning'; path: string; message: string };
