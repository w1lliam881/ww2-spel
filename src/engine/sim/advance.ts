import { addDays } from '../core/calendar';
import { rand, randInt } from '../core/random';
import type { Command, CommandLogEntry, GameState } from '../core/types';
import { applyCommand } from './commands';
import { appendEvent, trimEventLog } from './eventLog';
import { isDue, SYSTEMS, type SystemContext, type SystemDef } from './systems';

/**
 * Moves the game exactly one day and returns the new state; `state` is never mutated.
 * Order: tick and date → drop expired modifiers → apply `commands` in order (logging each) →
 * run the due systems in registry order → trim the event log.
 */
export function advance(state: GameState, commands: readonly Command[], systems: readonly SystemDef[] = SYSTEMS): GameState {
  // One copy per tick; everything below mutates only this draft. Log entries are frozen when written
  // and never change, so the logs are copied shallowly: cloning 5000 entries every tick would dominate.
  const { eventLog, commandLog, ...rest } = state;
  const draft: GameState = { ...structuredClone(rest), eventLog: [...eventLog], commandLog: [...commandLog] };
  draft.tick = state.tick + 1;
  draft.date = addDays(state.date, 1);
  const { tick, date, seed } = draft;

  draft.modifiers = draft.modifiers.filter((m) => m.expires === null || m.expires > tick);

  for (const command of commands) applyCommand(draft, command);

  for (const system of systems) {
    if (!isDue(system.cadence, date)) continue;
    const ctx: SystemContext = {
      tick,
      date,
      rand: (entityId, k) => rand(seed, system.id, tick, entityId, k),
      randInt: (entityId, k, min, max) => randInt(seed, system.id, tick, entityId, k, min, max),
      log: (e) => appendEvent(draft.eventLog, tick, e),
    };
    system.run(draft, ctx);
  }

  trimEventLog(draft.eventLog);
  return draft;
}

/**
 * Re-runs `ticks` days from `initial`, applying each logged command on its tick. `log` must be in
 * tick order and lie within the replayed range (`initial.tick` < tick <= `initial.tick + ticks`).
 */
export function replay(
  initial: GameState,
  log: readonly CommandLogEntry[],
  ticks: number,
  systems: readonly SystemDef[] = SYSTEMS,
): GameState {
  if (!Number.isInteger(ticks) || ticks < 0) throw new Error(`ticks must be a non-negative integer: ${ticks}`);
  const end = initial.tick + ticks;
  let previous = initial.tick;
  for (const entry of log) {
    if (entry.tick <= initial.tick || entry.tick > end) {
      throw new Error(`command log entry at tick ${entry.tick} is outside ${initial.tick + 1}..${end}`);
    }
    if (entry.tick < previous) throw new Error(`command log is out of order at tick ${entry.tick}`);
    previous = entry.tick;
  }

  let state = initial;
  let next = 0;
  for (let t = initial.tick + 1; t <= end; t++) {
    const commands: Command[] = [];
    while (next < log.length && log[next]!.tick === t) commands.push(log[next++]!.command);
    state = advance(state, commands, systems);
  }
  return state;
}
