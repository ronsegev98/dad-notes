export interface ActionItem {
  task: string;
  owner: string;
  due: string;
  /** ticked off in the summary or the To-do page */
  done?: boolean;
}

export interface MeetingSummary {
  title: string;
  attendees: string[];
  keyPoints: string[];
  decisions: string[];
  actionItems: ActionItem[];
  nextSteps: string[];
  openQuestions: string[];
  /** name of the existing folder the AI thinks fits best, or "" */
  suggestedFolder?: string;
  createdAt: number;
  /** note.updatedAt at the moment the summary was made — lets us tell if notes changed since */
  sourceUpdatedAt: number;
}

export interface Note {
  id: string;
  text: string;
  pinned: boolean;
  /** null (or missing, for notes made before folders existed) = no folder */
  folderId?: string | null;
  createdAt: number;
  updatedAt: number;
  /** set when moved to trash; null while the note is active */
  deletedAt: number | null;
  summary: MeetingSummary | null;
  /** text of the recorded meeting (Gemini transcription), added after a recording */
  transcript?: string | null;
}

export type NotePatch = Partial<Omit<Note, "id" | "createdAt">>;

export const FOLDER_COLORS = ["blue", "green", "orange", "red", "purple", "teal", "pink", "gray"] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];

export interface Folder {
  id: string;
  name: string;
  color: FolderColor;
  createdAt: number;
}

export type FolderPatch = Partial<Pick<Folder, "name" | "color">>;

export const TRASH_DAYS = 30;

export function noteTitle(note: Pick<Note, "text">): string {
  const first = note.text.split("\n").find((line) => line.trim() !== "");
  return first ? first.trim() : "New note";
}

export function notePreview(note: Pick<Note, "text">): string {
  const lines = note.text.split("\n").filter((line) => line.trim() !== "");
  return lines.slice(1, 3).join(" · ");
}

export function openTodoCount(note: Note): number {
  return note.summary?.actionItems.filter((a) => !a.done).length ?? 0;
}
