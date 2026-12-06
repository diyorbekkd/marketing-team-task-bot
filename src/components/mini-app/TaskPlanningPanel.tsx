"use client";

import { useEffect, useRef, useState } from "react";

export interface PersonalPlan {
  userId: string;
  taskId: string;
  isImportant: boolean | null;
  urgentOverride: boolean | null;
  plannedOn: string | null;
  estimatedMinutes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Checkpoint {
  id: string;
  taskId: string;
  title: string;
  dueAt: string | null;
  position: number;
  createdBy: string;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
}

interface PlanDraft {
  important: string;
  urgent: string;
  estimate: string;
}

function draftFromPlan(plan: PersonalPlan | null): PlanDraft {
  return {
    important: plan?.isImportant == null ? "" : String(plan.isImportant),
    urgent: plan?.urgentOverride == null ? "" : String(plan.urgentOverride),
    estimate: plan?.estimatedMinutes?.toString() ?? "",
  };
}

function sameDraft(left: PlanDraft, right: PlanDraft) {
  return left.important === right.important && left.urgent === right.urgent && left.estimate === right.estimate;
}

async function write<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, credentials: "same-origin",
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Saqlab bo‘lmadi.");
  return result as T;
}

function tashkentDateTime(iso: string) {
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));
}

export function TaskPlanningPanel({ taskId, terminal, canEditCheckpoints = true, plan, checkpoints, onPlan, onCheckpoints, onRefreshPlan, onRefreshDetail }: {
  taskId: string;
  terminal: boolean;
  canEditCheckpoints?: boolean;
  plan: PersonalPlan | null;
  checkpoints: Checkpoint[];
  onPlan: (plan: PersonalPlan) => void;
  onCheckpoints: (update: (items: Checkpoint[]) => Checkpoint[]) => void;
  onRefreshPlan: () => void;
  onRefreshDetail: () => void;
}) {
  const [important, setImportant] = useState(() => draftFromPlan(plan).important);
  const [urgent, setUrgent] = useState(() => draftFromPlan(plan).urgent);
  const [estimate, setEstimate] = useState(() => draftFromPlan(plan).estimate);
  const draftRef = useRef<PlanDraft>(draftFromPlan(plan));
  const savedDraftRef = useRef<PlanDraft>(draftFromPlan(plan));
  const savingPlanRef = useRef(false);
  const [planPending, setPlanPending] = useState(false);
  const [title, setTitle] = useState("");
  const [dueDateTime, setDueDateTime] = useState("");
  const [pending, setPending] = useState(false);
  const [togglePendingIds, setTogglePendingIds] = useState<Set<string>>(() => new Set());
  const togglingIds = useRef(new Set<string>());
  const planRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [editingDueValue, setEditingDueValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const completed = checkpoints.filter((item) => item.completedAt).length;

  useEffect(() => () => {
    if (planRefreshTimer.current) clearTimeout(planRefreshTimer.current);
  }, []);

  const refreshPlanAfterToggles = () => {
    if (planRefreshTimer.current) clearTimeout(planRefreshTimer.current);
    planRefreshTimer.current = setTimeout(() => {
      planRefreshTimer.current = null;
      onRefreshPlan();
    }, 500);
  };

  const savePlan = async () => {
    if (savingPlanRef.current || sameDraft(draftRef.current, savedDraftRef.current)) return;
    savingPlanRef.current = true;
    setPlanPending(true);
    setError(null);
    try {
      // Serialize rapid changes so an older response cannot overwrite a newer choice.
      while (!sameDraft(draftRef.current, savedDraftRef.current)) {
        const draft = { ...draftRef.current };
        const minutes = draft.estimate === "" ? null : Number(draft.estimate);
        if (minutes !== null && (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440)) {
          throw new Error("Taxminiy vaqt 5–1440 daqiqa bo‘lishi kerak.");
        }
        const result = await write<{ plan: PersonalPlan }>(`/api/tasks/${taskId}/plan`, "PUT", {
          isImportant: draft.important === "" ? null : draft.important === "true",
          urgentOverride: draft.urgent === "" ? null : draft.urgent === "true",
          plannedOn: null,
          estimatedMinutes: minutes,
        });
        savedDraftRef.current = draftFromPlan(result.plan);
        onPlan(result.plan);
        onRefreshPlan();
      }
    } catch (cause) {
      const saved = savedDraftRef.current;
      draftRef.current = saved;
      setImportant(saved.important);
      setUrgent(saved.urgent);
      setEstimate(saved.estimate);
      setError(cause instanceof Error ? cause.message : "Reja saqlanmadi.");
    } finally {
      savingPlanRef.current = false;
      setPlanPending(false);
    }
  };

  const changePlan = (update: Partial<PlanDraft>) => {
    draftRef.current = { ...draftRef.current, ...update };
    setError(null);
    void savePlan();
  };

  const addCheckpoint = async () => {
    if (!title.trim()) return;
    setPending(true); setError(null);
    const optimistic: Checkpoint = {
      id: crypto.randomUUID(), taskId, title: title.trim(),
      dueAt: dueDateTime ? `${dueDateTime}:00+05:00` : null,
      position: checkpoints.length, createdBy: "", completedBy: null,
      completedAt: null, createdAt: new Date().toISOString(),
    };
    onCheckpoints((items) => [...items, optimistic]);
    try {
      const result = await write<{ checkpoint: Checkpoint }>(`/api/tasks/${taskId}/checkpoints`, "POST", {
        title: title.trim(),
        dueAt: dueDateTime ? `${dueDateTime}${dueDateTime.length === 16 ? ":00" : ""}+05:00` : null,
      });
      onCheckpoints((items) => items.map((item) => item.id === optimistic.id ? result.checkpoint : item));
      setTitle(""); setDueDateTime("");
      onRefreshPlan();
      onRefreshDetail();
    } catch (cause) {
      onCheckpoints((items) => items.filter((item) => item.id !== optimistic.id));
      setError(cause instanceof Error ? cause.message : "Checkpoint qo‘shilmadi.");
    } finally { setPending(false); }
  };

  const toggleCheckpoint = async (id: string) => {
    if (togglingIds.current.has(id)) return;
    const previous = checkpoints.find((item) => item.id === id);
    if (!previous) return;
    togglingIds.current.add(id);
    setTogglePendingIds(new Set(togglingIds.current));
    setError(null);
    onCheckpoints((items) => items.map((item) => item.id === id
      ? { ...item, completedAt: item.completedAt ? null : new Date().toISOString(),
          completedBy: item.completedAt ? null : item.completedBy }
      : item));
    try {
      const result = await write<{ checkpoint: Checkpoint }>(`/api/checkpoints/${id}`, "POST");
      onCheckpoints((items) => items.map((item) => item.id === id ? result.checkpoint : item));
      refreshPlanAfterToggles();
    } catch (cause) {
      onCheckpoints((items) => items.map((item) => item.id === id ? previous : item));
      setError(cause instanceof Error ? cause.message : "Checkpoint yangilanmadi.");
    } finally {
      togglingIds.current.delete(id);
      setTogglePendingIds(new Set(togglingIds.current));
    }
  };

  const removeCheckpoint = async (id: string) => {
    setPending(true); setError(null);
    try {
      await write<{ ok: true }>(`/api/checkpoints/${id}`, "DELETE");
      onCheckpoints((items) => items.filter((item) => item.id !== id));
      onRefreshPlan();
      onRefreshDetail();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkpoint o‘chirilmadi.");
    } finally { setPending(false); }
  };

  const saveDue = async (id: string) => {
    setPending(true); setError(null);
    try {
      const result = await write<{ checkpoint: Checkpoint }>(`/api/checkpoints/${id}`, "PATCH", {
        dueAt: editingDueValue ? `${editingDueValue}:00+05:00` : null,
      });
      onCheckpoints((items) => items.map((item) => item.id === id ? result.checkpoint : item));
      setEditingDueId(null); onRefreshPlan(); onRefreshDetail();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Checkpoint vaqti yangilanmadi."); }
    finally { setPending(false); }
  };

  return <section className="ma-section ma-planning" aria-label="Shaxsiy reja va checkpointlar">
    <h3>Reja va progress</h3>
    <p className="ma-muted">Barchasi ixtiyoriy. Matritsada sizga biriktirilgan ochiq vazifalar sanaladi. Shoshilinchlik deadline’dan 48 soat oldin avtomatik taklif qilinadi.</p>
    <div className="ma-planning-grid">
      <label>Muhimlik
        <select value={important} onChange={(event) => { setImportant(event.target.value); changePlan({ important: event.target.value }); }}>
          <option value="">Belgilanmagan</option><option value="true">Muhim</option><option value="false">Muhim emas</option>
        </select>
      </label>
      <label>Shoshilinchlik
        <select value={urgent} onChange={(event) => { setUrgent(event.target.value); changePlan({ urgent: event.target.value }); }}>
          <option value="">Avtomatik (deadlinega 48 soat qolganda)</option>
          <option value="true">Shoshilinch</option><option value="false">Shoshilinch emas</option>
        </select>
      </label>
      <label>Taxminiy vaqt (daqiqa)<input type="number" min="5" max="1440" step="5" value={estimate}
        onChange={(event) => setEstimate(event.target.value)}
        onBlur={() => changePlan({ estimate })} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>
    </div>
    {planPending && <p className="ma-muted" role="status">Reja saqlanmoqda…</p>}

    <div className="ma-planning-checkpoints">
      <h3>Checkpointlar {checkpoints.length > 0 && <span className="ma-muted">{completed}/{checkpoints.length}</span>}</h3>
      {checkpoints.length > 0 && <progress max={checkpoints.length} value={completed} aria-label="Checkpoint progressi" />}
      {checkpoints.map((item) => <div className="ma-planning-checkpoint" key={item.id}>
        <button type="button" disabled={pending || togglePendingIds.has(item.id) || !canEditCheckpoints}
          aria-busy={togglePendingIds.has(item.id)} onClick={() => toggleCheckpoint(item.id)}
          aria-label={`${item.title}: ${item.completedAt ? "qayta ochish" : "bajarildi deb belgilash"}`}>
          {item.completedAt ? "☑" : "☐"}
        </button>
        <span className={item.completedAt ? "completed" : ""}>{item.title}
          {item.dueAt && <small className="ma-muted"> · {tashkentDateTime(item.dueAt)}</small>}
        </span>
        {canEditCheckpoints && !terminal && <button type="button" disabled={pending || togglePendingIds.has(item.id)} onClick={() => {
          setEditingDueId(item.id);
          setEditingDueValue(item.dueAt ? new Date(Date.parse(item.dueAt) + 5 * 60 * 60 * 1000).toISOString().slice(0, 16) : "");
        }} aria-label={`${item.title} vaqtini o‘zgartirish`}>✎</button>}
        {canEditCheckpoints && <button type="button" disabled={pending || togglePendingIds.has(item.id)} onClick={() => removeCheckpoint(item.id)} aria-label={`${item.title} checkpointini o‘chirish`}>×</button>}
        {editingDueId === item.id && <div className="ma-template-due-editor">
          <input aria-label="Checkpoint vaqti" type="datetime-local" value={editingDueValue} onChange={(event) => setEditingDueValue(event.target.value)} />
          <button type="button" className="ma-btn secondary" disabled={pending || togglePendingIds.has(item.id)} onClick={() => saveDue(item.id)}>Saqlash</button>
          <button type="button" className="ma-btn secondary" onClick={() => setEditingDueId(null)}>Bekor qilish</button>
        </div>}
      </div>)}
      {!terminal && canEditCheckpoints && checkpoints.length < 50 && <div className="ma-planning-add">
        <textarea aria-label="Yangi checkpoint" placeholder="Natija yoki oraliq maqsad" maxLength={200} rows={2}
          value={title} onChange={(event) => setTitle(event.target.value)}
          onInput={(event) => {
            event.currentTarget.style.height = "auto";
            event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 180)}px`;
          }} />
        <input aria-label="Checkpoint sana va vaqti (ixtiyoriy)" type="datetime-local" value={dueDateTime} onChange={(event) => setDueDateTime(event.target.value)} />
        <button type="button" className="ma-btn primary ma-checkpoint-add" disabled={pending || !title.trim()}
          onMouseDown={(event) => event.preventDefault()} onClick={addCheckpoint}>+ Checkpoint qo‘shish</button>
      </div>}
    </div>
    {error && <p className="ma-error" role="alert">{error}</p>}
  </section>;
}
