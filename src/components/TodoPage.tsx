import { useState } from "react";
import { toggleActionItem, type NoteStore } from "../lib/store";
import { noteTitle, type ActionItem, type Folder, type Note } from "../lib/types";
import { timeAgo } from "../lib/time";
import { Icon } from "./Icon";

export interface TodoEntry {
  note: Note;
  item: ActionItem;
  index: number;
}

/** Every action item from every summary (notes in the trash excluded), newest meetings first. */
export function collectTodos(notes: Note[]): TodoEntry[] {
  return notes
    .filter((n) => n.deletedAt === null && n.summary)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((note) => note.summary!.actionItems.map((item, index) => ({ note, item, index })));
}

/** "Me", or no owner at all, counts as his. */
export const isMine = (a: ActionItem) => !a.owner.trim() || /^(me|i|myself|אני)$/i.test(a.owner.trim());

export function TodoRow({ e, store, onOpen, showNote }: { e: TodoEntry; store: NoteStore; onOpen: (id: string) => void; showNote: boolean }) {
  const { item } = e;
  return (
    <li className={`todo ${item.done ? "done" : ""}`}>
      <button
        className="check"
        role="checkbox"
        aria-checked={!!item.done}
        aria-label={item.done ? "Mark as not done" : "Mark as done"}
        onClick={() => void toggleActionItem(store, e.note, e.index)}
      >
        {item.done && <Icon name="check" size={15} />}
      </button>
      <span className="todo-body">
        <span className="todo-task" dir="auto">
          {item.task}
        </span>
        <span className="todo-meta" dir="auto">
          {[item.owner, item.due].filter(Boolean).join(" · ")}
          {showNote && (
            <button className="link" onClick={() => onOpen(e.note.id)} dir="auto">
              {e.note.summary?.title || noteTitle(e.note)}
            </button>
          )}
        </span>
      </span>
    </li>
  );
}

interface Props {
  notes: Note[];
  folders: Folder[];
  store: NoteStore;
  onOpen: (id: string) => void;
}

export function TodoPage({ notes, folders, store, onOpen }: Props) {
  const [mineOnly, setMineOnly] = useState(false);
  const all = collectTodos(notes).filter((e) => !mineOnly || isMine(e.item));
  const open = all.filter((e) => !e.item.done);
  const done = all.filter((e) => e.item.done);

  // Group open items under the meeting they came from.
  const byNote = new Map<string, TodoEntry[]>();
  for (const e of open) byNote.set(e.note.id, [...(byNote.get(e.note.id) ?? []), e]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>To-do</h1>
          <p className="sub">Action items from your meeting summaries. Tick them off here or in the summary.</p>
        </div>
        <div className="seg" role="radiogroup" aria-label="Whose tasks">
          <button role="radio" aria-checked={!mineOnly} className={!mineOnly ? "on" : ""} onClick={() => setMineOnly(false)}>
            Everyone
          </button>
          <button role="radio" aria-checked={mineOnly} className={mineOnly ? "on" : ""} onClick={() => setMineOnly(true)}>
            Just mine
          </button>
        </div>
      </header>

      {open.length === 0 && (
        <div className="empty-card">
          <Icon name="todo" size={32} />
          <p>{all.length ? "All done. Nice work." : "No action items yet. Make a meeting summary and its tasks will show up here."}</p>
        </div>
      )}

      {[...byNote.values()].map((entries) => {
        const note = entries[0].note;
        const folder = folders.find((f) => f.id === note.folderId);
        return (
          <section key={note.id} className={`todo-group ${folder ? `fc-${folder.color}` : ""}`}>
            <button className="todo-group-head" onClick={() => onOpen(note.id)}>
              <span className="dot" />
              <span dir="auto">{note.summary?.title || noteTitle(note)}</span>
              <span className="muted">{timeAgo(note.updatedAt)}</span>
              <Icon name="arrow" size={16} />
            </button>
            <ul className="todo-list">
              {entries.map((e) => (
                <TodoRow key={e.index} e={e} store={store} onOpen={onOpen} showNote={false} />
              ))}
            </ul>
          </section>
        );
      })}

      {done.length > 0 && (
        <details className="done-block">
          <summary>Done ({done.length})</summary>
          <ul className="todo-list">
            {done.map((e) => (
              <TodoRow key={`${e.note.id}-${e.index}`} e={e} store={store} onOpen={onOpen} showNote />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
