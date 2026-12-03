import { useCallback, useEffect, useRef, useState } from "react";
import { toggleActionItem, type NoteStore } from "../lib/store";
import { TRASH_DAYS, type Folder, type Note } from "../lib/types";
import { AiNotConnectedError, summarizeNote } from "../lib/summarize";
import { daysLeftInTrash, timeAgo } from "../lib/time";
import { SummaryView } from "./SummaryView";
import { Icon } from "./Icon";
import { meeting, MeetingRecorder, NoAudioError, useMeeting, type Source } from "../lib/meeting";
import { JobStatus, RecordBar, TranscriptView } from "./MeetingBits";
import { RecordDialog } from "./RecordDialog";

const canRecord = MeetingRecorder.supported();

const SAVE_DELAY_MS = 600;

interface Props {
  note: Note;
  store: NoteStore;
  folders: Folder[];
  onBack: () => void;
  onTrashed: () => void;
  onRestored: () => void;
}

export function Editor({ note, store, folders, onBack, onTrashed, onRestored }: Props) {
  const inTrash = note.deletedAt !== null;
  const [text, setText] = useState(note.text);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"notes" | "transcript" | "summary">("notes");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [hideSuggestion, setHideSuggestion] = useState(false);
  const [recordDialog, setRecordDialog] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const { recording, jobs } = useMeeting();
  const recordingThis = recording?.noteId === note.id;
  const job = jobs[note.id];

  // When a recording finishes processing, jump to the new summary.
  const hadJob = useRef(false);
  useEffect(() => {
    if (job && job.phase !== "pending" && job.phase !== "error") hadJob.current = true;
    else if (!job && hadJob.current) {
      hadJob.current = false;
      if (note.summary) setTab("summary");
    }
  }, [job, note.summary]);

  // Refs hold the newest values for the save timer and page-close handler.
  const latestText = useRef(note.text);
  const timer = useRef<number | null>(null);
  const noteId = useRef(note.id);

  /** Write any pending text right now. Returns the updatedAt that was written (or the note's current one). */
  const flush = useCallback((): number => {
    if (timer.current === null) return note.updatedAt;
    window.clearTimeout(timer.current);
    timer.current = null;
    const updatedAt = Date.now();
    void store.update(noteId.current, { text: latestText.current, updatedAt }).finally(() => setSaving(false));
    return updatedAt;
  }, [store, note.updatedAt]);

  // Switching notes: load the new text; save whatever was pending for the old one.
  useEffect(() => {
    noteId.current = note.id;
    latestText.current = note.text;
    setText(note.text);
    setTab("notes");
    setAiError(null);
    return () => {
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  // A change arrived from the other device and we're not mid-typing: show it.
  useEffect(() => {
    if (timer.current === null && note.text !== latestText.current) {
      latestText.current = note.text;
      setText(note.text);
    }
  }, [note.text]);

  // Save if the tab is closed or the phone switches apps.
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flush]);

  function onChange(value: string) {
    setText(value);
    latestText.current = value;
    setSaving(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void store
        .update(noteId.current, { text: latestText.current, updatedAt: Date.now() })
        .finally(() => setSaving(false));
    }, SAVE_DELAY_MS);
  }

  async function makeSummary() {
    if (!latestText.current.trim() && !note.transcript?.trim()) {
      setAiError("Write some notes first, then make the summary.");
      return;
    }
    setAiError(null);
    setAiBusy(true);
    const updatedAt = flush();
    try {
      const summary = await summarizeNote(
        { ...note, text: latestText.current, updatedAt },
        folders.map((f) => f.name),
      );
      await store.update(note.id, { summary });
      setTab("summary");
      setHideSuggestion(false);
    } catch (e) {
      if (e instanceof AiNotConnectedError) {
        setAiError(e.message);
      } else {
        setAiError("Couldn't make the summary. Check your internet connection and try again.");
        console.error(e);
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function startRecording(source: Source) {
    setRecordError(null);
    // An empty note gets a title, so it isn't tidied away as "unused".
    if (!latestText.current.trim()) {
      const when = new Date().toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      onChange(`Meeting · ${when}\n`);
    }
    try {
      await meeting.start(note.id, source);
      setRecordDialog(false);
      setTab("notes");
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") return; // closed the share window
      setRecordError(e instanceof NoAudioError ? e.message : "Couldn't start recording. Try again, or restart the browser.");
      console.error(e);
    }
  }

  const stale = note.summary !== null && note.updatedAt > note.summary.sourceUpdatedAt;
  const folder = folders.find((f) => f.id === note.folderId);
  const suggested =
    !note.folderId && !hideSuggestion && note.summary?.suggestedFolder
      ? folders.find((f) => f.name === note.summary!.suggestedFolder)
      : undefined;

  return (
    <div className="editor">
      <div className="toolbar">
        <button className="icon-btn only-narrow" onClick={onBack} aria-label="Back to notes">
          <Icon name="back" size={24} />
        </button>
        {!inTrash && (
          <label className={`folder-select ${folder ? `fc-${folder.color}` : "none"}`} title="Folder">
            <span className="dot" />
            <select
              value={note.folderId ?? ""}
              onChange={(e) => void store.update(note.id, { folderId: e.target.value || null })}
              aria-label="Folder"
            >
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="meta">
          {inTrash
            ? `In trash · deleted forever in ${daysLeftInTrash(note.deletedAt!, TRASH_DAYS)} days`
            : saving
              ? "Saving…"
              : `Saved · ${timeAgo(note.updatedAt)}`}
        </span>
        <div className="toolbar-right">
          {inTrash ? (
            <>
              <button
                className="btn"
                onClick={() => {
                  void store.update(note.id, { deletedAt: null });
                  onRestored();
                }}
              >
                <Icon name="restore" /> Restore
              </button>
              <button
                className="btn danger ghost"
                onClick={() => {
                  if (confirm("Delete this note forever? This can't be undone.")) {
                    void store.removeForever(note.id);
                    onTrashed();
                  }
                }}
              >
                Delete forever
              </button>
            </>
          ) : (
            <>
              <button
                className={`icon-btn ${note.pinned ? "on" : ""}`}
                onClick={() => void store.update(note.id, { pinned: !note.pinned })}
                aria-label={note.pinned ? "Unpin note" : "Pin note"}
                title={note.pinned ? "Unpin" : "Pin to top"}
              >
                <Icon name="pin" />
              </button>
              <button
                className="icon-btn"
                onClick={() => {
                  flush();
                  void store.update(note.id, { deletedAt: Date.now() });
                  onTrashed();
                }}
                aria-label="Move to trash"
                title="Move to trash"
              >
                <Icon name="trash" />
              </button>
            </>
          )}
        </div>
      </div>

      {!inTrash && (
        <div className="ai-row">
          {(note.summary || note.transcript) && (
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "notes"} onClick={() => setTab("notes")}>
                My notes
              </button>
              {note.transcript && (
                <button role="tab" aria-selected={tab === "transcript"} onClick={() => setTab("transcript")}>
                  Transcript
                </button>
              )}
              {note.summary && (
                <button role="tab" aria-selected={tab === "summary"} onClick={() => setTab("summary")}>
                  Meeting summary{stale ? " •" : ""}
                </button>
              )}
            </div>
          )}
          {!note.summary && !recordingThis && !(job && job.phase !== "error" && job.phase !== "pending") && (
            <button className="btn primary" onClick={makeSummary} disabled={aiBusy}>
              <Icon name="sparkles" /> {aiBusy ? "Making summary…" : "Make meeting summary"}
            </button>
          )}
          {canRecord && !recordingThis && !job && (
            <button
              className="btn"
              onClick={() => {
                setRecordError(null);
                setRecordDialog(true);
              }}
              disabled={!!recording}
              title={recording ? "Already recording another meeting" : "Record a Zoom or Google Meet call"}
            >
              <span className="rec-dot" /> Record meeting
            </button>
          )}
          {recordingThis && recording && <RecordBar rec={recording} />}
          {job && <JobStatus noteId={note.id} job={job} />}
          {suggested && (
            <span className={`suggest fc-${suggested.color}`}>
              <Icon name="sparkles" size={16} /> Suggested folder:
              <span className="tag folder-tag">
                <span className="dot" />
                {suggested.name}
              </span>
              <button className="btn small" onClick={() => void store.update(note.id, { folderId: suggested.id })}>
                Move here
              </button>
              <button className="icon-btn small" onClick={() => setHideSuggestion(true)} aria-label="No thanks">
                <Icon name="x" size={16} />
              </button>
            </span>
          )}
          {aiError && <span className="error">{aiError}</span>}
        </div>
      )}

      {recordDialog && (
        <RecordDialog onStart={(s) => void startRecording(s)} onClose={() => setRecordDialog(false)} error={recordError} />
      )}

      {tab === "transcript" && note.transcript ? (
        <TranscriptView text={note.transcript} />
      ) : tab === "summary" && note.summary ? (
        <SummaryView
          summary={note.summary}
          stale={stale}
          busy={aiBusy}
          onRedo={makeSummary}
          onToggle={(i) => void toggleActionItem(store, note, i)}
        />
      ) : (
        <textarea
          className="note-text"
          value={text}
          onChange={(e) => onChange(e.target.value)}
          readOnly={inTrash}
          autoFocus={!inTrash && note.text === ""}
          placeholder={"Start typing…\nThe first line becomes the title."}
          aria-label="Note"
          spellCheck
        />
      )}
    </div>
  );
}
