import * as React from "react";
import { ServiciosManager_getSlug, ServiciosManager_getToken } from "./common";
import "./otturn.css";

type Proposal = { name: string; field: "precio" | "duracion"; previous: number | null; value: number; token: string };
type Message = { text: string; proposal?: Proposal };
type Service = { nombre: string; precio: number; duracion: number | null; duracion_variable?: boolean };

function describe(s: Service) {
  return `${s.nombre} · $${Number(s.precio).toLocaleString("es-AR")} · ${s.duracion_variable || s.duracion == null ? "duración variable" : s.duracion + " min"}`;
}

function OtturnFace() {
  return <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 8V4H8" /><rect x="4" y="8" width="16" height="12" rx="2" />
    <path d="M2 14h2m16 0h2m-7-1v2m-6-2v2" />
  </svg>;
}

export default function Otturn({ api }: { api: string }) {
  const [open, setOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([
    { text: "¡Hola! Soy Otturn. ¿En qué te ayudo?" }
  ]);
  const end = React.useRef<HTMLDivElement>(null);
  const lock = React.useRef(false);
  React.useEffect(() => { if (open) end.current?.scrollIntoView({ block: "nearest" }); }, [messages, open]);
  async function request(path: string, body: object) {
    const token = ServiciosManager_getToken();
    if (!token || !ServiciosManager_getSlug()) throw new Error("Iniciá sesión en el panel.");
    const response = await fetch(api.replace(/\/$/, "") + path, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body), cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "No se pudo completar la solicitud.");
    return data;
  }
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || lock.current) return;
    lock.current = true; setBusy(true); setInput("");
    setMessages(m => [...m.map(x => ({ text: x.text })), { text: "Vos · " + text }]);
    try {
      const data = await request("/otturn/mensaje", { mensaje: text });
      let answer = "No pude identificar el cambio. Indicá el nombre exacto del servicio, precio o duración y el nuevo valor. Ejemplo: Cambiá el precio de Corte a 5000.";
      if (data.kind === "answer") answer = data.answer;
      if (data.kind === "help") answer = "Podés decir «Listar servicios», «Precio de Corte» o «Cambiá la duración de Corte a 45 minutos».";
      if (data.kind === "list") answer = data.services.map(describe).join("\n") || "Todavía no hay servicios disponibles.";
      if (data.kind === "read") answer = describe(data.service);
      if (data.kind === "proposal") {
        const proposal: Proposal = { name: data.name, field: data.field, previous: data.previous, value: data.value, token: data.token };
        setMessages(m => [...m, { text: "Revisá el cambio antes de confirmar.", proposal }]);
      } else setMessages(m => [...m, { text: answer }]);
    } catch (e) { setMessages(m => [...m, { text: e instanceof Error ? e.message : "Error de conexión." }]); }
    finally { lock.current = false; setBusy(false); }
  }
  async function confirm(proposal: Proposal) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    setMessages(m => m.map(x => ({ text: x.text })));
    try {
      await request("/otturn/confirmar", { token: proposal.token });
      setMessages(m => [...m, { text: `Listo. Actualicé ${proposal.name}. Si el panel estaba abierto, recargá la sección para ver el cambio.` }]);
    } catch (e) { setMessages(m => [...m, { text: e instanceof Error ? e.message : "Error de conexión." }]); }
    finally { lock.current = false; setBusy(false); }
  }
  return <aside className="otturn-widget">
    {open && <section className="otturn-panel" aria-label="Asistente Otturn">
      <header><span className="otturn-heading"><OtturnFace /><strong>Otturn</strong></span><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar Otturn">×</button></header>
      <div className="otturn-log" role="log" aria-live="polite">
        {messages.map((m, i) => <div className="otturn-message" key={i}>{m.text}
          {m.proposal && <div><p>{m.proposal.name} · {m.proposal.field === "precio" ? "Precio" : "Duración"}<br/>
            {m.proposal.previous ?? "Variable"} → {m.proposal.value} {m.proposal.field === "duracion" ? "min" : "ARS"}</p>
            <button type="button" disabled={busy} onClick={() => void confirm(m.proposal!)}>Confirmar cambio</button>{" "}
            <button type="button" disabled={busy} onClick={() => setMessages(ms => ms.map((x, j) => j === i ? { text: "Cambio descartado." } : x))}>Descartar</button></div>}
        </div>)}<div ref={end}/>
      </div>
      <form onSubmit={send}><input aria-label="Mensaje para Otturn" value={input} maxLength={500} onChange={e => setInput(e.target.value)} placeholder="Escribile a Otturn…"/><button disabled={busy || !input.trim()}>Enviar</button></form>
    </section>}
    <button className="otturn-toggle" type="button" aria-label={open ? "Cerrar Otturn" : "Abrir Otturn"} aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? "Cerrar" : <OtturnFace />}</button>
  </aside>;
}

