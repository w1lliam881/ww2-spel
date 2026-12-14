import { findRegionIdViolations, scanEngineForRegionIds } from './engine-region-ids';

it('engine code never builds a region id from a polity id', () => {
  expect(scanEngineForRegionIds()).toEqual([]);
});

it('detects each planted pattern', () => {
  for (const line of ['const id = `R_${polity}`;', "const id = 'R_' + polity;", 'const id = "R_" + polity;']) {
    expect(findRegionIdViolations(line), line).toHaveLength(1);
  }
});

it('accepts clean code', () => {
  expect(findRegionIdViolations("const id = region.id; const s = 'R_A';")).toEqual([]);
});
