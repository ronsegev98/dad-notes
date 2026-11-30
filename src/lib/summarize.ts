import { getAI, getGenerativeModel, GoogleAIBackend, Schema, ThinkingLevel, type AI } from "firebase/ai";
import { AI_FALLBACK_MODEL, AI_MODEL } from "../firebaseConfig";
import { getFirebase } from "./firebase";
import type { MeetingSummary, Note } from "./types";

export class AiNotConnectedError extends Error {
  constructor() {
    super("AI summaries turn on after the Firebase setup (see SETUP.md).");
  }
}

const SYSTEM_PROMPT = `You turn a person's raw, shorthand meeting notes into a clean, organized meeting summary.

About the notes:
- They were typed quickly during or right after a meeting. They make sense to the writer but are terse: abbreviations, fragments, arrows, missing words.
- They are mostly English, sometimes Hebrew, sometimes both in one note.
- "Me", "I", or tasks with no named person usually belong to the writer.

Rules:
- Use only what is in the notes. Never invent names, numbers, dates, or decisions. If something is unclear, put it under openQuestions instead of guessing.
- Expand shorthand into clear, short sentences a colleague could read.
- Write in the main language of the notes (usually English). If the notes are mostly Hebrew, write in Hebrew. Keep names and specific terms exactly as written.
- Resolve relative dates ("tomorrow", "next Sunday") against the date the notes were written, and write them as dates.
- actionItems: one entry per concrete task. owner = who does it ("Me" for the writer), or "" if unknown. due = date or timeframe, or "" if none.
- Keep every list short and skimmable. Empty lists are fine.
- title: a short name for the meeting (topic and/or who it was with).
- folder: pick the best-fitting folder from the list of the writer's folders given with the notes, copied exactly. Use "" if none clearly fits or the list is empty.`;

const summarySchema = Schema.object({
  properties: {
    title: Schema.string(),
    attendees: Schema.array({ items: Schema.string() }),
    keyPoints: Schema.array({ items: Schema.string() }),
    decisions: Schema.array({ items: Schema.string() }),
    actionItems: Schema.array({
      items: Schema.object({
        properties: { task: Schema.string(), owner: Schema.string(), due: Schema.string() },
      }),
    }),
    nextSteps: Schema.array({ items: Schema.string() }),
    openQuestions: Schema.array({ items: Schema.string() }),
    folder: Schema.string(),
  },
});

export function isAiAvailable() {
  return getFirebase() !== null;
}

export async function summarizeNote(note: Note, folderNames: string[] = []): Promise<MeetingSummary> {
  const fb = getFirebase();
  if (!fb) throw new AiNotConnectedError();

  // AI Logic only accepts fresh one-time ("limited-use") App Check tokens.
  const ai = getAI(fb.app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  const written = new Date(note.createdAt).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const folders = folderNames.length ? folderNames.map((f) => `- ${f}`).join("\n") : "(none)";
  const prompt = `The writer's folders:\n${folders}\n\nNotes written on ${written}:\n\n<notes>\n${note.text}\n</notes>`;

  // Fast model first (about 1 second). If it fails, try the bigger model once.
  let text: string;
  try {
    text = await generate(ai, AI_MODEL, prompt, 20_000);
  } catch (e) {
    console.warn(`${AI_MODEL} failed, trying ${AI_FALLBACK_MODEL}`, e);
    text = await generate(ai, AI_FALLBACK_MODEL, prompt, 45_000, ThinkingLevel.LOW);
  }
  const parsed = JSON.parse(text) as Omit<MeetingSummary, "createdAt" | "sourceUpdatedAt"> & { folder?: string };

  return {
    title: parsed.title ?? "",
    attendees: parsed.attendees ?? [],
    keyPoints: parsed.keyPoints ?? [],
    decisions: parsed.decisions ?? [],
    actionItems: (parsed.actionItems ?? []).map((a) => ({ task: a.task ?? "", owner: a.owner ?? "", due: a.due ?? "", done: false })),
    nextSteps: parsed.nextSteps ?? [],
    openQuestions: parsed.openQuestions ?? [],
    // Only keep a suggestion that matches a real folder.
    suggestedFolder: folderNames.find((f) => f.toLowerCase() === (parsed.folder ?? "").trim().toLowerCase()) ?? "",
    createdAt: Date.now(),
    sourceUpdatedAt: note.updatedAt,
  };
}

async function generate(
  ai: AI,
  modelName: string,
  prompt: string,
  timeoutMs: number,
  thinkingLevel?: ThinkingLevel,
): Promise<string> {
  const model = getGenerativeModel(
    ai,
    {
      model: modelName,
      systemInstruction: SYSTEM_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: summarySchema,
        // Only set for models that support it (flash-lite rejects some levels).
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
      },
    },
    { timeout: timeoutMs },
  );
  const result = await model.generateContent(prompt);
  return result.response.text();
}

/** Plain-text version for pasting into email or WhatsApp. */
export function summaryToText(s: MeetingSummary): string {
  const out: string[] = [s.title || "Meeting summary", ""];
  const section = (heading: string, items: string[]) => {
    if (!items.length) return;
    out.push(heading, ...items.map((i) => `• ${i}`), "");
  };
  section("Attendees", s.attendees);
  section("Key points", s.keyPoints);
  section("Decisions", s.decisions);
  section(
    "Action items",
    s.actionItems.map((a) => [a.done ? "✓" : "☐", a.task, a.owner && `(${a.owner})`, a.due && `— ${a.due}`].filter(Boolean).join(" ")),
  );
  section("Next steps", s.nextSteps);
  section("Open questions", s.openQuestions);
  return out.join("\n").trim();
}
