import { useState } from "react";
import type { MeetingSummary } from "../lib/types";
import { summaryToText } from "../lib/summarize";
import { Icon } from "./Icon";

function Section({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section className="sum-section">
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={i} dir="auto">
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}

interface Props {
  summary: MeetingSummary;
  stale: boolean;
  busy: boolean;
  onRedo: () => void;
  onToggle: (index: number) => void;
}

export function SummaryView({ summary, stale, busy, onRedo, onToggle }: Props) {
  const [copied, setCopied] = useState(false);
  // Phones (and Windows) have a share sheet: WhatsApp, email, etc.
  const canShare = typeof navigator.share === "function";

  async function share() {
    try {
      await navigator.share({ title: summary.title || "Meeting summary", text: summaryToText(summary) });
    } catch {
      /* closed the share sheet — fine */
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(summaryToText(summary));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — nothing useful to do */
    }
  }

  return (
    <div className="summary">
      {stale && (
        <div className="banner">
          <span>Your notes changed after this summary was made.</span>
          <button className="btn small" onClick={onRedo} disabled={busy}>
            <Icon name="refresh" size={16} /> {busy ? "Updating…" : "Update summary"}
          </button>
        </div>
      )}
      <div className="sum-head">
        <h2 dir="auto">{summary.title || "Meeting summary"}</h2>
        <div className="sum-actions">
          {canShare && (
            <button className="btn small" onClick={share}>
              <Icon name="share" size={16} /> Share
            </button>
          )}
          <button className="btn small" onClick={copy}>
            <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Copied" : "Copy"}
          </button>
          {!stale && (
            <button className="btn small ghost" onClick={onRedo} disabled={busy}>
              <Icon name="refresh" size={16} /> {busy ? "Redoing…" : "Redo"}
            </button>
          )}
        </div>
      </div>
      <Section title="Attendees" items={summary.attendees} />
      <Section title="Key points" items={summary.keyPoints} />
      <Section title="Decisions" items={summary.decisions} />
      {summary.actionItems.length > 0 && (
        <section className="sum-section">
          <h3>Action items</h3>
          <ul className="actions-list">
            {summary.actionItems.map((a, i) => (
              <li key={i} className={a.done ? "done" : ""}>
                <button
                  className="check"
                  role="checkbox"
                  aria-checked={!!a.done}
                  aria-label={a.done ? "Mark as not done" : "Mark as done"}
                  onClick={() => onToggle(i)}
                >
                  {a.done && <Icon name="check" size={15} />}
                </button>
                <span dir="auto" className="task">
                  {a.task}
                </span>
                {(a.owner || a.due) && (
                  <span className="meta" dir="auto">
                    {[a.owner, a.due].filter(Boolean).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Section title="Next steps" items={summary.nextSteps} />
      <Section title="Open questions" items={summary.openQuestions} />
      <p className="sum-foot">AI-made from your notes. Check names and numbers before sending.</p>
    </div>
  );
}
