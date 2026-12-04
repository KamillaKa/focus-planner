export interface Task {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export const MAX_TASK_LENGTH = 200;

export type TaskTextResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

export function parseTaskText(raw: string): TaskTextResult {
  const text = raw.trim();
  if (text.length === 0) {
    return { ok: false, error: "Enter a task to add it to the list." };
  }
  if (text.length > MAX_TASK_LENGTH) {
    return {
      ok: false,
      error: `Keep tasks to ${MAX_TASK_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, text };
}

export function createTask(
  text: string,
  now: number = Date.now(),
  id: string = crypto.randomUUID(),
): Task {
  return { id, text, done: false, createdAt: now };
}

export type TaskListResult =
  | { ok: true; tasks: Task[] }
  | { ok: false; error: string };

export function addTask(
  tasks: Task[],
  raw: string,
  now: number = Date.now(),
  id?: string,
): TaskListResult {
  const parsed = parseTaskText(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const task = createTask(parsed.text, now, id ?? crypto.randomUUID());
  return { ok: true, tasks: [task, ...tasks] };
}

export function toggleTask(tasks: Task[], id: string): Task[] {
  return tasks.map((task) =>
    task.id === id ? { ...task, done: !task.done } : task,
  );
}

export function editTask(tasks: Task[], id: string, raw: string): TaskListResult {
  const parsed = parseTaskText(raw);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    tasks: tasks.map((task) =>
      task.id === id ? { ...task, text: parsed.text } : task,
    ),
  };
}

export function deleteTask(tasks: Task[], id: string): Task[] {
  return tasks.filter((task) => task.id !== id);
}

export function clearCompleted(tasks: Task[]): Task[] {
  return tasks.filter((task) => !task.done);
}

export function hasCompleted(tasks: Task[]): boolean {
  return tasks.some((task) => task.done);
}
