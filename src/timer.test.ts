import { describe, expect, it } from "vitest";
import {
  applySettingsToIdle,
  completePhase,
  createTimerState,
  DEFAULT_SETTINGS,
  formatTime,
  hardResetTimer,
  localDateKey,
  parseSettingInput,
  pauseTimer,
  remainingMs,
  resetTimer,
  startTimer,
  tick,
  type TimerSettings,
  type TimerState,
} from "./timer.ts";

const settings: TimerSettings = { ...DEFAULT_SETTINGS };

function focusState(overrides: Partial<TimerState> = {}): TimerState {
  return {
    ...createTimerState(settings, 0),
    ...overrides,
  };
}

describe("formatTime", () => {
  it("pads minutes and seconds", () => {
    expect(formatTime(25 * 60_000)).toBe("25:00");
    expect(formatTime(61_000)).toBe("01:01");
    expect(formatTime(0)).toBe("00:00");
  });

  it("ceils partial seconds and never goes negative", () => {
    expect(formatTime(1)).toBe("00:01");
    expect(formatTime(1000)).toBe("00:01");
    expect(formatTime(1001)).toBe("00:02");
    expect(formatTime(-500)).toBe("00:00");
  });
});

describe("remainingMs", () => {
  it("computes remaining time from the stored end timestamp", () => {
    const now = 1_000_000;
    const state = focusState({
      status: "running",
      endAt: now + 12_500,
      remainingMs: 25 * 60_000,
    });
    expect(remainingMs(state, now)).toBe(12_500);
    expect(remainingMs(state, now + 12_500)).toBe(0);
    expect(remainingMs(state, now + 20_000)).toBe(0);
  });

  it("uses remainingMs when paused or idle, ignoring endAt", () => {
    const paused = focusState({
      status: "paused",
      endAt: null,
      remainingMs: 4000,
    });
    expect(remainingMs(paused, 99_000)).toBe(4000);
  });
});

describe("start, pause, and reset", () => {
  it("starts from remaining time and pauses against Date.now()", () => {
    const t0 = 5_000_000;
    const started = startTimer(
      focusState({ status: "idle", remainingMs: 10_000 }),
      t0,
    );
    expect(started.status).toBe("running");
    expect(started.endAt).toBe(t0 + 10_000);

    const paused = pauseTimer(started, t0 + 3_000);
    expect(paused.status).toBe("paused");
    expect(paused.endAt).toBeNull();
    expect(paused.remainingMs).toBe(7_000);

    const resumed = startTimer(paused, t0 + 8_000);
    expect(resumed.status).toBe("running");
    expect(resumed.endAt).toBe(t0 + 8_000 + 7_000);
    expect(remainingMs(resumed, t0 + 8_000 + 2_000)).toBe(5_000);
  });

  it("reset restores the current phase duration and clears a run", () => {
    const now = 10_000;
    const running = startTimer(
      focusState({ remainingMs: settings.focusMinutes * 60_000 }),
      now,
    );
    const reset = resetTimer(running, settings, now + 2000);
    expect(reset.status).toBe("idle");
    expect(reset.endAt).toBeNull();
    expect(reset.remainingMs).toBe(settings.focusMinutes * 60_000);
  });

  it("hard reset returns to focus and clears the daily and cycle counts", () => {
    const now = 10_000;
    const reset = hardResetTimer(settings, now);

    expect(reset).toEqual({
      phase: "focus",
      status: "idle",
      endAt: null,
      remainingMs: settings.focusMinutes * 60_000,
      completedFocusToday: 0,
      statsDate: localDateKey(now),
      cycleCount: 0,
    });
  });
});

describe("tick and completion", () => {
  it("does not complete while time remains, even if many ticks are skipped", () => {
    const t0 = 1000;
    const running = startTimer(
      focusState({ remainingMs: 60_000 }),
      t0,
    );
    const later = tick(running, settings, t0 + 59_999);
    expect(later.completed).toBe(false);
    expect(later.state.status).toBe("running");
    expect(remainingMs(later.state, t0 + 59_999)).toBe(1);
  });

  it("completes a focus session once and starts a short break, idle", () => {
    const t0 = 1000;
    const running = startTimer(focusState({ remainingMs: 5000, cycleCount: 0 }), t0);
    const done = tick(running, settings, t0 + 5000);
    expect(done.completed).toBe(true);
    expect(done.state.status).toBe("idle");
    expect(done.state.phase).toBe("shortBreak");
    expect(done.state.completedFocusToday).toBe(1);
    expect(done.state.cycleCount).toBe(1);
    expect(done.state.remainingMs).toBe(settings.shortBreakMinutes * 60_000);
    expect(done.state.endAt).toBeNull();
  });

  it("starts a long break every N completed focus sessions", () => {
    const afterThree: TimerState = focusState({
      status: "running",
      endAt: 1000,
      remainingMs: 0,
      cycleCount: 3,
      completedFocusToday: 3,
    });
    const done = tick(afterThree, settings, 1000);
    expect(done.state.phase).toBe("longBreak");
    expect(done.state.cycleCount).toBe(4);
    expect(done.state.remainingMs).toBe(settings.longBreakMinutes * 60_000);
  });

  it("returns to focus after a break without counting a focus session", () => {
    const breaking: TimerState = focusState({
      phase: "shortBreak",
      status: "running",
      endAt: 2000,
      remainingMs: 0,
      completedFocusToday: 1,
      cycleCount: 1,
    });
    const done = tick(breaking, settings, 2000);
    expect(done.state.phase).toBe("focus");
    expect(done.state.completedFocusToday).toBe(1);
    expect(done.state.cycleCount).toBe(1);
    expect(done.state.remainingMs).toBe(settings.focusMinutes * 60_000);
  });

  it("completes only once if the tab was frozen past the end time", () => {
    const running = startTimer(focusState({ remainingMs: 1000 }), 0);
    const first = tick(running, settings, 60_000);
    expect(first.completed).toBe(true);
    const second = tick(first.state, settings, 120_000);
    expect(second.completed).toBe(false);
    expect(second.state.phase).toBe("shortBreak");
    expect(second.state.completedFocusToday).toBe(1);
  });
});

describe("daily session count", () => {
  it("resets the daily count after local midnight", () => {
    // 23:30 on 2026-03-10 in a positive UTC+2 offset still maps via Date.
    const evening = Date.UTC(2026, 2, 10, 21, 0, 0); // 23:00 if local is UTC+2
    const morning = evening + 4 * 60 * 60 * 1000;
    const eveningKey = localDateKey(evening);
    const morningKey = localDateKey(morning);
    // Only assert the rollover behaviour when the keys actually differ.
    if (eveningKey === morningKey) {
      // Fallback: construct two instants that definitely differ by date in this TZ.
      const startOfDay = new Date(2026, 5, 15, 0, 0, 0).getTime();
      const prev = startOfDay - 1;
      const state = focusState({
        completedFocusToday: 4,
        statsDate: localDateKey(prev),
        status: "idle",
      });
      const rolled = tick(state, settings, startOfDay).state;
      expect(rolled.completedFocusToday).toBe(0);
      expect(rolled.statsDate).toBe(localDateKey(startOfDay));
    } else {
      const state = focusState({
        completedFocusToday: 4,
        statsDate: eveningKey,
        status: "idle",
      });
      const rolled = tick(state, settings, morning).state;
      expect(rolled.completedFocusToday).toBe(0);
      expect(rolled.statsDate).toBe(morningKey);
    }
  });
});

describe("applySettingsToIdle", () => {
  it("updates remaining time only when the timer is idle", () => {
    const custom: TimerSettings = { ...settings, focusMinutes: 10 };
    const idle = applySettingsToIdle(focusState({ status: "idle" }), custom, 0);
    expect(idle.remainingMs).toBe(10 * 60_000);

    const paused = applySettingsToIdle(
      focusState({ status: "paused", remainingMs: 12_000 }),
      custom,
      0,
    );
    expect(paused.remainingMs).toBe(12_000);
  });
});

describe("completePhase helper", () => {
  it("is used by tick and keeps cycle math consistent", () => {
    const done = completePhase(
      focusState({ cycleCount: 7, completedFocusToday: 7 }),
      { ...settings, sessionsUntilLongBreak: 4 },
      0,
    );
    expect(done.phase).toBe("longBreak");
    expect(done.cycleCount).toBe(8);
  });
});

describe("parseSettingInput", () => {
  it("accepts integers inside the published range", () => {
    expect(parseSettingInput("25", "focusMinutes")).toEqual({ ok: true, value: 25 });
    expect(parseSettingInput("1", "shortBreakMinutes")).toEqual({ ok: true, value: 1 });
    expect(parseSettingInput(" 12 ", "sessionsUntilLongBreak")).toEqual({
      ok: true,
      value: 12,
    });
  });

  it("rejects empty, non-integers, out-of-range, and NaN-like input", () => {
    expect(parseSettingInput("", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("  ", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("1.5", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("-3", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("1e2", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("NaN", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("0", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("91", "focusMinutes").ok).toBe(false);
    expect(parseSettingInput("31", "shortBreakMinutes").ok).toBe(false);
    expect(parseSettingInput("1", "sessionsUntilLongBreak").ok).toBe(false);
  });
});
