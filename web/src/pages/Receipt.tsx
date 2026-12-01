import { selectStoredSession } from "../shared/session-startup";
import React from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { appConfig } from "../config";
import BookingReceipt from "../components/BookingReceipt";
import ReservationReview from "../components/ReservationReview";
import receiptIcon from "../components/review-receipt-outline.svg";
import reviewIcon from "../components/review-star-outline.svg";
import { receiptHome } from "../shared/booking-receipt.js";
import "./Receipt.css";

function reservationState(turno: any) {
  if (turno.estado === "cancelado") return "cancelled";
  if (turno.pago_estado === "rechazado") return "rejected";
  if (["confirmado", "completado"].includes(turno.estado)) return "confirmed";
  return "pending";
}

export default function Receipt({ failed = false }: { failed?: boolean }) {
  const location = useLocation(), navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const slug = query.get("slug") || query.get("u") || "";
  const id = query.get("turno_id") || "";
  const paymentId = query.get("payment_id") || query.get("collection_id") || "";
  const receiptToken = query.get("receipt_token") || "";
  const requestKey = `${slug}/${id}/${paymentId}/${receiptToken}`;
  const [snapshot, setSnapshot] = React.useState<any>(null);
  const [receiptViewKey, setReceiptViewKey] = React.useState<string | null>(null);
  const turno = snapshot?.key === requestKey ? snapshot.turno : null;
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const home = receiptHome(window.localStorage);
  React.useEffect(() => {
    setSnapshot(null); setError(""); setLoading(true);
    if (!slug || (!id && !paymentId)) {
      setLoading(false); setError("No se encontró la información de la reserva. Revisá el enlace que recibiste."); return;
    }
    const controller = new AbortController();
    let timer: number | undefined, nextCheck = Infinity, loadingSnapshot = false;
    let misses = 0, polls = 0, latest: any = null;
    const schedule = (wait: number) => {
      const delay = Math.min(wait, 2_147_483_647);
      nextCheck = Date.now() + delay;
      timer = window.setTimeout(load, delay);
    };
    const load = async () => {
      if (loadingSnapshot || controller.signal.aborted) return;
      loadingSnapshot = true;
      window.clearTimeout(timer);
      nextCheck = Infinity;
      try {
        const path = id ? `/turnos/publico/${encodeURIComponent(id)}?slug=${encodeURIComponent(slug)}` : `/turnos/by-payment?payment_id=${encodeURIComponent(paymentId)}&slug=${encodeURIComponent(slug)}`;
        const token = selectStoredSession()?.token;
        const headers: Record<string, string> = receiptToken ? { "x-receipt-token": receiptToken } : token ? { Authorization: `Bearer ${token}` } : {};
        const response = await fetch(appConfig.apiUrl + path, { headers, signal: controller.signal, cache: "no-store", referrerPolicy: "no-referrer" });
        if (response.status === 401 || response.status === 403) { setLoading(false); setError("Abrí el enlace completo del comprobante o iniciá sesión con la cuenta de la reserva."); return; }
        const data = await response.json();
        if (!response.ok || !data.success || !data.turno || (id && data.turno.id !== id)) throw new Error("Reserva no disponible");
        if (controller.signal.aborted) return;
        latest = data.turno; misses = 0;
        setSnapshot({ key: requestKey, turno: latest, turnos: data.turnos, puedeResenar: data.puede_resenar === true, serviciosResena: data.servicios_resena }); setError(""); setLoading(false);
        const reviewWait = Number.isFinite(data.resena_en_ms) && data.resena_en_ms > 0 ? data.resena_en_ms : Infinity;
        const pendingWait = (reservationState(latest) === "pending" || latest.pago_estado === "pendiente") && ++polls < 60 ? 5000 : Infinity;
        const wait = Math.min(reviewWait, pendingWait);
        if (Number.isFinite(wait)) schedule(wait);
      } catch {
        if (controller.signal.aborted) return;
        if (++misses < 10) schedule(5000);
        else { setLoading(false); setError(latest ? "No pudimos actualizar el estado. Consultá al negocio." : "Todavía no pudimos verificar la reserva. Si pagaste, conservá el comprobante del pago y contactá al negocio."); }
      } finally {
        loadingSnapshot = false;
      }
    };
    const refreshWhenVisible = () => {
      if (!document.hidden && Date.now() >= nextCheck) void load();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    load();
    return () => {
      controller.abort(); window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [slug, id, paymentId, receiptToken, requestKey]);
  const state = turno ? (Array.isArray(snapshot?.turnos) && snapshot.turnos.length > 1
    ? snapshot.turnos.some((item:any)=>reservationState(item)==="confirmed") ? "confirmed" : reservationState(turno)
    : reservationState(turno)) : null;
  React.useEffect(() => {
    if (!state) return;
    const destination = state === "confirmed" ? "/success" : state === "pending" ? "/pendiente" : "/alert";
    if (location.pathname === destination) return;
    const params = new URLSearchParams({ slug });
    if (receiptToken) params.set("receipt_token", receiptToken);
    if (turno.id) params.set("turno_id", turno.id);
    else if (paymentId) params.set("payment_id", paymentId);
    navigate(`${destination}?${params}`, { replace: true });
  }, [state, turno?.id, slug, paymentId, receiptToken, location.pathname, navigate]);
  const canReview = state === "confirmed" && snapshot?.puedeResenar && ["/success", "/sucess"].includes(location.pathname);
  const showReview = canReview && receiptViewKey !== requestKey;
  const receipt = <>
      {Array.isArray(snapshot?.turnos) && snapshot.turnos.length > 1 && <div style={{marginBottom:20,padding:18,background:"#fff",border:"1px solid #e5e7eb",borderRadius:16}}>
        <h2 style={{fontSize:18,margin:"0 0 12px"}}>Tus {snapshot.turnos.length} turnos</h2>
        {snapshot.turnos.map((item:any)=><div key={item.id} style={{padding:"10px 0",borderTop:"1px solid #e5e7eb"}}>
          <strong>{item.servicio_nombre}</strong><div>{item.fecha} · {item.hora} hs{item.equipo_nombre ? ` · ${item.equipo_nombre}` : ""}</div>
        </div>)}
        <strong>Total: {new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(snapshot.turnos.reduce((sum:number,item:any)=>sum+Number(item.precio_cobrado || 0),0))}</strong>
      </div>}
      {turno && (Array.isArray(snapshot?.turnos) && snapshot.turnos.length > 1
        ? snapshot.turnos.map((item:any)=><div key={item.id} style={{marginBottom:20}}><BookingReceipt turno={{...item,slug:item.slug || slug}} /></div>)
        : <BookingReceipt turno={{ ...turno, slug: turno.slug || slug }} />)}
  </>;
  return <div className="receipt-page">
    {canReview && <div className="receipt-switcher">
      <button type="button" aria-label={showReview ? "Ver comprobante" : "Ver reseña"} title={showReview ? "Ver comprobante" : "Ver reseña"}
        onClick={() => setReceiptViewKey(showReview ? requestKey : null)}>
        <img src={showReview ? receiptIcon : reviewIcon} width="24" height="24" alt="" />
      </button>
    </div>}
    <header className="receipt-header"><Link to={home} aria-label="Turnits, volver al inicio"><img src="/assets/browse/LogoTurnitsCompletoB.png" alt="Turnits" /></Link></header>
    <main className="receipt-main"><section className="receipt-content" aria-labelledby="receipt-title">
      <h1 id="receipt-title">{showReview ? "Reserva confirmada" : "Tu comprobante"}</h1>
      {loading && <p role="status" className="receipt-loading">Estamos consultando la información de tu reserva.</p>}
      {error && <p role="alert" className="receipt-error">{error}</p>}
      {canReview && <div className="receipt-view" hidden={!showReview}>
        <ReservationReview key={requestKey} turnoId={turno.id} slug={slug} receiptToken={receiptToken} sessionToken={selectStoredSession()?.token} services={snapshot.serviciosResena} />
      </div>}
      {!showReview && <div className="receipt-view">{receipt}</div>}
    </section></main>
  </div>;
}
