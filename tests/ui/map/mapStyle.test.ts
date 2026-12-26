import { loadDataBundle } from '../../../tools/data/validate-data';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { createInitialState } from '../../../src/engine';
import type { RegionState } from '../../../src/engine/core/types';
import { parseBundle } from '../../../src/content/validate';
import { minimalBundle, pol } from '../../content/fixtures/minimalBundle';
import { fillFor, mixTowardWhite, NO_OWNER_FILL } from '../../../src/ui/map/mapStyle';

const bundle = loadDataBundle();
const state = createInitialState(toScenarioInput(bundle), { playerPolity: null, seed: 1 });

function regionOwnedBy(owner: string): RegionState {
  const r = Object.values(state.regions).find((x) => x.owner === owner && x.kind === 'territory');
  if (!r) throw new Error(`no region owned by ${owner}`);
  return r;
}

describe('fillFor', () => {
  it('fills a playable owner with its own color (GER)', () => {
    expect(bundle.polities.GER?.playability.playable).toBe(true);
    expect(fillFor(regionOwnedBy('GER'), state, bundle.polities)).toBe(bundle.polities.GER?.color);
  });

  it('fills the colony KEN with the GBR color mixed 45% toward white', () => {
    expect(bundle.polities.KEN?.playability.playable).toBe(false);
    expect(bundle.polities.GBR?.color).toBe('#b85451');
    // 0xb8 + (255 - 0xb8) * 0.45 = 215.95 → d8; 0x54 → 160.95 → a1; 0x51 → 159.3 → 9f
    expect(fillFor(regionOwnedBy('KEN'), state, bundle.polities)).toBe('#d8a19f');
  });

  it('fills a disputed zone with the hatch pattern', () => {
    const r = state.regions.R_DISPUTED_CHACO;
    expect(r?.kind).toBe('disputed_zone');
    expect(fillFor(r!, state, bundle.polities)).toBe('url(#hatch-disputed)');
  });

  it('fills an undefined zone and an ownerless territory with the neutral fill', () => {
    const r = state.regions.R_UNDEF_OMAN_CENTRAL;
    expect(r?.kind).toBe('undefined_zone');
    expect(fillFor(r!, state, bundle.polities)).toBe('#c8c4b8');
    const ownerless: RegionState = { id: 'R_X', kind: 'territory', owner: null, controller: null, claims: [] };
    expect(fillFor(ownerless, state, bundle.polities)).toBe(NO_OWNER_FILL);
    expect(NO_OWNER_FILL).toBe('#c8c4b8');
  });

  it('mixes channels and rounds', () => {
    expect(mixTowardWhite('#000000', 0.45)).toBe('#737373');
    expect(mixTowardWhite('#ffffff', 0.45)).toBe('#ffffff');
  });
});

it('relies on polity colours being #rrggbb, which the schema enforces', () => {
  for (const bad of ['#abc', 'red', '#12345g']) {
    const b = minimalBundle();
    pol(b, 'AAA').color = bad;
    expect(parseBundle(b).issues.some((i) => i.path.includes('color')), bad).toBe(true);
  }
  for (const p of Object.values(bundle.polities)) expect(p.color).toMatch(/^#[0-9a-fA-F]{6}$/);
});
