import { getAI, getGenerativeModel, GoogleAIBackend, Schema, ThinkingLevel, type AI, type Part } from "firebase/ai";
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
- Sometimes a <transcript> of the meeting recording comes with the notes. Then the transcript is the main source of facts, and the notes show what the writer cared about most: make sure those points are covered. Transcripts often misspell names; prefer the spellings in the notes. Labels like "Speaker 1" are not names; only list real names in attendees.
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
  const transcript = note.transcript?.trim() ? `\n\n<transcript>\n${note.transcript.trim()}\n</transcript>` : "";
  const prompt = `The writer's folders:\n${folders}\n\nNotes written on ${written}:\n\n<notes>\n${note.text}\n</notes>${transcript}`;

  // Fast model first (about 1 second). If it fails, try the bigger model once.
  let text: string;
  try {
    text = await generate(ai, AI_MODEL, prompt, transcript ? 60_000 : 20_000);
  } catch (e) {
    console.warn(`${AI_MODEL} failed, trying ${AI_FALLBACK_MODEL}`, e);
    text = await generate(ai, AI_FALLBACK_MODEL, prompt, transcript ? 120_000 : 45_000, ThinkingLevel.LOW);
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

const TRANSCRIBE_PROMPT = `Transcribe this meeting recording.
- Write what was said in the language it was spoken (English, Hebrew, or both). Don't translate.
- Start a new paragraph whenever the speaker changes, beginning with a label and a colon: the person's name if it's clear from the conversation, otherwise "Speaker 1", "Speaker 2", and so on.
- Leave out filler words (um, uh), false starts and silences. Don't summarize, explain, or add anything.
- If there is no speech at all, reply with exactly: (no speech)`;

export const NO_SPEECH = "(no speech)";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Turn one recorded audio file (up to ~20 minutes) into a transcript with speaker labels. */
export async function transcribeAudio(audio: Blob): Promise<string> {
  const fb = getFirebase();
  if (!fb) throw new AiNotConnectedError();
  const ai = getAI(fb.app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  const parts: Part[] = [
    { type: "inlineData", inlineData: { mimeType: audio.type.split(";")[0] || "audio/webm", data: await blobToBase64(audio) } },
    { type: "text", text: TRANSCRIBE_PROMPT },
  ];
  const run = async (modelName: string, timeout: number, thinkingLevel?: ThinkingLevel) => {
    const model = getGenerativeModel(
      ai,
      { model: modelName, generationConfig: thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {} },
      { timeout },
    );
    return (await model.generateContent(parts)).response.text().trim();
  };
  try {
    return await run(AI_MODEL, 180_000);
  } catch (e) {
    console.warn(`${AI_MODEL} transcription failed, trying ${AI_FALLBACK_MODEL}`, e);
    return await run(AI_FALLBACK_MODEL, 240_000, ThinkingLevel.LOW);
  }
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
