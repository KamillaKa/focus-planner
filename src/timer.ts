export type Phase = "focus" | "shortBreak" | "longBreak";
export type TimerStatus = "idle" | "running" | "paused";

export interface TimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsUntilLongBreak: number;
}

export interface TimerState {
  phase: Phase;
  status: TimerStatus;
  /** Epoch ms when the current run should end. Set only while running. */
  endAt: number | null;
  /** Remaining duration when idle or paused. */
  remainingMs: number;
  completedFocusToday: number;
  /** Local calendar date (YYYY-MM-DD) the daily count applies to. */
  statsDate: string;
  /** Focus sessions completed in the current cycle, towards a long break. */
  cycleCount: number;
}

export interface SettingLimit {
  min: number;
  max: number;
  label: string;
}

export const SETTING_LIMITS: Record<keyof TimerSettings, SettingLimit> = {
  focusMinutes: { min: 1, max: 90, label: "Focus duration" },
  shortBreakMinutes: { min: 1, max: 30, label: "Short break" },
  longBreakMinutes: { min: 1, max: 60, label: "Long break" },
  sessionsUntilLongBreak: { min: 2, max: 12, label: "Sessions until long break" },
};

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
};

export type SettingKey = keyof TimerSettings;

export type ParseResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export function parseSettingInput(raw: string, key: SettingKey): ParseResult {
  const { min, max, label } = SETTING_LIMITS[key];
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { ok: false, error: `${label} is required.` };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: `${label} must be a whole number.` };
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
    return { ok: false, error: `${label} must be a whole number.` };
  }
  if (value < min || value > max) {
    return { ok: false, error: `${label} must be between ${min} and ${max}.` };
  }
  return { ok: true, value };
}

export function minutesToMs(minutes: number): number {
  return minutes * 60_000;
}

export function localDateKey(now: number = Date.now()): string {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function durationForPhase(phase: Phase, settings: TimerSettings): number {
  switch (phase) {
    case "focus":
      return minutesToMs(settings.focusMinutes);
    case "shortBreak":
      return minutesToMs(settings.shortBreakMinutes);
    case "longBreak":
      return minutesToMs(settings.longBreakMinutes);
  }
}

export function createTimerState(
  settings: TimerSettings,
  now: number = Date.now(),
): TimerState {
  return {
    phase: "focus",
    status: "idle",
    endAt: null,
    remainingMs: durationForPhase("focus", settings),
    completedFocusToday: 0,
    statsDate: localDateKey(now),
    cycleCount: 0,
  };
}

export function remainingMs(state: TimerState, now: number): number {
  if (state.status === "running" && state.endAt !== null) {
    return Math.max(0, state.endAt - now);
  }
  return Math.max(0, state.remainingMs);
}

/** Ceil to the next second so 1–1000 ms still shows 00:01, and 0 shows 00:00. */
export function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function phaseLabel(phase: Phase): string {
  switch (phase) {
    case "focus":
      return "Focus";
    case "shortBreak":
      return "Short break";
    case "longBreak":
      return "Long break";
  }
}

export function rolloverDailyStats(state: TimerState, now: number): TimerState {
  const today = localDateKey(now);
  if (state.statsDate === today) {
    return state;
  }
  return { ...state, completedFocusToday: 0, statsDate: today };
}

export function startTimer(state: TimerState, now: number): TimerState {
  const rolled = rolloverDailyStats(state, now);
  if (rolled.status === "running") {
    return rolled;
  }
  const left = remainingMs(rolled, now);
  if (left <= 0) {
    return rolled;
  }
  return {
    ...rolled,
    status: "running",
    endAt: now + left,
    remainingMs: left,
  };
}

export function pauseTimer(state: TimerState, now: number): TimerState {
  const rolled = rolloverDailyStats(state, now);
  if (rolled.status !== "running") {
    return rolled;
  }
  return {
    ...rolled,
    status: "paused",
    remainingMs: remainingMs(rolled, now),
    endAt: null,
  };
}

export function resetTimer(
  state: TimerState,
  settings: TimerSettings,
  now: number,
): TimerState {
  const rolled = rolloverDailyStats(state, now);
  return {
    ...rolled,
    status: "idle",
    endAt: null,
    remainingMs: durationForPhase(rolled.phase, settings),
  };
}

export function hardResetTimer(
  settings: TimerSettings,
  now: number,
): TimerState {
  return createTimerState(settings, now);
}

export function completePhase(
  state: TimerState,
  settings: TimerSettings,
  now: number,
): TimerState {
  const rolled = rolloverDailyStats(state, now);
  if (rolled.phase === "focus") {
    const cycleCount = rolled.cycleCount + 1;
    const useLong =
      cycleCount % settings.sessionsUntilLongBreak === 0;
    const nextPhase: Phase = useLong ? "longBreak" : "shortBreak";
    return {
      ...rolled,
      phase: nextPhase,
      status: "idle",
      endAt: null,
      remainingMs: durationForPhase(nextPhase, settings),
      completedFocusToday: rolled.completedFocusToday + 1,
      cycleCount,
    };
  }

  return {
    ...rolled,
    phase: "focus",
    status: "idle",
    endAt: null,
    remainingMs: durationForPhase("focus", settings),
  };
}

export interface TickResult {
  state: TimerState;
  completed: boolean;
}

/**
 * Advance the timer from timestamps. A running period that has
 * already ended is completed once — never by counting ticks.
 */
export function tick(
  state: TimerState,
  settings: TimerSettings,
  now: number,
): TickResult {
  const rolled = rolloverDailyStats(state, now);
  if (rolled.status !== "running") {
    return { state: rolled, completed: false };
  }
  if (remainingMs(rolled, now) > 0) {
    return { state: rolled, completed: false };
  }
  return { state: completePhase(rolled, settings, now), completed: true };
}

/** When idle, keep remaining time in sync with the current settings. */
export function applySettingsToIdle(
  state: TimerState,
  settings: TimerSettings,
  now: number,
): TimerState {
  const rolled = rolloverDailyStats(state, now);
  if (rolled.status !== "idle") {
    return rolled;
  }
  return {
    ...rolled,
    remainingMs: durationForPhase(rolled.phase, settings),
  };
}

export function timerTitle(state: TimerState, now: number): string {
  const time = formatTime(remainingMs(state, now));
  const phase = phaseLabel(state.phase);
  return `${time} · ${phase} · Focus Planner`;
}
