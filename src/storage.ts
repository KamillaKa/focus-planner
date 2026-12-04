import {
  createTimerState,
  DEFAULT_SETTINGS,
  SETTING_LIMITS,
  type Phase,
  type TimerSettings,
  type TimerState,
  type TimerStatus,
} from "./timer.ts";
import type { Task } from "./tasks.ts";
import { MAX_TASK_LENGTH } from "./tasks.ts";

export const STORAGE_KEY = "focus-planner:v1";
export const STORAGE_VERSION = 1 as const;

export interface PersistedState {
  version: typeof STORAGE_VERSION;
  settings: TimerSettings;
  tasks: Task[];
  timer: TimerState;
}

export function defaultState(now: number = Date.now()): PersistedState {
  const settings: TimerSettings = { ...DEFAULT_SETTINGS };
  return {
    version: STORAGE_VERSION,
    settings,
    tasks: [],
    timer: createTimerState(settings, now),
  };
}

export function parsePersisted(
  raw: string | null,
  now: number = Date.now(),
): PersistedState {
  const fallback = defaultState(now);
  if (raw === null || raw === "") {
    return fallback;
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fallback;
  }

  if (!isPlainObject(data) || data.version !== STORAGE_VERSION) {
    return fallback;
  }

  const settings = parseSettings(data.settings) ?? fallback.settings;
  const tasks = parseTasks(data.tasks);
  const timer = parseTimer(data.timer) ?? createTimerState(settings, now);
  return { version: STORAGE_VERSION, settings, tasks, timer };
}

export function serializeState(state: PersistedState): string {
  return JSON.stringify(state);
}

export function loadState(now: number = Date.now()): PersistedState {
  try {
    return parsePersisted(localStorage.getItem(STORAGE_KEY), now);
  } catch {
    return defaultState(now);
  }
}

export function saveState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
  } catch {
    // Private mode, disabled storage, or quota — keep working in memory.
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integerInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
    return null;
  }
  if (value < min || value > max) {
    return null;
  }
  return value;
}

function parseSettings(value: unknown): TimerSettings | null {
  if (!isPlainObject(value)) {
    return null;
  }
  const focusMinutes = integerInRange(
    value.focusMinutes,
    SETTING_LIMITS.focusMinutes.min,
    SETTING_LIMITS.focusMinutes.max,
  );
  const shortBreakMinutes = integerInRange(
    value.shortBreakMinutes,
    SETTING_LIMITS.shortBreakMinutes.min,
    SETTING_LIMITS.shortBreakMinutes.max,
  );
  const longBreakMinutes = integerInRange(
    value.longBreakMinutes,
    SETTING_LIMITS.longBreakMinutes.min,
    SETTING_LIMITS.longBreakMinutes.max,
  );
  const sessionsUntilLongBreak = integerInRange(
    value.sessionsUntilLongBreak,
    SETTING_LIMITS.sessionsUntilLongBreak.min,
    SETTING_LIMITS.sessionsUntilLongBreak.max,
  );
  if (
    focusMinutes === null ||
    shortBreakMinutes === null ||
    longBreakMinutes === null ||
    sessionsUntilLongBreak === null
  ) {
    return null;
  }
  return { focusMinutes, shortBreakMinutes, longBreakMinutes, sessionsUntilLongBreak };
}

const PHASES: readonly Phase[] = ["focus", "shortBreak", "longBreak"];
const STATUSES: readonly TimerStatus[] = ["idle", "running", "paused"];
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REMAINING_MS = 24 * 60 * 60 * 1000;

function parseTimer(value: unknown): TimerState | null {
  if (!isPlainObject(value)) {
    return null;
  }
  if (!isPhase(value.phase) || !isStatus(value.status)) {
    return null;
  }

  const remainingMs = integerInRange(value.remainingMs, 0, MAX_REMAINING_MS);
  if (remainingMs === null) {
    return null;
  }

  const completedFocusToday = integerInRange(value.completedFocusToday, 0, 10_000);
  const cycleCount = integerInRange(value.cycleCount, 0, 10_000);
  if (completedFocusToday === null || cycleCount === null) {
    return null;
  }

  if (typeof value.statsDate !== "string" || !DATE_KEY.test(value.statsDate)) {
    return null;
  }

  let endAt: number | null;
  if (value.status === "running") {
    if (
      typeof value.endAt !== "number" ||
      !Number.isFinite(value.endAt) ||
      !Number.isSafeInteger(value.endAt)
    ) {
      return null;
    }
    endAt = value.endAt;
  } else if (value.endAt !== null) {
    return null;
  } else {
    endAt = null;
  }

  return {
    phase: value.phase,
    status: value.status,
    endAt,
    remainingMs,
    completedFocusToday,
    statsDate: value.statsDate,
    cycleCount,
  };
}

function isPhase(value: unknown): value is Phase {
  return typeof value === "string" && (PHASES as readonly string[]).includes(value);
}

function isStatus(value: unknown): value is TimerStatus {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

function parseTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const tasks: Task[] = [];
  for (const item of value) {
    const task = parseTask(item);
    if (task === null || seen.has(task.id)) {
      continue;
    }
    seen.add(task.id);
    tasks.push(task);
  }
  return tasks;
}

function parseTask(value: unknown): Task | null {
  if (!isPlainObject(value)) {
    return null;
  }
  if (typeof value.id !== "string" || value.id.trim() === "") {
    return null;
  }
  if (typeof value.text !== "string") {
    return null;
  }
  const text = value.text.trim();
  if (text.length === 0 || text.length > MAX_TASK_LENGTH) {
    return null;
  }
  if (typeof value.done !== "boolean") {
    return null;
  }
  if (
    typeof value.createdAt !== "number" ||
    !Number.isFinite(value.createdAt) ||
    !Number.isSafeInteger(value.createdAt)
  ) {
    return null;
  }
  return { id: value.id, text, done: value.done, createdAt: value.createdAt };
}
