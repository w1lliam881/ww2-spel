import { computeMarkers, needsMarker } from '../../../src/ui/map/markers';

describe('needsMarker', () => {
  it('is true below 12 px² and false from 12', () => {
    expect(needsMarker(11.9)).toBe(true);
    expect(needsMarker(12)).toBe(false);
  });
});

describe('computeMarkers', () => {
  const project = (lon: number, lat: number): [number, number] => [lon * 10, -lat * 10];

  it('places small polities at their projected capital, else at their largest region centroid', () => {
    const markers = computeMarkers({
      polityIds: ['BIG', 'CAP', 'NOCAP', 'NONE'],
      regions: [
        { id: 'R_BIG', owner: 'BIG', area: 500, centroid: [1, 1] },
        { id: 'R_CAP', owner: 'CAP', area: 3, centroid: [2, 2] },
        { id: 'R_NOCAP_1', owner: 'NOCAP', area: 2, centroid: [3, 3] },
        { id: 'R_NOCAP_2', owner: 'NOCAP', area: 4, centroid: [4, 4] },
      ],
      capitals: { CAP: { lon: 1, lat: 2 }, BIG: { lon: 0, lat: 0 } },
      project,
    });
    expect(markers).toEqual([
      { polity: 'CAP', x: 10, y: -20 },
      { polity: 'NOCAP', x: 4, y: 4 },
    ]);
  });

  it('marks a polity without regions only when its capital is known', () => {
    const markers = computeMarkers({
      polityIds: ['VAT', 'GHOST'],
      regions: [],
      capitals: { VAT: { lon: 12.45, lat: 41.9 } },
      project,
    });
    expect(markers).toEqual([{ polity: 'VAT', x: 124.5, y: -419 }]);
  });

  it('skips a capital the projection cannot place', () => {
    const markers = computeMarkers({
      polityIds: ['FAR'],
      regions: [{ id: 'R_FAR', owner: 'FAR', area: 1, centroid: [7, 8] }],
      capitals: { FAR: { lon: 0, lat: -80 } },
      project: () => null,
    });
    expect(markers).toEqual([{ polity: 'FAR', x: 7, y: 8 }]);
  });
});
