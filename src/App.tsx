import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { demoMode, getFirebase, signInWithGoogle, signOutUser } from "./lib/firebase";
import { FirestoreStore, LocalStore, type NoteStore } from "./lib/store";
import { openTodoCount, TRASH_DAYS, type Folder, type Note } from "./lib/types";
import { sameView, type TextSize, type View } from "./lib/view";
import { NoteList } from "./components/NoteList";
import { Editor } from "./components/Editor";
import { Sidebar } from "./components/Sidebar";
import { HomePage } from "./components/HomePage";
import { TodoPage } from "./components/TodoPage";
import { FolderDialog } from "./components/FolderDialog";
import { Icon } from "./components/Icon";
import { RecordingPill } from "./components/MeetingBits";
import { meeting, useMeeting } from "./lib/meeting";
import { noteTitle } from "./lib/types";

// In demo mode there is no sign-in and notes stay in this browser.
const fb = demoMode ? null : getFirebase();
const isNarrow = () => window.matchMedia("(max-width: 760px)").matches;
const TEXT_SIZE_KEY = "dad-notes.textSize";

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

/** Text size is per device (he may want bigger text on the phone than on the PC). */
function useTextSize(): [TextSize, (s: TextSize) => void] {
  const [size, setSize] = useState<TextSize>(() => {
    try {
      return (localStorage.getItem(TEXT_SIZE_KEY) as TextSize) || "normal";
    } catch {
      return "normal";
    }
  });
  const set = (s: TextSize) => {
    setSize(s);
    try {
      localStorage.setItem(TEXT_SIZE_KEY, s);
    } catch {
      /* not saved — fine */
    }
  };
  return [size, set];
}

export default function App() {
  // undefined = still checking sign-in, null = signed out
  const [user, setUser] = useState<User | null | undefined>(fb ? undefined : null);

  useEffect(() => {
    if (!fb) return;
    return onAuthStateChanged(fb.auth, setUser);
  }, []);

  if (fb && user === undefined) return <div className="splash">Loading…</div>;
  if (fb && !user) return <SignIn />;
  return <Workspace user={user ?? null} />;
}

function SignIn() {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="signin">
      <div className="signin-card">
        <div className="logo">
          <Icon name="notes" size={40} />
        </div>
        <h1>Notes</h1>
        <p>Your notes and meeting summaries, saved automatically on your computer and phone.</p>
        <button
          className="btn primary big wide"
          onClick={() =>
            signInWithGoogle(fb!.auth).catch((e) => {
              console.error(e);
              setError("Sign-in didn't finish. Try again.");
            })
          }
        >
          Sign in with Google
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

const isBlank = (n: Note) =>
  n.text.trim() === "" && !n.summary && !n.transcript && n.deletedAt === null && meeting.getState().recording?.noteId !== n.id;

function Workspace({ user }: { user: User | null }) {
  const store: NoteStore = useMemo(
    () => (fb && user ? new FirestoreStore(fb.db, user.uid) : new LocalStore()),
    [user],
  );
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [view, setViewState] = useState<View>({ kind: "home" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false); // narrow screens: list OR editor
  const [drawer, setDrawer] = useState(false); // narrow screens: sidebar slides in
  const [editingFolder, setEditingFolder] = useState<Folder | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [textSize, setTextSize] = useTextSize();
  const online = useOnline();
  const purged = useRef(false);

  useEffect(() => store.subscribe(setNotes), [store]);

  // The recorder needs to save transcripts and summaries even when its note isn't open.
  const notesRef = useRef<Note[] | null>(null);
  notesRef.current = notes;
  const foldersRef = useRef<Folder[]>([]);
  foldersRef.current = folders;
  useEffect(() => {
    meeting.attach({
      store,
      getNote: (id) => notesRef.current?.find((n) => n.id === id),
      folderNames: () => foldersRef.current.map((f) => f.name),
    });
  }, [store]);
  const { recording } = useMeeting();
  const recordingNote = recording ? notes?.find((n) => n.id === recording.noteId) : undefined;
  useEffect(() => store.subscribeFolders((f) => setFolders([...f].sort((a, b) => a.createdAt - b.createdAt))), [store]);

  // Once per session: permanently remove notes that sat in the trash for 30+ days.
  useEffect(() => {
    if (!notes || purged.current) return;
    purged.current = true;
    const cutoff = Date.now() - TRASH_DAYS * 86_400_000;
    notes.filter((n) => n.deletedAt !== null && n.deletedAt < cutoff).forEach((n) => void store.removeForever(n.id));
  }, [notes, store]);

  const folderForView = view.kind === "folder" ? folders.find((f) => f.id === view.id) : undefined;

  // A folder was deleted (maybe on the other device) while we were looking at it.
  useEffect(() => {
    if (view.kind === "folder" && folders.length && !folderForView) setViewState({ kind: "all" });
  }, [view, folders, folderForView]);

  const visible = useMemo(() => {
    if (!notes) return [];
    const q = query.trim().toLowerCase();
    const inTrash = view.kind === "trash";
    return notes
      .filter((n) => (inTrash ? n.deletedAt !== null : n.deletedAt === null))
      .filter((n) => view.kind !== "folder" || n.folderId === view.id)
      .filter((n) => !q || n.text.toLowerCase().includes(q))
      .sort((a, b) =>
        inTrash
          ? (b.deletedAt ?? 0) - (a.deletedAt ?? 0)
          : Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
      );
  }, [notes, view, query]);

  const counts = useMemo(() => {
    const active = (notes ?? []).filter((n) => n.deletedAt === null && n.text.trim() !== "");
    const byFolder: Record<string, number> = {};
    for (const n of active) if (n.folderId) byFolder[n.folderId] = (byFolder[n.folderId] ?? 0) + 1;
    return {
      all: active.length,
      todo: active.reduce((sum, n) => sum + openTodoCount(n), 0),
      trash: (notes ?? []).filter((n) => n.deletedAt !== null).length,
      byFolder,
    };
  }, [notes]);

  const selected = notes?.find((n) => n.id === selectedId) ?? null;
  const isListView = view.kind === "all" || view.kind === "folder" || view.kind === "trash";

  // Wide screens, list views: always have a note open if there is one.
  useEffect(() => {
    if (!notes || !isListView || isNarrow()) return;
    if (!selected || visible.every((n) => n.id !== selected.id)) setSelectedId(visible[0]?.id ?? null);
  }, [notes, visible, selected, isListView]);

  /** Leaving an empty, never-used note? Clean it up so the list stays tidy. */
  const dropIfBlank = useCallback(
    (keepId?: string) => {
      if (selected && selected.id !== keepId && isBlank(selected)) void store.removeForever(selected.id);
    },
    [selected, store],
  );

  function setView(v: View) {
    setDrawer(false);
    if (sameView(v, view)) return;
    dropIfBlank();
    setViewState(v);
    setQuery("");
    setShowEditor(false);
    setSelectedId(null);
  }

  function open(id: string) {
    dropIfBlank(id);
    const note = notes?.find((n) => n.id === id);
    // Opening from Home / To-do: switch to a list that contains the note.
    if (!isListView || (note && !visible.some((n) => n.id === id))) {
      setViewState(note?.deletedAt ? { kind: "trash" } : { kind: "all" });
      setQuery("");
    }
    setSelectedId(id);
    setShowEditor(true);
    setDrawer(false);
  }

  function newNote() {
    const folderId = view.kind === "folder" ? view.id : null;
    const existingEmpty = notes?.find(isBlank);
    if (existingEmpty) {
      if ((existingEmpty.folderId ?? null) !== folderId) void store.update(existingEmpty.id, { folderId });
    }
    const id = existingEmpty ? existingEmpty.id : store.create(folderId).id;
    if (!isListView || view.kind === "trash") setViewState({ kind: "all" });
    setQuery("");
    setSelectedId(id);
    setShowEditor(true);
    setDrawer(false);
  }

  function backToList() {
    dropIfBlank();
    setShowEditor(false);
    if (isNarrow()) setSelectedId(null);
  }

  function saveFolder(name: string, color: Folder["color"]) {
    if (editingFolder === "new") {
      const f = store.createFolder(name, color);
      setView({ kind: "folder", id: f.id });
    } else if (editingFolder) {
      void store.updateFolder(editingFolder.id, { name, color });
    }
    setEditingFolder(null);
  }

  function deleteFolder(folder: Folder) {
    notes?.filter((n) => n.folderId === folder.id).forEach((n) => void store.update(n.id, { folderId: null }));
    void store.removeFolder(folder.id);
    if (view.kind === "folder" && view.id === folder.id) setView({ kind: "all" });
    setEditingFolder(null);
  }

  const title =
    view.kind === "home"
      ? "Home"
      : view.kind === "todo"
        ? "To-do"
        : view.kind === "trash"
          ? "Trash"
          : view.kind === "folder"
            ? (folderForView?.name ?? "Folder")
            : "All notes";

  const firstName = user?.displayName?.split(" ")[0] ?? null;

  return (
    <div className={`app ts-${textSize} ${showEditor && isListView ? "show-editor" : ""} ${drawer ? "drawer-open" : ""}`}>
      <Sidebar
        view={view}
        folders={folders}
        counts={counts}
        textSize={textSize}
        user={user}
        demo={!fb}
        online={online}
        onView={setView}
        onNew={newNote}
        onNewFolder={() => setEditingFolder("new")}
        onEditFolder={setEditingFolder}
        onTextSize={setTextSize}
        onSignOut={() => fb && confirm("Sign out?") && void signOutUser(fb.auth)}
      />
      <div className="scrim" onClick={() => setDrawer(false)} />

      <main className="main">
        <header className="mobile-bar">
          <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Menu">
            <Icon name="menu" size={24} />
          </button>
          <span className="mobile-title" dir="auto">
            {title}
          </span>
          <button className="icon-btn" onClick={newNote} aria-label="New note">
            <Icon name="plus" size={24} />
          </button>
        </header>

        {view.kind === "home" && notes && (
          <HomePage
            notes={notes}
            folders={folders}
            store={store}
            firstName={firstName}
            onOpen={open}
            onNew={newNote}
            onTodo={() => setView({ kind: "todo" })}
            onAll={() => setView({ kind: "all" })}
            onFolder={(id) => setView({ kind: "folder", id })}
          />
        )}

        {view.kind === "todo" && notes && <TodoPage notes={notes} folders={folders} store={store} onOpen={open} />}

        {isListView && (
          <div className="split">
            <NoteList
              title={title}
              color={folderForView?.color}
              notes={visible}
              folders={folders}
              showFolder={view.kind !== "folder"}
              selectedId={selectedId}
              query={query}
              inTrash={view.kind === "trash"}
              onQuery={setQuery}
              onSelect={open}
              onNew={newNote}
            />
            <section className="detail">
              {selected ? (
                <Editor
                  key={selected.id}
                  note={selected}
                  store={store}
                  folders={folders}
                  onBack={backToList}
                  onTrashed={() => {
                    setShowEditor(false);
                    setSelectedId(null);
                  }}
                  onRestored={() => {
                    setViewState({ kind: "all" });
                    setSelectedId(selected.id);
                  }}
                />
              ) : (
                notes && (
                  <div className="empty-detail">
                    {view.kind === "trash" ? (
                      <p>Pick a note to restore it.</p>
                    ) : (
                      <>
                        <Icon name="notes" size={40} />
                        <h2>Nothing open</h2>
                        <p>Pick a note on the left, or start a new one. Everything saves by itself.</p>
                        <button className="btn primary big" onClick={newNote}>
                          <Icon name="plus" size={22} /> New note
                        </button>
                      </>
                    )}
                  </div>
                )
              )}
            </section>
          </div>
        )}
      </main>

      {recording && recording.noteId !== selectedId && (
        <RecordingPill rec={recording} title={recordingNote ? noteTitle(recordingNote) : "meeting"} onOpen={() => open(recording.noteId)} />
      )}

      {editingFolder && (
        <FolderDialog
          folder={editingFolder === "new" ? null : editingFolder}
          onSave={saveFolder}
          onDelete={() => editingFolder !== "new" && deleteFolder(editingFolder)}
          onClose={() => setEditingFolder(null)}
        />
      )}
    </div>
  );
}
