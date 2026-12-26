import 'fake-indexeddb/auto';
import { advance, createInitialState, stateHash, type GameState } from '../../src/engine';
import { loadSave, serializeSave, type SaveRecord, type SaveSlot } from '../../src/persistence/saveFormat';
import { createIdbSaveStore, createMemorySaveStore, type SaveSlotInfo, type SaveStore } from '../../src/persistence/saveStore';
import { P, R, input } from '../engine/helpers';

const EXPECTED = { dataVersion: '0.1.0', scenarioId: '1936-01-01' };

function stateAt(ticks: number): GameState {
  let s = createInitialState(input([P('AAA', { population: 1000, populationGrowthPpm: 12_000 }), P('BBB')], [R('R_A', 'AAA')]), {
    playerPolity: 'AAA',
    seed: 1,
  });
  for (let t = 1; t <= ticks; t++) s = advance(s, t === 2 ? [{ type: 'debug.mark', issuer: 'AAA', label: 'x' }] : []);
  return s;
}
const rec = (slot: SaveSlot, ticks: number, savedAt = '2026-12-25T10:00:00.000Z'): SaveRecord => serializeSave(stateAt(ticks), slot, savedAt);
const ok = (r: SaveRecord): SaveSlotInfo => ({ slot: r.meta.slot, status: 'ok', meta: r.meta });

let dbCount = 0;
const stores: [string, () => SaveStore][] = [
  ['the IndexedDB store', () => createIdbSaveStore(`ww2-saves-test-${dbCount++}`)],
  ['the in-memory store', () => createMemorySaveStore()],
];

for (const [name, make] of stores) {
  describe(name, () => {
    it('starts empty, and reads an empty slot as null', async () => {
      const store = make();
      expect(await store.list()).toEqual([]);
      expect(await store.read('slot1')).toBeNull();
    });

    it('lists the meta of a written slot and reads the record back', async () => {
      const store = make();
      const r = rec('slot1', 40);
      await store.write(r);
      expect(await store.list()).toStrictEqual([ok(r)]);
      const back = await store.read('slot1');
      expect(back).toStrictEqual(JSON.parse(JSON.stringify(r)));
      const loaded = loadSave(back, EXPECTED);
      expect(stateHash(loaded)).toBe(stateHash(r.state));
    });

    it('replaces a slot on overwrite', async () => {
      const store = make();
      await store.write(rec('slot1', 10));
      const newer = rec('slot1', 20, '2026-12-25T11:00:00.000Z');
      await store.write(newer);
      expect(await store.list()).toStrictEqual([ok(newer)]);
      expect(loadSave(await store.read('slot1'), EXPECTED).tick).toBe(20);
    });

    it('lists slots in slot order whatever the write order', async () => {
      const store = make();
      for (const slot of ['slot3', 'auto', 'slot2', 'slot1'] as const) await store.write(rec(slot, 3));
      expect((await store.list()).map((m) => m.slot)).toEqual(['auto', 'slot1', 'slot2', 'slot3']);
    });

    it('removes a slot and leaves the others', async () => {
      const store = make();
      await store.write(rec('slot1', 3));
      await store.write(rec('slot2', 4));
      await store.remove('slot1');
      expect(await store.read('slot1')).toBeNull();
      expect((await store.list()).map((m) => m.slot)).toEqual(['slot2']);
      await store.remove('slot3');
      expect((await store.list()).map((m) => m.slot)).toEqual(['slot2']);
    });

    it('stores a copy: later changes to the written record do not reach the store', async () => {
      const store = make();
      const r = rec('slot1', 3);
      const meta = { ...r.meta };
      await store.write({ ...r, meta });
      meta.tick = 99;
      const [info] = await store.list();
      expect(info?.status === 'ok' && info.meta.tick).toBe(3);
      const first = await store.read('slot1');
      const second = await store.read('slot1');
      expect(first).not.toBe(second);
    });
  });
}

it('the IndexedDB store keeps its slots across store instances of the same database', async () => {
  const name = 'ww2-saves-test-persist';
  const r = rec('auto', 33);
  await createIdbSaveStore(name).write(r);
  const reopened = createIdbSaveStore(name);
  expect(await reopened.list()).toStrictEqual([ok(r)]);
  expect(loadSave(await reopened.read('auto'), EXPECTED)).toStrictEqual(r.state);
});

/** Writes `meta` straight into the IndexedDB meta store of `name`, behind the save store's back. */
async function putRawMeta(name: string, slot: string, meta: unknown): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(meta, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe('the IndexedDB store lists a slot whose meta is not valid as unreadable', () => {
  it('a meta of a newer format version is tooNew, whatever else it holds', async () => {
    const name = 'ww2-saves-test-too-new';
    const store = createIdbSaveStore(name);
    await store.write(rec('slot1', 3));
    await store.write(rec('slot2', 3));
    await putRawMeta(name, 'slot1', { formatVersion: 2, somethingNew: true });
    expect(await store.list()).toStrictEqual([
      { slot: 'slot1', status: 'unreadable', reason: 'tooNew' },
      { slot: 'slot2', status: 'ok', meta: rec('slot2', 3).meta },
    ]);
  });

  it('any other invalid meta is corrupt', async () => {
    const name = 'ww2-saves-test-bad-meta';
    const store = createIdbSaveStore(name);
    await store.write(rec('slot2', 3));
    await putRawMeta(name, 'auto', { slot: 'auto', tick: 'x' });
    await putRawMeta(name, 'slot1', 'not an object');
    // A valid meta stored under another slot's key.
    await putRawMeta(name, 'slot3', rec('slot1', 3).meta);
    expect(await store.list()).toStrictEqual([
      { slot: 'auto', status: 'unreadable', reason: 'corrupt' },
      { slot: 'slot1', status: 'unreadable', reason: 'corrupt' },
      { slot: 'slot2', status: 'ok', meta: rec('slot2', 3).meta },
      { slot: 'slot3', status: 'unreadable', reason: 'corrupt' },
    ]);
  });

  it('a key that is not a slot is left out', async () => {
    const name = 'ww2-saves-test-bad-key';
    const store = createIdbSaveStore(name);
    expect(await store.list()).toStrictEqual([]); // creates the database
    await putRawMeta(name, 'slot9', rec('slot1', 3).meta);
    expect(await store.list()).toStrictEqual([]);
  });
});

describe('the in-memory store lists a slot whose meta is not valid as unreadable', () => {
  it('a meta of a newer format version is tooNew', async () => {
    const store = createMemorySaveStore();
    const r = rec('slot2', 3);
    await store.write({ ...r, meta: { ...r.meta, formatVersion: 2 } });
    expect(await store.list()).toStrictEqual([{ slot: 'slot2', status: 'unreadable', reason: 'tooNew' }]);
  });

  it('any other invalid meta is corrupt', async () => {
    const store = createMemorySaveStore();
    const r = rec('slot1', 3);
    await store.write({ ...r, meta: { ...r.meta, tick: -1 } });
    expect(await store.list()).toStrictEqual([{ slot: 'slot1', status: 'unreadable', reason: 'corrupt' }]);
  });
});
