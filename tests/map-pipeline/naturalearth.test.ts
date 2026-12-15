// @vitest-environment node
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { dropReservoirs, filterAdmin0, filterAdmin1, filterLakes, sphericalAreaKm2 } from '../../tools/map-pipeline/naturalearth';

const square = (lon: number, lat: number, size: number, clockwise = false): Polygon => {
  const ring: [number, number][] = [
    [lon, lat],
    [lon + size, lat],
    [lon + size, lat + size],
    [lon, lat + size],
    [lon, lat],
  ];
  return { type: 'Polygon', coordinates: [clockwise ? ring.reverse() : ring] };
};
const feature = (geometry: Polygon, properties: Record<string, unknown>): Feature => ({ type: 'Feature', properties, geometry });

describe('sphericalAreaKm2', () => {
  it('a 1°×1° cell at the equator is about 12,364 km², whatever the ring winding', () => {
    expect(sphericalAreaKm2(feature(square(0, 0, 1), {}))).toBeCloseTo(12364, -1);
    expect(sphericalAreaKm2(feature(square(0, 0, 1, true), {}))).toBeCloseTo(12364, -1);
  });
});

describe('filterLakes', () => {
  it('keeps lakes of at least the threshold and drops smaller ones', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [feature(square(0, 0, 1), { name: 'big' }), feature(square(5, 0, 0.5, true), { name: 'small' }), feature(square(9, 0, 0.7), { name: 'mid' })],
    };
    // 0.5° cell ≈ 3,091 km²; 0.7° cell ≈ 6,059 km²
    expect(filterLakes(fc, 5000).features.map((f) => f.properties?.['name'])).toEqual(['big', 'mid']);
  });
});

describe('filterAdmin1', () => {
  it('keeps only features whose adm0_a3 is in the set', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: ['CHN', 'MNG', 'TWN', 'HKG', 'JPN'].map((a3) => feature(square(0, 0, 1), { adm0_a3: a3 })),
    };
    expect(filterAdmin1(fc, ['CHN', 'MNG', 'TWN']).features.map((f) => f.properties?.['adm0_a3'])).toEqual(['CHN', 'MNG', 'TWN']);
  });
});

describe('dropReservoirs (review I-4)', () => {
  it('drops features with featurecla Reservoir and lists their names, sorted', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        feature(square(0, 0, 1), { name: 'Lake Volta', featurecla: 'Reservoir' }),
        feature(square(2, 0, 1), { name: 'Lake Ladoga', featurecla: 'Lake' }),
        feature(square(4, 0, 1), { name: 'Bratsk Reservoir', featurecla: 'Reservoir' }),
        feature(square(6, 0, 1), { name: 'Alkali', featurecla: 'Alkaline Lake' }),
      ],
    };
    const { kept, dropped } = dropReservoirs(fc);
    expect(kept.features.map((f) => f.properties?.['name'])).toEqual(['Lake Ladoga', 'Alkali']);
    expect(dropped).toEqual(['Bratsk Reservoir', 'Lake Volta']);
  });
});

describe('filterAdmin0', () => {
  it('keeps only features whose ADM0_A3 is in the set (Natural Earth admin-0 uses upper-case keys)', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: ['NAM', 'ZAF', 'TGO', 'GHA', 'PNG'].map((a3) => feature(square(0, 0, 1), { ADM0_A3: a3 })),
    };
    expect(filterAdmin0(fc, ['NAM', 'PNG', 'TGO']).features.map((f) => f.properties?.['ADM0_A3'])).toEqual(['NAM', 'TGO', 'PNG']);
  });
});
