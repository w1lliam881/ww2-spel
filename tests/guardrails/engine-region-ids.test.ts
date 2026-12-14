import { findRegionIdViolations, scanEngineForRegionIds } from './engine-region-ids';

it('engine code never builds a region id from a polity id', () => {
  expect(scanEngineForRegionIds()).toEqual([]);
});

it('detects each planted pattern', () => {
  const planted = [
    'const id = `R_${polity}`;',
    'const id = `Region:R_${polity}`;',
    "const id = 'R_' + polity;",
    'const id = "R_" + polity;',
    'const id = `R_` + polity;',
    "const id = 'R_'.concat(polity);",
  ];
  for (const line of planted) {
    expect(findRegionIdViolations(line), line).toHaveLength(1);
  }
});

it('accepts clean code', () => {
  expect(findRegionIdViolations("const id = region.id; const s = 'R_A';")).toEqual([]);
});
