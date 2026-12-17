"use client";

/**
 * The whole sound layer: three short tones made with WebAudio, no files and no
 * CDN. Nothing plays on load, and nothing plays before the person has tapped
 * something, because browsers block audio until then. A muted switch in the
 * account sheet turns all of it off.
 */
export type SoundKind = "scan" | "save" | "notify" | "tick";

const STORAGE_KEY = "vexlap.sound";
const EVENT = "vexlap:sound";

export function soundEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // storage blocked: the toggle still works for this page life
  }
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // no window: nothing to notify
  }
}

export function onSoundChange(handler: () => void): () => void {
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

/** Call once from the first tap so the browser lets the tones through later. */
export function unlockAudio() {
  const c = context();
  if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => {});
}

// each tone is a list of [frequency, seconds, start offset]
const TONES: Record<SoundKind, [number, number, number][]> = {
  scan: [[1568, 0.06, 0]],
  // The quiet acknowledgement for a saved action. Well under the scan beep.
  tick: [[784, 0.035, 0]],
  save: [
    [659, 0.08, 0],
    [988, 0.1, 0.085],
  ],
  notify: [
    [1047, 0.09, 0],
    [1397, 0.11, 0.1],
  ],
};

const VOLUME: Record<SoundKind, number> = { scan: 0.16, save: 0.16, notify: 0.16, tick: 0.045 };

/** Plays a tone. Never throws, never awaits, never blocks the UI. */
export function playSound(kind: SoundKind) {
  try {
    if (!soundEnabled()) return;
    const c = context();
    if (!c || c.state !== "running") return;
    const now = c.currentTime;
    for (const [freq, length, offset] of TONES[kind]) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = now + offset;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(VOLUME[kind], start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + length + 0.02);
    }
  } catch {
    // a blocked or missing audio context is not a reason to break a screen
  }
}
