import { useEffect, useState } from "react";
import { meeting, type Job, type RecordingState } from "../lib/meeting";
import { Icon } from "./Icon";

export function elapsed(startedAt: number): string {
  const s = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Re-render once a second (for the timer). */
function useTick() {
  const [, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setT((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
}

function Level({ level }: { level: number }) {
  return (
    <span className="level" aria-hidden="true">
      {[0.08, 0.2, 0.35, 0.5, 0.7].map((t, i) => (
        <span key={i} className={level > t ? "on" : ""} style={{ height: 6 + i * 3 }} />
      ))}
    </span>
  );
}

/** Shown in the note while it's being recorded. */
export function RecordBar({ rec }: { rec: RecordingState }) {
  useTick();
  return (
    <div className="rec-bar" role="status">
      <span className="rec-dot live" />
      <span className="rec-time">Recording · {elapsed(rec.startedAt)}</span>
      <Level level={rec.level} />
      <span className={`rec-src ${rec.meetingAudio ? "ok" : "bad"}`}>
        <Icon name={rec.meetingAudio ? "check" : "x"} size={14} /> Meeting sound
      </span>
      <span className={`rec-src ${rec.mic ? "ok" : "bad"}`}>
        <Icon name={rec.mic ? "check" : "x"} size={14} /> Your mic
      </span>
      <button className="btn small stop" onClick={() => void meeting.stop()}>
        <Icon name="stop" size={14} /> Stop
      </button>
      {!rec.meetingAudio && (
        <span className="rec-warn">
          The other people won't be recorded. Stop, then start again and turn on "Share audio".
        </span>
      )}
    </div>
  );
}

/** Floating pill when recording a note that isn't open right now. */
export function RecordingPill({ rec, title, onOpen }: { rec: RecordingState; title: string; onOpen: () => void }) {
  useTick();
  return (
    <div className="rec-pill" role="status">
      <span className="rec-dot live" />
      <button className="link" onClick={onOpen} dir="auto">
        Recording “{title}” · {elapsed(rec.startedAt)}
      </button>
      <button className="btn small stop" onClick={() => void meeting.stop()}>
        <Icon name="stop" size={14} /> Stop
      </button>
    </div>
  );
}

/** Progress / problems after a recording: transcribing, summarizing, failed, or waiting. */
export function JobStatus({ noteId, job }: { noteId: string; job: Job }) {
  if (job.phase === "transcribing" || job.phase === "summarizing") {
    return (
      <span className="job busy" role="status">
        <span className="spinner" />
        {job.phase === "summarizing"
          ? "Making the meeting summary…"
          : `Writing out the recording${job.total > 1 ? ` (part ${job.part} of ${job.total})` : ""}… this takes about a minute`}
      </span>
    );
  }
  return (
    <span className={`job ${job.phase === "error" ? "bad" : ""}`} role="status">
      {job.phase === "error" ? job.message : "A recording of this meeting hasn't been written out yet."}
      <button className="btn small" onClick={() => void meeting.process(noteId)}>
        <Icon name="refresh" size={14} /> {job.phase === "error" ? "Try again" : "Write it out now"}
      </button>
    </span>
  );
}

/** The transcript tab. */
export function TranscriptView({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const paragraphs = text.split(/\n{2,}|\n(?=[^\n:]{1,40}:\s)/).filter((p) => p.trim());
  return (
    <div className="summary transcript">
      <div className="sum-head">
        <h2>Transcript</h2>
        <div className="sum-actions">
          <button
            className="btn small"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
            }
          >
            <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      {paragraphs.map((p, i) => {
        const m = p.match(/^([^\n:]{1,40}):\s*([\s\S]*)$/);
        // Follow the language of what was said (not of the "Speaker 1" label): Hebrew reads right-to-left.
        const said = m ? m[2] : p;
        const firstLetter = said.match(/[A-Za-z\u0590-\u05FF]/)?.[0] ?? "";
        const dir = /[\u0590-\u05FF]/.test(firstLetter) ? "rtl" : "ltr";
        return (
          <p key={i} dir={dir} className="tr-par">
            {m ? (
              <>
                <b className="speaker">{m[1]}</b> {m[2]}
              </>
            ) : (
              p
            )}
          </p>
        );
      })}
      <p className="sum-foot">Written out by AI from the recording. Names and numbers can be misheard.</p>
    </div>
  );
}
