import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, createTimerState } from "./timer.ts";
import {
  STORAGE_VERSION,
  defaultState,
  parsePersisted,
  serializeState,
  type PersistedState,
} from "./storage.ts";

const now = Date.UTC(2026, 5, 15, 12, 0, 0);

function validState(): PersistedState {
  return {
    version: STORAGE_VERSION,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 30 },
    tasks: [
      { id: "a", text: "Read", done: false, createdAt: 1 },
      { id: "b", text: "Walk", done: true, createdAt: 2 },
    ],
    timer: {
      ...createTimerState(DEFAULT_SETTINGS, now),
      phase: "shortBreak",
      status: "paused",
      remainingMs: 90_000,
      completedFocusToday: 2,
      cycleCount: 2,
    },
  };
}

describe("parsePersisted", () => {
  it("returns defaults for missing, empty, or corrupt data", () => {
    const fallback = defaultState(now);
    expect(parsePersisted(null, now)).toEqual(fallback);
    expect(parsePersisted("", now)).toEqual(fallback);
    expect(parsePersisted("not-json", now)).toEqual(fallback);
    expect(parsePersisted("[]", now)).toEqual(fallback);
    expect(parsePersisted("0", now)).toEqual(fallback);
    expect(parsePersisted(JSON.stringify({ version: 99 }), now)).toEqual(fallback);
  });

  it("round-trips a valid document", () => {
    const state = validState();
    expect(parsePersisted(serializeState(state), now)).toEqual(state);
  });

  it("falls back to default settings when a duration is invalid or NaN", () => {
    const state = validState();
    const nanSettings = {
      ...state,
      settings: { ...state.settings, focusMinutes: Number.NaN },
    };
    const parsedNaN = parsePersisted(JSON.stringify(nanSettings), now);
    expect(parsedNaN.settings).toEqual(DEFAULT_SETTINGS);

    const outOfRange = {
      ...state,
      settings: { ...state.settings, shortBreakMinutes: 0 },
    };
    expect(parsePersisted(JSON.stringify(outOfRange), now).settings).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it("drops invalid tasks and keeps valid ones", () => {
    const state = validState();
    const messy = {
      ...state,
      tasks: [
        { id: "ok", text: "Fine", done: false, createdAt: 3 },
        { id: "", text: "No id", done: false, createdAt: 4 },
        { id: "empty", text: "   ", done: false, createdAt: 5 },
        { id: "ok", text: "Duplicate", done: false, createdAt: 6 },
        { text: "Missing id", done: false, createdAt: 7 },
        "nope",
      ],
    };
    const parsed = parsePersisted(JSON.stringify(messy), now);
    expect(parsed.tasks).toEqual([
      { id: "ok", text: "Fine", done: false, createdAt: 3 },
    ]);
  });

  it("replaces a broken timer with a fresh default and keeps tasks", () => {
    const state = validState();
    const broken = {
      ...state,
      timer: { ...state.timer, status: "running", endAt: "later" },
    };
    const parsed = parsePersisted(JSON.stringify(broken), now);
    expect(parsed.timer).toEqual(createTimerState(state.settings, now));
    expect(parsed.tasks).toEqual(state.tasks);
  });

  it("uses an empty list when tasks is not an array", () => {
    const state = validState();
    const parsed = parsePersisted(
      JSON.stringify({ ...state, tasks: { id: "x" } }),
      now,
    );
    expect(parsed.tasks).toEqual([]);
    expect(parsed.settings.focusMinutes).toBe(30);
  });
});
