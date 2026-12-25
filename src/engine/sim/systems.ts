import { dayOfWeek, isFirstOfMonth } from '../core/calendar';
import type { EventEntry, GameState } from '../core/types';
import { populationSystem } from '../systems/population/population';

export type Cadence = 'daily' | 'weekly' | 'monthly';

/** What a system sees besides the draft state. Random draws are keyed by the system's own id. */
export type SystemContext = {
  tick: number;
  date: string;
  rand(entityId: string, k: number): number;
  randInt(entityId: string, k: number, min: number, max: number): number;
  log(e: Omit<EventEntry, 'seq' | 'tick'>): void;
};

/** `run` mutates the draft it is given; `advance` owns the copying. */
export type SystemDef = { id: string; cadence: Cadence; run(state: GameState, ctx: SystemContext): void };

/** The registry, run in this fixed order on each tick a system is due. Stage 2 adds its systems here. */
export const SYSTEMS: readonly SystemDef[] = [populationSystem];

/** Cadence check on the new date of a tick: daily always, weekly on Mondays, monthly on the 1st. */
export function isDue(cadence: Cadence, date: string): boolean {
  switch (cadence) {
    case 'daily':
      return true;
    case 'weekly':
      return dayOfWeek(date) === 0;
    case 'monthly':
      return isFirstOfMonth(date);
  }
}
