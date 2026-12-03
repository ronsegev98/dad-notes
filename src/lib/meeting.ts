import { useSyncExternalStore } from "react";
import { appendChunk, deleteSegment, listSegments, pendingNoteIds, type Segment } from "./audioStore";
import { AiNotConnectedError, NO_SPEECH, summarizeNote, transcribeAudio } from "./summarize";
import type { NoteStore } from "./store";
import type { Note } from "./types";

/**
 * Meeting recording (PC only).
 *
 * How it works:
 * 1. getDisplayMedia asks Chrome/Edge to share the Zoom window/screen or the Meet tab *with its audio* —
 *    that's how a web page can hear the other people in the call. We drop the video right away.
 * 2. getUserMedia adds his microphone, so his own voice is in the recording too.
 * 3. The Web Audio API mixes both into one track, which MediaRecorder saves as WebM/Opus
 *    (small: about 11 MB an hour), straight into IndexedDB every few seconds.
 * 4. Every 20 minutes a new audio file starts, so each one is small enough to send to Gemini.
 * 5. On Stop: each file is transcribed by Gemini, the transcript is saved on the note,
 *    the local audio is deleted, and a meeting summary is made from notes + transcript.
 */

export type Source = "screen" | "tab";

export interface RecordingState {
  noteId: string;
  startedAt: number;
  meetingAudio: boolean;
  mic: boolean;
  /** 0–1 loudness, for the little level meter */
  level: number;
}

export type Job =
  | { phase: "pending" }
  | { phase: "transcribing"; part: number; total: number }
  | { phase: "summarizing" }
  | { phase: "error"; message: string };

interface State {
  recording: RecordingState | null;
  jobs: Record<string, Job>;
}

interface Deps {
  store: NoteStore;
  getNote: (id: string) => Note | undefined;
  folderNames: () => string[];
}

export class NoAudioError extends Error {
  constructor() {
    super("No sound to record: the meeting's audio wasn't shared and the microphone is blocked.");
  }
}

const MIME = "audio/webm;codecs=opus";
const SEGMENT_MS = 20 * 60_000;
const CHUNK_MS = 10_000;

class Meeting {
  private state: State = { recording: null, jobs: {} };
  private listeners = new Set<() => void>();
  private deps: Deps | null = null;

  // live recording internals
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private tracks: MediaStreamTrack[] = [];
  private rec: MediaRecorder | null = null;
  private flushes = new Set<Promise<void>>();
  private recId = "";
  private seg = 0;
  private timers: number[] = [];

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getState = () => this.state;

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
  private setJob(noteId: string, job: Job | null) {
    const jobs = { ...this.state.jobs };
    if (job) jobs[noteId] = job;
    else delete jobs[noteId];
    this.set({ jobs });
  }

  /** Recording needs a computer browser that can share audio (Chrome or Edge on Windows/Mac). */
  static supported(): boolean {
    return (
      typeof MediaRecorder !== "undefined" &&
      !!navigator.mediaDevices?.getDisplayMedia &&
      MediaRecorder.isTypeSupported(MIME) &&
      !window.matchMedia("(pointer: coarse)").matches
    );
  }

  /** Called by the app once it knows where notes are stored. Finds recordings left untranscribed. */
  attach(deps: Deps) {
    this.deps = deps;
    void pendingNoteIds()
      .then((ids) => {
        for (const id of ids) {
          if (this.state.recording?.noteId !== id && !this.state.jobs[id]) this.setJob(id, { phase: "pending" });
        }
      })
      .catch((e) => console.warn("Couldn't check for saved recordings", e));
  }

  async start(noteId: string, source: Source) {
    if (this.state.recording) throw new Error("Already recording");

    // Chrome-specific hints (ignored elsewhere): which tab of the picker to show first, and offer audio.
    const display = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: source === "tab" ? "browser" : "monitor" },
      audio: true,
      systemAudio: "include",
      selfBrowserSurface: "exclude",
      surfaceSwitching: "include",
      monitorTypeSurfaces: "include",
    } as DisplayMediaStreamOptions);

    let mic: MediaStream | null = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      mic = null; // recording still works with just the meeting audio
    }

    const meetingTracks = display.getAudioTracks();
    display.getVideoTracks().forEach((t) => t.stop()); // we only want sound
    if (!meetingTracks.length && !mic) {
      display.getTracks().forEach((t) => t.stop());
      throw new NoAudioError();
    }

    const ctx = new AudioContext();
    await ctx.resume().catch(() => {}); // browsers may start audio "paused" after the share window
    const dest = ctx.createMediaStreamDestination();
    const mix = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    mix.connect(dest);
    mix.connect(analyser);
    if (meetingTracks.length) ctx.createMediaStreamSource(new MediaStream(meetingTracks)).connect(mix);
    if (mic) ctx.createMediaStreamSource(mic).connect(mix);

    this.ctx = ctx;
    this.dest = dest;
    this.tracks = [...meetingTracks, ...(mic?.getTracks() ?? [])];
    this.recId = `${Date.now()}`;
    this.seg = 0;

    // He clicked Chrome's own "Stop sharing" button: treat it like Stop.
    meetingTracks[0]?.addEventListener("ended", () => void this.stop());

    this.set({
      recording: { noteId, startedAt: Date.now(), meetingAudio: meetingTracks.length > 0, mic: !!mic, level: 0 },
    });
    this.setJob(noteId, null);
    this.startSegment(noteId);

    const samples = new Float32Array(analyser.fftSize);
    this.timers.push(
      window.setInterval(() => this.rotate(noteId), SEGMENT_MS),
      window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
        if (this.state.recording) this.set({ recording: { ...this.state.recording, level } });
      }, 200),
    );
    window.addEventListener("beforeunload", warnBeforeLeaving);
  }

  private startSegment(noteId: string) {
    const meta: Omit<Segment, "blobs"> = {
      id: `${this.recId}:${String(this.seg).padStart(3, "0")}`,
      noteId,
      recId: this.recId,
      seg: this.seg,
      startedAt: Date.now(),
      mimeType: "audio/webm",
    };
    this.seg++;
    const rec = new MediaRecorder(this.dest!.stream, { mimeType: MIME, audioBitsPerSecond: 24_000 });
    const writes: Promise<void>[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) writes.push(appendChunk(meta, e.data).catch((err) => console.error("Couldn't save audio", err)));
    };
    const flushed = new Promise<void>((resolve) => {
      rec.onstop = () => void Promise.all(writes).then(() => resolve());
    });
    this.flushes.add(flushed);
    void flushed.then(() => this.flushes.delete(flushed));
    rec.start(CHUNK_MS);
    this.rec = rec;
  }

  /** Start the next 20-minute file, then close the previous one (a split-second overlap, never a gap). */
  private rotate(noteId: string) {
    const old = this.rec;
    this.startSegment(noteId);
    old?.stop();
  }

  async stop() {
    const r = this.state.recording;
    if (!r) return;
    this.timers.forEach((t) => clearInterval(t));
    this.timers = [];
    window.removeEventListener("beforeunload", warnBeforeLeaving);
    if (this.rec?.state === "recording") this.rec.stop();
    this.rec = null;
    await Promise.all(this.flushes);
    this.tracks.forEach((t) => t.stop());
    this.tracks = [];
    await this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.dest = null;
    this.set({ recording: null });
    await this.process(r.noteId);
  }

  /** Transcribe every saved audio file for this note, then make the summary. Safe to retry. */
  async process(noteId: string) {
    const deps = this.deps;
    if (!deps) return;
    try {
      const segments = await listSegments(noteId);
      const start = deps.getNote(noteId);
      if (!start) return; // note deleted
      let transcript = start.transcript ?? "";
      let updatedAt = start.updatedAt;

      for (let i = 0; i < segments.length; i++) {
        this.setJob(noteId, { phase: "transcribing", part: i + 1, total: segments.length });
        const seg = segments[i];
        const text = await transcribeAudio(new Blob(seg.blobs, { type: seg.mimeType }));
        if (text && text !== NO_SPEECH) {
          transcript = [transcript, text].filter((t) => t.trim()).join("\n\n");
          updatedAt = Date.now();
          await deps.store.update(noteId, { transcript, updatedAt });
        }
        await deleteSegment(seg.id); // the transcript is saved; the audio isn't needed any more
      }

      const note = deps.getNote(noteId) ?? start;
      if (!transcript.trim()) {
        this.setJob(noteId, {
          phase: "error",
          message: "The recording had no speech in it. Next time, make sure \"Share audio\" is ticked when you pick the window.",
        });
        return;
      }
      this.setJob(noteId, { phase: "summarizing" });
      const summary = await summarizeNote({ ...note, transcript, updatedAt }, deps.folderNames());
      await deps.store.update(noteId, { summary });
      this.setJob(noteId, null);
    } catch (e) {
      console.error(e);
      this.setJob(noteId, {
        phase: "error",
        message:
          e instanceof AiNotConnectedError
            ? e.message
            : "Couldn't finish the transcript. The recording is still saved on this computer. Check the internet and try again.",
      });
    }
  }
}

function warnBeforeLeaving(e: BeforeUnloadEvent) {
  e.preventDefault();
}

export const MeetingRecorder = Meeting;
export const meeting = new Meeting();

export function useMeeting(): State {
  return useSyncExternalStore(meeting.subscribe, meeting.getState);
}
