import type { NoteStore } from "../lib/store";
import { noteTitle, notePreview, openTodoCount, type Folder, type Note } from "../lib/types";
import { greeting, longDate, timeAgo } from "../lib/time";
import { collectTodos, TodoRow } from "./TodoPage";
import { Icon } from "./Icon";

interface Props {
  notes: Note[];
  folders: Folder[];
  store: NoteStore;
  firstName: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onTodo: () => void;
  onAll: () => void;
  onFolder: (id: string) => void;
}

export function HomePage(p: Props) {
  const active = p.notes.filter((n) => n.deletedAt === null && n.text.trim() !== "");
  const recent = [...active].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const todos = collectTodos(p.notes).filter((e) => !e.item.done);
  const folderOf = (n: Note) => p.folders.find((f) => f.id === n.folderId);

  return (
    <div className="page home">
      <header className="hero">
        <p className="hero-date">{longDate()}</p>
        <h1 dir="auto">
          {greeting()}
          {p.firstName ? `, ${p.firstName}` : ""}
        </h1>
        <button className="btn primary big" onClick={p.onNew}>
          <Icon name="plus" size={22} /> New note
        </button>
      </header>

      <div className="home-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>
              <Icon name="todo" size={19} /> Open to-dos
              {todos.length > 0 && <span className="count">{todos.length}</span>}
            </h2>
            {todos.length > 0 && (
              <button className="link" onClick={p.onTodo}>
                See all
              </button>
            )}
          </div>
          {todos.length === 0 ? (
            <p className="muted pad">Tasks from your meeting summaries will show up here.</p>
          ) : (
            <ul className="todo-list">
              {todos.slice(0, 5).map((e) => (
                <TodoRow key={`${e.note.id}-${e.index}`} e={e} store={p.store} onOpen={p.onOpen} showNote />
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>
              <Icon name="folder" size={19} /> Folders
            </h2>
          </div>
          {p.folders.length === 0 ? (
            <p className="muted pad">Use the + next to "Folders" to make one, like Work or Family.</p>
          ) : (
            <div className="folder-chips">
              {p.folders.map((f) => (
                <button key={f.id} className={`folder-chip fc-${f.color}`} onClick={() => p.onFolder(f.id)}>
                  <Icon name="folder" size={18} />
                  <span dir="auto">{f.name}</span>
                  <span className="count">{active.filter((n) => n.folderId === f.id).length}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="recent">
        <div className="panel-head">
          <h2>Recent notes</h2>
          {active.length > 0 && (
            <button className="link" onClick={p.onAll}>
              All notes
            </button>
          )}
        </div>
        {recent.length === 0 ? (
          <div className="empty-card">
            <Icon name="notes" size={32} />
            <p>Nothing here yet. Click "New note" and start typing; it saves by itself.</p>
          </div>
        ) : (
          <div className="recent-grid">
            {recent.map((n) => {
              const folder = folderOf(n);
              const todo = openTodoCount(n);
              return (
                <button key={n.id} className={`tile ${folder ? `fc-${folder.color}` : ""}`} onClick={() => p.onOpen(n.id)}>
                  <span className="tile-title" dir="auto">
                    {noteTitle(n)}
                  </span>
                  <span className="tile-preview" dir="auto">
                    {notePreview(n) || " "}
                  </span>
                  <span className="card-meta">
                    <span>{timeAgo(n.updatedAt)}</span>
                    {folder && (
                      <span className="tag folder-tag" dir="auto">
                        <span className="dot" />
                        {folder.name}
                      </span>
                    )}
                    {n.summary && (
                      <span className="tag summary-tag">
                        <Icon name="sparkles" size={12} /> Summary
                      </span>
                    )}
                    {todo > 0 && <span className="tag todo-tag">{todo} to-do{todo > 1 ? "s" : ""}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
