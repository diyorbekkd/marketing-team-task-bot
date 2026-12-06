import { describe, expect, it } from "vitest";
import { groupDayAndOpenWork } from "@/domain/planning";

describe("today's work and open-task matrix", () => {
  it("shows a task once when its deadline and multiple checkpoints fall today", () => {
    const now = new Date("2026-11-15T20:00:00Z"); // 16 November in Tashkent
    const tasks = [
      { id: "both", title: "Both", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-11-16T04:00:00Z" },
      { id: "checkpoint", title: "Checkpoint", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-11-20T04:00:00Z" },
      { id: "tomorrow", title: "Tomorrow", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-11-20T04:00:00Z" },
      { id: "other", title: "Other user", assigneeId: "other", status: "IN_PROGRESS", deadline: "2026-11-16T04:00:00Z" },
    ];
    const plans = [
      { taskId: "both", isImportant: true, urgentOverride: null },
      { taskId: "checkpoint", isImportant: false, urgentOverride: false },
    ];
    const checkpoints = [
      { taskId: "both", title: "Draft", dueAt: "2026-11-15T20:30:00Z", completedAt: null },
      { taskId: "both", title: "Review", dueAt: "2026-11-16T10:00:00Z", completedAt: "2026-11-15T19:00:00Z" },
      { taskId: "checkpoint", title: "Assets", dueAt: "2026-11-16T08:00:00Z", completedAt: null },
      { taskId: "tomorrow", title: "Later", dueAt: "2026-11-17T08:00:00Z", completedAt: null },
    ];
    const groups = groupDayAndOpenWork(tasks, plans, checkpoints, "member", now);
    expect(groups.today.map((item) => item.task.id)).toEqual(["both", "checkpoint"]);
    expect(groups.today[0].checkpoints.map((checkpoint) => checkpoint.title)).toEqual(["Draft", "Review"]);
    expect(groups.important_urgent.map((item) => item.task.id)).toEqual(["both"]);
    expect(groups.later_other.map((item) => item.task.id)).toEqual(["checkpoint"]);
    expect(groups.unclassified.map((item) => item.task.id)).toEqual(["tomorrow"]);
    expect(Object.values(groups).slice(1).reduce((sum, items) => sum + items.length, 0)).toBe(3);
  });

  it("includes a confirmed shoot today even when the task deadline is later", () => {
    const groups = groupDayAndOpenWork([
      { id: "shoot", title: "Intervyu", assigneeId: "operator", status: "IN_PROGRESS",
        deadline: "2026-11-20T13:00:00Z", shootAt: "2026-11-18T05:00:00Z" },
      { id: "unconfirmed", title: "Keyingi syomka", assigneeId: "operator", status: "IN_PROGRESS",
        deadline: "2026-11-20T13:00:00Z", shootAt: null },
    ], [], [], "operator", new Date("2026-11-18T04:00:00Z"));
    expect(groups.today.map((item) => item.task.id)).toEqual(["shoot"]);
    expect(groups.today[0].shootToday).toBe(true);
    expect(groups.unclassified.map((item) => item.task.id)).toEqual(["shoot", "unconfirmed"]);
  });

  it("classifies future and overdue open tasks even without an event today", () => {
    const now = new Date("2026-11-16T09:00:00Z");
    const tasks = [
      { id: "overdue", title: "Overdue", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-11-15T09:00:00Z" },
      { id: "future", title: "Future", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-11-30T09:00:00Z" },
      { id: "closed", title: "Closed", assigneeId: "member", status: "DONE", deadline: "2026-11-15T09:00:00Z" },
    ];
    const plans = [
      { taskId: "overdue", isImportant: true, urgentOverride: null },
      { taskId: "future", isImportant: true, urgentOverride: null },
    ];
    const groups = groupDayAndOpenWork(tasks, plans, [], "member", now);
    expect(groups.today).toHaveLength(0);
    expect(groups.important_urgent.map((item) => item.task.id)).toEqual(["overdue"]);
    expect(groups.important_later.map((item) => item.task.id)).toEqual(["future"]);
  });

  it("treats an unfinished checkpoint today as urgent when urgency is automatic", () => {
    const groups = groupDayAndOpenWork([
      { id: "draft", title: "Draft", assigneeId: "member", status: "IN_PROGRESS", deadline: "2026-12-01T09:00:00Z" },
    ], [{ taskId: "draft", isImportant: true, urgentOverride: null }], [
      { taskId: "draft", title: "Review", dueAt: "2026-11-16T12:00:00Z", completedAt: null },
    ], "member", new Date("2026-11-16T09:00:00Z"));
    expect(groups.important_urgent.map((item) => item.task.id)).toEqual(["draft"]);
  });

  it("moves a task into the selected quadrant when both choices change", () => {
    const tasks = [{ id: "campaign", title: "Campaign", assigneeId: "member", status: "IN_PROGRESS",
      deadline: "2026-12-01T09:00:00Z" }];
    const now = new Date("2026-11-16T09:00:00Z");
    const before = groupDayAndOpenWork(tasks, [], [], "member", now);
    expect(before.unclassified).toHaveLength(1);
    const after = groupDayAndOpenWork(tasks, [
      { taskId: "campaign", isImportant: true, urgentOverride: true },
    ], [], "member", now);
    expect(after.unclassified).toHaveLength(0);
    expect(after.important_urgent.map((item) => item.task.id)).toEqual(["campaign"]);
  });
});
