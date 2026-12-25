/**
 * Where saves live: one record per slot. `read` returns the stored record untrusted (pass it to
 * `loadSave`); `list` returns only the small metas, so a save list never loads whole states.
 * The IndexedDB store and the in-memory twin behave the same: both store and return copies.
 */
import { SAVE_SLOTS, saveMetaSchema, type SaveMeta, type SaveRecord, type SaveSlot } from './saveFormat';

export interface SaveStore {
  /** Metas of the occupied slots in slot order. A stored meta that is not valid is left out. */
  list(): Promise<SaveMeta[]>;
  /** The stored record of `slot`, or `null` if the slot is empty. */
  read(slot: SaveSlot): Promise<unknown | null>;
  /** Stores `rec` in `rec.meta.slot`, replacing what was there. */
  write(rec: SaveRecord): Promise<void>;
  /** Empties `slot`; an empty slot stays empty. */
  remove(slot: SaveSlot): Promise<void>;
}

function toMetaList(stored: readonly unknown[]): SaveMeta[] {
  const metas: SaveMeta[] = [];
  for (const value of stored) {
    const parsed = saveMetaSchema.safeParse(value);
    if (parsed.success) metas.push(parsed.data);
  }
  return metas.sort((a, b) => SAVE_SLOTS.indexOf(a.slot) - SAVE_SLOTS.indexOf(b.slot));
}

export function createMemorySaveStore(): SaveStore {
  const records = new Map<SaveSlot, SaveRecord>();
  return {
    list: async () => toMetaList([...records.values()].map((r) => structuredClone(r.meta))),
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
      const tx = (await open()).transaction(META, 'readonly');
      return toMetaList(await request(tx.objectStore(META).getAll()));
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
