import type { ScenarioBundle, ValidationIssue } from './schema';
import { SOURCE_ID_PATTERN, scenarioBundleSchema } from './schema';
import { checkText } from './validate/facts';
import { Issues } from './validate/issues';
import { checkPolities } from './validate/polities';
import { checkRegions } from './validate/regions';

/**
 * Cross-reference and confidence rules for a bundle whose shape is already valid.
 * Never throws; returns every problem found.
 */
export function validateBundle(b: ScenarioBundle): ValidationIssue[] {
  const out = new Issues();
  checkManifest(out, b);
  checkSources(out, b);
  checkPolities(out, b);
  checkRegions(out, b);
  return out.list;
}

function checkManifest(out: Issues, b: ScenarioBundle): void {
  checkText(out, 'manifest.title', b.manifest.title);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.manifest.startDate)) out.error('manifest.startDate', 'startDate must be YYYY-MM-DD');
}

function checkSources(out: Issues, b: ScenarioBundle): void {
  for (const [key, s] of Object.entries(b.sources)) {
    const base = `sources.${key}`;
    if (s.id !== key) out.error(`${base}.id`, `source key "${key}" differs from its id "${s.id}"`);
    if (!SOURCE_ID_PATTERN.test(key)) out.error(`${base}.id`, `source id "${key}" must match ${SOURCE_ID_PATTERN}`);
    if (s.redistributed && s.license?.commercialUse !== 'allowed') {
      out.error(`${base}.license`, "a redistributed source needs a license with commercialUse 'allowed'");
    }
  }
}

/** Zod shape validation of raw JSON; zod errors become issues with dotted paths. */
export function parseBundle(raw: unknown): { bundle?: ScenarioBundle; issues: ValidationIssue[] } {
  const result = scenarioBundleSchema.safeParse(raw);
  if (result.success) return { bundle: result.data, issues: [] };
  return {
    issues: result.error.issues.map((i) => ({
      severity: 'error' as const,
      path: i.path.map(String).join('.'),
      message: i.message,
    })),
  };
}
