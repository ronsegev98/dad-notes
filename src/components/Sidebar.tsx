import type { User } from "firebase/auth";
import type { Folder } from "../lib/types";
import { sameView, type TextSize, type View } from "../lib/view";
import { Icon, type IconName } from "./Icon";

interface Props {
  view: View;
  folders: Folder[];
  counts: { all: number; todo: number; trash: number; byFolder: Record<string, number> };
  textSize: TextSize;
  user: User | null;
  demo: boolean;
  online: boolean;
  onView: (v: View) => void;
  onNew: () => void;
  onNewFolder: () => void;
  onEditFolder: (f: Folder) => void;
  onTextSize: (s: TextSize) => void;
  onSignOut: () => void;
}

export function Sidebar(p: Props) {
  const navItem = (v: View, icon: IconName, label: string, count?: number) => (
    <button className={`nav-item ${sameView(p.view, v) ? "on" : ""}`} onClick={() => p.onView(v)}>
      <Icon name={icon} size={19} />
      <span className="nav-label">{label}</span>
      {!!count && <span className="nav-count">{count}</span>}
    </button>
  );

  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand">
        <span className="brand-logo">
          <Icon name="notes" size={20} />
        </span>
        Notes
      </div>

      <button className="btn primary big wide" onClick={p.onNew}>
        <Icon name="plus" size={22} /> New note
      </button>

      <div className="nav-group">
        {navItem({ kind: "home" }, "home", "Home")}
        {navItem({ kind: "all" }, "stack", "All notes", p.counts.all)}
        {navItem({ kind: "todo" }, "todo", "To-do", p.counts.todo)}
      </div>

      <div className="nav-head">
        <span>Folders</span>
        <button className="icon-btn small" onClick={p.onNewFolder} aria-label="New folder" title="New folder">
          <Icon name="plus" size={18} />
        </button>
      </div>
      <div className="nav-group folders">
        {p.folders.map((f) => {
          const v: View = { kind: "folder", id: f.id };
          return (
            <div key={f.id} className={`nav-item folder-item fc-${f.color} ${sameView(p.view, v) ? "on" : ""}`}>
              <button className="folder-open" onClick={() => p.onView(v)}>
                <span className="dot" />
                <span className="nav-label" dir="auto">
                  {f.name}
                </span>
                {!!p.counts.byFolder[f.id] && <span className="nav-count">{p.counts.byFolder[f.id]}</span>}
              </button>
              <button className="folder-edit" onClick={() => p.onEditFolder(f)} aria-label={`Edit folder ${f.name}`} title="Rename, recolor or delete">
                <Icon name="edit" size={16} />
              </button>
            </div>
          );
        })}
        {p.folders.length === 0 && (
          <button className="nav-empty" onClick={p.onNewFolder}>
            + Make your first folder (Work, Family…)
          </button>
        )}
      </div>

      <div className="grow" />

      {navItem({ kind: "trash" }, "trash", "Trash", p.counts.trash)}

      <div className="side-foot">
        <div className="text-size" role="radiogroup" aria-label="Text size">
          <Icon name="text" size={18} />
          {(["normal", "large", "xlarge"] as TextSize[]).map((s, i) => (
            <button
              key={s}
              role="radio"
              aria-checked={p.textSize === s}
              className={p.textSize === s ? "on" : ""}
              onClick={() => p.onTextSize(s)}
              style={{ fontSize: 13 + i * 3 }}
              title={["Normal text", "Large text", "Extra large text"][i]}
            >
              A
            </button>
          ))}
        </div>
        {p.demo ? (
          <span className="pill warn">Demo mode · this browser only</span>
        ) : (
          p.user && (
            <button className="account" onClick={p.onSignOut} title={`Signed in as ${p.user.email} · click to sign out`}>
              <span className="avatar">
                {p.user.photoURL ? <img src={p.user.photoURL} alt="" referrerPolicy="no-referrer" /> : (p.user.displayName ?? "?")[0]}
              </span>
              <span className="account-text">
                <span className="account-name">{p.user.displayName ?? p.user.email}</span>
                <span className={`sync ${p.online ? "ok" : "warn"}`}>
                  <Icon name={p.online ? "cloud" : "cloudOff"} size={14} />
                  {p.online ? "Synced" : "Offline · will sync later"}
                </span>
              </span>
            </button>
          )
        )}
      </div>
    </nav>
  );
}
