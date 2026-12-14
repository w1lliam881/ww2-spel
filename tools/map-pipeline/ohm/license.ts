/**
 * License check for OpenHistoricalMap elements.
 *
 * OHM data is CC0 "except where otherwise noted … as noted in license=* tags on individual elements"
 * (https://www.openhistoricalmap.org/copyright). A missing `license` tag therefore means CC0. Only
 * the values on the allow-list below are accepted; everything else, including an empty value, is a
 * violation, and the map pipeline excludes the features that use it.
 */

export type LicenseViolation = { type: 'relation' | 'way'; id: number; license: string };

export const ALLOWED_LICENSES: ReadonlySet<string> = new Set(['cc0', 'cc0-1.0', 'pd', 'public domain']);

export function checkLicenseTags(elements: { type: string; id: number; tags?: Record<string, string> }[]): LicenseViolation[] {
  const violations: LicenseViolation[] = [];
  for (const el of elements) {
    if (el.type !== 'relation' && el.type !== 'way') continue;
    const license = el.tags?.['license'];
    if (license === undefined) continue;
    if (!ALLOWED_LICENSES.has(license.trim().toLowerCase())) violations.push({ type: el.type, id: el.id, license });
  }
  return violations;
}
