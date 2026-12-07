import { describe, expect, it, vi } from "vitest";
import { MarketingService } from "../src/application/marketing-service";
import type {
  NotificationDispatcher,
  ReminderNotificationInput,
  WorkflowNotificationInput,
} from "../src/application/ports/notification-dispatcher";
import type { MarketingRepository } from "../src/application/ports/marketing-repository";
import type { DeadlineChangeRequest, RecurringDefinition, Task, User } from "../src/domain/models";

const ids = {
  head: "10000000-0000-4000-8000-000000000001",
  creator: "10000000-0000-4000-8000-000000000002",
  assignee: "10000000-0000-4000-8000-000000000003",
  unrelated: "10000000-0000-4000-8000-000000000004",
  task: "20000000-0000-4000-8000-000000000001",
  request: "30000000-0000-4000-8000-000000000001",
} as const;

function user(id: string, role: User["role"], overrides: Partial<User> = {}): User {
  return {
    id,
    telegramUserId: id === ids.head ? "1001" : id === ids.creator ? "1002" : id === ids.assignee ? "1003" : "1004",
    telegramUsername: null,
    displayName: role,
    role,
    isActive: true,
    deactivatedAt: null,
    createdAt: "2026-09-06T12:00:00.000Z",
    updatedAt: "2026-09-06T12:00:00.000Z",
    ...overrides,
  };
}

const head = user(ids.head, "HEAD_OF_MARKETING");
const creator = user(ids.creator, "CONTENT_MARKETER");
const assignee = user(ids.assignee, "SMM_MANAGER");
const unrelated = user(ids.unrelated, "DIGITAL_MARKETER");

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: ids.task,
    title: "Launch campaign",
    description: null,
    priority: "normal",
    status: "ASSIGNED",
    creatorId: ids.creator,
    assigneeId: ids.assignee,
    deadline: "2026-09-08T13:00:00.000Z",
    publicationAt: null,
    blockedReason: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: "2026-09-06T12:00:00.000Z",
    updatedAt: "2026-09-06T12:00:00.000Z",
    ...overrides,
  };
}

function deadlineRequest(overrides: Partial<DeadlineChangeRequest> = {}): DeadlineChangeRequest {
  return {
    id: ids.request,
    taskId: ids.task,
    requestedBy: ids.assignee,
    currentDeadline: "2026-09-08T13:00:00.000Z",
    requestedDeadline: "2026-09-09T13:00:00.000Z",
    reason: "Waiting for approved assets",
    status: "PENDING",
    resolvedBy: null,
    resolvedAt: null,
    resolutionNote: null,
    createdAt: "2026-09-06T12:00:00.000Z",
    updatedAt: "2026-09-06T12:00:00.000Z",
    ...overrides,
  };
}

function recurringDefinitionFixture(overrides: Partial<RecurringDefinition> = {}): RecurringDefinition {
  return {
    id: "60000000-0000-4000-8000-000000000099",
    sourceTaskId: ids.task,
    createdBy: ids.creator,
    title: "Weekly post",
    description: null,
    priority: "normal",
    assigneeId: ids.assignee,
    frequency: "WEEKLY",
    weekday: 1,
    dayOfMonth: null,
    localTime: "09:00",
    timezone: "Asia/Tashkent",
    endsOn: null,
    status: "ACTIVE",
    nextOccurrenceAt: "2026-09-14T04:00:00.000Z",
    pauseReason: null,
    createdAt: "2026-09-06T00:00:00.000Z",
    updatedAt: "2026-09-06T00:00:00.000Z",
    ...overrides,
  };
}

function repository(overrides: Partial<MarketingRepository> = {}): MarketingRepository {
  return {
    createBrowserTask: vi.fn(),
    listBrowserTasksAwaitingNotifications: vi.fn(async () => []),
    markBrowserTaskNotificationsQueued: vi.fn(async () => undefined),
    performBrowserTaskAction: vi.fn(async (input) => task({ status: input.newStatus })),
    listBrowserActionNotificationIntents: vi.fn(async () => []),
    markBrowserActionNotificationIntentQueued: vi.fn(async () => undefined),
    createTaskFromTemplate: vi.fn(),
    listTaskTemplates: vi.fn(async () => []),
    saveTaskTemplateVersion: vi.fn(),
    archiveTaskTemplate: vi.fn(),
    getTaskTemplateInstance: vi.fn(async () => null),
    rebaseTaskTemplateEvent: vi.fn(),
    setTaskCheckpointDue: vi.fn(),
    registerTelegramUser: vi.fn(),
    getUserById: vi.fn(async (id) => [head, creator, assignee, unrelated].find((candidate) => candidate.id === id) ?? null),
    getUserByTelegramId: vi.fn(),
    createWebLoginChallenge: vi.fn(async () => undefined),
    approveWebLoginChallenge: vi.fn(async () => true),
    consumeWebLoginChallenge: vi.fn(async () => assignee.id),
    findUserByUsername: vi.fn(),
    listUsers: vi.fn(async () => [head, creator, assignee, unrelated]),
    activateUser: vi.fn(async ({ userId, role }) => {
      const found = [head, creator, assignee, unrelated].find((candidate) => candidate.id === userId);
      return { ...(found ?? assignee), role, isActive: true, deactivatedAt: null };
    }),
    updateUserRole: vi.fn(async ({ userId, role }) => {
      const found = [head, creator, assignee, unrelated].find((candidate) => candidate.id === userId);
      return { ...(found ?? assignee), role };
    }),
    deactivateUser: vi.fn(async ({ userId }) => {
      const found = [head, creator, assignee, unrelated].find((candidate) => candidate.id === userId);
      return { ...(found ?? assignee), isActive: false, deactivatedAt: "2026-09-09T12:00:00.000Z" };
    }),
    reactivateUser: vi.fn(async ({ userId }) => {
      const found = [head, creator, assignee, unrelated].find((candidate) => candidate.id === userId);
      return { ...(found ?? assignee), isActive: true, deactivatedAt: null };
    }),
    reassignTask: vi.fn(async ({ taskId, newAssigneeId }) => task({ id: taskId, assigneeId: newAssigneeId })),
    createTask: vi.fn(),
    createTaskWithVideoBrief: vi.fn(),
    getTaskVideoBrief: vi.fn(async () => null),
    saveTaskVideoBrief: vi.fn(),
    updateTask: vi.fn(async ({ patch }) => task(patch)),
    getTask: vi.fn(async () => task()),
    listTaskPage: vi.fn(async () => ({ tasks: [task()], hasMore: false })),
    listTasks: vi.fn(async () => [task()]),
    listHomeTasks: vi.fn(async () => [task()]),
    listReminderCandidates: vi.fn(async () => [task()]),
    transitionTask: vi.fn(async (input) => task({ status: input.newStatus })),
    listTaskEvents: vi.fn(async () => []),
    listAllTaskEvents: vi.fn(async () => []),
    listTaskComments: vi.fn(async () => []),
    addTaskComment: vi.fn(),
    getPostingChecklist: vi.fn(async () => null),
    getPostingChecklistByItemId: vi.fn(async () => null),
    togglePostingChecklistItem: vi.fn(),
    getUserTaskPlan: vi.fn(async () => null),
    listUserTaskPlans: vi.fn(async () => []),
    saveUserTaskPlan: vi.fn(),
    listTaskCheckpoints: vi.fn(async () => []),
    listUserCheckpointsDueBetween: vi.fn(async () => []),
    getTaskCheckpoint: vi.fn(async () => null),
    addTaskCheckpoint: vi.fn(),
    toggleTaskCheckpoint: vi.fn(),
    completeTaskCheckpoint: vi.fn(),
    removeTaskCheckpoint: vi.fn(),
    createDeadlineChangeRequest: vi.fn(async () => deadlineRequest()),
    getDeadlineChangeRequest: vi.fn(async () => deadlineRequest()),
    listDeadlineChangeRequests: vi.fn(async () => []),
    resolveDeadlineChangeRequest: vi.fn(async (input) => deadlineRequest({
      status: input.approve ? "APPROVED" : "REJECTED",
      resolvedBy: input.resolvedBy,
      resolvedAt: "2026-09-06T13:00:00.000Z",
    })),
    getRecurringDefinitionForTask: vi.fn(async () => null),
    getRecurringDefinition: vi.fn(async () => null),
    listDueRecurringDefinitions: vi.fn(async () => []),
    listRecurringDefinitionsByAssignee: vi.fn(async () => []),
    createRecurringDefinition: vi.fn(),
    updateRecurringDefinition: vi.fn(),
    generateRecurringOccurrence: vi.fn(async () => null),
    listWorkflowTemplates: vi.fn(async () => []),
    archiveWorkflowTemplate: vi.fn(async () => true),
    saveWorkflowTemplateVersion: vi.fn(async () => "91000000-0000-4000-8000-000000000009"),
    startWorkflowRun: vi.fn(async () => task()),
    getWorkflowPlan: vi.fn(async () => null),
    listWorkflowPlans: vi.fn(async () => []),
    submitWorkflowStepForReview: vi.fn(async () => task({ status: "REVIEW" })),
    completeSelfOwnedTask: vi.fn(async () => task({ status: "DONE" })),
    advanceWorkflowRun: vi.fn(async () => null),
    recoverWorkflowRuns: vi.fn(async () => []),
    claimReportDelivery: vi.fn(async () => true),
    completeReportDelivery: vi.fn(async () => undefined),
    enqueueNotification: vi.fn(),
    enqueueShootScenarioNotification: vi.fn(),
    claimNotification: vi.fn(async () => true),
    claimDueNotifications: vi.fn(async () => []),
    completeNotification: vi.fn(async () => undefined),
    getNotificationPreferences: vi.fn(async () => ({ assignments: true, workflow: true, reminders: true, dailyCheck: true, reports: true })),
    updateNotificationPreferences: vi.fn(async (_userId, preferences) => preferences),
    claimReminderDelivery: vi.fn(async () => ({ claimed: true, deliveries: [] })),
    completeReminderDelivery: vi.fn(async () => undefined),
    ...overrides,
  };
}

function notifier(overrides: Partial<NotificationDispatcher> = {}): NotificationDispatcher {
  return {
    notifyAssignment: vi.fn(async () => ({ status: "SENT" as const })),
    notifyBulkAssignment: vi.fn(async () => ({ status: "SENT" as const })),
    notifyWorkflow: vi.fn(async ({ recipients }: WorkflowNotificationInput) => ({
      deliveries: recipients.map((recipient) => ({
        recipientUserId: recipient.id,
        status: "SENT" as const,
      })),
    })),
    notifyReminder: vi.fn(async ({ recipients }: ReminderNotificationInput) => ({
      deliveries: recipients.map((recipient) => ({
        recipientUserId: recipient.id,
        status: "SENT" as const,
      })),
    })),
    sendTopicMessage: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("MarketingService MVP permissions", () => {
  it("passes the configured Head identity through the onboarding boundary", async () => {
    const repo = repository({ registerTelegramUser: vi.fn(async () => head) });
    const service = new MarketingService(repo, notifier());
    const identity = {
      telegramUserId: "1001",
      telegramUsername: "lead",
      displayName: "Team Lead",
    };

    await expect(service.onboardTelegram(identity, "1001")).resolves.toEqual(head);
    expect(repo.registerTelegramUser).toHaveBeenCalledWith(identity, "1001");
  });

  it("uses short-lived hashed challenges for bot-confirmed browser login", async () => {
    const repo = repository({ getUserByTelegramId: vi.fn(async () => assignee) });
    const service = new MarketingService(repo, notifier());
    const now = new Date("2026-11-15T10:00:00.000Z");
    const challenge = await service.createWebBotLogin(now);
    expect(challenge.code).toMatch(/^wl_[A-Za-z0-9_-]{24}$/);
    expect(challenge.browserToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge.expiresAt.toISOString()).toBe("2026-11-15T10:10:00.000Z");
    expect(repo.createWebLoginChallenge).toHaveBeenCalledWith(expect.objectContaining({
      browserHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      codeHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    }));
    expect(JSON.stringify(vi.mocked(repo.createWebLoginChallenge).mock.calls)).not.toContain(challenge.browserToken);
    await expect(service.approveWebBotLogin(assignee.telegramUserId, challenge.code, now)).resolves.toBe(true);
    expect(repo.approveWebLoginChallenge).toHaveBeenCalledWith(expect.objectContaining({ userId: assignee.id }));
    await expect(service.consumeWebBotLogin(challenge.browserToken, now)).resolves.toEqual(assignee);
    expect(repo.consumeWebLoginChallenge).toHaveBeenCalledWith(expect.objectContaining({
      browserHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    }));
    await expect(service.approveWebBotLogin(assignee.telegramUserId, "wl_invalid", now)).resolves.toBe(false);
  });

  it("rejects an inactive Telegram account during web login approval", async () => {
    const repo = repository({ getUserByTelegramId: vi.fn(async () => ({ ...assignee, isActive: false })) });
    await expect(new MarketingService(repo, notifier()).approveWebBotLogin(
      assignee.telegramUserId, `wl_${"a".repeat(24)}`,
    )).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(repo.approveWebLoginChallenge).not.toHaveBeenCalled();
  });

  it("allows only the assignee to accept and block a task", async () => {
    const repo = repository();
    const service = new MarketingService(repo, notifier());

    await expect(service.performTaskAction(creator, ids.task, { action: "ACCEPT" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.performTaskAction(assignee, ids.task, { action: "ACCEPT" });

    expect(repo.transitionTask).toHaveBeenCalledWith(expect.objectContaining({
      actorId: ids.assignee,
      newStatus: "IN_PROGRESS",
    }));
  });

  it("allows either the creator or Head to complete a reviewed task", async () => {
    const reviewed = task({ status: "REVIEW" });
    for (const reviewer of [creator, head]) {
      const repo = repository({ getTask: vi.fn(async () => reviewed) });
      await new MarketingService(repo, notifier()).performTaskAction(reviewer, ids.task, { action: "APPROVE" });
      expect(repo.transitionTask).toHaveBeenCalledWith(expect.objectContaining({ newStatus: "DONE" }));
    }
  });

  it("commits browser approval and notification intent in one repository call", async () => {
    const reviewed = task({ status: "REVIEW" });
    const repo = repository({ getTask: vi.fn(async () => reviewed) });
    const notifications = notifier();
    const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };

    const result = await new MarketingService(repo, notifications, queue)
      .performTaskAction(creator, ids.task, { action: "APPROVE" }, { deferNotifications: true });

    expect(result.status).toBe("DONE");
    expect(repo.performBrowserTaskAction).toHaveBeenCalledWith(expect.objectContaining({
      action: "APPROVE", newStatus: "DONE", mode: "NORMAL",
    }));
    expect(queue.queueWorkflow).not.toHaveBeenCalled();
    expect(notifications.notifyWorkflow).not.toHaveBeenCalled();
  });

  it("records browser review notification intent before replying", async () => {
    const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })) });
    const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
    await new MarketingService(repo, notifier(), queue)
      .performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }, { deferNotifications: true });
    expect(repo.performBrowserTaskAction).toHaveBeenCalledWith(expect.objectContaining({
      action: "SUBMIT_REVIEW", newStatus: "REVIEW", mode: "NORMAL",
    }));
    expect(queue.queueWorkflow).not.toHaveBeenCalled();
  });

  it("keeps personal planning scoped to the signed-in user", async () => {
    const repo = repository({ saveUserTaskPlan: vi.fn(async (input) => ({
      ...input, createdAt: "2026-11-15T08:00:00Z", updatedAt: "2026-11-15T08:00:00Z",
    })) });
    const service = new MarketingService(repo, notifier());
    await service.savePersonalPlan(assignee, ids.task, {
      isImportant: true, urgentOverride: null, plannedOn: "2026-11-15", estimatedMinutes: 90,
    });
    expect(repo.saveUserTaskPlan).toHaveBeenCalledWith(expect.objectContaining({ userId: assignee.id, taskId: ids.task }));
    await expect(service.savePersonalPlan(assignee, ids.task, {
      userId: creator.id, isImportant: true, urgentOverride: null, plannedOn: null, estimatedMinutes: null,
    })).rejects.toThrow();
  });

  it("loads today's checkpoints only for the signed-in assignee in Tashkent time", async () => {
    const repo = repository();
    const service = new MarketingService(repo, notifier());
    await service.listTodaysCheckpoints(assignee, new Date("2026-11-15T20:00:00Z"));
    expect(repo.listUserCheckpointsDueBetween).toHaveBeenCalledWith(
      assignee.id, "2026-11-15T19:00:00.000Z", "2026-11-16T19:00:00.000Z",
    );
  });

  it("rejects checkpoint changes on tasks outside the actor's visibility", async () => {
    const repo = repository({ getTaskCheckpoint: vi.fn(async () => ({
      id: "90000000-0000-4000-8000-000000000001", taskId: ids.task, title: "Draft",
      dueAt: null, position: 1, createdBy: creator.id, completedBy: null, completedAt: null,
      createdAt: "2026-11-15T08:00:00Z",
    })) });
    const service = new MarketingService(repo, notifier());
    await expect(service.toggleCheckpoint(unrelated, "90000000-0000-4000-8000-000000000001"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(repo.toggleTaskCheckpoint).not.toHaveBeenCalled();
  });

  it("uses the atomic permission-checking RPC for a fast checkpoint tap", async () => {
    const checkpointId = "90000000-0000-4000-8000-000000000001";
    const repo = repository({ toggleTaskCheckpoint: vi.fn(async () => ({
      id: checkpointId, taskId: ids.task, title: "Draft", dueAt: null, position: 1,
      createdBy: creator.id, completedBy: assignee.id,
      completedAt: "2026-11-23T12:00:00Z", createdAt: "2026-11-15T08:00:00Z",
    })) });
    const service = new MarketingService(repo, notifier());
    await service.toggleCheckpointFast(assignee, checkpointId);
    expect(repo.toggleTaskCheckpoint).toHaveBeenCalledWith({ id: checkpointId, actorId: assignee.id });
    expect(repo.getTaskCheckpoint).not.toHaveBeenCalled();
    expect(repo.getTask).not.toHaveBeenCalled();
    await expect(service.toggleCheckpointFast(user(ids.assignee, "SMM_MANAGER", { isActive: false }), checkpointId))
      .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("completes only a checkpoint on the proposed task and rechecks actor permission", async () => {
    const checkpoint = { id: "90000000-0000-4000-8000-000000000001", taskId: ids.task,
      title: "Draft", dueAt: null, position: 1, createdBy: creator.id,
      completedBy: null, completedAt: null, createdAt: "2026-11-15T08:00:00Z" };
    const repo = repository({ getTaskCheckpoint: vi.fn(async () => checkpoint),
      completeTaskCheckpoint: vi.fn(async () => ({ ...checkpoint, completedBy: creator.id,
        completedAt: "2026-11-23T12:00:00Z" })) });
    const service = new MarketingService(repo, notifier());
    await expect(service.completeCheckpoint(creator, checkpoint.id, "90000000-0000-4000-8000-000000000002"))
      .rejects.toMatchObject({ code: "CONFLICT" });
    await expect(service.completeCheckpoint(unrelated, checkpoint.id, ids.task))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(repo.completeTaskCheckpoint).not.toHaveBeenCalled();
    await service.completeCheckpoint(creator, checkpoint.id, ids.task);
    expect(repo.completeTaskCheckpoint).toHaveBeenCalledWith({ id: checkpoint.id, actorId: creator.id });
  });

  it("preserves cancellation as a terminal state unless Head reopens it", async () => {
    const cancelled = task({ status: "CANCELLED", cancelledAt: "2026-09-06T13:00:00.000Z" });
    const repo = repository({ getTask: vi.fn(async () => cancelled) });
    const service = new MarketingService(repo, notifier());

    await expect(service.performTaskAction(creator, ids.task, { action: "ACCEPT" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(service.performTaskAction(creator, ids.task, { action: "REOPEN" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.performTaskAction(head, ids.task, { action: "REOPEN" });
  });

  it("denies team-wide task data to a normal employee", async () => {
    const service = new MarketingService(repository(), notifier());
    await expect(service.listTasks(assignee, "team")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listTasks(head, "team")).resolves.toHaveLength(1);
  });

  it("pushes task visibility, filters, and pagination into the repository", async () => {
    const pageTask = task({ status: "BLOCKED", priority: "high" });
    const repo = repository({
      listTaskPage: vi.fn(async () => ({ tasks: [pageTask], hasMore: true })),
    });
    const service = new MarketingService(repo, notifier());

    const result = await service.listTaskPage(assignee, "my", {
      status: "BLOCKED",
      priority: "high",
      search: "creative",
      sort: "created_desc",
      pageSize: "25",
    });

    expect(repo.listTaskPage).toHaveBeenCalledWith(expect.objectContaining({
      visibleToUserId: assignee.id,
      status: "BLOCKED",
      priority: "high",
      search: "creative",
      sort: "created_desc",
      limit: 25,
    }));
    expect(result.pagination).toMatchObject({ pageSize: 25, hasMore: true });
    expect(result.pagination.nextCursor).toEqual(expect.any(String));
  });

  it("builds Today bounds in Asia/Tashkent before querying the database", async () => {
    const repo = repository({ listTaskPage: vi.fn(async () => ({ tasks: [], hasMore: false })) });
    const service = new MarketingService(repo, notifier());

    await service.listTaskPage(head, "today", {}, new Date("2026-09-06T20:00:00.000Z"));

    expect(repo.listTaskPage).toHaveBeenCalledWith(expect.objectContaining({
      visibleToUserId: undefined,
      deadlineFrom: "2026-09-06T19:00:00.000Z",
      deadlineBefore: "2026-09-07T19:00:00.000Z",
    }));
  });

  it("keeps created-task and deadline-range filtering in the database query", async () => {
    const repo = repository({ listTaskPage: vi.fn(async () => ({ tasks: [], hasMore: false })) });
    const service = new MarketingService(repo, notifier());

    await service.listTaskPage(assignee, "created", { deadlineRange: "next_7_days" }, new Date("2026-09-06T10:00:00.000Z"));

    expect(repo.listTaskPage).toHaveBeenCalledWith(expect.objectContaining({
      visibleToUserId: undefined,
      creatorId: assignee.id,
      deadlineFrom: "2026-09-06T10:00:00.000Z",
      deadlineBefore: "2026-09-13T10:00:00.000Z",
    }));
  });

  it("scopes report drill-downs to the employee and matches the report period", async () => {
    const repo = repository({ listTaskPage: vi.fn(async () => ({ tasks: [], hasMore: false })) });
    const service = new MarketingService(repo, notifier());
    const now = new Date("2026-11-15T09:00:00.000Z");

    await service.listTaskPage(assignee, "my", { reportView: "carry_over" }, now);
    expect(repo.listTaskPage).toHaveBeenLastCalledWith(expect.objectContaining({
      visibleToUserId: assignee.id, assigneeId: assignee.id,
      createdBefore: "2026-10-16T09:00:00.000Z", excludeTerminal: true,
    }));

    await service.listTaskPage(assignee, "my", { reportView: "completed" }, now);
    expect(repo.listTaskPage).toHaveBeenLastCalledWith(expect.objectContaining({
      assigneeId: assignee.id, status: "DONE",
      completedFrom: "2026-10-16T09:00:00.000Z", completedBefore: now.toISOString(),
    }));
  });

  it("keeps Head's My Tasks personal while team filters remain team-wide", async () => {
    const repo = repository({
      listTasks: vi.fn(async () => [
        task({ id: ids.task, creatorId: ids.head }),
        task({ id: "20000000-0000-4000-8000-000000000002" }),
      ]),
    });
    const service = new MarketingService(repo, notifier());

    await expect(service.listTasks(head, "my")).resolves.toHaveLength(1);
    await expect(service.listTasks(head, "team")).resolves.toHaveLength(2);
  });

  it("activates only pending employees and does not allow Head transfer", async () => {
    const pending = { ...unrelated, isActive: false };
    const repo = repository({ getUserById: vi.fn(async () => pending) });
    const service = new MarketingService(repo, notifier());

    await expect(service.activateUser(assignee, pending.id, "DIGITAL_MARKETER")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.activateUser(head, pending.id, "HEAD_OF_MARKETING")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await service.activateUser(head, pending.id, "DIGITAL_MARKETER");
    expect(repo.activateUser).toHaveBeenCalledWith({ userId: pending.id, actorId: head.id, role: "DIGITAL_MARKETER" });
  });

  it("directs Head to reactivate rather than activate a previously-removed member", async () => {
    const removed = { ...unrelated, isActive: false, deactivatedAt: "2026-09-01T00:00:00.000Z" };
    const repo = repository({ getUserById: vi.fn(async () => removed) });
    await expect(new MarketingService(repo, notifier()).activateUser(head, removed.id, "DIGITAL_MARKETER"))
      .rejects.toMatchObject({ code: "CONFLICT" });
    expect(repo.activateUser).not.toHaveBeenCalled();
  });

  it("derives Today and Overdue views in Asia/Tashkent without an OVERDUE status", async () => {
    const repo = repository({
      listTasks: vi.fn(async () => [
        task({ id: ids.task, deadline: "2026-09-06T18:00:00.000Z", status: "BLOCKED", blockedReason: "Dependency" }),
        task({ id: "20000000-0000-4000-8000-000000000002", deadline: "2026-09-07T18:00:00.000Z" }),
      ]),
    });
    const service = new MarketingService(repo, notifier());
    const now = new Date("2026-09-06T20:00:00.000Z");

    await expect(service.listTasks(assignee, "overdue", now)).resolves.toHaveLength(1);
    await expect(service.listTasks(assignee, "today", now)).resolves.toHaveLength(1);
  });

  it("permits only the assignee to request a deadline change", async () => {
    const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })) });
    const notifications = notifier();
    const service = new MarketingService(repo, notifications);
    const input = { requestedDeadline: "2026-09-09T13:00:00.000Z", reason: "Assets are late" };

    await expect(service.requestDeadlineChange(creator, ids.task, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.requestDeadlineChange(assignee, ids.task, input);
    expect(repo.createDeadlineChangeRequest).toHaveBeenCalledWith(expect.objectContaining({ requestedBy: ids.assignee }));
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "DEADLINE_CHANGE_REQUESTED",
      recipients: expect.arrayContaining([creator, head]),
    }));
  });

  it("changes a creator's own task deadline directly and keeps another assignee on the request path", async () => {
    const selfTask = task({ status: "IN_PROGRESS", assigneeId: creator.id });
    const repo = repository({ getTask: vi.fn(async () => selfTask) });
    const service = new MarketingService(repo, notifier());
    const nextDeadline = "2099-09-09T13:00:00.000Z";

    await expect(service.changeOrRequestDeadline(creator, ids.task, { requestedDeadline: nextDeadline }))
      .resolves.toMatchObject({ kind: "CHANGED", task: { deadline: nextDeadline } });
    expect(repo.updateTask).toHaveBeenCalledWith({ taskId: ids.task, actorId: creator.id,
      patch: { deadline: nextDeadline } });
    expect(repo.createDeadlineChangeRequest).not.toHaveBeenCalled();

    vi.mocked(repo.getTask).mockResolvedValue(task({ status: "IN_PROGRESS" }));
    await expect(service.changeOrRequestDeadline(assignee, ids.task, { requestedDeadline: nextDeadline }))
      .rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(service.changeOrRequestDeadline(assignee, ids.task, {
      requestedDeadline: nextDeadline, reason: "Assets are late",
    })).resolves.toMatchObject({ kind: "REQUESTED" });
    expect(repo.createDeadlineChangeRequest).toHaveBeenCalledTimes(1);
    expect(repo.updateTask).toHaveBeenCalledTimes(1);
  });

  it("lets the creator and Head change a task deadline without self approval, but denies outsiders and terminal tasks", async () => {
    const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })) });
    const service = new MarketingService(repo, notifier());
    const input = { requestedDeadline: "2099-09-09T13:00:00.000Z" };

    await expect(service.changeOrRequestDeadline(creator, ids.task, input)).resolves.toMatchObject({ kind: "CHANGED" });
    await expect(service.changeOrRequestDeadline(head, ids.task, input)).resolves.toMatchObject({ kind: "CHANGED" });
    await expect(service.changeOrRequestDeadline(unrelated, ids.task, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.changeOrRequestDeadline(creator, ids.task, {
      requestedDeadline: "2026-09-08T13:00:00.000Z",
    })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    vi.mocked(repo.getTask).mockResolvedValue(task({ status: "DONE" }));
    await expect(service.changeOrRequestDeadline(creator, ids.task, input)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(repo.updateTask).toHaveBeenCalledTimes(2);
    expect(repo.createDeadlineChangeRequest).not.toHaveBeenCalled();
  });

  it("allows only creator or Head to resolve a pending deadline request", async () => {
    const repo = repository();
    const notifications = notifier();
    const service = new MarketingService(repo, notifications);

    await expect(service.resolveDeadlineChangeRequest(unrelated, ids.request, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.resolveDeadlineChangeRequest(creator, ids.request, true);
    await service.resolveDeadlineChangeRequest(head, ids.request, false);
    expect(repo.resolveDeadlineChangeRequest).toHaveBeenCalledTimes(2);
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "DEADLINE_CHANGE_APPROVED",
      recipients: [assignee],
    }));
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "DEADLINE_CHANGE_REJECTED",
      recipients: [assignee],
    }));
  });

  it("dispatches review, completion, revision, and blocked notifications from the shared workflow", async () => {
    const notifications = notifier();

    await new MarketingService(repository({
      getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
    }), notifications).performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" });

    await new MarketingService(repository({
      getTask: vi.fn(async () => task({ status: "REVIEW" })),
    }), notifications).performTaskAction(creator, ids.task, { action: "APPROVE" });

    await new MarketingService(repository({
      getTask: vi.fn(async () => task({ status: "REVIEW" })),
    }), notifications).performTaskAction(creator, ids.task, {
      action: "REQUEST_REVISION",
      reason: "Use the approved copy",
    });

    await new MarketingService(repository({
      getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
    }), notifications).performTaskAction(assignee, ids.task, {
      action: "BLOCK",
      reason: "Waiting for assets",
    });

    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "REVIEW_REQUESTED",
      recipients: expect.arrayContaining([creator, head]),
    }));
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "TASK_COMPLETED",
      recipients: [assignee],
    }));
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "REVISION_REQUESTED",
      comment: "Use the approved copy",
      recipients: [assignee],
    }));
    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "TASK_BLOCKED",
      comment: "Waiting for assets",
      recipients: expect.arrayContaining([creator, head]),
    }));
  });

  it("excludes a deactivated direct recipient from workflow notifications", async () => {
    const inactiveCreator = { ...creator, isActive: false };
    const notifications = notifier();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await new MarketingService(repository({
      listUsers: vi.fn(async () => [head, inactiveCreator, assignee, unrelated]),
      getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
    }), notifications).performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" });

    expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      event: "REVIEW_REQUESTED",
      recipients: [head],
    }));
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('"reason":"RECIPIENT_INACTIVE"'));
    warning.mockRestore();
  });

  it("preserves a completed workflow mutation when notification dispatch fails", async () => {
    const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })) });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notifications = notifier({
      notifyWorkflow: vi.fn(async () => { throw new Error("delivery failed"); }),
    });
    const service = new MarketingService(repo, notifications);

    await expect(service.performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
      .resolves.toMatchObject({ status: "REVIEW" });
    expect(repo.transitionTask).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('"event":"workflow_notification_failed"'));
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('"workflowEvent":"REVIEW_REQUESTED"'));
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('"reason":"DISPATCH_FAILED"'));
    warning.mockRestore();
  });

  it("rejects a request already resolved before invoking the transactional repository", async () => {
    const repo = repository({ getDeadlineChangeRequest: vi.fn(async () => deadlineRequest({ status: "APPROVED" })) });
    const service = new MarketingService(repo, notifier());

    await expect(service.resolveDeadlineChangeRequest(creator, ids.request, true)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(repo.resolveDeadlineChangeRequest).not.toHaveBeenCalled();
  });

  it("uses the shared assignment notifier after persisting a task", async () => {
    const created = task();
    const repo = repository({ createTask: vi.fn(async () => created) });
    const assignmentNotifier = notifier();
    const service = new MarketingService(repo, assignmentNotifier);

    const result = await service.createTask(creator, {
      title: created.title,
      assigneeId: assignee.id,
      deadline: created.deadline,
      priority: created.priority,
    });

    expect(result).toEqual({ task: created, assignee, notification: { status: "SENT" } });
    expect(assignmentNotifier.notifyAssignment).toHaveBeenCalledWith({ task: created, creator, assignee });
  });

  it("returns a browser task without waiting for notification enqueue", async () => {
    const created = task();
    const repo = repository({ createBrowserTask: vi.fn(async () => created) });
    const notifications = notifier();
    const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
    const service = new MarketingService(repo, notifications, queue);

    const result = await service.createTaskQueued(creator, {
      title: created.title, assigneeId: assignee.id, deadline: created.deadline,
      clientRequestId: "90000000-0000-4000-8000-000000000001",
    });

    expect(result).toEqual({ task: created, assignee, notification: { status: "QUEUED" } });
    expect(repo.createBrowserTask).toHaveBeenCalledWith(expect.objectContaining({
      creatorId: creator.id, assigneeId: assignee.id,
      requestId: "90000000-0000-4000-8000-000000000001", requestHash: expect.any(String),
    }));
    expect(queue.queueAssignment).not.toHaveBeenCalled();
    expect(queue.queueWorkflow).not.toHaveBeenCalled();
    expect(notifications.notifyAssignment).not.toHaveBeenCalled();
  });

  it("passes optional checkpoints into the atomic browser task create", async () => {
    const created = task();
    const repo = repository({ createBrowserTask: vi.fn(async () => created) });
    const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
    const service = new MarketingService(repo, notifier(), queue);
    const manualCheckpoints = [{ title: "Ssenariyni tekshirish", dueAt: "2099-11-10T18:00:00+05:00" }];
    await service.createTaskQueued(creator, {
      title: created.title, assigneeId: assignee.id, deadline: created.deadline, manualCheckpoints,
    });
    expect(repo.createBrowserTask).toHaveBeenCalledWith(expect.objectContaining({ manualCheckpoints }));
    expect(repo.addTaskCheckpoint).not.toHaveBeenCalled();
  });

  it("does not add checkpoints to a closed task", async () => {
    const repo = repository({ getTask: vi.fn(async () => task({ status: "DONE", completedAt: "2026-11-23T10:00:00Z" })) });
    await expect(new MarketingService(repo, notifier()).addCheckpoint(creator, ids.task,
      { title: "Late checkpoint", dueAt: null })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(repo.addTaskCheckpoint).not.toHaveBeenCalled();
  });

  it("creates a template task atomically and keeps assignment notification", async () => {
    const created = task();
    const repo = repository({ createBrowserTask: vi.fn(async () => created) });
    const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
    const service = new MarketingService(repo, notifier(), queue);
    const result = await service.createTaskQueued(creator, {
      title: "Webinar", assigneeId: assignee.id, deadline: "2099-11-11T18:00:00+05:00",
      taskTemplate: { templateId: "91000000-0000-4000-8000-000000000001", eventOn: "2099-11-10", deadlineOverride: false },
    });
    expect(result.notification.status).toBe("QUEUED");
    expect(repo.createBrowserTask).toHaveBeenCalledWith(expect.objectContaining({
      creatorId: creator.id, assigneeId: assignee.id,
      taskTemplate: expect.objectContaining({ eventOn: "2099-11-10", deadlineOverride: false }),
    }));
    expect(repo.createTask).not.toHaveBeenCalled();
    expect(queue.queueAssignment).not.toHaveBeenCalled();
  });

  it("lets a member save their own task template but not edit someone else's", async () => {
    const templateId = "91000000-0000-4000-8000-000000000001";
    const repo = repository({
      saveTaskTemplateVersion: vi.fn(async () => templateId),
      listTaskTemplates: vi.fn(async () => [{ id: templateId, sourceTemplateId: null, name: "Webinar",
        deadlineOffsetDays: 1, deadlineLocalTime: "18:00", checkpoints: [{ title: "E’lon qilish", offsetDays: -2, localTime: "18:00" }],
        createdBy: assignee.id, isShared: false }]),
    });
    const service = new MarketingService(repo, notifier());
    const input = { sourceTemplateId: null, name: "Webinar", deadlineOffsetDays: 1,
      checkpoints: [{ title: "E’lon qilish", offsetDays: -2 }] };
    await service.saveTaskTemplate(assignee, input);
    await service.saveTaskTemplate(assignee, { ...input, sourceTemplateId: templateId });
    await expect(service.saveTaskTemplate(unrelated, { ...input, sourceTemplateId: templateId }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.saveTaskTemplate(head, input);
    expect(repo.saveTaskTemplateVersion).toHaveBeenCalledWith(expect.objectContaining({
      actorId: assignee.id, deadlineLocalTime: "18:00", checkpoints: [{ title: "E’lon qilish", offsetDays: -2, localTime: "18:00" }],
    }));
    await expect(service.rebaseTaskTemplateEvent(assignee, ids.task, { eventOn: "2099-11-12" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.rebaseTaskTemplateEvent(creator, ids.task, { eventOn: "2099-11-12" });
    expect(repo.rebaseTaskTemplateEvent).toHaveBeenCalledWith({ taskId: ids.task, actorId: creator.id, eventOn: "2099-11-12" });
  });

  it("resolves positional assignees before persistence and preserves assignment notification delivery", async () => {
    const created = task();
    const repo = repository({
      findUserByUsername: vi.fn(async () => assignee),
      createTask: vi.fn(async () => created),
    });
    const notifications = notifier();
    const service = new MarketingService(repo, notifications);

    await service.createTaskForUsername(creator, {
      title: created.title,
      assigneeUsername: "misbahmarketing",
      deadline: created.deadline,
      priority: "normal",
    }, 18);

    expect(repo.findUserByUsername).toHaveBeenCalledWith("misbahmarketing");
    expect(repo.createTask).toHaveBeenCalledTimes(1);
    expect(notifications.notifyAssignment).toHaveBeenCalledWith({ task: created, creator, assignee });
  });

  it("does not persist or notify when a positional assignee is unknown", async () => {
    const repo = repository({ findUserByUsername: vi.fn(async () => null) });
    const notifications = notifier();
    const service = new MarketingService(repo, notifications);

    await expect(service.createTaskForUsername(creator, {
      title: "Yangi creative",
      assigneeUsername: "unknownuser",
      deadline: "2026-09-08T13:00:00.000Z",
    })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(repo.createTask).not.toHaveBeenCalled();
    expect(notifications.notifyAssignment).not.toHaveBeenCalled();
  });

  it("keeps the persisted task result when assignment delivery fails", async () => {
    const created = task();
    const repo = repository({ createTask: vi.fn(async () => created) });
    const assignmentNotifier = notifier({
      notifyAssignment: vi.fn(async () => { throw new Error("delivery failed"); }),
    });
    const service = new MarketingService(repo, assignmentNotifier);

    const result = await service.createTask(creator, {
      title: created.title,
      assigneeId: assignee.id,
      deadline: created.deadline,
    });

    expect(result.task).toEqual(created);
    expect(result.notification).toEqual({ status: "FAILED", reason: "DELIVERY_FAILED" });
    expect(repo.createTask).toHaveBeenCalledTimes(1);
  });

  it("distinguishes a genuinely unknown username from one that is known but inactive", async () => {
    const unknownRepo = repository({ findUserByUsername: vi.fn(async () => null) });
    await expect(
      new MarketingService(unknownRepo, notifier()).createTaskForUsername(creator, {
        title: "Yangi creative",
        assigneeUsername: "ghost",
        deadline: "2026-09-08T13:00:00.000Z",
      })
    ).rejects.toMatchObject({ message: "@ghost aktiv jamoa a'zolari orasida topilmadi." });

    const inactiveRepo = repository({
      findUserByUsername: vi.fn(async () => ({ ...assignee, isActive: false })),
    });
    await expect(
      new MarketingService(inactiveRepo, notifier()).createTaskForUsername(creator, {
        title: "Yangi creative",
        assigneeUsername: "smmmanager",
        deadline: "2026-09-08T13:00:00.000Z",
      })
    ).rejects.toMatchObject({ message: "@smmmanager hozir aktiv jamoa a'zosi emas." });
  });

  describe("bulk task creation", () => {
    it("creates every valid block independently, each with a deterministic per-block idempotency key", async () => {
      const created = task();
      const repo = repository({
        findUserByUsername: vi.fn(async (username: string) =>
          username === "assignee" ? assignee : username === "unrelated" ? unrelated : null),
        createTask: vi.fn(async (input) => task({ ...created, assigneeId: input.assigneeId, title: input.title })),
      });
      const notifications = notifier();
      const service = new MarketingService(repo, notifications);

      const outcomes = await service.createTasksBulk(creator, [
        { title: "First", assigneeUsername: "assignee", deadline: "2026-09-08T13:00:00.000Z" },
        { title: "Second", assigneeUsername: "unrelated", deadline: "2026-09-09T07:00:00.000Z" },
      ], 555);

      expect(outcomes).toHaveLength(2);
      expect(outcomes[0]).toMatchObject({ status: "CREATED", index: 0 });
      expect(outcomes[1]).toMatchObject({ status: "CREATED", index: 1 });
      expect(repo.createTask).toHaveBeenCalledWith(expect.objectContaining({ sourceTelegramUpdateId: 55500 }));
      expect(repo.createTask).toHaveBeenCalledWith(expect.objectContaining({ sourceTelegramUpdateId: 55501 }));
      // Distinct assignees: each gets their own individual notification, not a bulk one.
      expect(notifications.notifyAssignment).toHaveBeenCalledTimes(2);
      expect(notifications.notifyBulkAssignment).not.toHaveBeenCalled();
    });

    it("isolates one invalid block so every other valid block is still created", async () => {
      const created = task();
      const repo = repository({
        findUserByUsername: vi.fn(async (username: string) => (username === "assignee" ? assignee : null)),
        createTask: vi.fn(async (input) => task({ ...created, assigneeId: input.assigneeId })),
      });
      const service = new MarketingService(repo, notifier());

      const outcomes = await service.createTasksBulk(creator, [
        { title: "Valid one", assigneeUsername: "assignee", deadline: "2026-09-08T13:00:00.000Z" },
        { title: "Bad assignee", assigneeUsername: "ghost", deadline: "2026-09-09T07:00:00.000Z" },
        { title: "Valid two", assigneeUsername: "assignee", deadline: "2026-09-10T07:00:00.000Z" },
      ], 10);

      expect(outcomes[0]).toMatchObject({ status: "CREATED" });
      expect(outcomes[1]).toMatchObject({ status: "FAILED", errorMessage: "@ghost aktiv jamoa a'zolari orasida topilmadi." });
      expect(outcomes[2]).toMatchObject({ status: "CREATED" });
      expect(repo.createTask).toHaveBeenCalledTimes(2);
    });

    it("rejects a block whose assignee is inactive without touching the other blocks", async () => {
      const repo = repository({
        findUserByUsername: vi.fn(async () => ({ ...assignee, isActive: false })),
        createTask: vi.fn(async () => task()),
      });
      const service = new MarketingService(repo, notifier());

      const outcomes = await service.createTasksBulk(creator, [
        { title: "Only block", assigneeUsername: "smmmanager", deadline: "2026-09-08T13:00:00.000Z" },
      ], 42);

      expect(outcomes[0]).toMatchObject({ status: "FAILED", errorMessage: "@smmmanager hozir aktiv jamoa a'zosi emas." });
      expect(repo.createTask).not.toHaveBeenCalled();
    });

    it("sends one combined notification when the same assignee receives multiple tasks in a batch", async () => {
      const repo = repository({
        findUserByUsername: vi.fn(async () => assignee),
        createTask: vi.fn(async (input) => task({ assigneeId: input.assigneeId, title: input.title })),
      });
      const notifications = notifier();
      const service = new MarketingService(repo, notifications);

      await service.createTasksBulk(creator, [
        { title: "First", assigneeUsername: "assignee", deadline: "2026-09-08T13:00:00.000Z" },
        { title: "Second", assigneeUsername: "assignee", deadline: "2026-09-09T07:00:00.000Z" },
      ], 7);

      expect(notifications.notifyAssignment).not.toHaveBeenCalled();
      expect(notifications.notifyBulkAssignment).toHaveBeenCalledTimes(1);
      expect(notifications.notifyBulkAssignment).toHaveBeenCalledWith(
        expect.objectContaining({ creator, assignee, tasks: expect.arrayContaining([
          expect.objectContaining({ title: "First" }),
          expect.objectContaining({ title: "Second" }),
        ]) })
      );
    });
  });

  describe("accept notifies the creator", () => {
    it("notifies the creator through the shared workflow when the assignee accepts", async () => {
      const repo = repository({ getTask: vi.fn(async () => task({ status: "ASSIGNED" })) });
      const notifications = notifier();
      const service = new MarketingService(repo, notifications);

      const result = await service.performTaskAction(assignee, ids.task, { action: "ACCEPT" });

      expect(result.status).toBe("IN_PROGRESS");
      expect(repo.transitionTask).toHaveBeenCalledWith(expect.objectContaining({
        actorId: ids.assignee,
        newStatus: "IN_PROGRESS",
      }));
      expect(notifications.notifyWorkflow).toHaveBeenCalledWith(expect.objectContaining({
        event: "TASK_ACCEPTED",
        recipients: [creator],
      }));
    });

    it("this is the same code path Telegram and the Mini App both call, so both transports notify identically", async () => {
      // There is exactly one acceptance workflow (MarketingService.performTaskAction).
      // Neither the Telegram handler nor the Mini App route implements acceptance
      // notification on its own — both call this method, so this single test
      // stands in for "accept via Mini App" and "accept via Telegram" alike.
      const repo = repository({ getTask: vi.fn(async () => task({ status: "ASSIGNED" })) });
      const notifications = notifier();
      await new MarketingService(repo, notifications).performTaskAction(assignee, ids.task, { action: "ACCEPT" });
      expect(notifications.notifyWorkflow).toHaveBeenCalledTimes(1);
    });

    it("does not notify anyone when the creator accepts their own self-assigned task", async () => {
      const selfTask = task({ creatorId: ids.assignee, assigneeId: ids.assignee, status: "ASSIGNED" });
      const repo = repository({ getTask: vi.fn(async () => selfTask) });
      const notifications = notifier();
      const service = new MarketingService(repo, notifications);

      await service.performTaskAction(assignee, ids.task, { action: "ACCEPT" });

      expect(notifications.notifyWorkflow).not.toHaveBeenCalled();
    });

    it("rejects a duplicate accept once the task is already in progress, sending no second notification", async () => {
      const notifications = notifier();
      let currentStatus: "ASSIGNED" | "IN_PROGRESS" = "ASSIGNED";
      const repo = repository({
        getTask: vi.fn(async () => task({ status: currentStatus })),
        transitionTask: vi.fn(async (input) => {
          currentStatus = "IN_PROGRESS";
          return task({ status: input.newStatus });
        }),
      });
      const service = new MarketingService(repo, notifications);

      await service.performTaskAction(assignee, ids.task, { action: "ACCEPT" });
      await expect(service.performTaskAction(assignee, ids.task, { action: "ACCEPT" }))
        .rejects.toMatchObject({ code: "CONFLICT" });

      expect(repo.transitionTask).toHaveBeenCalledTimes(1);
      expect(notifications.notifyWorkflow).toHaveBeenCalledTimes(1);
    });

    it("keeps the accepted task state even if the creator notification fails to send", async () => {
      const repo = repository({ getTask: vi.fn(async () => task({ status: "ASSIGNED" })) });
      const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const notifications = notifier({
        notifyWorkflow: vi.fn(async () => { throw new Error("delivery failed"); }),
      });
      const service = new MarketingService(repo, notifications);

      await expect(service.performTaskAction(assignee, ids.task, { action: "ACCEPT" }))
        .resolves.toMatchObject({ status: "IN_PROGRESS" });
      expect(repo.transitionTask).toHaveBeenCalledTimes(1);
      warning.mockRestore();
    });
  });

  describe("role can be corrected by Head", () => {
    it("lets Head correct another team member's role", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      const updated = await service.updateUserRole(head, ids.assignee, "DIGITAL_MARKETER");

      expect(repo.updateUserRole).toHaveBeenCalledWith({ userId: ids.assignee, actorId: head.id, role: "DIGITAL_MARKETER" });
      expect(updated.role).toBe("DIGITAL_MARKETER");
    });

    it("does not let a team member change their own organizational role", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await expect(service.updateUserRole(assignee, ids.assignee, "CONTENT_MARKETER"))
        .rejects.toMatchObject({ code: "FORBIDDEN" });

      expect(repo.updateUserRole).not.toHaveBeenCalled();
    });

    it("does not let an ordinary user change someone else's role", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await expect(service.updateUserRole(assignee, ids.creator, "DIGITAL_MARKETER"))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.updateUserRole).not.toHaveBeenCalled();
    });

    it("never allows self-promotion to Head, even for Head acting on themself", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await expect(service.updateUserRole(assignee, ids.assignee, "HEAD_OF_MARKETING"))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(service.updateUserRole(head, ids.head, "HEAD_OF_MARKETING"))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.updateUserRole).not.toHaveBeenCalled();
    });

    it("refuses to change the Head's role through this flow, even when Head requests it", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await expect(service.updateUserRole(head, ids.head, "SMM_MANAGER"))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.updateUserRole).not.toHaveBeenCalled();
    });

    it("rejects a role change for a user that does not exist", async () => {
      const repo = repository({ getUserById: vi.fn(async () => null) });
      const service = new MarketingService(repo, notifier());

      await expect(service.updateUserRole(head, "10000000-0000-4000-8000-000000000099", "SMM_MANAGER"))
        .rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  describe("posting checklist", () => {
    const checklist = {
      id: "40000000-0000-4000-8000-000000000001",
      taskId: ids.task,
      kind: "POSTING" as const,
      createdAt: "2026-09-06T12:00:00.000Z",
      items: [{
        id: "50000000-0000-4000-8000-000000000001",
        checklistId: "40000000-0000-4000-8000-000000000001",
        label: "Telegram",
        position: 0,
        isCompleted: false,
        completedBy: null,
        completedAt: null,
      }],
    };

    it("does not send a posting task to review while an item is incomplete", async () => {
      const repo = repository({
        getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
        getPostingChecklist: vi.fn(async () => checklist),
      });
      await expect(new MarketingService(repo, notifier()).performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.transitionTask).not.toHaveBeenCalled();
    });

    it("lets only the assignee toggle a checklist item", async () => {
      const repo = repository({
        getPostingChecklistByItemId: vi.fn(async () => checklist),
        getPostingChecklist: vi.fn(async () => ({ ...checklist, items: [{ ...checklist.items[0], isCompleted: true }] })),
      });
      const service = new MarketingService(repo, notifier());
      await expect(service.togglePostingChecklistItem(creator, checklist.items[0].id)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await service.togglePostingChecklistItem(assignee, checklist.items[0].id);
      expect(repo.togglePostingChecklistItem).toHaveBeenCalledWith({ itemId: checklist.items[0].id, actorId: assignee.id });
    });

    it("uses the database permission check directly for a fast browser checklist toggle", async () => {
      const updated = { ...checklist.items[0], isCompleted: true };
      const repo = repository({ togglePostingChecklistItem: vi.fn(async () => updated) });
      const result = await new MarketingService(repo, notifier()).togglePostingChecklistItemFast(assignee, updated.id);
      expect(result).toEqual(updated);
      expect(repo.togglePostingChecklistItem).toHaveBeenCalledWith({ itemId: updated.id, actorId: assignee.id });
      expect(repo.getPostingChecklistByItemId).not.toHaveBeenCalled();
      expect(repo.getPostingChecklist).not.toHaveBeenCalled();
    });

    it("allows sending to review once every checklist item is complete", async () => {
      const repo = repository({
        getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
        getPostingChecklist: vi.fn(async () => ({ ...checklist, items: [{ ...checklist.items[0], isCompleted: true }] })),
      });
      await expect(new MarketingService(repo, notifier()).performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
        .resolves.toMatchObject({ status: "REVIEW" });
      expect(repo.transitionTask).toHaveBeenCalledOnce();
    });

    it("leaves a task with no checklist unaffected by the posting gate", async () => {
      const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })) });
      await expect(new MarketingService(repo, notifier()).performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
        .resolves.toMatchObject({ status: "REVIEW" });
    });
  });

  describe("recurring tasks", () => {
    const definition = {
      id: "60000000-0000-4000-8000-000000000001",
      sourceTaskId: ids.task,
      createdBy: ids.creator,
      title: "Weekly post #posting",
      description: null,
      priority: "normal" as const,
      assigneeId: ids.assignee,
      frequency: "WEEKLY" as const,
      weekday: 3,
      dayOfMonth: null,
      localTime: "09:00",
      timezone: "Asia/Tashkent" as const,
      endsOn: null,
      status: "ACTIVE" as const,
      nextOccurrenceAt: "2026-09-09T04:00:00.000Z",
      pauseReason: null,
      createdAt: "2026-09-08T00:00:00.000Z",
      updatedAt: "2026-09-08T00:00:00.000Z",
    };

    it("atomically advances a due definition and notifies for the new normal task", async () => {
      const generated = task({
        creatorId: ids.creator, assigneeId: ids.assignee, deadline: definition.nextOccurrenceAt!,
        recurringDefinitionId: definition.id, scheduledOccurrenceAt: definition.nextOccurrenceAt,
      });
      const repo = repository({
        listDueRecurringDefinitions: vi.fn(async () => [definition]),
        generateRecurringOccurrence: vi.fn(async () => generated),
      });
      const notifications = notifier();
      const result = await new MarketingService(repo, notifications)
        .generateDueRecurringTasks(new Date("2026-09-09T04:01:00.000Z"));

      expect(result.generated).toBe(1);
      expect(repo.generateRecurringOccurrence).toHaveBeenCalledWith({
        definitionId: definition.id,
        scheduledOccurrenceAt: definition.nextOccurrenceAt,
        nextOccurrenceAt: "2026-09-16T04:00:00.000Z",
      });
      expect(notifications.notifyAssignment).toHaveBeenCalledTimes(1);
    });

    it("allows only the source creator or Head to configure recurrence", async () => {
      const repo = repository({
        getTask: vi.fn(async () => task()),
        createRecurringDefinition: vi.fn(async () => definition),
      });
      const service = new MarketingService(repo, notifier());
      const input = { frequency: "WEEKDAYS", localTime: "09:00" };
      await expect(service.createRecurrence(assignee, ids.task, input, new Date("2026-09-08T00:00:00Z")))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await service.createRecurrence(creator, ids.task, input, new Date("2026-09-08T00:00:00Z"));
      expect(repo.createRecurringDefinition).toHaveBeenCalledOnce();
    });

    it("does not generate a second task when a stale scheduler run repeats the same occurrence", async () => {
      // The database only advances next_occurrence_at on the run that actually
      // wins the row lock; a second, racing/retried invocation gets null back
      // from generateRecurringOccurrence for that same scheduled instant.
      const repo = repository({
        listDueRecurringDefinitions: vi.fn(async () => [definition]),
        generateRecurringOccurrence: vi.fn(async () => null),
      });
      const notifications = notifier();
      const result = await new MarketingService(repo, notifications)
        .generateDueRecurringTasks(new Date("2026-09-09T04:01:00.000Z"));

      expect(result.generated).toBe(0);
      expect(repo.generateRecurringOccurrence).toHaveBeenCalledTimes(1);
      expect(notifications.notifyAssignment).not.toHaveBeenCalled();
    });

    it("denies a non-owning, non-Head assignee from pausing someone else's recurrence", async () => {
      const repo = repository({ getRecurringDefinition: vi.fn(async () => definition) });
      const service = new MarketingService(repo, notifier());
      await expect(service.updateRecurrence(assignee, definition.id, { action: "PAUSE" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.updateRecurringDefinition).not.toHaveBeenCalled();
    });

    it("pauses a recurrence, keeping its next occurrence pointer for a later resume", async () => {
      const repo = repository({ getRecurringDefinition: vi.fn(async () => definition) });
      const service = new MarketingService(repo, notifier());

      await service.updateRecurrence(creator, definition.id, { action: "PAUSE" });
      expect(repo.updateRecurringDefinition).toHaveBeenLastCalledWith(expect.objectContaining({
        status: "PAUSED", nextOccurrenceAt: definition.nextOccurrenceAt,
      }));
    });

    it("stops a recurrence and clears its schedule, which a further resume cannot revive", async () => {
      const stopped = { ...definition, status: "STOPPED" as const, nextOccurrenceAt: null };
      const repo = repository({ getRecurringDefinition: vi.fn(async () => definition) });
      const service = new MarketingService(repo, notifier());

      await service.updateRecurrence(head, definition.id, { action: "STOP" });
      expect(repo.updateRecurringDefinition).toHaveBeenLastCalledWith(expect.objectContaining({
        status: "STOPPED", nextOccurrenceAt: null,
      }));

      const stoppedRepo = repository({ getRecurringDefinition: vi.fn(async () => stopped) });
      await expect(new MarketingService(stoppedRepo, notifier()).updateRecurrence(head, definition.id, { action: "RESUME" }))
        .rejects.toMatchObject({ code: "CONFLICT" });
    });
  });

  describe("analytics visibility", () => {
    it("gives an employee only their own analytics and Head the whole team", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      const employeeView = await service.getAnalytics(assignee, 30, new Date("2026-09-09T00:00:00Z"));
      expect(employeeView.team).toEqual([]);

      const headView = await service.getAnalytics(head, 30, new Date("2026-09-09T00:00:00Z"));
      expect(headView.team.length).toBeGreaterThan(0);
      expect(headView.team.every((row) => "workload" in row && "metrics" in row)).toBe(true);
    });

    it("excludes a deactivated member from the current team breakdown", async () => {
      const deactivated = { ...unrelated, isActive: false, deactivatedAt: "2026-09-08T00:00:00.000Z" };
      const repo = repository({ listUsers: vi.fn(async () => [head, creator, assignee, deactivated]) });
      const headView = await new MarketingService(repo, notifier()).getAnalytics(head, 30, new Date("2026-09-09T00:00:00Z"));
      expect(headView.team.some((row) => row.user.id === deactivated.id)).toBe(false);
    });
  });

  describe("actor session boundary", () => {
    it("rejects a deactivated user's Telegram identity", async () => {
      const deactivated = { ...assignee, isActive: false, deactivatedAt: "2026-09-08T00:00:00.000Z" };
      const repo = repository({ getUserByTelegramId: vi.fn(async () => deactivated) });
      await expect(new MarketingService(repo, notifier()).requireActorByTelegramId(deactivated.telegramUserId))
        .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    });

    it("rejects a deactivated user's Mini App session, so protected actions cannot run", async () => {
      const deactivated = { ...assignee, isActive: false, deactivatedAt: "2026-09-08T00:00:00.000Z" };
      const repo = repository({ getUserById: vi.fn(async () => deactivated) });
      await expect(new MarketingService(repo, notifier()).requireActorById(deactivated.id))
        .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    });
  });

  describe("team member deactivation", () => {
    it("lets Head remove an employee with no open tasks", async () => {
      const repo = repository({ listTasks: vi.fn(async () => []) });
      const service = new MarketingService(repo, notifier());
      const result = await service.deactivateUser(head, unrelated.id, {});
      expect(repo.deactivateUser).toHaveBeenCalledWith({ userId: unrelated.id, actorId: head.id });
      expect(result.user.isActive).toBe(false);
    });

    it("does not let an ordinary employee deactivate anyone", async () => {
      const repo = repository();
      await expect(new MarketingService(repo, notifier()).deactivateUser(creator, unrelated.id, {}))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.deactivateUser).not.toHaveBeenCalled();
    });

    it("never lets Head deactivate themselves", async () => {
      const repo = repository();
      await expect(new MarketingService(repo, notifier()).deactivateUser(head, head.id, {}))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.deactivateUser).not.toHaveBeenCalled();
    });

    it("reports open/historical task and active-recurrence counts before removal", async () => {
      const openTask = task({ id: "20000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "IN_PROGRESS" });
      const doneTask = task({ id: "20000000-0000-4000-8000-000000000011", assigneeId: unrelated.id, status: "DONE", completedAt: "2026-09-05T00:00:00.000Z" });
      const repo = repository({
        listTasks: vi.fn(async () => [openTask, doneTask]),
        listRecurringDefinitionsByAssignee: vi.fn(async () => [
          { ...recurringDefinitionFixture(), assigneeId: unrelated.id, status: "ACTIVE" as const },
        ]),
      });
      const preview = await new MarketingService(repo, notifier()).getDeactivationPreview(head, unrelated.id);
      expect(preview.openTasks.map((t) => t.id)).toEqual([openTask.id]);
      expect(preview.historicalTaskCount).toBe(1);
      expect(preview.activeRecurringCount).toBe(1);
    });

    it("reassigns open tasks to an explicitly chosen active teammate and notifies them", async () => {
      const openTask = task({ id: "20000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "IN_PROGRESS" });
      const repo = repository({ listTasks: vi.fn(async () => [openTask]) });
      const notifications = notifier();
      await new MarketingService(repo, notifications).deactivateUser(head, unrelated.id, {
        openTasksAction: "REASSIGN", reassignToUserId: assignee.id,
      });
      expect(repo.reassignTask).toHaveBeenCalledWith({ taskId: openTask.id, newAssigneeId: assignee.id, actorId: head.id });
      expect(notifications.notifyAssignment).toHaveBeenCalledWith(expect.objectContaining({ assignee }));
      expect(repo.transitionTask).not.toHaveBeenCalled();
    });

    it("requires an explicit reassignment target and rejects an inactive one", async () => {
      const openTask = task({ id: "20000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "IN_PROGRESS" });
      const repo = repository({ listTasks: vi.fn(async () => [openTask]) });
      const service = new MarketingService(repo, notifier());
      await expect(service.deactivateUser(head, unrelated.id, { openTasksAction: "REASSIGN" }))
        .rejects.toThrow(); // zod rejects a REASSIGN choice with no target before the service layer even runs
      const inactiveTargetId = "10000000-0000-4000-8000-000000000099";
      const inactiveTarget = { ...assignee, id: inactiveTargetId, isActive: false, deactivatedAt: "2026-09-01T00:00:00.000Z" };
      const repoWithInactiveTarget = repository({
        listTasks: vi.fn(async () => [openTask]),
        getUserById: vi.fn(async (id) => [head, creator, assignee, unrelated, inactiveTarget].find((c) => c.id === id) ?? null),
      });
      await expect(new MarketingService(repoWithInactiveTarget, notifier())
        .deactivateUser(head, unrelated.id, { openTasksAction: "REASSIGN", reassignToUserId: inactiveTargetId }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.reassignTask).not.toHaveBeenCalled();
    });

    it("cancels open tasks when Head chooses to cancel rather than reassign", async () => {
      const openTask = task({ id: "20000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "IN_PROGRESS" });
      const repo = repository({ listTasks: vi.fn(async () => [openTask]) });
      await new MarketingService(repo, notifier()).deactivateUser(head, unrelated.id, { openTasksAction: "CANCEL" });
      expect(repo.transitionTask).toHaveBeenCalledWith(expect.objectContaining({ taskId: openTask.id, newStatus: "CANCELLED" }));
      expect(repo.reassignTask).not.toHaveBeenCalled();
    });

    it("leaves open tasks assigned as-is when Head explicitly keeps them, and never touches historical tasks", async () => {
      const openTask = task({ id: "20000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "IN_PROGRESS" });
      const doneTask = task({ id: "20000000-0000-4000-8000-000000000011", assigneeId: unrelated.id, status: "DONE", completedAt: "2026-09-05T00:00:00.000Z" });
      const repo = repository({ listTasks: vi.fn(async () => [openTask, doneTask]) });
      await new MarketingService(repo, notifier()).deactivateUser(head, unrelated.id, { openTasksAction: "KEEP" });
      expect(repo.transitionTask).not.toHaveBeenCalled();
      expect(repo.reassignTask).not.toHaveBeenCalled();
      expect(repo.deactivateUser).toHaveBeenCalledWith({ userId: unrelated.id, actorId: head.id });
    });

    it("auto-pauses only the removed assignee's active recurring definitions", async () => {
      const activeDef = { ...recurringDefinitionFixture(), id: "60000000-0000-4000-8000-000000000010", assigneeId: unrelated.id, status: "ACTIVE" as const };
      const pausedDef = { ...recurringDefinitionFixture(), id: "60000000-0000-4000-8000-000000000011", assigneeId: unrelated.id, status: "PAUSED" as const };
      const repo = repository({
        listTasks: vi.fn(async () => []),
        listRecurringDefinitionsByAssignee: vi.fn(async () => [activeDef, pausedDef]),
      });
      await new MarketingService(repo, notifier()).deactivateUser(head, unrelated.id, {});
      expect(repo.updateRecurringDefinition).toHaveBeenCalledTimes(1);
      expect(repo.updateRecurringDefinition).toHaveBeenCalledWith(expect.objectContaining({
        id: activeDef.id, status: "PAUSED", pauseReason: "ASSIGNEE_DEACTIVATED",
      }));
    });
  });

  describe("task editing and collaboration", () => {
    it("lets an assignee edit content fields but not deadline, assignee, or publication date", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await service.updateTask(assignee, ids.task, { title: "Updated title", priority: "high" });
      expect(repo.updateTask).toHaveBeenCalledWith({
        taskId: ids.task,
        actorId: assignee.id,
        patch: { title: "Updated title", priority: "high" },
      });
      await expect(service.updateTask(assignee, ids.task, {
        deadline: "2026-09-12T13:00:00.000Z",
      })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.updateTask(assignee, ids.task, {
        publicationAt: "2026-09-13T13:00:00.000Z",
      })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.updateTask(assignee, ids.task, {
        assigneeId: unrelated.id,
      })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("lets the creator and Head manage restricted fields, but requires an active assignee", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());

      await service.updateTask(creator, ids.task, {
        assigneeId: unrelated.id,
        deadline: "2026-09-12T13:00:00.000Z",
        publicationAt: "2026-09-13T13:00:00.000Z",
      });
      expect(repo.updateTask).toHaveBeenCalledWith(expect.objectContaining({
        taskId: ids.task,
        actorId: creator.id,
        patch: expect.objectContaining({ assigneeId: unrelated.id }),
      }));

      const inactive = { ...unrelated, isActive: false, deactivatedAt: "2026-09-01T00:00:00.000Z" };
      const inactiveRepo = repository({ getUserById: vi.fn(async (id) => id === inactive.id ? inactive : task().id === id ? null : task().creatorId === id ? creator : task().assigneeId === id ? assignee : null) });
      await expect(new MarketingService(inactiveRepo, notifier()).updateTask(head, ids.task, {
        assigneeId: inactive.id,
      })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });

    it("stores comments and result links only for people who can view the task", async () => {
      const savedComment = {
        id: "70000000-0000-4000-8000-000000000001",
        taskId: ids.task,
        authorId: assignee.id,
        kind: "RESULT" as const,
        body: "Montaj tayyor",
        attachmentUrl: "https://drive.google.com/file/example",
        createdAt: "2026-09-08T12:00:00.000Z",
      };
      const repo = repository({ addTaskComment: vi.fn(async () => savedComment) });
      const service = new MarketingService(repo, notifier());

      await expect(service.addTaskComment(assignee, ids.task, {
        kind: "RESULT",
        body: "Montaj tayyor",
        attachmentUrl: "https://drive.google.com/file/example",
      })).resolves.toEqual(savedComment);
      expect(repo.addTaskComment).toHaveBeenCalledWith(expect.objectContaining({
        taskId: ids.task,
        authorId: assignee.id,
        kind: "RESULT",
      }));
      await expect(service.addTaskComment(unrelated, ids.task, { body: "No access" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.addTaskComment(assignee, ids.task, {})).rejects.toThrow();
    });
  });

  describe("marketing workflows", () => {
    const handoffPlan = {
      id: "90000000-0000-4000-8000-000000000001", subject: "Kampaniya", templateName: "Kontent",
      status: "ACTIVE" as const, currentPosition: 1,
      steps: [
        { id: "90000000-0000-4000-8000-000000000002", position: 1, title: "Ssenariy", ownerId: assignee.id,
          participantIds: [], estimatedMinutes: 90, checkpointTitles: [], taskId: ids.task, taskStatus: "IN_PROGRESS", deadline: "2099-09-08T14:00:00.000Z" },
        { id: "90000000-0000-4000-8000-000000000003", position: 2, title: "Syomka", ownerId: creator.id,
          participantIds: [], estimatedMinutes: 60, checkpointTitles: [], taskId: null, taskStatus: null, deadline: null },
      ],
    };

    it("requires the next exact deadline before an owner submits a workflow step", async () => {
      const current = task({ status: "IN_PROGRESS", workflowRunId: handoffPlan.id });
      const repo = repository({ getTask: vi.fn(async () => current), getWorkflowPlan: vi.fn(async () => handoffPlan) });
      const service = new MarketingService(repo, notifier());
      await expect(service.performTaskAction(assignee, current.id, { action: "SUBMIT_REVIEW" }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.submitWorkflowStepForReview).not.toHaveBeenCalled();
      await service.performTaskAction(assignee, current.id, { action: "SUBMIT_REVIEW", nextDeadline: "2099-09-09T14:00:00.000Z" });
      expect(repo.submitWorkflowStepForReview).toHaveBeenCalledWith({ taskId: current.id, actorId: assignee.id,
        nextDeadline: "2099-09-09T14:00:00.000Z" });
    });

    it("lets a creator who owns the task finish directly, while another owner cannot", async () => {
      const current = task({ status: "IN_PROGRESS", creatorId: head.id, assigneeId: head.id, workflowRunId: handoffPlan.id });
      const repo = repository({ getTask: vi.fn(async () => current), getWorkflowPlan: vi.fn(async () => handoffPlan),
        completeSelfOwnedTask: vi.fn(async () => ({ ...current, status: "DONE" as const, completedAt: "2099-09-08T14:00:00.000Z" })) });
      const service = new MarketingService(repo, notifier());
      await expect(service.performTaskAction(assignee, current.id, { action: "COMPLETE_SELF", nextDeadline: "2099-09-09T14:00:00.000Z" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await service.performTaskAction(head, current.id, { action: "COMPLETE_SELF", nextDeadline: "2099-09-09T14:00:00.000Z" });
      expect(repo.completeSelfOwnedTask).toHaveBeenCalledWith({ taskId: current.id, actorId: head.id,
        nextDeadline: "2099-09-09T14:00:00.000Z" });
      expect(repo.advanceWorkflowRun).toHaveBeenCalled();
    });

    it("treats a self-owned review request from the bot as direct completion", async () => {
      const current = task({ status: "IN_PROGRESS", creatorId: head.id, assigneeId: head.id });
      const repo = repository({ getTask: vi.fn(async () => current),
        completeSelfOwnedTask: vi.fn(async () => ({ ...current, status: "DONE" as const })) });
      await new MarketingService(repo, notifier()).performTaskAction(head, current.id, { action: "SUBMIT_REVIEW" });
      expect(repo.completeSelfOwnedTask).toHaveBeenCalledWith({ taskId: current.id, actorId: head.id, nextDeadline: null });
      expect(repo.transitionTask).not.toHaveBeenCalled();
    });

    it("shows a workflow task to its participant but prevents status changes", async () => {
      const current = task({ participantIds: [unrelated.id] });
      const repo = repository({ getTask: vi.fn(async () => current) });
      const service = new MarketingService(repo, notifier());
      await expect(service.getTaskDetails(unrelated, current.id)).resolves.toMatchObject({ task: current });
      await expect(service.performTaskAction(unrelated, current.id, { action: "ACCEPT" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("archives a member's own workflow template through the actor-scoped repository", async () => {
      const repo = repository();
      const service = new MarketingService(repo, notifier());
      const id = "91000000-0000-4000-8000-000000000001";
      await expect(service.archiveWorkflowTemplate(assignee, id)).resolves.toEqual({ ok: true });
      await expect(service.archiveWorkflowTemplate(head, "bad-id")).rejects.toThrow();
      await expect(service.archiveWorkflowTemplate(head, id)).resolves.toEqual({ ok: true });
      expect(repo.archiveWorkflowTemplate).toHaveBeenCalledWith({ actorId: assignee.id, templateId: id });
      vi.mocked(repo.archiveWorkflowTemplate).mockResolvedValueOnce(false);
      await expect(service.archiveWorkflowTemplate(head, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("lets members create workflow templates and rejects edits to another member's private template", async () => {
      const id = "91000000-0000-4000-8000-000000000001";
      const repo = repository({ listWorkflowTemplates: vi.fn(async () => [{ id, slug: "private", name: "Reels",
        description: null, isActive: true, isSystem: false, createdBy: assignee.id, isShared: false, steps: [] }]) });
      const service = new MarketingService(repo, notifier());
      const input = {
        sourceTemplateId: "91000000-0000-4000-8000-000000000001",
        name: "Reels yangilangan", description: null,
        steps: [{ title: "Ssenariy", description: null, assigneeRole: "CONTENT_MARKETER", priority: "normal", estimatedMinutes: 90, checkpointTitles: ["Matn tayyor"] }],
      };
      await service.saveWorkflowTemplate(assignee, { ...input, sourceTemplateId: null });
      await service.saveWorkflowTemplate(assignee, input);
      await expect(service.saveWorkflowTemplate(unrelated, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.saveWorkflowTemplate(head, { ...input, steps: [] })).rejects.toThrow();
      await expect(service.saveWorkflowTemplate(head, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(repo.saveWorkflowTemplateVersion).toHaveBeenCalledWith(expect.objectContaining({
        actorId: assignee.id, sourceTemplateId: input.sourceTemplateId,
        steps: [{ ...input.steps[0], videoKind: null }],
      }));
    });

    it("allows a member to start a visible workflow and notifies its first assignee", async () => {
      const firstTask = task({ workflowRunId: "90000000-0000-4000-8000-000000000001", workflowStepId: "90000000-0000-4000-8000-000000000002" });
      const stepId = "90000000-0000-4000-8000-000000000002";
      const repo = repository({ startWorkflowRun: vi.fn(async () => firstTask), listWorkflowTemplates: vi.fn(async () => [{
        id: "91000000-0000-4000-8000-000000000001", slug: "reels", name: "Reels", description: null,
        isActive: true, isSystem: true, createdBy: null, isShared: true,
        steps: [{ id: stepId, templateId: "91000000-0000-4000-8000-000000000001",
          position: 1, title: "Ssenariy", description: null, assigneeRole: "CONTENT_MARKETER" as const, priority: "normal" as const,
          dueAfterHours: 24, estimatedMinutes: 90, checkpointTitles: [] }],
      }]) });
      const notifications = notifier();
      const service = new MarketingService(repo, notifications);
      const input = { templateId: "91000000-0000-4000-8000-000000000001", subject: "Yangi filial",
        firstDeadline: "2099-09-08T14:00:00.000Z", stepAssignments: { [stepId]: { ownerId: assignee.id, participantIds: [creator.id] } } };

      await expect(service.startWorkflow(creator, input)).resolves.toMatchObject({ task: firstTask });
      await expect(service.startWorkflow(head, input)).resolves.toMatchObject({ task: firstTask });
      expect(repo.startWorkflowRun).toHaveBeenCalledWith(expect.objectContaining({ actorId: creator.id, subject: "Yangi filial" }));
      expect(repo.startWorkflowRun).toHaveBeenCalledWith(expect.objectContaining({ actorId: head.id, subject: "Yangi filial" }));
      expect(notifications.notifyAssignment).toHaveBeenCalledWith(expect.objectContaining({ task: firstTask, assignee }));
    });

    it("advances a workflow after approval and queues the next assignee notification", async () => {
      const reviewed = task({ status: "REVIEW", workflowRunId: "90000000-0000-4000-8000-000000000001", workflowStepId: "90000000-0000-4000-8000-000000000002" });
      const completed = { ...reviewed, status: "DONE" as const, completedAt: "2026-09-08T14:00:00.000Z" };
      const next = task({ id: "20000000-0000-4000-8000-000000000020", creatorId: head.id, workflowRunId: reviewed.workflowRunId, workflowStepId: "90000000-0000-4000-8000-000000000003" });
      const repo = repository({
        getTask: vi.fn(async () => reviewed),
        transitionTask: vi.fn(async () => completed),
        advanceWorkflowRun: vi.fn(async () => next),
      });
      const notifications = notifier();

      await new MarketingService(repo, notifications).performTaskAction(head, reviewed.id, { action: "APPROVE" });
      expect(repo.advanceWorkflowRun).toHaveBeenCalledWith({ completedTaskId: reviewed.id, actorId: head.id });
      expect(notifications.notifyAssignment).toHaveBeenCalledWith(expect.objectContaining({ task: next, assignee }));
    });
  });

  describe("team member reactivation", () => {
    it("restores active access without creating a duplicate account", async () => {
      const deactivated = { ...unrelated, isActive: false, deactivatedAt: "2026-09-01T00:00:00.000Z" };
      const repo = repository({ getUserById: vi.fn(async () => deactivated) });
      const result = await new MarketingService(repo, notifier()).reactivateUser(head, unrelated.id);
      expect(repo.reactivateUser).toHaveBeenCalledWith({ userId: unrelated.id, actorId: head.id });
      expect(result.id).toBe(unrelated.id);
    });

    it("only Head may reactivate", async () => {
      const repo = repository();
      await expect(new MarketingService(repo, notifier()).reactivateUser(creator, unrelated.id))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("refuses to reactivate a user who was never an active member", async () => {
      const neverActivated = { ...unrelated, isActive: false, deactivatedAt: null };
      const repo = repository({ getUserById: vi.fn(async () => neverActivated) });
      await expect(new MarketingService(repo, notifier()).reactivateUser(head, neverActivated.id))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
    });
  });

  describe("video production handoff", () => {
    const operator = user(ids.assignee, "OPERATOR_VIDEO_EDITOR");
    const proposedShoot = {
      kind: "SHOOT" as const,
      scenarioUrl: "https://example.com/scenario",
      onCameraPerson: "Mijoz vakili",
      location: "Toshkent ofisi",
      scheduledAt: "2099-11-20T10:00:00+05:00",
      durationMinutes: 90,
    };

    it("creates an operator shoot with its brief in one repository transaction", async () => {
      const created = task();
      const repo = repository({ getUserById: vi.fn(async (id) => id === operator.id ? operator : creator),
        createBrowserTask: vi.fn(async () => created) });
      const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined),
        queueShootScenario: vi.fn(async () => "QUEUED" as const) };
      const result = await new MarketingService(repo, notifier(), queue).createTaskQueued(creator, {
        title: "Mijoz syomkasi", assigneeId: operator.id, deadline: "2099-11-21T10:00:00+05:00",
        videoBrief: proposedShoot,
      });
      expect(result.task).toEqual(created);
      expect(repo.createTask).not.toHaveBeenCalled();
      expect(repo.createBrowserTask).toHaveBeenCalledWith(expect.objectContaining({
        assigneeId: operator.id, videoBrief: { kind: "SHOOT", brief: proposedShoot },
      }));
      expect(queue.queueAssignment).not.toHaveBeenCalled();
      expect(queue.queueShootScenario).not.toHaveBeenCalled();
    });

    it("creates an edit task with only the montage level", async () => {
      const created = task();
      const repo = repository({ getUserById: vi.fn(async (id) => id === operator.id ? operator : creator),
        createBrowserTask: vi.fn(async () => created) });
      const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
      await new MarketingService(repo, notifier(), queue).createTaskQueued(creator, {
        title: "Reels montaji", assigneeId: operator.id, deadline: "2099-11-21T10:00:00+05:00",
        videoBrief: { kind: "EDIT", editLevel: "STANDARD" },
      });
      expect(repo.createBrowserTask).toHaveBeenCalledWith(expect.objectContaining({
        videoBrief: { kind: "EDIT", brief: { kind: "EDIT", editLevel: "STANDARD" } },
      }));
    });

    it("rejects a video brief for a non-operator before creating a task", async () => {
      const repo = repository();
      const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const), queueWorkflow: vi.fn(async () => undefined) };
      await expect(new MarketingService(repo, notifier(), queue).createTaskQueued(creator, {
        title: "Syomka", assigneeId: assignee.id, deadline: "2099-11-21T10:00:00+05:00",
        videoBrief: proposedShoot,
      })).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.createBrowserTask).not.toHaveBeenCalled();
    });

    it("does not add a video type to an existing ordinary task", async () => {
      const repo = repository({ getUserById: vi.fn(async (id) => id === operator.id ? operator : creator),
        getTaskVideoBrief: vi.fn(async () => null) });
      await expect(new MarketingService(repo, notifier()).saveVideoBrief(creator, ids.task, proposedShoot))
        .rejects.toMatchObject({ code: "CONFLICT" });
      expect(repo.saveTaskVideoBrief).not.toHaveBeenCalled();
    });

    it("lets the creator propose a shoot and only its assignee confirm it", async () => {
      const repo = repository({ getUserById: vi.fn(async (id) => id === operator.id ? operator :
        [head, creator, unrelated].find((candidate) => candidate.id === id) ?? null),
        getTaskVideoBrief: vi.fn(async () => ({
          taskId: ids.task, kind: "SHOOT" as const, scenarioUrl: proposedShoot.scenarioUrl,
          onCameraPerson: proposedShoot.onCameraPerson, location: proposedShoot.location,
          scheduledAt: proposedShoot.scheduledAt, durationMinutes: 90,
          confirmedBy: null, confirmedAt: null, footageUrl: null, outputSpec: null,
          editLevel: null, updatedAt: "2099-11-01T00:00:00Z",
        })),
        saveTaskVideoBrief: vi.fn(async () => ({
        taskId: ids.task, kind: "SHOOT" as const, scenarioUrl: proposedShoot.scenarioUrl,
        onCameraPerson: proposedShoot.onCameraPerson, location: proposedShoot.location,
        scheduledAt: proposedShoot.scheduledAt, durationMinutes: 90,
        confirmedBy: null, confirmedAt: null, footageUrl: null, outputSpec: null,
        editLevel: null, updatedAt: "2099-11-01T00:00:00Z",
      })) });
      const service = new MarketingService(repo, notifier());
      await expect(service.saveVideoBrief(operator, ids.task, proposedShoot)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.saveVideoBrief(creator, ids.task, proposedShoot)).resolves.toMatchObject({ kind: "SHOOT" });
      expect(repo.saveTaskVideoBrief).toHaveBeenCalledWith(expect.objectContaining({ actorId: creator.id, confirm: false }));
      await expect(service.confirmShoot(creator, ids.task)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await service.confirmShoot(operator, ids.task);
      expect(repo.saveTaskVideoBrief).toHaveBeenCalledWith(expect.objectContaining({ actorId: operator.id, confirm: true }));
    });

    it("queues a new scenario link after a shoot brief edit but not an unchanged link", async () => {
      const previous = { taskId: ids.task, kind: "SHOOT" as const,
        scenarioUrl: proposedShoot.scenarioUrl, onCameraPerson: proposedShoot.onCameraPerson,
        location: proposedShoot.location, scheduledAt: proposedShoot.scheduledAt,
        durationMinutes: 90, confirmedBy: null, confirmedAt: null,
        footageUrl: null, outputSpec: null, editLevel: null,
        updatedAt: "2099-11-01T00:00:00Z" };
      const queue = { queueAssignment: vi.fn(async () => "QUEUED" as const),
        queueWorkflow: vi.fn(async () => undefined),
        queueShootScenario: vi.fn(async () => "QUEUED" as const) };
      const repo = repository({
        getUserById: vi.fn(async (id) => id === operator.id ? operator : creator),
        getTaskVideoBrief: vi.fn(async () => previous),
        saveTaskVideoBrief: vi.fn(async () => ({ ...previous, scenarioUrl: "https://example.com/revised" })),
      });
      const service = new MarketingService(repo, notifier(), queue);
      await service.saveVideoBrief(creator, ids.task, { ...proposedShoot, scenarioUrl: "https://example.com/revised" });
      expect(queue.queueShootScenario).toHaveBeenCalledWith({
        task: expect.objectContaining({ id: ids.task }), scenarioUrl: "https://example.com/revised",
        changeToken: previous.updatedAt,
      });

      vi.mocked(repo.getTaskVideoBrief).mockResolvedValueOnce({ ...previous, scenarioUrl: "https://example.com/revised" });
      await service.saveVideoBrief(creator, ids.task, { ...proposedShoot, scenarioUrl: "https://example.com/revised" });
      expect(queue.queueShootScenario).toHaveBeenCalledTimes(1);
    });

    it("holds shoot completion until the operator has confirmed the booking", async () => {
      const brief = { taskId: ids.task, kind: "SHOOT" as const,
        scenarioUrl: proposedShoot.scenarioUrl, onCameraPerson: proposedShoot.onCameraPerson,
        location: proposedShoot.location, scheduledAt: proposedShoot.scheduledAt,
        durationMinutes: 90, confirmedBy: null, confirmedAt: null,
        footageUrl: null, outputSpec: null, editLevel: null,
        updatedAt: "2099-11-01T00:00:00Z" };
      const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
        getTaskVideoBrief: vi.fn(async () => brief) });
      const service = new MarketingService(repo, notifier());
      await expect(service.performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.transitionTask).not.toHaveBeenCalled();
      vi.mocked(repo.getTaskVideoBrief).mockResolvedValueOnce({ ...brief, confirmedBy: operator.id, confirmedAt: "2099-11-19T00:00:00Z" });
      await service.performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" });
      expect(repo.transitionTask).toHaveBeenCalled();
    });

    it("requires only montage level before edit completion", async () => {
      const repo = repository({ getTask: vi.fn(async () => task({ status: "IN_PROGRESS" })),
        getTaskVideoBrief: vi.fn(async () => ({ taskId: ids.task, kind: "EDIT" as const, scenarioUrl: null,
          onCameraPerson: null, location: null, scheduledAt: null, durationMinutes: null,
          confirmedBy: null, confirmedAt: null, footageUrl: null, outputSpec: null,
          editLevel: null, updatedAt: "2099-11-01T00:00:00Z" })) });
      const service = new MarketingService(repo, notifier());
      await expect(service.performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.transitionTask).not.toHaveBeenCalled();
      vi.mocked(repo.getTaskVideoBrief).mockResolvedValueOnce({
        taskId: ids.task, kind: "EDIT", scenarioUrl: null, onCameraPerson: null,
        location: null, scheduledAt: null, durationMinutes: null, confirmedBy: null,
        confirmedAt: null, footageUrl: null, outputSpec: null, editLevel: "SIMPLE",
        updatedAt: "2099-11-01T00:00:00Z",
      });
      await service.performTaskAction(assignee, ids.task, { action: "SUBMIT_REVIEW" });
      expect(repo.transitionTask).toHaveBeenCalled();
    });

    it("rejects a video workflow assigned to a non-operator", async () => {
      const stepId = "90000000-0000-4000-8000-000000000044";
      const templateId = "91000000-0000-4000-8000-000000000044";
      const repo = repository({ listWorkflowTemplates: vi.fn(async () => [{
        id: templateId, slug: "video-test", name: "Video", description: null,
        isActive: true, isSystem: false, createdBy: head.id, isShared: true,
        steps: [{ id: stepId, templateId, position: 1,
          title: "Syomka", description: null, assigneeRole: "OPERATOR_VIDEO_EDITOR" as const,
          priority: "normal" as const, dueAfterHours: 24, estimatedMinutes: 90,
          checkpointTitles: [], videoKind: "SHOOT" as const }],
      }]) });
      await expect(new MarketingService(repo, notifier()).startWorkflow(head, {
        templateId, subject: "Mijoz videosi", firstDeadline: "2099-11-19T10:00:00Z",
        stepAssignments: { [stepId]: { ownerId: assignee.id, participantIds: [] } },
      })).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(repo.startWorkflowRun).not.toHaveBeenCalled();
    });
  });
});
