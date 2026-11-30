import type { Firestore } from "firebase/firestore";
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import type { Folder, FolderColor, FolderPatch, Note, NotePatch } from "./types";

/**
 * Everything the UI needs from storage. Two implementations:
 * - LocalStore: demo mode, data lives in this browser's localStorage only.
 * - FirestoreStore: real mode, data syncs between devices through Firebase.
 */
export interface NoteStore {
  subscribe(listener: (notes: Note[]) => void): () => void;
  create(folderId?: string | null): Note;
  update(id: string, patch: NotePatch): Promise<void>;
  removeForever(id: string): Promise<void>;

  subscribeFolders(listener: (folders: Folder[]) => void): () => void;
  createFolder(name: string, color: FolderColor): Folder;
  updateFolder(id: string, patch: FolderPatch): Promise<void>;
  removeFolder(id: string): Promise<void>;
}

function blankNote(id: string, folderId: string | null): Note {
  const now = Date.now();
  return { id, text: "", pinned: false, folderId, createdAt: now, updatedAt: now, deletedAt: null, summary: null };
}

function newFolder(id: string, name: string, color: FolderColor): Folder {
  return { id, name, color, createdAt: Date.now() };
}

/** Tick or untick one action item. Doesn't touch updatedAt, so the summary doesn't look out of date. */
export function toggleActionItem(store: NoteStore, note: Note, index: number) {
  if (!note.summary) return;
  const actionItems = note.summary.actionItems.map((a, i) => (i === index ? { ...a, done: !a.done } : a));
  return store.update(note.id, { summary: { ...note.summary, actionItems } });
}

/* ---------- demo mode: localStorage ---------- */

class LocalCollection<T extends { id: string }> {
  private items: T[];
  private listeners = new Set<(items: T[]) => void>();

  constructor(private key: string) {
    this.items = LocalCollection.load<T>(key);
  }

  private static load<T>(key: string): T[] {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  }

  private emit() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.items));
    } catch {
      /* storage full or blocked — keep working in memory */
    }
    const snapshot = [...this.items];
    this.listeners.forEach((l) => l(snapshot));
  }

  subscribe(listener: (items: T[]) => void) {
    this.listeners.add(listener);
    listener([...this.items]);
    return () => void this.listeners.delete(listener);
  }

  add(item: T) {
    this.items = [...this.items, item];
    this.emit();
  }

  patch(id: string, patch: Partial<T>) {
    this.items = this.items.map((x) => (x.id === id ? { ...x, ...patch } : x));
    this.emit();
  }

  remove(id: string) {
    this.items = this.items.filter((x) => x.id !== id);
    this.emit();
  }
}

export class LocalStore implements NoteStore {
  private notes = new LocalCollection<Note>("dad-notes.notes");
  private folders = new LocalCollection<Folder>("dad-notes.folders");

  subscribe(listener: (notes: Note[]) => void) {
    return this.notes.subscribe(listener);
  }
  create(folderId: string | null = null) {
    const note = blankNote(crypto.randomUUID(), folderId);
    this.notes.add(note);
    return note;
  }
  async update(id: string, patch: NotePatch) {
    this.notes.patch(id, patch);
  }
  async removeForever(id: string) {
    this.notes.remove(id);
  }

  subscribeFolders(listener: (folders: Folder[]) => void) {
    return this.folders.subscribe(listener);
  }
  createFolder(name: string, color: FolderColor) {
    const folder = newFolder(crypto.randomUUID(), name, color);
    this.folders.add(folder);
    return folder;
  }
  async updateFolder(id: string, patch: FolderPatch) {
    this.folders.patch(id, patch);
  }
  async removeFolder(id: string) {
    this.folders.remove(id);
  }
}

/* ---------- real mode: Firestore ---------- */

/** Data lives under users/{uid}/…; firestore.rules lets only that user read/write it. */
export class FirestoreStore implements NoteStore {
  constructor(private db: Firestore, private uid: string) {}

  private notesCol() {
    return collection(this.db, "users", this.uid, "notes");
  }
  private foldersCol() {
    return collection(this.db, "users", this.uid, "folders");
  }

  subscribe(listener: (notes: Note[]) => void) {
    return onSnapshot(this.notesCol(), (snap) => {
      listener(snap.docs.map((d) => ({ ...(d.data() as Omit<Note, "id">), id: d.id })));
    });
  }
  create(folderId: string | null = null) {
    const ref = doc(this.notesCol());
    const note = blankNote(ref.id, folderId);
    const { id: _id, ...data } = note;
    // Firestore writes go to the on-device cache first, so this works offline too.
    void setDoc(ref, data);
    return note;
  }
  update(id: string, patch: NotePatch) {
    return updateDoc(doc(this.notesCol(), id), patch);
  }
  removeForever(id: string) {
    return deleteDoc(doc(this.notesCol(), id));
  }

  subscribeFolders(listener: (folders: Folder[]) => void) {
    return onSnapshot(this.foldersCol(), (snap) => {
      listener(snap.docs.map((d) => ({ ...(d.data() as Omit<Folder, "id">), id: d.id })));
    });
  }
  createFolder(name: string, color: FolderColor) {
    const ref = doc(this.foldersCol());
    const folder = newFolder(ref.id, name, color);
    const { id: _id, ...data } = folder;
    void setDoc(ref, data);
    return folder;
  }
  updateFolder(id: string, patch: FolderPatch) {
    return updateDoc(doc(this.foldersCol(), id), patch);
  }
  removeFolder(id: string) {
    return deleteDoc(doc(this.foldersCol(), id));
  }
}
