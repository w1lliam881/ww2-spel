import type { GameState } from '../../core/types';
import type { SystemDef } from '../../sim/systems';
import { POPULATION_VARIATION_PPM_GAMEPLAY } from './gameplay';

/** One month of a rate in ppm per year: persons × ppm / (12 × 1e6). */
const MONTHLY_DIVISOR = 12_000_000;

/**
 * Monthly population change, in integers only. For each simulated polity (population not null):
 * `numer = pop × (growthPpm + variation) + remainder`, `delta = trunc(numer / 12e6)`,
 * `remainder = numer − delta × 12e6`, `pop = max(0, pop + delta)`. The remainder carries the
 * fraction of a person, so small or slow polities still change. One event is logged per polity.
 *
 * Range: every step is exact, and `numer / 12e6` truncates correctly, while
 * `pop × |ppm| + 12e6 < 2^53` (about 9.0e15; `ppm` is growth plus variation, 12e6 bounds the carry).
 * The largest 1936 polity (China, about 5.1e8 persons at under 1e4 ppm) gives about 4.2e12, some
 * 2000 times below the limit. `numer` is asserted to be a safe integer all the same.
 */
export const populationSystem: SystemDef = {
  id: 'population',
  cadence: 'monthly',
  run(state: GameState, ctx) {
    for (const id of state.polityIds) {
      const p = state.polities[id]!;
      const from = p.population;
      const growth = p.populationGrowthPpm;
      if (from === null || growth === null) continue;

      const variation = ctx.randInt(id, 0, -POPULATION_VARIATION_PPM_GAMEPLAY, POPULATION_VARIATION_PPM_GAMEPLAY);
      const numer = from * (growth + variation) + p.populationRemainder;
      if (!Number.isSafeInteger(numer)) throw new Error(`population step out of safe integer range: ${id} ${numer}`);
      const delta = Math.trunc(numer / MONTHLY_DIVISOR);
      const to = Math.max(0, from + delta);
      p.populationRemainder = numer - delta * MONTHLY_DIVISOR;
      p.population = to;

      ctx.log({
        type: 'population.monthly',
        subjects: [id],
        factors: [
          { id: 'baseGrowth', value: growth, source: `fact:${id}.populationGrowth` },
          { id: 'variation', value: variation, source: 'gameplay:POPULATION_VARIATION_PPM_GAMEPLAY' },
        ],
        effects: [{ target: id, stat: 'population', from, to }],
      });
    }
  },
};
