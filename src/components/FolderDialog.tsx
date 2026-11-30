import { useEffect, useRef, useState } from "react";
import { FOLDER_COLORS, type Folder, type FolderColor } from "../lib/types";
import { Icon } from "./Icon";

interface Props {
  /** null = making a new folder */
  folder: Folder | null;
  onSave: (name: string, color: FolderColor) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function FolderDialog({ folder, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState<FolderColor>(folder?.color ?? "blue");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim()) onSave(name.trim(), color);
  }

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-label={folder ? "Edit folder" : "New folder"}>
        <div className="modal-head">
          <h2>{folder ? "Edit folder" : "New folder"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <label className="field">
          <span>Name</span>
          <input
            ref={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Work, Family, Clients"
            dir="auto"
            maxLength={40}
          />
        </label>
        <div className="field">
          <span>Color</span>
          <div className="swatches" role="radiogroup" aria-label="Folder color">
            {FOLDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === color}
                aria-label={c}
                className={`swatch fc-${c} ${c === color ? "on" : ""}`}
                onClick={() => setColor(c)}
              >
                {c === color && <Icon name="check" size={16} />}
              </button>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          {folder && (
            <button
              type="button"
              className="btn ghost danger"
              onClick={() => confirm(`Delete the folder "${folder.name}"? Its notes are kept, just without a folder.`) && onDelete()}
            >
              Delete folder
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            {folder ? "Save" : "Create folder"}
          </button>
        </div>
      </form>
    </div>
  );
}
