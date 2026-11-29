import React from "react";
import { Link } from "react-router";
import BackButton from "./BackButton";
import { selectStoredSession } from "../shared/session-startup";
import { fetchPanelRead } from "../shared/panel-requests";
import { setupProgress } from "../shared/setup-progress";
import "./SetupGuide.css";
import SetupArtwork, { type SetupStep } from "./SetupArtwork";

export default function SetupGuide({ baseUrl, onNavigate, showPause, onDismissPause }: {
  baseUrl: string;
  onNavigate: (section: "servicios" | "horarios" | "pagos") => void;
  showPause: boolean;
  onDismissPause: () => void;
}) {
  const [snapshot, setSnapshot] = React.useState<{ slug: string; progress: ReturnType<typeof setupProgress> } | null>(null);
  const [error, setError] = React.useState("");
  const [attempt, retry] = React.useReducer(value => value + 1, 0);
  const pauseDialog = React.useRef<HTMLDialogElement>(null);
  const progress = snapshot?.progress;
  const showPauseNotice = Boolean(progress?.paused && showPause);
  React.useEffect(() => {
    const dialog = pauseDialog.current;
    if (showPauseNotice && dialog && !dialog.open) dialog.showModal();
  }, [showPauseNotice]);
  React.useEffect(() => {
    const controller = new AbortController();
    const api = baseUrl.replace(/\/+$/, "");
    let pending = false;
    async function load() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      const session = selectStoredSession();
      if (!session?.slug || session.role !== "owner") {
        setSnapshot(null); setError("Volvé a iniciar sesión para revisar tu configuración."); pending = false; return;
      }
      try {
        const headers = { Authorization: `Bearer ${session.token}` };
        const responses = await Promise.all([
          fetchPanelRead(`${api}/settings/${encodeURIComponent(session.slug)}`, { headers, signal: controller.signal }),
          fetchPanelRead(`${api}/admin/servicios/${encodeURIComponent(session.slug)}`, { headers, signal: controller.signal }),
        ]);
        const [settings, catalog] = await Promise.all(responses.map(async response => {
          const data = await response.json();
          if (!response.ok || !data.success) throw Error("No pudimos revisar tu configuración.");
          return data;
        }));
        if (!settings.settings || !Array.isArray(catalog.servicios)) throw Error("Respuesta incompleta.");
        if (!controller.signal.aborted) {
          setSnapshot({ slug: session.slug, progress: setupProgress(settings.settings, catalog.servicios) }); setError("");
        }
      } catch {
        if (!controller.signal.aborted) { setSnapshot(null); setError("No pudimos revisar tu configuración. Tus datos guardados no se modificaron."); }
      } finally { pending = false; }
    }
    void load();
    window.addEventListener("focus", load);
    return () => { controller.abort(); window.removeEventListener("focus", load); };
  }, [baseUrl, attempt]);
  if (!snapshot && !error) return null;
  if (progress?.ready) return null;
  if (progress?.paused) return showPauseNotice ? (
    <dialog ref={pauseDialog} className="setup-pause-dialog" aria-labelledby="setup-pause-title" onClose={onDismissPause}>
      <BackButton className="setup-pause-close" aria-label="Cerrar aviso" onClick={() => pauseDialog.current?.close()} />
      <img className="setup-pause-art" src="/assets/aviso-reduccion.jpg" alt="" />
      <h2 id="setup-pause-title">{progress.canRenew && progress.expired ? "Tu plan venció" : "Tu agenda está pausada"}</h2>
      <p>{progress.canRenew
        ? "Las reservas nuevas desde tu link están pausadas. Elegí un plan para volver a habilitarlas. Los turnos existentes siguen en tu agenda."
        : "Tu link dejó de recibir reservas nuevas. Los turnos existentes siguen en tu agenda."}</p>
      {progress.canRenew && <Link className="setup-guide-action" to="/renovar">Ver planes</Link>}
    </dialog>
  ) : null;
  const next = progress?.steps.find(step => !step.done);
  const titles: Record<string, string> = { servicios: "Sumá tu primer servicio", horarios: "Definí tus horarios", pagos: "Configurá tus cobros" };
  const actions: Record<string, string> = { servicios: "Agregar servicio", horarios: "Elegir horarios", pagos: "Ir a Pagos" };
  const artStep = !error ? next?.id as SetupStep | undefined : undefined;
  return <section className="setup-guide" aria-labelledby="setup-guide-title" aria-busy={!snapshot && !error} data-completed={snapshot?.progress.completed} data-step={artStep}>
    <SetupArtwork step={artStep} className="setup-guide-art" />
    <div className="setup-guide-surface">
    <div className="setup-guide-main">
      <div>
        <h2 id="setup-guide-title">{error ? "No pudimos revisar tu agenda" : next ? titles[next.id] : "Tu agenda está lista"}</h2>
        <p className="setup-guide-description" role={error ? "alert" : !snapshot ? "status" : undefined}>
          {error ? "Intentá de nuevo para continuar." : next ? next.description : "Estamos consultando tu configuración."}
        </p>
      </div>
      {error ? <button className="setup-guide-action" type="button" onClick={retry}>Reintentar</button>
        : next && <button className="setup-guide-action" type="button" onClick={() => onNavigate(next.id as "servicios" | "horarios" | "pagos")}>
          {actions[next.id]}
        </button>}
    </div>
    </div>
  </section>;
}
