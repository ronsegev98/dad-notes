import { useEffect, useState } from "react";
import type { Source } from "../lib/meeting";
import { Icon } from "./Icon";

const SOURCE_KEY = "dad-notes.recordSource";

interface Props {
  onStart: (source: Source) => void;
  onClose: () => void;
  error: string | null;
}

export function RecordDialog({ onStart, onClose, error }: Props) {
  const [source, setSource] = useState<Source>(() => {
    try {
      return (localStorage.getItem(SOURCE_KEY) as Source) || "screen";
    } catch {
      return "screen";
    }
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function start() {
    try {
      localStorage.setItem(SOURCE_KEY, source);
    } catch {
      /* not remembered — fine */
    }
    onStart(source);
  }

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide" role="dialog" aria-label="Record a meeting">
        <div className="modal-head">
          <h2>Record a meeting</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>

        <p className="modal-text">Where is the meeting?</p>
        <div className="source-cards" role="radiogroup" aria-label="Meeting app">
          <button role="radio" aria-checked={source === "screen"} className={`source-card ${source === "screen" ? "on" : ""}`} onClick={() => setSource("screen")}>
            <Icon name="screen" size={26} />
            <strong>Zoom app</strong>
            <span>or any other meeting app</span>
          </button>
          <button role="radio" aria-checked={source === "tab"} className={`source-card ${source === "tab" ? "on" : ""}`} onClick={() => setSource("tab")}>
            <Icon name="globe" size={26} />
            <strong>Google Meet</strong>
            <span>or Zoom in the browser</span>
          </button>
        </div>

        <ol className="steps">
          <li>Click <b>Start recording</b>. A window opens asking what to share.</li>
          {source === "screen" ? (
            <li>
              Pick the <b>Entire screen</b> tab, click the screen, and turn on <b>Also share system audio</b>.
            </li>
          ) : (
            <li>
              Pick the <b>Chrome tab</b> with the meeting and keep <b>Also share tab audio</b> turned on.
            </li>
          )}
          <li>Click <b>Share</b>. Keep typing notes as usual. When the meeting ends, click <b>Stop</b>.</li>
        </ol>

        <p className="consent">
          <Icon name="mic" size={16} /> Tell everyone in the meeting that you're recording. Nothing is shown to them
          automatically.
        </p>
        <p className="fine">
          The recording stays on this computer until it's turned into text by Google Gemini, then it's deleted. Only
          the text is kept with the note.
        </p>

        {error && <p className="error">{error}</p>}

        <div className="modal-foot">
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn record" onClick={start}>
            <span className="rec-dot" /> Start recording
          </button>
        </div>
      </div>
    </div>
  );
}
