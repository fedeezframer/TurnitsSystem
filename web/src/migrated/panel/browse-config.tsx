import LoadingRunner from "../../components/LoadingRunner"
import * as React from "react";
import type { HorarioDisponible } from "./horario-liberado";
import { OfferSchedule } from "./OfferSchedule";
import { BackButton } from "../../components/BackButton";
import { confirmDeletion } from "../../components/confirmDeletion";
import { OfferCards } from "./OfferCards";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  TurnitsGlobalSaveManager_get,
  ServiciosManager_getSlug,
  ServiciosManager_getToken,
} from "./common";
import "./browse-config.css";
const id = () => crypto.randomUUID();
export function useBrowseBusiness(api: string) {
  const [data, setData] = React.useState<any>(null),
    [draft, setDraft] = React.useState<any>({ offers: [], recompensas: [] }),
    [error, setError] = React.useState(""),
    [busy, setBusy] = React.useState(false),
    [reload, setReload] = React.useState(0);
  const ref = React.useRef(draft),
    slug = ServiciosManager_getSlug();
  const update = (fn: (d: any) => any) => {
    const manager = TurnitsGlobalSaveManager_get();
    const next = fn({ ...ref.current, ...manager?.getPending("browse") });
    ref.current = next;
    setDraft(next);
    manager?.markDirty("browse", next);
  };
  React.useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`${api}/admin/browse/${slug}`, {
      headers: { Authorization: `Bearer ${ServiciosManager_getToken()}` },
      signal: controller.signal,
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok || !d.success)
          throw new Error(d.error || "No pudimos cargar esta configuración.");
        const manager = TurnitsGlobalSaveManager_get(),
          baseline = { offers: d.offers, recompensas: d.recompensas };
        manager?.setBaseline("browse", baseline);
        const next = { ...baseline, ...manager?.getPending("browse") };
        ref.current = next;
        setData(d);
        setDraft(next);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [api, slug, reload]);
  React.useEffect(() => {
    const state = (e: any) => setBusy(!!e.detail?.saving);
    const discarded = () => setReload(v => v + 1);
    const saved = (e: any) => {
      if (e.detail?.section !== "browse") return;
      const next = {
        ...e.detail.data,
        ...TurnitsGlobalSaveManager_get()?.getPending("browse"),
      };
      ref.current = next;
      setDraft(next);
      setError("");
    };
    window.addEventListener("turnits_global_save_state", state);
    window.addEventListener("turnits_global_saved", saved);
    window.addEventListener("turnits_global_discarded", discarded);
    return () => {
      window.removeEventListener("turnits_global_save_state", state);
      window.removeEventListener("turnits_global_saved", saved);
      window.removeEventListener("turnits_global_discarded", discarded);
    };
  }, []);
  const patch = (key: string, index: number, values: any) =>
    update((d) => ({
      ...d,
      [key]: d[key].map((row: any, i: number) =>
        i === index ? { ...row, ...values } : row,
      ),
    }));
  return {
    data,
    draft,
    error,
    busy,
    update,
    patch,
    retry: () => setReload((v) => v + 1),
  };
}

export default function BrowseBusiness({
  api,
  view,
  editIcon,
  horarioLiberado,
}: {
  api: string;
  view: "offers" | "coins";
  editIcon?: string;
  horarioLiberado?: HorarioDisponible | null;
}) {
  const { data, draft, error, busy, update, patch, retry } =
    useBrowseBusiness(api);
  const [editingOfferId, setEditingOfferId] = React.useState<string | null>(null);
  const [offerFilter, setOfferFilter] = React.useState<"all" | "active" | "paused">("all");
  const [offerSearch, setOfferSearch] = React.useState("");
  const preparado = React.useRef<string>();
  React.useEffect(() => {
    if (!horarioLiberado || view !== "offers" || !data?.offersAllowed || preparado.current === horarioLiberado.id) return;
    preparado.current = horarioLiberado.id;
    const { hora, fecha, duracion, servicio_id, equipo_id } = horarioLiberado;
    if (!data.servicios.some((servicio: { id: string }) => servicio.id === servicio_id) ||
        !data.equipo.some((miembro: { id: string }) => miembro.id === equipo_id)) return;
    const existente = draft.offers.find((oferta: any) => oferta.servicio_id === servicio_id && oferta.equipo_id === equipo_id &&
      oferta.franjas?.some((franja: any) => franja.fecha === fecha && franja.desde === hora));
    if (existente) { setEditingOfferId(existente.id); return; }
    const fin = Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3)) + duracion;
    const hasta = String(Math.floor(fin / 60)).padStart(2, "0") + ":" + String(fin % 60).padStart(2, "0");
    const offerId = id();
    update(d => ({ ...d, offers: [...d.offers, { id: offerId, servicio_id, equipo_id, precio_minimo: 0, activo: false,
      franjas: [{ fecha, dia: new Date(fecha + "T12:00:00Z").getUTCDay(), desde: hora, hasta }] }] }));
    setEditingOfferId(offerId);
  }, [data, horarioLiberado, view, draft.offers, update]);
  React.useEffect(() => {
    if (!editingOfferId) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setEditingOfferId(null); };
    document.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", escape); };
  }, [editingOfferId]);
  if (error)
    return (
      <div className="browse-business">
        <p role="alert">{error}</p>
        <button onClick={retry}>Reintentar</button>
      </div>
    );
  if (!data) return <LoadingRunner card label={view === "offers" ? "Cargando ofertas de último momento…" : "Cargando configuración…"} />;
  const services = data.servicios.filter(
      (s: any) => s.activo === true || s.activo === "true",
    ),
    members = data.equipo.filter((m: any) => m.activo),
    products = data.productos.filter(
      (p: any) => p.activo === true || p.activo === "true",
    );
  return (
    <section className="browse-business">
      {view === "coins" && <h3>Turnits T-Coins</h3>}
      {view === "offers" ? (
        <>
          {!data.offersAllowed && <p>Las ofertas de último momento están disponibles desde el plan Básico.</p>}
          {data.offersAllowed && <>
          <OfferCards offers={draft.offers} services={services} members={members} busy={busy} editIcon={editIcon}
            onCreate={() => { const offerId = id(); update(d => ({ ...d, offers: [...d.offers, { id: offerId, servicio_id: "", equipo_id: "", precio_minimo: 0, activo: false, franjas: [] }] })); setEditingOfferId(offerId); }}
            onEdit={setEditingOfferId}
            onToggle={offerId => update(d => ({ ...d, offers: d.offers.map((offer: any) => offer.id === offerId ? { ...offer, activo: !offer.activo } : offer) }))}
            onDelete={async offerId => { if (!await confirmDeletion("Se quitará esta oferta cuando guardes los cambios.")) return; update(d => ({ ...d, offers: d.offers.filter((offer: any) => offer.id !== offerId) })); if (editingOfferId === offerId) setEditingOfferId(null); }} />
          {createPortal(<AnimatePresence>{editingOfferId && <motion.div className="browse-offer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onMouseDown={event => { if (event.target === event.currentTarget) setEditingOfferId(null); }}><motion.section className="browse-offer-dialog" role="dialog" aria-modal="true" aria-label="Editar oferta" initial={{ opacity: 0, y: 18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 18, scale: 0.98 }} transition={{ duration: 0.2, ease: "easeOut" }}><BackButton floating onClick={() => setEditingOfferId(null)} /><h3>Configurar oferta</h3><p>El servicio y la franja deben quedar libres para que la oferta aparezca en el link público.</p>
          {draft.offers.map((o: any, i: number) => o.id === editingOfferId && (
            <fieldset key={o.id} disabled={busy}>
              <div className="browse-business-fields">
                <label>
                  Servicio
                  <select
                    value={o.servicio_id}
                    onChange={(e) =>
                      patch("offers", i, { servicio_id: e.target.value })
                    }
                  >
                    <option value="">Elegí un servicio</option>
                    {services.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Profesional
                  <select
                    value={o.equipo_id}
                    onChange={(e) =>
                      patch("offers", i, { equipo_id: e.target.value })
                    }
                  >
                    <option value="">Elegí un profesional</option>
                    {members.map((m: any) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre} {m.apellido}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tarifa mínima ($)
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={o.precio_minimo || ""}
                    onChange={(e) =>
                      patch("offers", i, {
                        precio_minimo: Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
              {o.franjas?.some((franja: { fecha?: string }) => franja.fecha) && <label>
                <input type="checkbox" checked={o.activo === true} onChange={event => patch("offers", i, { activo: event.target.checked })} />
                Activar descuento
              </label>}
              <OfferSchedule windows={o.franjas} onChange={franjas => patch("offers", i, { franjas })} />
            </fieldset>
          ))}
          <button type="button" className="browse-offer-done" onClick={() => setEditingOfferId(null)}>Listo</button></motion.section></motion.div>}</AnimatePresence>, document.body)}
          </>}
        </>
      ) : (
        <>
          <p>
            Los usuarios reciben 1 T-Coin por cada $10.000 efectivamente pagados
            online en Turnits. Los importes se acumulan entre reservas y
            negocios.
          </p>
          <p>
            Elegí qué ofrecés a cambio de monedas. Los canjes no generan
            comisión de Turnits; los importes adicionales se abonan en el local.
            Los productos siempre requieren reservar un servicio.
          </p>
          {draft.recompensas.map((r: any, i: number) => (
            <fieldset key={r.id} disabled={busy}>
              <legend>Recompensa {i + 1}</legend>
              <div className="browse-business-fields">
                <label>
                  Nombre
                  <input
                    maxLength={100}
                    value={r.nombre}
                    onChange={(e) =>
                      patch("recompensas", i, { nombre: e.target.value })
                    }
                  />
                </label>
                <label>
                  Tipo
                  <select
                    value={r.tipo}
                    onChange={(e) =>
                      patch("recompensas", i, {
                        tipo: e.target.value,
                        objeto_id: "",
                        servicio_id: "",
                        copago: 0,
                      })
                    }
                  >
                    <option value="servicio">
                      Servicio o descuento en un servicio
                    </option>
                    <option value="producto">
                      Producto al consumir un servicio
                    </option>
                  </select>
                </label>
                <label>
                  {r.tipo === "servicio" ? "Servicio" : "Producto"}
                  <select
                    value={r.objeto_id}
                    onChange={(e) =>
                      patch("recompensas", i, {
                        objeto_id: e.target.value,
                        ...(r.tipo === "servicio"
                          ? { servicio_id: e.target.value }
                          : {}),
                      })
                    }
                  >
                    <option value="">Elegí un elemento</option>
                    {(r.tipo === "servicio" ? services : products).map(
                      (s: any) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                {r.tipo === "producto" && (
                  <label>
                    Servicio que debe consumir
                    <select
                      value={r.servicio_id}
                      onChange={(e) =>
                        patch("recompensas", i, { servicio_id: e.target.value })
                      }
                    >
                      <option value="">Elegí un servicio</option>
                      {services.map((s: any) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  T-Coins requeridos
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    value={r.monedas}
                    onChange={(e) =>
                      patch("recompensas", i, {
                        monedas: Number(e.target.value),
                      })
                    }
                  />
                </label>
                {r.tipo === "servicio" && (
                  <label>
                    Importe adicional en el local ($)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={r.copago}
                      onChange={(e) =>
                        patch("recompensas", i, {
                          copago: Number(e.target.value),
                        })
                      }
                    />
                    <small>
                      Dejá 0 para un servicio completo a cambio de monedas.
                    </small>
                  </label>
                )}
                <label>
                  Unidades disponibles
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Sin límite"
                    value={r.stock ?? ""}
                    onChange={(e) =>
                      patch("recompensas", i, {
                        stock:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
              <label className="browse-business-toggle">
                <input
                  type="checkbox"
                  checked={r.activo}
                  onChange={(e) =>
                    patch("recompensas", i, { activo: e.target.checked })
                  }
                />
                Publicar recompensa
              </label>
              <button
                className="browse-business-remove"
                onClick={() =>
                  update((d) => ({
                    ...d,
                    recompensas: d.recompensas.filter(
                      (_: any, index: number) => index !== i,
                    ),
                  }))
                }
              >
                Quitar recompensa
              </button>
            </fieldset>
          ))}
          <button
            disabled={busy || !services.length}
            onClick={() =>
              update((d) => ({
                ...d,
                recompensas: [
                  ...d.recompensas,
                  {
                    id: id(),
                    nombre: "",
                    tipo: "servicio",
                    objeto_id: "",
                    servicio_id: "",
                    monedas: 1,
                    copago: 0,
                    stock: null,
                    activo: false,
                  },
                ],
              }))
            }
          >
            Agregar recompensa
          </button>
        </>
      )}
      {!services.length && (
        <p>Primero creá un servicio y asignalo a un profesional.</p>
      )}
    </section>
  );
}
