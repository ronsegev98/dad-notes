import type { Folder, Note } from "../lib/types";
import { noteTitle, notePreview, openTodoCount } from "../lib/types";
import { dateGroup, timeAgo } from "../lib/time";
import { Icon } from "./Icon";

interface Props {
  title: string;
  /** color of the folder being shown, if it's a folder */
  color?: string;
  notes: Note[];
  folders: Folder[];
  showFolder: boolean;
  selectedId: string | null;
  query: string;
  inTrash: boolean;
  onQuery: (q: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
}

/** Split into Pinned / Today / Yesterday / … sections, keeping the given order inside each. */
function groupNotes(notes: Note[], inTrash: boolean) {
  const groups: { label: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const label = !inTrash && n.pinned ? "Pinned" : dateGroup(inTrash ? (n.deletedAt ?? n.updatedAt) : n.updatedAt);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.notes.push(n);
    else groups.push({ label, notes: [n] });
  }
  return groups;
}

export function NoteList(p: Props) {
  const folderOf = (n: Note) => p.folders.find((f) => f.id === n.folderId);

  return (
    <aside className="list">
      <div className="list-top">
        <h1 className={`list-title ${p.color ? `fc-${p.color}` : ""}`} dir="auto">
          {p.color && <span className="dot big" />}
          {p.title}
        </h1>
        {p.inTrash ? (
          <p className="hint">Notes in the trash are deleted forever after 30 days.</p>
        ) : (
          <label className="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
              placeholder="Search notes"
              aria-label="Search notes"
              dir="auto"
            />
          </label>
        )}
      </div>

      <div className="items">
        {groupNotes(p.notes, p.inTrash).map((g) => (
          <section key={g.label} className="group">
            <h2 className="group-label">
              {g.label === "Pinned" && <Icon name="pin" size={13} />} {g.label}
            </h2>
            <ul>
              {g.notes.map((n) => {
                const folder = folderOf(n);
                const todos = openTodoCount(n);
                return (
                  <li key={n.id}>
                    <button
                      className={`card ${n.id === p.selectedId ? "sel" : ""} ${folder ? `fc-${folder.color}` : ""}`}
                      onClick={() => p.onSelect(n.id)}
                    >
                      <span className="card-title" dir="auto">
                        {noteTitle(n)}
                      </span>
                      {notePreview(n) && (
                        <span className="card-preview" dir="auto">
                          {notePreview(n)}
                        </span>
                      )}
                      <span className="card-meta">
                        <span>{timeAgo(p.inTrash && n.deletedAt ? n.deletedAt : n.updatedAt)}</span>
                        {p.showFolder && folder && (
                          <span className="tag folder-tag" dir="auto">
                            <span className="dot" />
                            {folder.name}
                          </span>
                        )}
                        {n.summary && !p.inTrash && (
                          <span className="tag summary-tag">
                            <Icon name="sparkles" size={12} /> Summary
                          </span>
                        )}
                        {n.transcript && !p.inTrash && (
                          <span className="tag">
                            <Icon name="mic" size={12} /> Recorded
                          </span>
                        )}
                        {todos > 0 && !p.inTrash && (
                          <span className="tag todo-tag">
                            {todos} to-do{todos > 1 ? "s" : ""}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {p.notes.length === 0 && (
          <div className="empty">
            {p.inTrash ? (
              "The trash is empty."
            ) : p.query ? (
              "No notes match your search."
            ) : (
              <>
                <p>No notes here yet.</p>
                <button className="btn primary" onClick={p.onNew}>
                  <Icon name="plus" /> New note
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
