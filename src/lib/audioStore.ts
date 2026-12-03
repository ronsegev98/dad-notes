/**
 * Recorded meeting audio, kept on this computer (IndexedDB) until it has been transcribed.
 * Audio is saved in pieces every few seconds, so a crash or a closed tab loses at most a few seconds.
 * Each "segment" is a separate audio file of up to 20 minutes, transcribed on its own.
 */

export interface Segment {
  id: string; // `${recId}:${seg}` — sorts in recording order
  noteId: string;
  recId: string;
  seg: number;
  startedAt: number;
  mimeType: string;
  blobs: Blob[];
}

const DB_NAME = "dad-notes-audio";
const STORE = "segments";

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("noteId", "noteId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? req.result : (undefined as T));
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** Add one chunk of audio to a segment (creating the segment the first time). */
export function appendChunk(meta: Omit<Segment, "blobs">, chunk: Blob): Promise<void> {
  return db().then(
    (d) =>
      new Promise<void>((resolve, reject) => {
        const t = d.transaction(STORE, "readwrite");
        const store = t.objectStore(STORE);
        const get = store.get(meta.id);
        get.onsuccess = () => {
          const existing = get.result as Segment | undefined;
          store.put({ ...meta, blobs: [...(existing?.blobs ?? []), chunk] } satisfies Segment);
        };
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
      }),
  );
}

export async function listSegments(noteId: string): Promise<Segment[]> {
  const all = await tx<Segment[]>("readonly", (s) => s.index("noteId").getAll(noteId));
  return all.sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function deleteSegment(id: string): Promise<void> {
  return tx("readwrite", (s) => void s.delete(id));
}

/** Notes that have recorded audio still waiting to be transcribed. */
export async function pendingNoteIds(): Promise<string[]> {
  const keys = await tx<IDBValidKey[]>("readonly", (s) => s.index("noteId").getAllKeys());
  const all = await Promise.all(keys.map((k) => tx<Segment>("readonly", (s) => s.get(k))));
  return [...new Set(all.filter((x) => x && x.blobs.length).map((x) => x.noteId))];
}
