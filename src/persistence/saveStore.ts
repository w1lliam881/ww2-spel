/**
 * Where saves live: one record per slot. `read` returns the stored record untrusted (pass it to
 * `loadSave`); `list` returns only the small metas, so a save list never loads whole states.
 * The IndexedDB store and the in-memory twin behave the same: both store and return copies.
 */
import { CURRENT_FORMAT_VERSION } from './migrations';
import { SAVE_SLOTS, saveMetaSchema, type SaveMeta, type SaveRecord, type SaveSlot } from './saveFormat';

/**
 * What a save list shows for one occupied slot. A slot whose meta cannot be read is still listed, so
 * a save from a newer build or a damaged one does not look like an empty slot.
 */
export type SaveSlotInfo =
  | { slot: SaveSlot; status: 'ok'; meta: SaveMeta }
  | { slot: SaveSlot; status: 'unreadable'; reason: 'tooNew' | 'corrupt' };

export interface SaveStore {
  /**
   * One entry per occupied slot, in slot order (`auto`, `slot1`, `slot2`, `slot3`). A meta of a newer
   * format version than this build's is `tooNew`; any other invalid meta, including one whose `slot`
   * is not the slot it is stored in, is `corrupt`.
   */
  list(): Promise<SaveSlotInfo[]>;
  /** The stored record of `slot`, or `null` if the slot is empty. */
  read(slot: SaveSlot): Promise<unknown | null>;
  /** Stores `rec` in `rec.meta.slot`, replacing what was there. */
  write(rec: SaveRecord): Promise<void>;
  /** Empties `slot`; an empty slot stays empty. */
  remove(slot: SaveSlot): Promise<void>;
}

/** Reads the format version first: a newer format may have changed the rest of the meta. */
function slotInfo(slot: SaveSlot, value: unknown): SaveSlotInfo {
  const version = typeof value === 'object' && value !== null && Object.hasOwn(value, 'formatVersion') ? (value as { formatVersion: unknown }).formatVersion : undefined;
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > CURRENT_FORMAT_VERSION) {
    return { slot, status: 'unreadable', reason: 'tooNew' };
  }
  const parsed = saveMetaSchema.safeParse(value);
  if (!parsed.success || parsed.data.slot !== slot) return { slot, status: 'unreadable', reason: 'corrupt' };
  return { slot, status: 'ok', meta: parsed.data };
}

/** Infos of the stored `[key, meta]` pairs in slot order; a key that is not a slot is left out. */
function toSlotInfos(stored: Iterable<readonly [unknown, unknown]>): SaveSlotInfo[] {
  const byKey = new Map(stored);
  return SAVE_SLOTS.filter((slot) => byKey.has(slot)).map((slot) => slotInfo(slot, byKey.get(slot)));
}

export function createMemorySaveStore(): SaveStore {
  const records = new Map<SaveSlot, SaveRecord>();
  return {
    list: async () => toSlotInfos([...records].map(([slot, r]) => [slot, structuredClone(r.meta)] as const)),
    read: async (slot) => {
      const rec = records.get(slot);
      return rec === undefined ? null : structuredClone(rec);
    },
    write: async (rec) => void records.set(rec.meta.slot, structuredClone(rec)),
    remove: async (slot) => void records.delete(slot),
  };
}

const DB_VERSION = 1;
/** Slot → `SaveMeta`, read by `list`. */
const META = 'meta';
/** Slot → whole `SaveRecord`, read by `read`. Both stores are written in one transaction. */
const RECORDS = 'records';

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const completion = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('save transaction aborted'));
  });

/** A store in the IndexedDB database `dbName`, opened on first use. */
export function createIdbSaveStore(dbName = 'ww2-saves'): SaveStore {
  let db: Promise<IDBDatabase> | undefined;
  const open = (): Promise<IDBDatabase> => {
    db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(META);
        req.result.createObjectStore(RECORDS);
      };
      req.onsuccess = () => {
        const conn = req.result;
        // Let a newer version (e.g. another tab after an update) upgrade; reopen on next use.
        conn.onversionchange = () => {
          conn.close();
          db = undefined;
        };
        resolve(conn);
      };
      req.onerror = () => reject(req.error);
    }).catch((e: unknown) => {
      db = undefined;
      throw e;
    });
    return db;
  };

  return {
    async list() {
      const store = (await open()).transaction(META, 'readonly').objectStore(META);
      // Both requests run in one transaction, and both return in key order.
      const [keys, metas] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
      return toSlotInfos(keys.map((key, i) => [key, metas[i]] as const));
    },
    async read(slot) {
      const tx = (await open()).transaction(RECORDS, 'readonly');
      const value: unknown = await request(tx.objectStore(RECORDS).get(slot));
      return value === undefined ? null : value;
    },
    async write(rec) {
      const tx = (await open()).transaction([META, RECORDS], 'readwrite');
      tx.objectStore(META).put(rec.meta, rec.meta.slot);
      tx.objectStore(RECORDS).put(rec, rec.meta.slot);
      await completion(tx);
    },
    async remove(slot) {
      const tx = (await open()).transaction([META, RECORDS], 'readwrite');
      tx.objectStore(META).delete(slot);
      tx.objectStore(RECORDS).delete(slot);
      await completion(tx);
    },
  };
}
