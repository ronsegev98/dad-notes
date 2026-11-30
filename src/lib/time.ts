export function timeAgo(t: number): string {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const d = new Date(t);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function daysLeftInTrash(deletedAt: number, trashDays: number): number {
  return Math.max(0, Math.ceil(trashDays - (Date.now() - deletedAt) / 86_400_000));
}

/** Section heading for the notes list: Today, Yesterday, Previous 7 days, … then by month. */
export function dateGroup(t: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - day) return "Yesterday";
  if (t >= startOfToday - 6 * day) return "Previous 7 days";
  if (t >= startOfToday - 29 * day) return "Previous 30 days";
  return new Date(t).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function longDate(t = Date.now()): string {
  return new Date(t).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
