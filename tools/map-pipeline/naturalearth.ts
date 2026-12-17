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

/** Keeps admin-0 features whose `ADM0_A3` (Natural Earth's admin-0 code; upper-case key in that layer) is in `codes`. */
export function filterAdmin0(fc: FeatureCollection, codes: readonly string[]): FeatureCollection {
  const keep = new Set(codes);
  return { ...fc, features: fc.features.filter((f) => keep.has(String(f.properties?.['ADM0_A3']))) };
}

/** Keeps admin-1 features whose `adm0_a3` (Natural Earth's ISO-like country code) is in `codes`. */
export function filterAdmin1(fc: FeatureCollection, codes: readonly string[]): FeatureCollection {
  const keep = new Set(codes);
  return { ...fc, features: fc.features.filter((f) => keep.has(String(f.properties?.['adm0_a3']))) };
}

/**
 * Drops lakes whose `featurecla` is `Reservoir`. The 1936 map must not show water bodies created
 * later, and Natural Earth's large reservoirs are mostly post-1936 (Rybinsk 1941, Kuybyshev 1955,
 * Bratsk and Vilyuy 1960s, Volta 1965, Smallwood and Sobradinho 1970s). Natural Earth has no fill
 * date, so all reservoirs are dropped; the dropped names are returned for provenance.
 */
export function dropReservoirs(fc: FeatureCollection): { kept: FeatureCollection; dropped: string[] } {
  const isReservoir = (f: Feature): boolean => f.properties?.['featurecla'] === 'Reservoir';
  const dropped = fc.features
    .filter(isReservoir)
    .map((f) => String(f.properties?.['name'] ?? ''))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { kept: { ...fc, features: fc.features.filter((f) => !isReservoir(f)) }, dropped };
}
