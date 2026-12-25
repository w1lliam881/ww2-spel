import { advance, createInitialState, RULES_VERSION, stateHash, type Command, type GameState } from '../../src/engine';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { CURRENT_FORMAT_VERSION, MIGRATIONS, type MigrationChain } from '../../src/persistence/migrations';
import { loadSave, SaveLoadError, serializeSave, shouldAutosave, type SaveLoadErrorCode } from '../../src/persistence/saveFormat';
import { loadDataBundle } from '../../tools/data/validate-data';
import { P, R, input } from '../engine/helpers';

const SAVED_AT = '2026-12-25T12:00:00.000Z';
const MARK: Command = { type: 'debug.mark', issuer: 'AAA', label: 'saved' };

/** Advances `s` from its tick to `to`, issuing `MARK` on ticks 5 and 60. */
function run(s: GameState, to: number): GameState {
  while (s.tick < to) s = advance(s, s.tick + 1 === 5 || s.tick + 1 === 60 ? [MARK] : []);
  return s;
}

// A small fixture with one simulated polity, so that 40 ticks give population and debug.mark events.
const FIXTURE_EXPECTED = { dataVersion: '0.1.0', scenarioId: '1936-01-01' };
const fixture40 = run(
  createInitialState(
    input(
      [P('AAA', { population: 1_000_000, populationGrowthPpm: 12_000 }), P('BBB'), P('CCC', { legalStatus: 'colony', overlords: ['AAA'], playable: false })],
      [R('R_A', 'AAA', { claims: ['BBB'] }), R('R_B', 'BBB'), R('R_C', 'CCC')],
    ),
    { playerPolity: 'AAA', seed: 7 },
  ),
  40,
);

/** A JSON-cloned, freely editable save of `fixture40`, as it would come back from storage. */
type Raw = { meta: Record<string, unknown>; state: Record<string, unknown> & { polities: Record<string, unknown> } };
const raw = (): Raw => JSON.parse(JSON.stringify(serializeSave(fixture40, 'slot1', SAVED_AT))) as Raw;

function codeOf(load: () => unknown): SaveLoadErrorCode | 'loaded' {
  try {
    load();
  } catch (e) {
    expect(e).toBeInstanceOf(SaveLoadError);
    return (e as SaveLoadError).code;
  }
  return 'loaded';
}
const codeFor = (rec: unknown, chain?: MigrationChain) => codeOf(() => loadSave(rec, FIXTURE_EXPECTED, chain));

describe('round trip with the real 1936 bundle', () => {
  const scenario = toScenarioInput(loadDataBundle());
  const player = scenario.polities.find((p) => p.playable)!.id;
  const s0 = createInitialState(scenario, { playerPolity: player, seed: 3 });
  const expected = { dataVersion: scenario.dataVersion, scenarioId: scenario.scenarioId };

  it('40 ticks, save, JSON, load, 60 more ticks gives the hash of 100 straight ticks', () => {
    const s40 = run(s0, 40);
    expect(s40.commandLog).toHaveLength(1);
    expect(s40.eventLog.some((e) => e.type === 'population.monthly')).toBe(true);

    const stored: unknown = JSON.parse(JSON.stringify(serializeSave(s40, 'auto', SAVED_AT)));
    const loaded = loadSave(stored, expected);
    expect(loaded).toStrictEqual(s40);

    const resumed = run(loaded, 100);
    const straight = run(s0, 100);
    expect(resumed.commandLog).toHaveLength(2);
    expect(stateHash(resumed)).toBe(stateHash(straight));
  });
});

describe('serializeSave', () => {
  it('writes the meta from the state, the rules version and the given savedAt', () => {
    const rec = serializeSave(fixture40, 'slot2', SAVED_AT);
    expect(rec.state).toBe(fixture40);
    expect(rec.meta).toStrictEqual({
      slot: 'slot2',
      formatVersion: 1,
      rulesVersion: RULES_VERSION,
      dataVersion: '0.1.0',
      scenarioId: '1936-01-01',
      date: '1936-02-10',
      tick: 40,
      playerPolity: 'AAA',
      savedAt: SAVED_AT,
    });
  });

  it('round-trips the fixture unchanged', () => {
    expect(loadSave(raw(), FIXTURE_EXPECTED)).toStrictEqual(fixture40);
  });
});

describe('loadSave rejects', () => {
  it('anything that is not a save record as corrupt', () => {
    for (const bad of [{}, null, undefined, 'save', 42, [], { meta: null, state: {} }, { meta: {}, state: {} }]) {
      expect(codeFor(bad), JSON.stringify(bad)).toBe('corrupt');
    }
  });

  it('a state without tick as corrupt', () => {
    const rec = raw();
    delete rec.state['tick'];
    expect(codeFor(rec)).toBe('corrupt');
  });

  it('an extra own polity key __proto__ as corrupt', () => {
    const text = JSON.stringify(raw()).replace('"polities":{', '"polities":{"__proto__":{"id":"__proto__"},');
    const rec = JSON.parse(text) as Raw;
    expect(Object.hasOwn(rec.state.polities, '__proto__')).toBe(true);
    expect(codeFor(rec)).toBe('corrupt');
  });

  it('a polity id __proto__ that is listed in polityIds as corrupt', () => {
    const rec = raw();
    const aaa = JSON.stringify(rec.state.polities['AAA']).replace('"id":"AAA"', '"id":"__proto__"');
    // '_' sorts after the upper-case ids, so the list stays sorted and only the reserved id is wrong.
    const text = JSON.stringify(rec)
      .replace('"polityIds":["AAA","BBB","CCC"]', '"polityIds":["AAA","BBB","CCC","__proto__"]')
      .replace('"polities":{', `"polities":{"__proto__":${aaa},`);
    const evil = JSON.parse(text) as Raw;
    expect(evil.state['polityIds']).toEqual(['AAA', 'BBB', 'CCC', '__proto__']);
    expect(Object.hasOwn(evil.state.polities, '__proto__')).toBe(true);
    expect(codeFor(evil)).toBe('corrupt');
  });

  it('the reserved ids constructor and prototype as corrupt', () => {
    for (const id of ['constructor', 'prototype']) {
      const rec = raw();
      rec.state['polityIds'] = ['AAA', 'BBB', 'CCC', id];
      rec.state.polities[id] = { ...(rec.state.polities['BBB'] as object), id };
      expect(codeFor(rec), id).toBe('corrupt');
    }
  });

  it('formatVersion 2 as tooNew', () => {
    const rec = raw();
    rec.meta['formatVersion'] = 2;
    rec.state['formatVersion'] = 2;
    expect(codeFor(rec)).toBe('tooNew');
    // A newer save is "too new" whatever its shape.
    expect(codeFor({ meta: { formatVersion: 2 } })).toBe('tooNew');
  });

  it('another dataVersion as dataVersionMismatch', () => {
    expect(codeOf(() => loadSave(raw(), { ...FIXTURE_EXPECTED, dataVersion: '0.2.0' }))).toBe('dataVersionMismatch');
  });

  it('another scenario as scenarioMismatch', () => {
    expect(codeOf(() => loadSave(raw(), { ...FIXTURE_EXPECTED, scenarioId: '1939-09-01' }))).toBe('scenarioMismatch');
  });

  const broken: [string, (r: Raw) => void][] = [
    ['an unknown top-level field', (r) => void (r.state['extra'] = 1)],
    ['an unknown polity field', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['name'] = 'A')],
    ['an unknown meta field', (r) => void (r.meta['extra'] = 1)],
    ['a missing meta', (r) => void delete (r as Partial<Raw>).meta],
    ['a meta tick that disagrees with the state', (r) => void (r.meta['tick'] = 39)],
    ['a meta playerPolity that disagrees with the state', (r) => void (r.meta['playerPolity'] = 'BBB')],
    ['an unknown slot', (r) => void (r.meta['slot'] = 'slot4')],
    ['a meta formatVersion that disagrees with the state', (r) => void (r.state['formatVersion'] = 0)],
    ['a fractional population', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['population'] = 1.5)],
    ['a population beyond the safe integers', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['population'] = 2 ** 53)],
    ['a population without growth', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['populationGrowthPpm'] = null)],
    ['a remainder of 12 000 000', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['populationRemainder'] = 12_000_000)],
    ['an unknown legal status', (r) => void ((r.state.polities['AAA'] as Record<string, unknown>)['legalStatus'] = 'empire')],
    ['a seed beyond uint32', (r) => void (r.state['seed'] = 2 ** 32)],
    ['a negative tick', (r) => void ((r.state['tick'] = -1), (r.meta['tick'] = -1))],
    ['an impossible date', (r) => void ((r.state['date'] = '1936-02-30'), (r.meta['date'] = '1936-02-30'))],
    ['unsorted polityIds', (r) => void (r.state['polityIds'] = ['BBB', 'AAA', 'CCC'])],
    ['duplicate regionIds', (r) => void (r.state['regionIds'] = ['R_A', 'R_A', 'R_B', 'R_C'])],
    ['an integer-like id', (r) => void ((r.state['polityIds'] = ['10', 'AAA', 'BBB', 'CCC']), (r.state.polities['10'] = { ...(r.state.polities['BBB'] as object), id: '10' }))],
    ['a polity record missing from polities', (r) => void delete r.state.polities['BBB']],
    ['a polity whose id is not its key', (r) => void ((r.state.polities['BBB'] as Record<string, unknown>)['id'] = 'CCC')],
    ['polities that are an array', (r) => void (r.state.polities = [] as unknown as Raw['state']['polities'])],
    ['a region owned by an unknown polity', (r) => void (((r.state['regions'] as Record<string, Record<string, unknown>>)['R_A']!)['owner'] = 'ZZZ')],
    ['an unknown region kind', (r) => void (((r.state['regions'] as Record<string, Record<string, unknown>>)['R_A']!)['kind'] = 'sea')],
    ['an overlord that is not a polity', (r) => void ((r.state.polities['CCC'] as Record<string, unknown>)['overlords'] = ['ZZZ'])],
    ['a player polity that is not playable', (r) => void ((r.state['playerPolity'] = 'CCC'), (r.meta['playerPolity'] = 'CCC'))],
    ['a gap in the event seq', (r) => void ((r.state['eventLog'] as Record<string, unknown>[])[1]!['seq'] = 7)],
    ['an event from a future tick', (r) => void ((r.state['eventLog'] as Record<string, unknown>[]).at(-1)!['tick'] = 41)],
    ['an unknown command type', (r) => void (((r.state['commandLog'] as Record<string, Record<string, unknown>>[])[0]!['command']!)['type'] = 'war.declare')],
    ['a command logged at tick 0', (r) => void ((r.state['commandLog'] as Record<string, unknown>[])[0]!['tick'] = 0)],
    ['an expired modifier', (r) => void (r.state['modifiers'] = [{ id: 'm', target: 'AAA', stat: 's', op: 'add', value: 1, source: 'x', expires: 40 }])],
    ['a fractional modifier value', (r) => void (r.state['modifiers'] = [{ id: 'm', target: 'AAA', stat: 's', op: 'mul', value: 0.5, source: 'x', expires: null }])],
    [
      'modifiers out of id order',
      (r) =>
        void (r.state['modifiers'] = ['b', 'a'].map((id) => ({ id, target: 'AAA', stat: 's', op: 'add', value: 1, source: 'x', expires: null }))),
    ],
    ['more than 5000 events', (r) => void (r.state['eventLog'] = Array.from({ length: 5001 }, (_, seq) => ({ seq, tick: 1, type: 't', subjects: [], factors: [], effects: [] })))],
  ];
  it.each(broken)('%s as corrupt', (_, breakIt) => {
    const rec = raw();
    expect(codeFor(rec)).toBe('loaded');
    breakIt(rec);
    expect(codeFor(rec)).toBe('corrupt');
  });
});

describe('loadSave accepts', () => {
  it('polities and regions in any key order', () => {
    const rec = raw();
    const reverse = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).reverse());
    rec.state.polities = reverse(rec.state.polities);
    rec.state['regions'] = reverse(rec.state['regions'] as Record<string, unknown>);
    expect(Object.keys(rec.state.polities)).toEqual(['CCC', 'BBB', 'AAA']);
    expect(loadSave(rec, FIXTURE_EXPECTED)).toStrictEqual(fixture40);
  });

  it('a save from another rules version (only a command-log replay depends on it)', () => {
    const rec = raw();
    rec.meta['rulesVersion'] = RULES_VERSION + 1;
    expect(loadSave(rec, FIXTURE_EXPECTED)).toStrictEqual(fixture40);
  });
});

describe('loaded log entries', () => {
  it('are deep-frozen like engine-produced ones', () => {
    const loaded = loadSave(raw(), FIXTURE_EXPECTED);
    const event = loaded.eventLog.find((e) => e.factors.length > 0)!;
    const entry = loaded.commandLog[0]!;
    expect(() => void ((event as { tick: number }).tick = 99)).toThrow(TypeError);
    expect(() => void ((event.factors[0] as { value: number }).value = 1)).toThrow(TypeError);
    expect(() => void ((event.effects[0] as { to: number }).to = 1)).toThrow(TypeError);
    expect(() => void event.subjects.push('BBB')).toThrow(TypeError);
    expect(() => void ((entry as { tick: number }).tick = 99)).toThrow(TypeError);
    expect(() => void ((entry.command as { label: string }).label = 'x')).toThrow(TypeError);
  });

  it('are fresh copies: the raw input is neither frozen nor shared', () => {
    const rec = raw();
    const loaded = loadSave(rec, FIXTURE_EXPECTED);
    const rawLog = rec.state['eventLog'] as object[];
    expect(Object.isFrozen(rawLog[0])).toBe(false);
    expect(loaded.eventLog[0]).not.toBe(rawLog[0]);
  });

  it('can be continued by advance', () => {
    const loaded = loadSave(raw(), FIXTURE_EXPECTED);
    expect(stateHash(run(loaded, 80))).toBe(stateHash(run(fixture40, 80)));
  });
});

describe('the migration chain', () => {
  it('is empty at format version 1', () => {
    expect(CURRENT_FORMAT_VERSION).toBe(1);
    expect(Object.keys(MIGRATIONS)).toEqual([]);
  });

  /** A synthetic v0: the v1 record without `modifiers`. */
  const v0 = (): Raw => {
    const rec = raw();
    rec.meta['formatVersion'] = 0;
    rec.state['formatVersion'] = 0;
    delete rec.state['modifiers'];
    return rec;
  };
  const addModifiers: MigrationChain[number] = (r) => {
    const rec = r as Raw;
    return { meta: { ...rec.meta, formatVersion: 1 }, state: { ...rec.state, formatVersion: 1, modifiers: [] } };
  };

  it('applies key n to a version n record, then validates the result', () => {
    const old = v0();
    const step = vi.fn(addModifiers);
    expect(loadSave(old, FIXTURE_EXPECTED, { 0: step })).toStrictEqual(fixture40);
    expect(step).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledWith(old);
  });

  it('rejects a version with no migration as corrupt', () => {
    expect(codeFor(v0())).toBe('corrupt');
    expect(codeFor(v0(), { 1: addModifiers })).toBe('corrupt');
  });

  it('rejects a migration result that is not a valid v1 record as corrupt', () => {
    expect(codeFor(v0(), { 0: (r) => r })).toBe('corrupt');
  });

  it('reports a migration that throws as corrupt', () => {
    const fail = () => {
      throw new Error('bad v0');
    };
    let error: unknown;
    try {
      loadSave(v0(), FIXTURE_EXPECTED, { 0: fail });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SaveLoadError);
    expect((error as SaveLoadError).code).toBe('corrupt');
    expect((error as SaveLoadError).cause).toBeInstanceOf(Error);
  });

  it('rejects a formatVersion that is not a non-negative integer as corrupt', () => {
    for (const v of [-1, 0.5, '1', null]) {
      const rec = raw();
      rec.meta['formatVersion'] = v;
      expect(codeFor(rec), String(v)).toBe('corrupt');
    }
  });
});

describe('shouldAutosave', () => {
  it('is true exactly when the month changes', () => {
    expect(shouldAutosave('1936-01-31', '1936-02-01')).toBe(true);
    expect(shouldAutosave('1936-02-01', '1936-02-02')).toBe(false);
    expect(shouldAutosave('1936-12-31', '1937-01-01')).toBe(true);
    expect(shouldAutosave('1936-01-15', '1937-01-15')).toBe(true);
  });

  it('is true when one step jumps past the 1st, as coalesced snapshots do', () => {
    expect(shouldAutosave('1936-01-31', '1936-02-02')).toBe(true);
    expect(shouldAutosave('1936-01-30', '1936-03-01')).toBe(true);
    expect(shouldAutosave('1936-12-30', '1937-01-03')).toBe(true);
    expect(shouldAutosave('1936-02-02', '1936-02-28')).toBe(false);
  });

  it('throws on an invalid date', () => {
    expect(() => shouldAutosave('1936-01-31', '1936-02-30')).toThrow(/invalid date/);
  });
});
