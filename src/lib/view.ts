/** Which page is showing. "all", "folder" and "trash" show the notes list + editor. */
export type View =
  | { kind: "home" }
  | { kind: "all" }
  | { kind: "todo" }
  | { kind: "trash" }
  | { kind: "folder"; id: string };

export const sameView = (a: View, b: View) =>
  a.kind === b.kind && (a.kind !== "folder" || (b.kind === "folder" && a.id === b.id));

export type TextSize = "normal" | "large" | "xlarge";
