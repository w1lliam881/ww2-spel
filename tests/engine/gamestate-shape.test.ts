/**
 * Freezes the shape of GameState v1 (docs/architecture/gamestate-v1.md). If a snapshot here changes,
 * the save format changes: raise `formatVersion` and add a migration; do not just update the snapshot.
 */
import { advance, createInitialState, type GameState, type Modifier } from '../../src/engine';
import { toScenarioInput } from '../../src/content/toScenarioInput';
import { loadDataBundle } from '../../tools/data/validate-data';

/** Records keyed by entity id; their entries are merged under the key `<id>`, so data can change freely. */
const ID_RECORDS: ReadonlySet<string> = new Set(['polities', 'regions']);

/** Leaf type names by path. Every entry of an array or id record is visited, so no variant is missed. */
function collect(value: unknown, path: string, out: Map<string, Set<string>>): void {
  const add = (type: string) => void (out.get(path) ?? out.set(path, new Set()).get(path)!).add(type);
  if (Array.isArray(value)) {
    add('array');
    for (const item of value) collect(item, `${path}[]`, out);
  } else if (value !== null && typeof value === 'object') {
    add('object');
    const isIdRecord = ID_RECORDS.has(path);
    for (const [key, child] of Object.entries(value)) collect(child, isIdRecord ? `${path}.<id>` : path ? `${path}.${key}` : key, out);
  } else {
    add(value === null ? 'null' : typeof value);
  }
}

/** One `path: type|type` line per path, sorted. An array with no line for `path[]` was empty. */
function skeleton(...states: unknown[]): string[] {
  const out = new Map<string, Set<string>>();
  for (const s of states) collect(s, '', out);
  return [...out.keys()]
    .filter((path) => path !== '')
    .sort()
    .map((path) => `${path}: ${[...out.get(path)!].sort().join('|')}`);
}

const input = toScenarioInput(loadDataBundle());
const initial = createInitialState(input, { playerPolity: null, seed: 1 });
const playing = createInitialState(input, { playerPolity: 'POL', seed: 1 });

it('has the frozen v1 shape at the start of a game', () => {
  expect(skeleton(initial, playing)).toMatchInlineSnapshot(`
    [
      "commandLog: array",
      "dataVersion: string",
      "date: string",
      "eventLog: array",
      "formatVersion: number",
      "modifiers: array",
      "playerPolity: null|string",
      "polities: object",
      "polities.<id>: object",
      "polities.<id>.id: string",
      "polities.<id>.legalStatus: string",
      "polities.<id>.overlords: array",
      "polities.<id>.overlords[]: string",
      "polities.<id>.playable: boolean",
      "polities.<id>.population: null|number",
      "polities.<id>.populationGrowthPpm: null|number",
      "polities.<id>.populationRemainder: number",
      "polityIds: array",
      "polityIds[]: string",
      "regionIds: array",
      "regionIds[]: string",
      "regions: object",
      "regions.<id>: object",
      "regions.<id>.claims: array",
      "regions.<id>.claims[]: string",
      "regions.<id>.controller: null|string",
      "regions.<id>.id: string",
      "regions.<id>.kind: string",
      "regions.<id>.owner: null|string",
      "scenarioId: string",
      "seed: number",
      "tick: number",
    ]
  `);
});

it('has the frozen v1 shape of log entries and modifiers', () => {
  // No Stage 2 system writes modifiers, so the sample is built here; `Required` makes a new field a type error.
  const modifier: Required<Modifier> = { id: 'm1', target: 'POL', stat: 'population', op: 'add', value: 1, source: 'gameplay:TEST', expires: null };
  let s: GameState = { ...playing, modifiers: [modifier, { ...modifier, id: 'm2', expires: 1000 }] };
  // To 1 February, so the logs hold a command entry, its event and the monthly population events.
  s = advance(s, [{ type: 'debug.mark', issuer: 'POL', label: 'shape' }]);
  while (s.date !== '1936-02-01') s = advance(s, []);
  const lines = skeleton(s).filter((l) => /^(modifiers|eventLog|commandLog)/.test(l));
  expect(lines).toMatchInlineSnapshot(`
    [
      "commandLog: array",
      "commandLog[]: object",
      "commandLog[].command: object",
      "commandLog[].command.issuer: string",
      "commandLog[].command.label: string",
      "commandLog[].command.type: string",
      "commandLog[].tick: number",
      "eventLog: array",
      "eventLog[]: object",
      "eventLog[].effects: array",
      "eventLog[].effects[]: object",
      "eventLog[].effects[].from: number",
      "eventLog[].effects[].stat: string",
      "eventLog[].effects[].target: string",
      "eventLog[].effects[].to: number",
      "eventLog[].factors: array",
      "eventLog[].factors[]: object",
      "eventLog[].factors[].id: string",
      "eventLog[].factors[].source: string",
      "eventLog[].factors[].value: number",
      "eventLog[].seq: number",
      "eventLog[].subjects: array",
      "eventLog[].subjects[]: string",
      "eventLog[].tick: number",
      "eventLog[].type: string",
      "modifiers: array",
      "modifiers[]: object",
      "modifiers[].expires: null|number",
      "modifiers[].id: string",
      "modifiers[].op: string",
      "modifiers[].source: string",
      "modifiers[].stat: string",
      "modifiers[].target: string",
      "modifiers[].value: number",
    ]
  `);
});
