import "./style.css";
import {
  addTask,
  clearCompleted,
  deleteTask,
  editTask,
  hasCompleted,
  MAX_TASK_LENGTH,
  toggleTask,
  type Task,
} from "./tasks.ts";
import { loadState, saveState } from "./storage.ts";
import {
  applySettingsToIdle,
  formatTime,
  hardResetTimer,
  parseSettingInput,
  pauseTimer,
  phaseLabel,
  durationForPhase,
  remainingMs,
  resetTimer,
  startTimer,
  tick,
  timerTitle,
  type SettingKey,
  type TimerSettings,
  type TimerState,
} from "./timer.ts";

const RING_CIRCUMFERENCE = 2 * Math.PI * 46;
const TICK_MS = 250;

const settingFields: Record<
  SettingKey,
  { input: HTMLInputElement; error: HTMLElement }
> = {
  focusMinutes: {
    input: element("#focus-minutes", HTMLInputElement),
    error: element("#focus-minutes-error", HTMLElement),
  },
  shortBreakMinutes: {
    input: element("#short-break-minutes", HTMLInputElement),
    error: element("#short-break-minutes-error", HTMLElement),
  },
  longBreakMinutes: {
    input: element("#long-break-minutes", HTMLInputElement),
    error: element("#long-break-minutes-error", HTMLElement),
  },
  sessionsUntilLongBreak: {
    input: element("#sessions-until-long", HTMLInputElement),
    error: element("#sessions-until-long-error", HTMLElement),
  },
};

const timeEl = element("#time", HTMLElement);
const phaseEl = element("#phase", HTMLElement);
const sessionsEl = element("#sessions", HTMLElement);
const startPauseBtn = element("#start-pause", HTMLButtonElement);
const resetBtn = element("#reset", HTMLButtonElement);
const hardResetBtn = element("#hard-reset", HTMLButtonElement);
const newSessionDialog = element("#new-session-dialog", HTMLDialogElement);
const phaseCompleteDialog = element("#phase-complete-dialog", HTMLDialogElement);
const phaseCompleteHeading = element("#phase-complete-heading", HTMLElement);
const phaseCompleteDescription = element("#phase-complete-description", HTMLElement);
const timerPanel = element(".timer-panel", HTMLElement);
const progressRing = element(".dial-progress", SVGGeometryElement);
const statusRegion = element("#timer-status", HTMLElement);
const taskForm = element("#add-task-form", HTMLFormElement);
const taskInput = element("#task-input", HTMLInputElement);
const taskError = element("#task-error", HTMLElement);
const taskList = element("#task-list", HTMLUListElement);
const emptyTasks = element("#empty-tasks", HTMLElement);
const clearCompletedBtn = element("#clear-completed", HTMLButtonElement);

progressRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);

const loaded = loadState();
let settings: TimerSettings = loaded.settings;
let timer: TimerState = loaded.timer;
let tasks: Task[] = loaded.tasks;
let editingId: string | null = null;
let lastAnnouncedKey = "";
let completionDialogTimeout: number | null = null;

const restored = tick(timer, settings, Date.now());
timer = restored.state;
const restoredCompletion = restored.completed ? timer : null;
phaseCompleteDialog.addEventListener("close", continueTimerAfterCompletion);

syncSettingsForm();
renderTimer();
renderTasks();
persist();
if (restoredCompletion) {
  showPhaseCompleteDialog(restoredCompletion);
}

startPauseBtn.addEventListener("click", () => {
  unlockAudio();
  toggleRunning();
});
resetBtn.addEventListener("click", () => reset());
hardResetBtn.addEventListener("click", () => {
  newSessionDialog.returnValue = "";
  newSessionDialog.showModal();
});
newSessionDialog.addEventListener("close", () => {
  if (newSessionDialog.returnValue === "start-fresh") {
    hardReset();
  }
});
taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitNewTask();
});
taskInput.addEventListener("input", () => {
  if (!taskError.hidden) {
    setFieldError(taskInput, taskError, "");
  }
});
clearCompletedBtn.addEventListener("click", () => {
  tasks = clearCompleted(tasks);
  if (editingId && !tasks.some((task) => task.id === editingId)) {
    editingId = null;
  }
  renderTasks();
  persist();
});

taskList.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  const item = target.closest<HTMLElement>("[data-task-id]");
  if (!item) {
    return;
  }
  const id = item.dataset.taskId;
  if (!id) {
    return;
  }
  if (target.closest("[data-action=edit]")) {
    editingId = id;
    renderTasks();
    element(`#edit-${cssEscape(id)}`, HTMLInputElement).focus();
    return;
  }
  if (target.closest("[data-action=delete]")) {
    const removed = tasks.find((task) => task.id === id);
    tasks = deleteTask(tasks, id);
    if (editingId === id) {
      editingId = null;
    }
    renderTasks();
    persist();
    if (removed) {
      announce(`Deleted “${removed.text}”.`);
    }
    return;
  }
  if (target.closest("[data-action=save-edit]")) {
    commitEdit(id);
    return;
  }
  if (target.closest("[data-action=cancel-edit]")) {
    editingId = null;
    renderTasks();
  }
});

taskList.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") {
    return;
  }
  const item = target.closest<HTMLElement>("[data-task-id]");
  const id = item?.dataset.taskId;
  if (!id) {
    return;
  }
  tasks = toggleTask(tasks, id);
  renderTasks();
  persist();
});

taskList.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.classList.contains("task-edit")) {
    return;
  }
  event.preventDefault();
  const id = form.dataset.taskId;
  if (id) {
    commitEdit(id);
  }
});

taskList.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !editingId) {
    return;
  }
  event.preventDefault();
  editingId = null;
  renderTasks();
});

for (const key of keysOf(settingFields)) {
  const { input } = settingFields[key];
  input.addEventListener("input", () => saveSettingsFromForm());
  input.addEventListener("change", () => saveSettingsFromForm());
}

document.addEventListener("keydown", (event) => {
  if (newSessionDialog.open || isTypingTarget(event.target)) {
    return;
  }
  if (event.key === " " || event.code === "Space") {
    if (event.target instanceof HTMLElement && event.target.closest("button, a, [role='button']")) {
      return;
    }
    event.preventDefault();
    unlockAudio();
    toggleRunning();
    return;
  }
  if ((event.key === "r" || event.key === "R") && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    reset();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    advance();
  }
});

window.setInterval(() => advance(), TICK_MS);

function toggleRunning(): void {
  const now = Date.now();
  if (timer.status === "running") {
    timer = pauseTimer(timer, now);
    announce(`Timer paused. ${spokenTime(remainingMs(timer, now))} remaining.`);
  } else {
    const before = remainingMs(timer, now);
    timer = startTimer(timer, now);
    if (timer.status === "running") {
      announce(`Timer started. ${spokenTime(before)} of ${phaseLabel(timer.phase).toLowerCase()} remaining.`);
    }
  }
  renderTimer();
  persist();
}

function reset(): void {
  const now = Date.now();
  timer = resetTimer(timer, settings, now);
  announce(`Timer reset. ${phaseLabel(timer.phase)}. ${spokenTime(timer.remainingMs)} remaining.`);
  renderTimer();
  persist();
}

function hardReset(): void {
  timer = hardResetTimer(settings, Date.now());
  announce(
    `Timer hard reset. Focus. ${spokenTime(timer.remainingMs)} remaining. Focus sessions completed today: 0.`,
  );
  renderTimer();
  persist();
}

function advance(): void {
  if (newSessionDialog.open || phaseCompleteDialog.open) {
    return;
  }
  const result = tick(timer, settings, Date.now());
  timer = result.state;
  if (result.completed) {
    playChime();
    showPhaseCompleteDialog(timer);
    persist();
  }
  renderTimer();
}

function showPhaseCompleteDialog(completedTimer: TimerState): void {
  if (completedTimer.phase === "focus") {
    phaseCompleteHeading.textContent = "Hey, break is over!";
    phaseCompleteDescription.textContent = "Time to focus!";
  } else if (completedTimer.completedFocusToday === 1) {
    phaseCompleteHeading.textContent = "Congratulations!";
    phaseCompleteDescription.textContent =
      "You completed your first focus session. Now it’s time for a break.";
  } else {
    phaseCompleteHeading.textContent = "Focus session complete!";
    phaseCompleteDescription.textContent = "Now it’s time for a break.";
  }

  if (!phaseCompleteDialog.open) {
    phaseCompleteDialog.showModal();
  }
  if (completionDialogTimeout !== null) {
    window.clearTimeout(completionDialogTimeout);
  }
  completionDialogTimeout = window.setTimeout(() => {
    phaseCompleteDialog.close();
  }, 5000);
}

function continueTimerAfterCompletion(): void {
  if (completionDialogTimeout !== null) {
    window.clearTimeout(completionDialogTimeout);
    completionDialogTimeout = null;
  }
  timer = startTimer(timer, Date.now());
  renderTimer();
  persist();
}

function submitNewTask(): void {
  const result = addTask(tasks, taskInput.value);
  if (!result.ok) {
    setFieldError(taskInput, taskError, result.error);
    taskInput.focus();
    return;
  }
  tasks = result.tasks;
  taskInput.value = "";
  setFieldError(taskInput, taskError, "");
  renderTasks();
  persist();
  const added = tasks[0];
  if (added) {
    announce(`Added “${added.text}”.`);
  }
}

function commitEdit(id: string): void {
  const input = document.querySelector<HTMLInputElement>(`#edit-${cssEscape(id)}`);
  const error = document.querySelector<HTMLElement>(`#edit-error-${cssEscape(id)}`);
  if (!input || !error) {
    return;
  }
  const result = editTask(tasks, id, input.value);
  if (!result.ok) {
    setFieldError(input, error, result.error);
    input.focus();
    return;
  }
  tasks = result.tasks;
  editingId = null;
  renderTasks();
  persist();
}

function saveSettingsFromForm(): void {
  let allValid = true;
  const next: TimerSettings = { ...settings };

  for (const key of keysOf(settingFields)) {
    const { input, error } = settingFields[key];
    const parsed = parseSettingInput(input.value, key);
    if (parsed.ok) {
      setFieldError(input, error, "");
      next[key] = parsed.value;
    } else {
      allValid = false;
      setFieldError(input, error, parsed.error);
    }
  }

  if (!allValid) {
    return;
  }

  settings = next;
  timer = applySettingsToIdle(timer, settings, Date.now());
  renderTimer();
  persist();
}

function syncSettingsForm(): void {
  settingFields.focusMinutes.input.value = String(settings.focusMinutes);
  settingFields.shortBreakMinutes.input.value = String(settings.shortBreakMinutes);
  settingFields.longBreakMinutes.input.value = String(settings.longBreakMinutes);
  settingFields.sessionsUntilLongBreak.input.value = String(
    settings.sessionsUntilLongBreak,
  );
}

function renderTimer(): void {
  const now = Date.now();
  const remaining = remainingMs(timer, now);
  const total = durationForPhase(timer.phase, settings);
  const progress = total === 0 ? 0 : 1 - remaining / total;

  timeEl.textContent = formatTime(remaining);
  phaseEl.textContent = phaseLabel(timer.phase);
  timerPanel.dataset.phase = timer.phase;
  startPauseBtn.textContent =
    timer.status === "running"
      ? "Pause"
      : timer.status === "paused"
        ? "Continue"
        : "Start";
  sessionsEl.textContent = sessionCopy(timer.completedFocusToday);
  document.title = timerTitle(timer, now);
  // Full ring at the start of a phase, emptying as time remains decreases.
  progressRing.style.strokeDashoffset = String(
    RING_CIRCUMFERENCE * clamp(progress, 0, 1),
  );
}

function renderTasks(): void {
  const isEmpty = tasks.length === 0;
  emptyTasks.hidden = !isEmpty;
  taskList.hidden = isEmpty;
  clearCompletedBtn.hidden = !hasCompleted(tasks);

  taskList.replaceChildren();
  for (const task of tasks) {
    taskList.append(renderTaskItem(task));
  }
}

function renderTaskItem(task: Task): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "task-item";
  item.dataset.taskId = task.id;
  if (task.done) {
    item.classList.add("is-done");
  }

  if (editingId === task.id) {
    item.classList.add("is-editing");
    const form = document.createElement("form");
    form.className = "task-edit";
    form.dataset.taskId = task.id;

    const label = document.createElement("label");
    label.className = "visually-hidden";
    label.htmlFor = `edit-${task.id}`;
    label.textContent = "Edit task";

    const input = document.createElement("input");
    input.id = `edit-${task.id}`;
    input.type = "text";
    input.maxLength = MAX_TASK_LENGTH;
    input.value = task.text;
    input.setAttribute("aria-describedby", `edit-error-${task.id}`);

    const error = document.createElement("p");
    error.id = `edit-error-${task.id}`;
    error.className = "field-error";
    error.hidden = true;

    const actions = document.createElement("div");
    actions.className = "task-edit-actions";
    actions.append(
      actionButton("Save", "save-edit", "btn btn-primary"),
      actionButton("Cancel", "cancel-edit", "btn btn-secondary"),
    );

    const row = document.createElement("div");
    row.className = "task-edit-row";
    row.append(input, actions);

    form.append(label, row, error);
    item.append(form);
    return item;
  }

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = `done-${task.id}`;
  checkbox.checked = task.done;

  const label = document.createElement("label");
  label.className = "task-text";
  label.htmlFor = `done-${task.id}`;
  const hidden = document.createElement("span");
  hidden.className = "visually-hidden";
  hidden.textContent = "Mark done: ";
  label.append(hidden, document.createTextNode(task.text));

  const actions = document.createElement("div");
  actions.className = "task-actions";
  actions.append(
    actionButton("Edit", "edit", "btn btn-ghost", `Edit “${task.text}”`),
    actionButton("Delete", "delete", "btn btn-ghost", `Delete “${task.text}”`),
  );
  item.append(checkbox, label, actions);
  return item;
}

function actionButton(
  label: string,
  action: string,
  className: string,
  ariaLabel?: string,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.action = action;
  button.textContent = label;
  if (ariaLabel) {
    button.setAttribute("aria-label", ariaLabel);
  }
  return button;
}

function sessionCopy(count: number): string {
  if (count === 0) {
    return "No focus sessions completed today.";
  }
  if (count === 1) {
    return "1 focus session completed today.";
  }
  return `${count} focus sessions completed today.`;
}

function spokenTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  }
  if (seconds > 0 || minutes === 0) {
    parts.push(`${seconds} ${seconds === 1 ? "second" : "seconds"}`);
  }
  return parts.join(" and ");
}

function announce(message: string, unique = false): void {
  const key = unique ? `${message}:${Date.now()}` : message;
  if (key === lastAnnouncedKey) {
    return;
  }
  lastAnnouncedKey = key;
  statusRegion.textContent = message;
}

function setFieldError(
  input: HTMLInputElement,
  error: HTMLElement,
  message: string,
): void {
  error.textContent = message;
  error.hidden = message === "";
  input.setAttribute("aria-invalid", message === "" ? "false" : "true");
}

function persist(): void {
  saveState({ version: 1, settings, tasks, timer });
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function keysOf<T extends string>(record: Record<T, unknown>): T[] {
  return Object.keys(record) as T[];
}

function element<T extends Element>(
  selector: string,
  Constructor: new (...args: never[]) => T,
): T {
  const found = document.querySelector(selector);
  if (!(found instanceof Constructor)) {
    throw new Error(`Missing element: ${selector}`);
  }
  return found;
}

let audioContext: AudioContext | null = null;

function unlockAudio(): void {
  try {
    const Context = window.AudioContext ?? extraAudioContext();
    if (!Context) {
      return;
    }
    if (!audioContext) {
      audioContext = new Context();
    }
    if (audioContext.state === "suspended") {
      void audioContext.resume();
    }
  } catch {
    audioContext = null;
  }
}

function playChime(): void {
  if (!audioContext) {
    unlockAudio();
  }
  const context = audioContext;
  if (!context) {
    return;
  }
  const now = context.currentTime;
  playTone(context, 523.25, now, 0.16, 0.05);
  playTone(context, 659.25, now + 0.18, 0.22, 0.05);
}

function playTone(
  context: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  gainValue: number,
): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(gainValue, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function extraAudioContext(): typeof AudioContext | undefined {
  const candidate = (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return candidate;
}
