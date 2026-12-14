/**
 * Pure filters for the pinned Natural Earth inputs.
 *
 * Lake areas are spherical: d3-geo `geoArea` (steradians on the unit sphere) × R², with
 * R = 6371.0088 km (the IUGG mean Earth radius). `geoArea` follows d3's winding convention, so a ring
 * wound the other way yields the complement (4π − a); lakes are far smaller than a hemisphere, so the
 * smaller of a and 4π − a is the lake's area whatever the source winding.
 */
import type { Feature, FeatureCollection } from 'geojson';
import { geoArea } from 'd3-geo';

export const EARTH_RADIUS_KM = 6371.0088;

export function sphericalAreaKm2(feature: Feature): number {
  const sr = geoArea(feature);
  return Math.min(sr, 4 * Math.PI - sr) * EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}

/** Keeps features whose spherical area is at least `minKm2`. */
export function filterLakes(fc: FeatureCollection, minKm2: number): FeatureCollection {
  return { ...fc, features: fc.features.filter((f) => sphericalAreaKm2(f) >= minKm2) };
}

/** Keeps admin-1 features whose `adm0_a3` (Natural Earth's ISO-like country code) is in `codes`. */
export function filterAdmin1(fc: FeatureCollection, codes: readonly string[]): FeatureCollection {
  const keep = new Set(codes);
  return { ...fc, features: fc.features.filter((f) => keep.has(String(f.properties?.['adm0_a3']))) };
}
