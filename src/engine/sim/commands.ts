import type { Command, GameState } from '../core/types';
import { appendEvent } from './eventLog';

/**
 * Applies one command to the draft state of the current tick and records it in `commandLog`.
 * `debug.mark` changes no simulated value; it exists to exercise the queue, the logs and replay.
 */
export function applyCommand(draft: GameState, command: Command): void {
  switch (command.type) {
    case 'debug.mark':
      // Frozen like event entries: successive states share log entries (see `advance`).
      draft.commandLog.push(
        Object.freeze({ tick: draft.tick, command: Object.freeze({ type: command.type, issuer: command.issuer, label: command.label }) }),
      );
      appendEvent(draft.eventLog, draft.tick, { type: 'debug.mark', subjects: [command.issuer], factors: [], effects: [] });
      return;
    default: {
      const unknown: never = command.type;
      throw new Error(`unknown command type: ${String(unknown)}`);
    }
  }
}
