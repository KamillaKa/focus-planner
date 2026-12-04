import { describe, expect, it } from "vitest";
import {
  addTask,
  clearCompleted,
  deleteTask,
  editTask,
  MAX_TASK_LENGTH,
  parseTaskText,
  toggleTask,
} from "./tasks.ts";

describe("parseTaskText", () => {
  it("trims and accepts a normal task", () => {
    expect(parseTaskText("  Write notes  ")).toEqual({
      ok: true,
      text: "Write notes",
    });
  });

  it("rejects empty or whitespace-only input", () => {
    expect(parseTaskText("").ok).toBe(false);
    expect(parseTaskText("   ").ok).toBe(false);
  });

  it("rejects text over the length limit", () => {
    const tooLong = "a".repeat(MAX_TASK_LENGTH + 1);
    expect(parseTaskText(tooLong).ok).toBe(false);
    expect(parseTaskText("a".repeat(MAX_TASK_LENGTH)).ok).toBe(true);
  });
});

describe("task list operations", () => {
  it("adds a task to the front and can toggle, edit, and delete it", () => {
    const added = addTask([], "  First  ", 100, "t1");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.tasks).toEqual([
      { id: "t1", text: "First", done: false, createdAt: 100 },
    ]);

    const withSecond = addTask(added.tasks, "Second", 200, "t2");
    expect(withSecond.ok).toBe(true);
    if (!withSecond.ok) return;
    expect(withSecond.tasks.map((t) => t.id)).toEqual(["t2", "t1"]);

    const toggled = toggleTask(withSecond.tasks, "t1");
    expect(toggled.find((t) => t.id === "t1")?.done).toBe(true);

    const edited = editTask(toggled, "t2", "  Second, revised ");
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.tasks.find((t) => t.id === "t2")?.text).toBe("Second, revised");

    const removed = deleteTask(edited.tasks, "t2");
    expect(removed.map((t) => t.id)).toEqual(["t1"]);
    expect(clearCompleted(removed)).toEqual([]);
  });

  it("does not add or edit with invalid text", () => {
    expect(addTask([], "   ").ok).toBe(false);
    const start = addTask([], "Keep me", 1, "keep");
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    const failed = editTask(start.tasks, "keep", "");
    expect(failed.ok).toBe(false);
    expect(start.tasks[0]?.text).toBe("Keep me");
  });
});
