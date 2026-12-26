import { z } from 'zod';
import { factSchema, localizedTextSchema, qidSchema } from './fact';

export const POLITY_ID_PATTERN = /^[A-Z][A-Z0-9_]{1,15}$/;
export const polityIdSchema = z.string().regex(POLITY_ID_PATTERN);
export type PolityId = string;

export const LEGAL_STATUSES = [
  'sovereign_state',
  'partially_recognised_state',
  'unrecognised_state',
  'protected_state',
  'colony',
  'protectorate',
  'mandate',
  'condominium',
  'leased_territory',
  'integral_part',
  'free_city',
  'international_zone',
  'autonomous_regime',
] as const;
export const legalStatusSchema = z.enum(LEGAL_STATUSES);
export type LegalStatus = z.infer<typeof legalStatusSchema>;

export const RELATIONSHIP_TYPES = [
  'overlord',
  'personal_union',
  'external_relations_conducted_by',
  'external_relations_guided_by',
  'sovereignty_claimed_by',
  'client_of',
  'nominal_authority_of',
] as const;
export const relationshipTypeSchema = z.enum(RELATIONSHIP_TYPES);
export type RelationshipType = z.infer<typeof relationshipTypeSchema>;

export const polityRelationshipSchema = z.strictObject({
  type: relationshipTypeSchema,
  with: polityIdSchema,
  fact: factSchema(z.literal(true)),
  note: z.string().optional(),
});
export type PolityRelationship = z.infer<typeof polityRelationshipSchema>;

export const deFactoStatusSchema = z.enum(['independent', 'autonomous', 'dependent']);
export type DeFactoStatus = z.infer<typeof deFactoStatusSchema>;

/** Gameplay, deliberately not a Fact. */
export const playabilitySchema = z.strictObject({ playable: z.boolean(), rationale: z.string() });
export type Playability = z.infer<typeof playabilitySchema>;

export const WORLD_AREAS = [
  'europe',
  'middle_east',
  'africa',
  'asia',
  'oceania',
  'north_america',
  'central_america_caribbean',
  'south_america',
] as const;
export const worldAreaSchema = z.enum(WORLD_AREAS);
export type WorldArea = z.infer<typeof worldAreaSchema>;

export const REGIME_CATEGORIES = [
  'liberal_democracy',
  'constitutional_monarchy',
  'authoritarian',
  'fascist',
  'communist',
  'absolute_monarchy',
  'military_regime',
  'colonial_administration',
  'other',
] as const;
export const regimeCategorySchema = z.enum(REGIME_CATEGORIES);
export type RegimeCategory = z.infer<typeof regimeCategorySchema>;

export const personRefSchema = z.strictObject({
  name: z.string(),
  title: localizedTextSchema,
  wikidata: qidSchema.optional(),
});
export type PersonRef = z.infer<typeof personRefSchema>;

export const polityDataSchema = z.strictObject({
  id: polityIdSchema,
  name: localizedTextSchema,
  aliases: z.array(z.string()),
  officialName: factSchema(localizedTextSchema),
  legalStatus: factSchema(legalStatusSchema),
  deFactoStatus: factSchema(deFactoStatusSchema),
  recognition: factSchema(localizedTextSchema),
  relationships: z.array(polityRelationshipSchema),
  playability: playabilitySchema,
  area: worldAreaSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  wikidata: qidSchema.optional(),
  capital: factSchema(z.strictObject({ name: localizedTextSchema, lon: z.number(), lat: z.number() })),
  headOfState: factSchema(personRefSchema),
  headOfGovernment: factSchema(personRefSchema),
  governmentDescription: factSchema(localizedTextSchema),
  /** Gameplay classification: its confidence must be 'gameplay' (or 'unknown'). */
  regimeCategory: factSchema(regimeCategorySchema),
  population: factSchema(z.number()),
  /**
   * Compound annual growth 1930 → 1936 in parts per million, derived offline from Maddison
   * (`npm run research:maddison`); unknown when either year is missing, never interpolated.
   */
  populationGrowth: factSchema(z.strictObject({ annualPpm: z.number().int(), fromYear: z.literal(1930), toYear: z.literal(1936) })),
  gdpPerCapita: factSchema(z.strictObject({ amount: z.number(), unit: z.string() })),
});
export type PolityData = z.infer<typeof polityDataSchema>;
