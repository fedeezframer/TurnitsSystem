import * as React from "react";
import "./OtturnChat.css";

type Context = { active: boolean; awaiting?: string; client?: string; service?: string; date?: string; time?: string };
type Choice = { label: string; value?: string; message?: string };
type Presentation = {
  type: "suggestions" | "select" | "text" | "date" | "time" | "panel" | "service_edit";
  field?: "client" | "service" | "date" | "time" | "precio" | "duracion";
  label?: string;
  purpose?: "deposit" | "booking";
  section?: "agenda";
  options?: Choice[];
  selected?: string | null;
};
type Message = { role: "user" | "bot"; text: string; presentation?: Presentation };
type Understanding = Partial<Context> & { intent?: string; reply?: string | null };
const starters: Choice[] = [
  { label: "Ver servicios", message: "¿Cómo veo mis servicios?" },
  { label: "Consultar una seña", message: "¿Cuánto es la seña de un servicio?" },
  { label: "Ayuda con turnos", message: "¿Cómo busco los turnos de un cliente?" }
];

function ServiceEditor({ presentation, baseUrl, getToken }: {
  presentation: Presentation; baseUrl: string; getToken: () => string;
}) {
  const [id, setId] = React.useState(presentation.selected || "");
  const [value, setValue] = React.useState("");
  const [proposal, setProposal] = React.useState<{ token: string; name: string; value: number; previous: number | null } | null>(null);
  const [status, setStatus] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const field = presentation.field === "duracion" ? "duracion" : "precio";
  async function request(path: string, body: object) {
    const response = await fetch(baseUrl.replace(/\/+$/, "") + path, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "No pude completar la solicitud.");
    return data;
  }
  async function prepare(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !id) return;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < (field === "precio" ? 2500 : 1) ||
        number > (field === "precio" ? 1000000000 : 1440)) {
      setStatus(field === "precio" ? "Ingresá un precio entero desde $2.500." : "Ingresá entre 1 y 1440 minutos.");
      return;
    }
    setBusy(true); setStatus("");
    try {
      const data = await request("/otturn/mensaje", {
        mensaje: "Preparar cambio de servicio",
        [field === "precio" ? "precioServicio" : "duracionServicio"]: { id, value: number }
      });
      if (data.kind !== "proposal") throw new Error("No pude preparar la propuesta.");
      setProposal(data);
    } catch (error) { setStatus(error instanceof Error ? error.message : "No pude preparar la propuesta."); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!proposal || busy) return;
    setBusy(true); setStatus("");
    try {
      await request("/otturn/confirmar", { token: proposal.token });
      setProposal(null); setStatus("Cambio guardado.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "No pude confirmar el cambio."); }
    finally { setBusy(false); }
  }
  return <div className="otturn-editor">
    {proposal ? <>
      <p>{proposal.name}: {proposal.previous ?? "variable"} → {proposal.value} {field === "precio" ? "pesos" : "minutos"}.</p>
      <button type="button" disabled={busy} onClick={() => void confirm()}>Confirmar cambio</button>
      <button type="button" disabled={busy} onClick={() => setProposal(null)}>Volver</button>
    </> : status === "Cambio guardado." ? null : <form onSubmit={prepare}>
      <label>Servicio<select required value={id} onChange={e => setId(e.target.value)}>
        <option value="">Elegí un servicio</option>
        {presentation.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>
      <label>{presentation.label}<input required type="number" step="1" min={field === "precio" ? 2500 : 1}
        max={field === "precio" ? 1000000000 : 1440} value={value} onChange={e => setValue(e.target.value)} /></label>
      <button type="submit" disabled={busy}>Revisar propuesta</button>
    </form>}
    {status && <p role="status">{status}</p>}
  </div>;
}

export function OtturnChat({ baseUrl, getToken, openAgenda }: {
  baseUrl: string; getToken: () => string; openAgenda: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([
    { role: "bot", text: "¡Hola! Soy Otturn. ¿En qué te ayudo?", presentation: { type: "suggestions", options: starters } }
  ]);
  const [context, setContext] = React.useState<Context>({ active: false });
  const [draft, setDraft] = React.useState("");
  const [fieldValue, setFieldValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const list = React.useRef<HTMLDivElement>(null);
  const inFlight = React.useRef(false);
  const latest = messages.at(-1)?.presentation;

  React.useEffect(() => {
    if (open && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, busy, open]);

  async function send(text: string, next: Context = context) {
    const message = text.trim();
    if (!message || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setDraft("");
    setFieldValue("");
    setMessages(previous => [...previous, { role: "user", text: message }]);
    try {
      const response = await fetch(baseUrl.replace(/\/+$/, "") + "/otturn/comprender", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ mensaje: message, contexto: next })
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.understanding) throw new Error("request");
      const u: Understanding = data.understanding;
      const p: Presentation | undefined = data.presentation;
      const booking = u.intent === "booking";
      const merged: Context = booking ? {
        ...next, active: true,
        client: u.client || next.client, service: u.service || next.service,
        date: u.date || next.date, time: u.time || next.time,
        awaiting: p?.field
      } : { active: false };
      setContext(merged);
      const prompt = u.reply || (p?.label ? p.label + "." : "¿Qué necesitás hacer?");
      setMessages(previous => [...previous, { role: "bot", text: prompt, presentation: p }]);
    } catch {
      setMessages(previous => [...previous, { role: "bot", text: "No pude responder ahora. Probá de nuevo en un momento." }]);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function choose(option: Choice, presentation: Presentation) {
    if (presentation.type === "suggestions" && option.message) {
      void send(option.message, { active: false });
      return;
    }
    if (!option.value || !presentation.field) return;
    if (presentation.purpose === "deposit") {
      void send(`¿Cuánto es la seña de ${option.value}?`, { active: false });
      return;
    }
    const next = { ...context, active: true, [presentation.field]: option.value };
    void send(`Quiero reservar ${option.value}`, next);
  }

  function submitField(event: React.FormEvent) {
    event.preventDefault();
    if (!fieldValue || !latest?.field) return;
    const next = { ...context, active: true, [latest.field]: fieldValue };
    void send(`Quiero reservar. ${latest.label}: ${fieldValue}`, next);
  }

  return <div className="otturn-chat">
    {open && <section className="otturn-window" aria-label="Chat de Otturn">
      <header><strong>Otturn</strong><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar Otturn">×</button></header>
      <div className="otturn-messages" ref={list} role="log" aria-live="polite">
        {messages.map((m, index) => <div key={index} className={`otturn-message ${m.role}`}>
          <p>{m.text}</p>
          {index === messages.length - 1 && !busy && m.presentation && <>
            {(m.presentation.type === "suggestions" || m.presentation.type === "select") &&
              <div className="otturn-options" aria-label={m.presentation.label || "Sugerencias"}>
                {m.presentation.options?.map((option, i) => <button type="button" key={i}
                  onClick={() => choose(option, m.presentation!)}>{option.label}</button>)}
              </div>}
            {["text", "date", "time"].includes(m.presentation.type) &&
              <form className="otturn-field" onSubmit={submitField}>
                <label>{m.presentation.label}<input required type={m.presentation.type}
                  value={fieldValue} onChange={e => setFieldValue(e.target.value)} /></label>
                <button type="submit">Continuar</button>
              </form>}
            {m.presentation.type === "panel" && m.presentation.section === "agenda" &&
              <button type="button" onClick={() => { openAgenda(); setOpen(false); }}>Abrir agenda</button>}
            {m.presentation.type === "service_edit" &&
              <ServiceEditor presentation={m.presentation} baseUrl={baseUrl} getToken={getToken} />}
          </>}
        </div>)}
        {busy && <p>Otturn está respondiendo…</p>}
      </div>
      <form className="otturn-compose" onSubmit={e => { e.preventDefault(); void send(draft); }}>
        <input aria-label="Mensaje para Otturn" maxLength={500} placeholder="Escribí tu consulta"
          value={draft} onChange={e => setDraft(e.target.value)} />
        <button type="submit" disabled={busy || !draft.trim()}>Enviar</button>
      </form>
    </section>}
    <button type="button" className="otturn-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      {open ? "Cerrar Otturn" : "✦ Otturn"}
    </button>
  </div>;
}
