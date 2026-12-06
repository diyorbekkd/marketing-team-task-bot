"use client";

import { useEffect, useRef, useState } from "react";

type Turn = { id: string; userText: string; answerText: string | null; status: string;
  proposal?: { summary: string } | null; proposalStatus?: string | null;
  proposalExpiresAt?: string | null; actionResult?: string | null };
const suggestions = ["Bugun nimadan boshlay?", "Kechikayotgan ishlarimni tartibla", "Vazifamni kichik qadamlarga bo‘l"];
const taskLinkHeading = "\n\nVazifalarni ochish:\n";
const taskIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function AssistantAnswer({ text, onOpenTask }: { text: string; onOpenTask: (id: string) => void }) {
  const headingAt = text.lastIndexOf(taskLinkHeading);
  if (headingAt < 0) return <div className="ma-assistant-reply">{text}</div>;
  const links = text.slice(headingAt + taskLinkHeading.length).split("\n").map((line) => {
    const match = line.match(/^(.+?) — (https?:\/\/\S+)$/);
    if (!match) return null;
    try {
      const url = new URL(match[2]);
      const id = url.searchParams.get("task");
      return url.pathname === "/" && id && taskIdPattern.test(id)
        ? { title: match[1], id } : null;
    } catch { return null; }
  });
  if (links.some((link) => !link)) return <div className="ma-assistant-reply">{text}</div>;
  return <div className="ma-assistant-reply">
    {text.slice(0, headingAt)}
    <div className="ma-assistant-task-links" aria-label="Vazifalarni ochish">
      {links.map((link) => link && <a key={link.id} href={`/?task=${link.id}`}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onOpenTask(link.id);
        }}>
        {link.title} <span aria-hidden="true">→</span>
      </a>)}
    </div>
  </div>;
}

export function AssistantPanel({ onClose, onOpenTask }: { onClose: () => void; onOpenTask: (id: string) => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [available, setAvailable] = useState(true);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    void fetch("/api/assistant", { credentials: "same-origin" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Suhbatni yuklab bo‘lmadi.");
        if (mounted) { setTurns((data.turns as Turn[]).map((turn) => ({ ...turn,
          proposalStatus: turn.proposalExpiresAt && Date.parse(turn.proposalExpiresAt) <= Date.now()
            ? "EXPIRED" : turn.proposalStatus }))); setAvailable(data.available); }
      })
      .catch((e) => { if (mounted) setError(e instanceof Error ? e.message : "Suhbatni yuklab bo‘lmadi."); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [turns, busy]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busyRef.current) return;
    busyRef.current = true;
    const requestKey = crypto.randomUUID();
    setInput(""); setError(null); setBusy(true);
    setTurns((current) => [...current, { id: requestKey, userText: question, answerText: null, status: "PENDING" }]);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestKey, text: question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Javob olinmadi.");
      setTurns((current) => current.map((turn) => turn.id === requestKey
        ? { ...turn, id: data.turnId, answerText: data.answer, status: data.status,
          proposal: data.proposal, proposalStatus: data.proposal ? "PENDING" : null } : turn));
    } catch (e) {
      setTurns((current) => current.filter((turn) => turn.id !== requestKey));
      setInput(question);
      setError(e instanceof Error ? e.message : "Javob olinmadi. Qayta urinib ko‘ring.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  async function confirm(turnId: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/assistant/confirm", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turnId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Amal bajarilmadi.");
      setTurns((current) => current.map((turn) => turn.id === turnId
        ? { ...turn, actionResult: data.answer, proposalStatus: "DONE" } : turn));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
      setTurns((current) => current.map((turn) => turn.id === turnId ? { ...turn, proposalStatus: "FAILED" } : turn));
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <div className="ma-overlay" role="dialog" aria-modal="true" aria-label="AI yordamchi" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="ma-panel ma-assistant-panel">
      <div className="ma-panel-header"><button className="ma-back-btn" onClick={onClose} aria-label="Yopish">←</button><span className="ma-panel-title">✦ Ish yordamchisi</span></div>
      <div className="ma-assistant-messages">
        <div className="ma-assistant-intro">Salom! Reja va SOP haqida so‘rang. Vazifa yaratish, holatini o‘zgartirish yoki muddat so‘rovi uchun aniq vazifa, mas’ul va vaqtni yozing — amalni tasdiqlashingizni kutaman.</div>
        {!available && <div className="ma-notice warning">AI yordamchi hali serverda ulanmagan. Rahbar OpenAI API kalitini qo‘shishi kerak.</div>}
        {turns.map((turn) => <div key={turn.id} className="ma-assistant-turn">
          <div className="ma-assistant-user">{turn.userText}</div>
          <AssistantAnswer text={turn.answerText ?? "O‘ylayapman…"} onOpenTask={onOpenTask} />
          {turn.actionResult && <div className="ma-assistant-reply">{turn.actionResult}</div>}
          {turn.proposal && turn.proposalStatus === "PENDING" &&
            <div className="ma-assistant-proposal">
              <strong>Taklif</strong><p>{turn.proposal.summary}</p>
              <button type="button" disabled={busy} onClick={() => void confirm(turn.id)}>Tasdiqlash va bajarish</button>
            </div>}
        </div>)}
        <div ref={endRef} />
      </div>
      {turns.length === 0 && <div className="ma-assistant-suggestions">{suggestions.map((s) => <button key={s} disabled={busy || !available} onClick={() => void send(s)}>{s}</button>)}</div>}
      <form className="ma-assistant-form" onSubmit={(event) => { event.preventDefault(); void send(input); }}>
        {error && <p role="alert" className="ma-assistant-error">{error}</p>}
        <label className="ma-sr-only" htmlFor="ma-assistant-input">Yordamchiga savol</label>
        <textarea id="ma-assistant-input" value={input} onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || (event.shiftKey && !event.metaKey && !event.ctrlKey) || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          placeholder="Nimaga yordam beray?" rows={2} maxLength={3000} disabled={busy || !available} />
        <button type="submit" disabled={busy || !available || !input.trim()}>{busy ? "Kuting…" : "Yuborish"}</button>
      </form>
    </div>
  </div>;
}
