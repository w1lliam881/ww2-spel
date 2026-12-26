import { advance, createInitialState, stateHash, type Command, type GameState } from '../../src/engine';
import { shouldAutosave } from '../../src/persistence/saveFormat';
import { MAX_CATCHUP_TICKS, SimHost, SNAPSHOT_INTERVAL_MS, SPEEDS } from '../../src/worker/simHost';
import { P, R, input } from '../engine/helpers';
import { fakeTime, type FakeTime } from './fakeTime';

const initial = (): GameState =>
  createInitialState(input([P('AAA', { population: 1000, populationGrowthPpm: 12_000 }), P('BBB')], [R('R_A', 'AAA')]), {
    playerPolity: 'AAA',
    seed: 1,
  });

function setup(state = initial()): { host: SimHost; time: FakeTime; emitted: GameState[] } {
  const time = fakeTime();
  const emitted: GameState[] = [];
  const host = new SimHost({ state, now: time.now, schedule: time.schedule, emit: (s) => emitted.push(s) });
  return { host, time, emitted };
}

const mark: Command = { type: 'debug.mark', issuer: 'AAA', label: 'x' };

describe('SimHost', () => {
  it('has five speeds and a catch-up cap of 30 ticks', () => {
    expect(SPEEDS).toEqual([1, 2, 5, 10, 30]);
    expect(MAX_CATCHUP_TICKS).toBe(30);
  });

  it('at speed 3 (5 days/s), 1000 ms of play gives tick 5', () => {
    const { host, time } = setup();
    host.setSpeed(3);
    host.play();
    for (let i = 0; i < 10; i++) time.step(100);
    expect(host.getState().tick).toBe(5);
    expect(host.getState().date).toBe('1936-01-06');
  });

  it('at speed 1, 999 ms is not yet a day and 1000 ms is', () => {
    const { host, time } = setup();
    host.play();
    time.step(999);
    expect(host.getState().tick).toBe(0);
    time.step(1);
    expect(host.getState().tick).toBe(1);
  });

  it('paused, nothing advances and nothing is scheduled', () => {
    const { host, time, emitted } = setup();
    expect(time.pending()).toBe(0);
    time.step(10_000);
    expect(host.getState().tick).toBe(0);
    host.play();
    time.step(1000);
    host.pause();
    expect(time.pending()).toBe(0);
    time.step(10_000);
    expect(host.getState().tick).toBe(1);
    expect(emitted).toHaveLength(1);
  });

  it('does not count paused time when play resumes', () => {
    const { host, time } = setup();
    host.play();
    time.step(500);
    host.pause();
    time.step(60_000);
    host.play();
    time.step(500);
    expect(host.getState().tick).toBe(0);
    time.step(500);
    expect(host.getState().tick).toBe(1);
  });

  it('a 60 000 ms gap advances at most 30 ticks in one loop, and the backlog is dropped', () => {
    const { host, time, emitted } = setup();
    host.setSpeed(5);
    host.play();
    time.step(60_000);
    expect(host.getState().tick).toBe(MAX_CATCHUP_TICKS);
    time.step(0);
    expect(host.getState().tick).toBe(MAX_CATCHUP_TICKS);
    expect(emitted).toHaveLength(1);
  });

  it('emits at most once per loop, with the latest state only', () => {
    const { host, time, emitted } = setup();
    host.setSpeed(4);
    host.play();
    time.step(1000);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toBe(host.getState());
    expect(emitted[0]!.tick).toBe(10);
    time.step(50);
    expect(emitted).toHaveLength(1);
    time.step(50);
    expect(emitted).toHaveLength(2);
  });

  it('a submitted command is applied at the next tick', () => {
    const { host, time } = setup();
    host.play();
    time.step(1000);
    host.submit(mark);
    expect(host.getState().commandLog).toEqual([]);
    time.step(1000);
    expect(host.getState().commandLog).toEqual([{ tick: 2, command: mark }]);
    time.step(1000);
    expect(host.getState().commandLog).toHaveLength(1);
  });

  it('commands submitted while paused wait for the next tick', () => {
    const { host, time } = setup();
    host.submit(mark);
    host.submit({ ...mark, label: 'y' });
    expect(host.getState().tick).toBe(0);
    host.play();
    time.step(1000);
    expect(host.getState().commandLog.map((c) => [c.tick, c.command.label])).toEqual([
      [1, 'x'],
      [1, 'y'],
    ]);
  });

  it('changing speed keeps the time already played at the old speed', () => {
    const { host, time } = setup();
    host.play();
    time.step(500);
    host.setSpeed(5);
    time.step(0);
    expect(host.getState().tick).toBe(0);
    time.step(100);
    expect(host.getState().tick).toBe(3);
  });

  it('rejects a speed outside 1 to 5', () => {
    const { host } = setup();
    for (const i of [0, 6, 2.5, Number.NaN]) expect(() => host.setSpeed(i as 1), String(i)).toThrow(RangeError);
  });

  it('play twice runs one loop', () => {
    const { host, time } = setup();
    host.play();
    host.play();
    expect(time.pending()).toBe(1);
    time.step(1000);
    expect(host.getState().tick).toBe(1);
  });

  it('replaceState swaps the state, drops queued commands and emits the new state', () => {
    const { host, time, emitted } = setup();
    const other = initial();
    host.submit(mark);
    host.replaceState(other);
    expect(host.getState()).toBe(other);
    expect(emitted).toEqual([other]);
    host.play();
    time.step(1000);
    expect(host.getState().tick).toBe(1);
    expect(host.getState().commandLog).toEqual([]);
  });

  it('after dispose, emit is never called again', () => {
    const { host, time, emitted } = setup();
    host.play();
    time.step(1000);
    expect(emitted).toHaveLength(1);
    host.dispose();
    expect(time.pending()).toBe(0);
    host.play();
    host.submit(mark);
    time.step(10_000);
    expect(emitted).toHaveLength(1);
  });

  it('a loop already handed to the scheduler does nothing after dispose', () => {
    const time = fakeTime();
    const emitted: GameState[] = [];
    // A scheduler whose cancel is a no-op: the loop still runs once after dispose.
    const host = new SimHost({ state: initial(), now: time.now, schedule: (cb) => (time.schedule(cb), () => {}), emit: (s) => emitted.push(s) });
    host.play();
    host.dispose();
    time.step(10_000);
    expect(emitted).toEqual([]);
    expect(host.getState().tick).toBe(0);
  });

  it('pause then play from inside emit keeps a single loop', () => {
    const time = fakeTime();
    let calls = 0;
    const host: SimHost = new SimHost({
      state: initial(),
      now: time.now,
      schedule: time.schedule,
      emit: () => {
        if (calls++ === 0) {
          host.pause();
          host.play();
        }
      },
    });
    host.play();
    time.step(1000);
    expect(time.pending()).toBe(1);
  });

  describe('snapshot pacing', () => {
    /** Plays at `speed` for `ms`, in 16 ms loops like the worker. */
    function playFor(host: SimHost, time: FakeTime, ms: number): void {
      for (let t = 0; t < ms; t += 16) time.step(Math.min(16, ms - t));
    }

    it('emits at most one snapshot per 100 ms', () => {
      expect(SNAPSHOT_INTERVAL_MS).toBe(100);
      const { host, time, emitted } = setup();
      host.setSpeed(5);
      host.play();
      playFor(host, time, 1000);
      expect(host.getState().tick).toBeGreaterThanOrEqual(29);
      expect(emitted.length).toBeLessThanOrEqual(11);
      expect(emitted.length).toBeGreaterThanOrEqual(9);
    });

    it('runs the same ticks as without pacing: only reporting is throttled', () => {
      const { host, time } = setup();
      host.setSpeed(5);
      host.play();
      host.submit(mark);
      playFor(host, time, 3000);
      const ticks = host.getState().tick;
      let reference = advance(initial(), [mark]);
      for (let i = 1; i < ticks; i++) reference = advance(reference, []);
      expect(stateHash(host.getState())).toBe(stateHash(reference));
    });

    it('pause emits the latest state at once, equal to getState', () => {
      const { host, time, emitted } = setup();
      host.setSpeed(5);
      host.play();
      playFor(host, time, 1000);
      // Two more loops with ticks, too soon after the last emit to be reported.
      time.step(1);
      const before = emitted.length;
      time.step(40);
      expect(emitted).toHaveLength(before);
      expect(emitted.at(-1)!.tick).toBeLessThan(host.getState().tick);
      host.pause();
      expect(emitted).toHaveLength(before + 1);
      expect(emitted.at(-1)).toBe(host.getState());
      expect(stateHash(emitted.at(-1)!)).toBe(stateHash(host.getState()));
    });

    it('pause with nothing new to report emits nothing', () => {
      const { host, time, emitted } = setup();
      host.pause();
      host.play();
      time.step(1000);
      expect(emitted).toHaveLength(1);
      host.pause();
      expect(emitted).toHaveLength(1);
    });

    it('a speed change emits unreported ticks at once', () => {
      const { host, time, emitted } = setup();
      host.setSpeed(5);
      host.play();
      time.step(100);
      time.step(40);
      const before = emitted.length;
      expect(emitted.at(-1)).not.toBe(host.getState());
      host.setSpeed(2);
      expect(emitted).toHaveLength(before + 1);
      expect(emitted.at(-1)).toBe(host.getState());
    });

    it('a tick left unreported is emitted by a later loop once the interval has passed, even with no new tick', () => {
      const { host, time, emitted } = setup();
      host.setSpeed(4);
      host.play();
      time.step(199);
      expect(emitted.map((e) => e.tick)).toEqual([1]);
      time.step(2);
      expect(host.getState().tick).toBe(2);
      expect(emitted).toHaveLength(1);
      time.step(98);
      expect(host.getState().tick).toBe(2);
      expect(emitted.map((e) => e.tick)).toEqual([1, 2]);
    });

    it('at speed 5, every month change of a game year reaches a snapshot', () => {
      const { host, time, emitted } = setup();
      host.setSpeed(5);
      host.play();
      playFor(host, time, 13_000);
      host.pause();
      let prev = '1936-01-01';
      const autosaves: string[] = [];
      for (const s of emitted) {
        if (shouldAutosave(prev, s.date)) autosaves.push(s.date.slice(0, 7));
        prev = s.date;
      }
      expect(autosaves.slice(0, 12)).toEqual([
        '1936-02', '1936-03', '1936-04', '1936-05', '1936-06', '1936-07',
        '1936-08', '1936-09', '1936-10', '1936-11', '1936-12', '1937-01',
      ]);
    });

    it('after dispose, nothing is emitted, not even unreported ticks', () => {
      const { host, time, emitted } = setup();
      host.setSpeed(5);
      host.play();
      time.step(100);
      time.step(40);
      const before = emitted.length;
      host.dispose();
      host.replaceState(initial());
      expect(emitted).toHaveLength(before);
    });
  });
});
