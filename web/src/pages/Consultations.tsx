import { InlineLoading } from "../components/LoadingRunner";
import PanelEmptyState from "../components/PanelEmptyState";
import { useNativeDialogExit } from "../components/useNativeDialogExit"
import { BackButton } from "../components/BackButton";
import * as React from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { appConfig } from "../config";
import { consumerHeaders } from "../shared/consumer-session";
import { clearQuoteBookingDraft, readQuoteBookingDraft } from "../shared/quote-booking-draft";
import { isBusinessSession, storedSessionToken } from "../shared/consultation-session.js";
import { clearGuestConsultationSession, readGuestConsultationSession } from "../shared/guest-consultation-session.js";
import { availabilityInquiry, defaultQuoteExpiry, mergeMessages, messagePreview, quotePresentation } from "../shared/consultations.js";
import { ChatAvatar, ChatHeader, ChatIcon } from "../components/ChatChrome";
import BookingReceipt from "../components/BookingReceipt";
import "./Consultations.css";

type Screen = "chat" | "edit" | "quote";
type EmbeddedSurface = "browse" | "panel";
type Draft = { servicio: string; detalle: string; total: string; duracion: string; equipo_id: string; fecha: string; hora: string; vence_at: string };
type SelectedProduct = { id: string; cantidad: number };
const PRODUCT_IMAGE_PLACEHOLDER = "/assets/framer/H7M2asyQ9r8aUd71aOfa3Bt2dc.svg";
const emptyDraft = (): Draft => ({ servicio: "", detalle: "", total: "", duracion: "60", equipo_id: "", fecha: "", hora: "", vence_at: "" });
const money = (value: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }).format(value);
async function optimizeReference(file: File) {
  if (file.size < 512 * 1024 || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.78));
    if (!compressed || compressed.type !== "image/webp" || compressed.size >= file.size * 0.92) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "referencia";
    return new File([compressed], `${baseName}.webp`, { type: "image/webp", lastModified: file.lastModified });
  } finally {
    bitmap?.close();
  }
}

export default function Consultations({ embedded, onInboxChange, onExit }: { embedded?: EmbeddedSurface; onInboxChange?: (items: any[]) => void; onExit?: () => void } = {}) {
  if (!appConfig.quoteBookingEnabled) return <main className="consultations-unavailable"><h1>Mensajes</h1><p>Esta modalidad todavía no está habilitada.</p><Link to="/browse">Volver</Link></main>;
  const requestedId = new URLSearchParams(window.location.search).get("id") || "";
  const guestSession = embedded !== "panel" ? readGuestConsultationSession(requestedId) : null;
  const guestAccessMissing = embedded === "browse" && Boolean(requestedId) && !guestSession && !consumerHeaders().Authorization;
  const business = guestSession ? false : isBusinessSession();
  const wrongSurface = (embedded === "browse" && business) || (embedded === "panel" && !business);
  if (wrongSurface && storedSessionToken()) {
    const destination = new URLSearchParams(window.location.search);
    if (embedded === "browse") {
      destination.delete("vista");
      destination.set("seccion", "consultas");
      let slug = "";
      try { slug = localStorage.getItem("user_slug") || ""; } catch {}
      return <Navigate to={`/panel${slug ? `/${encodeURIComponent(slug)}` : ""}?${destination}`} replace />;
    }
    destination.delete("seccion");
    destination.set("vista", "mensajes");
    return <Navigate to={`/browse?${destination}`} replace />;
  }
  return <ConsultationsContent embedded={embedded} guestToken={guestSession?.token || ""} guestAccessMissing={guestAccessMissing} onInboxChange={onInboxChange} onExit={onExit} />;
}
function ConsultationsContent({ embedded, guestToken = "", guestAccessMissing = false, onInboxChange, onExit }: { embedded?: EmbeddedSurface; guestToken?: string; guestAccessMissing?: boolean; onInboxChange?: (items: any[]) => void; onExit?: () => void }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const business = guestToken ? false : isBusinessSession();
  const prefix = business ? "/admin/consultas" : "/browse/consultas";
  const token = guestToken || storedSessionToken();
  const current = params.get("id") || "", requestedService = params.get("servicio_id");
  const embeddedParam = embedded === "browse" ? { vista: "mensajes" } : embedded === "panel" ? { seccion: "consultas" } : {};
  const [inbox, setInbox] = React.useState<any[]>([]);
  const [conversation, setConversation] = React.useState<any>(null);
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [screen, setScreen] = React.useState<Screen>("chat");
  const [members, setMembers] = React.useState<any[]>([]);
  const [memberError, setMemberError] = React.useState("");
  const [draft, setDraft] = React.useState<Draft>(emptyDraft);
  const [selectedProducts, setSelectedProducts] = React.useState<SelectedProduct[]>([]);
  const [attachmentsOpen, setAttachmentsOpen] = React.useState(false);
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = React.useState("");
  const [preparingPhoto, setPreparingPhoto] = React.useState(false);
  const [draggingImage, setDraggingImage] = React.useState(false);
  const [reference, setReference] = React.useState("");
  const [receipt, setReceipt] = React.useState<any>(null);
  const [revision, setRevision] = React.useState(0);
  const lock = React.useRef(false), activeThread = React.useRef(current), stickBottom = React.useRef(true), readMarker = React.useRef("");
  activeThread.current = current;
  const activeScreen = React.useRef(screen);
  activeScreen.current = screen;
  const scrollArea = React.useRef<HTMLDivElement>(null), fileInput = React.useRef<HTMLInputElement>(null), cameraInput = React.useRef<HTMLInputElement>(null), composer = React.useRef<HTMLTextAreaElement>(null), referenceDialog = React.useRef<HTMLDialogElement>(null);
  const pendingScroll = React.useRef<{ top: number; height: number } | null>(null);
  const photoPreparation = React.useRef(0);
  const api = React.useCallback(async (path: string, options: RequestInit = {}) => {
    const headers = guestToken ? { Authorization: `Bearer ${guestToken}` } : business ? { Authorization: `Bearer ${token}` } : consumerHeaders();
    const response = await fetch(appConfig.apiUrl + path, { ...options, headers: { ...headers, ...options.headers }, cache: "no-store" });
    const data = await response.json();
    if (response.status === 401 && guestToken) {
      clearGuestConsultationSession(current);
      throw new Error("El acceso a este chat invitado venció o ya no está disponible.");
    }
    if (!response.ok || !data.success) throw new Error(data.error || "No pudimos cargar tus mensajes.");
    return data;
  }, [business, guestToken, token, current]);
  const post = (path: string, body: any) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const setThread = (id?: string) => setParams({ ...embeddedParam, ...(id ? { id } : {}) });
  const refreshInbox = React.useCallback(async (signal?: AbortSignal) => {
    if (guestToken) return;
    const data = await api(prefix, { signal });
    if (!signal?.aborted) {
      const items = data.consultas || [];
      setInbox(items);
      onInboxChange?.(items);
    }
  }, [api, guestToken, onInboxChange, prefix]);
  const refreshThread = React.useCallback(async (signal?: AbortSignal) => {
    if (!current) return;
    const data = await api(`${prefix}/${encodeURIComponent(current)}`, { signal });
    if (signal?.aborted || activeThread.current !== current) return;
    setConversation((previous: any) => previous?.consulta.id === current ? { ...data, mensajes: mergeMessages(previous.mensajes, data.mensajes), anterior: previous.historyLoaded ? previous.anterior : data.anterior, historyLoaded: previous.historyLoaded } : data);
    setLoading(false);
    const message = data.mensajes.at(-1), marker = `${current}:${message?.id || ""}`;
    if (!document.hidden && activeScreen.current === "chat" && message && readMarker.current !== marker) {
      void api(`${prefix}/${current}/leida`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mensaje_id: message.id }), signal }).then(() => {
        if (!signal?.aborted && activeThread.current === current) {
          readMarker.current = marker;
          setInbox(items => { const next = items.map(item => item.id === current ? { ...item, no_leidos: 0 } : item); onInboxChange?.(next); return next; });
        }
      }).catch(() => {});
    }
  }, [api, onInboxChange, prefix, current]);
  React.useEffect(() => { const previous = document.title; document.title = `Mensajes | Turnits${appConfig.staging ? " TEST" : ""}`; return () => { document.title = previous; }; }, []);
  React.useEffect(() => {
    if (!requestedService || business || guestToken || !token) return;
    const controller = new AbortController();
    const open = async () => {
      const draft = readQuoteBookingDraft();
      if (draft?.serviceId === requestedService) {
        const dialingCodes: Record<string, string> = { AR: "+54", UY: "+598", CL: "+56", PY: "+595", BR: "+55", BO: "+591", PE: "+51", CO: "+57", MX: "+52", US: "+1", ES: "+34" };
        await api("/browse/perfil", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nombre_persona: draft.nombre,
            apellido: draft.apellido,
            telefono: `${dialingCodes[draft.countryCode] || "+54"}${draft.telefono}`,
          }),
          signal: controller.signal,
        });
      }
      const data = await api("/browse/consultas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ servicio_id: requestedService }), signal: controller.signal });
      if (!controller.signal.aborted) {
        if (readQuoteBookingDraft()?.serviceId === requestedService) clearQuoteBookingDraft();
        const next = new URLSearchParams(window.location.search);
        next.delete("servicio_id");
        next.set("id", data.id);
        setParams(next, { replace: true });
      }
    };
    void open().catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [requestedService, business, guestToken, api, setParams, token]);
  React.useEffect(() => { photoPreparation.current++; setPreparingPhoto(false); setConversation(null); setScreen("chat"); setText(!business ? availabilityInquiry(new URLSearchParams(window.location.search)) : ""); setError(""); setMembers([]); setMemberError(""); setDraft(emptyDraft()); setSelectedProducts([]); setAttachmentsOpen(false); setPendingFile(null); setDraggingImage(false); stickBottom.current = true; pendingScroll.current = null; }, [current, business]);
  React.useEffect(() => {
    if (!token) { setLoading(false); return; }
    const controller = new AbortController(); let pending = false;
    const load = async (initial = false) => {
      if (pending || (!initial && document.hidden)) return; pending = true;
      try { await Promise.all([...(guestToken ? [] : [refreshInbox(controller.signal)]), refreshThread(controller.signal)]); }
      catch (failure: any) { if (!controller.signal.aborted) setError(failure.message); }
      finally { pending = false; if (!controller.signal.aborted) setLoading(false); }
    };
    setLoading(true); void load(true);
    const timer = window.setInterval(() => void load(), 15000), visible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", visible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [guestToken, refreshInbox, refreshThread, revision, token]);
  React.useEffect(() => {
    if (!business || !conversation?.consulta) return;
    const controller = new AbortController(), consultation = conversation.consulta;
    fetch(`${appConfig.apiUrl}/equipo/${encodeURIComponent(consultation.slug)}?servicio_id=${encodeURIComponent(consultation.servicio_id)}`, { signal: controller.signal }).then(async response => {
      const data = await response.json(); if (!response.ok || !data.success) throw new Error("No pudimos cargar los profesionales. Volvé a intentar.");
      if (!controller.signal.aborted) { setMembers(data.equipo || []); setMemberError(""); }
    }).catch(failure => { if (!controller.signal.aborted) setMemberError(failure.message); });
    return () => controller.abort();
  }, [business, conversation?.consulta?.id, revision]);
  React.useLayoutEffect(() => {
    if (!scrollArea.current || screen !== "chat") return;
    if (pendingScroll.current) { const previous = pendingScroll.current; scrollArea.current.scrollTop = previous.top + scrollArea.current.scrollHeight - previous.height; pendingScroll.current = null; }
    else if (stickBottom.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [conversation?.mensajes?.length, current, screen]);
  React.useEffect(() => { if (composer.current) { composer.current.style.height = "0px"; composer.current.style.height = `${Math.min(100, Math.max(50, composer.current.scrollHeight))}px`; } }, [text, screen, current]);
  React.useEffect(() => {
    if (!pendingFile) { setPendingPreview(""); return; }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);
  const finishReferenceClose = useNativeDialogExit(() => setReference(""));
  React.useEffect(() => { if (reference && referenceDialog.current && !referenceDialog.current.open) referenceDialog.current.showModal(); }, [reference]);
  React.useEffect(() => {
    setReceipt(null);
    if (!current || screen !== "quote" || !conversation?.presupuestos?.some((item: any) => item.estado === "reservado")) return;
    const controller = new AbortController();
    api(`${prefix}/${current}/comprobante`, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setReceipt(data.turno); }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [current, screen, conversation?.presupuestos?.find((item: any) => item.estado === "reservado")?.turno_id, api, prefix]);
  const act = async (action: () => Promise<void>) => {
    if (lock.current) return; const origin = current; lock.current = true; setBusy(true); setError("");
    try { await action(); if (activeThread.current === origin) await Promise.all([refreshInbox(), refreshThread()]); }
    catch (failure: any) { if (activeThread.current === origin) setError(failure.message || "No pudimos completar la operación."); }
    finally { lock.current = false; setBusy(false); }
  };
  const activeQuote = conversation?.presupuestos?.find((item: any) => item.estado !== "reemplazado"), presented = quotePresentation(activeQuote, conversation?.consulta.titulo);
  const inboxParticipant = inbox.find(item => item.id === current);
  const quoteExpired = activeQuote && Date.parse(activeQuote.vence_at) <= Date.now(), participant = conversation?.interlocutor || { nombre: inboxParticipant?.interlocutor_nombre || inboxParticipant?.slug || "", foto_url: inboxParticipant?.foto_url || "" }, mine = business ? "negocio" : "cliente", canEdit = business && conversation?.consulta.estado === "abierta";
  const setField = (name: keyof Draft, value: string) => setDraft(previous => ({ ...previous, [name]: value }));
  const field = (name: keyof Draft) => ({ value: draft[name], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setField(name, event.target.value) });
  const productCatalogue = conversation?.productos_disponibles || [];
  const productsForProfessional = productCatalogue.filter((product: any) => !product.owner_equipo_id || product.owner_equipo_id === draft.equipo_id);
  const selectedProductRows = selectedProducts.map(selection => {
    const product = productCatalogue.find((item: any) => item.id === selection.id) || presented.products?.find((item: any) => item.id === selection.id);
    if (!product) return null;
    const available = productsForProfessional.some((item: any) => item.id === selection.id);
    return { ...product, ...selection, available, unitPrice: Number(product.precio ?? product.precio_unitario) || 0 };
  }).filter(Boolean) as Array<any>;
  const selectedProductsTotal = selectedProductRows.reduce((sum, product) => sum + product.unitPrice * product.cantidad, 0);
  const enterEditor = () => {
    if (!canEdit) { setScreen("quote"); return; }
    const previousProducts: SelectedProduct[] = activeQuote ? (presented.products || []).map((product: any) => ({ id: product.id, cantidad: product.cantidad })) : [];
    const previousProductsTotal = activeQuote ? (presented.products || []).reduce((sum: number, product: any) => sum + Number(product.precio || 0), 0) : 0;
    setSelectedProducts(previousProducts);
    setDraft({ servicio: activeQuote ? presented.service : conversation.servicio?.nombre || conversation.consulta.titulo, detalle: activeQuote ? presented.observation : "", total: activeQuote ? String(Math.max(0, Number(activeQuote.total) - previousProductsTotal)) : "", duracion: String(activeQuote?.duracion || conversation.servicio?.duracion || 60), equipo_id: activeQuote?.equipo_id || (members.length === 1 ? members[0].id : ""), fecha: activeQuote?.fecha || "", hora: activeQuote?.hora?.slice(0, 5) || "", vence_at: "" });
    setScreen("edit"); setError(""); setAttachmentsOpen(false);
  };
  const addPhoto = (file?: File | null) => {
    if (!file) return;
    setError("");
    if (file.size > 2097152 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Elegí una foto JPG, PNG o WebP de hasta 2 MB."); return; }
    setPendingFile(file);
    setAttachmentsOpen(false);
    const request = ++photoPreparation.current;
    if (file.size < 512 * 1024) { setPreparingPhoto(false); return; }
    setPreparingPhoto(true);
    void optimizeReference(file).then(optimized => {
      if (photoPreparation.current === request) setPendingFile(optimized);
    }).catch(() => {}).finally(() => {
      if (photoPreparation.current === request) setPreparingPhoto(false);
    });
  };
  const choosePhoto = (event: React.ChangeEvent<HTMLInputElement>) => { addPhoto(event.target.files?.[0]); event.target.value = ""; };
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const message = text.trim(), file = pendingFile, thread = current;
    if (lock.current || preparingPhoto || (!message && !file) || !thread) return;
    const temporaryId = `pending-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    const optimistic = { id: temporaryId, autor: mine, texto: message, referencia_url: file ? pendingPreview : "", created_at: new Date().toISOString(), pending: true };
    lock.current = true; setBusy(true); setError(""); setText(""); stickBottom.current = true;
    setConversation((previous: any) => previous?.consulta.id === thread ? { ...previous, mensajes: mergeMessages(previous.mensajes, [optimistic]) } : previous);
    void (async () => {
      try {
        let data;
        if (file) {
          const body = new FormData(); body.append("referencia", file); body.append("texto", message);
          data = await api(`${prefix}/${thread}/referencias`, { method: "POST", body });
        } else data = await post(`${prefix}/${thread}/mensajes`, { texto: message });
        if (activeThread.current !== thread) return;
        if (data.mensaje) {
          setConversation((previous: any) => previous?.consulta.id === thread ? { ...previous, mensajes: mergeMessages(previous.mensajes.filter((item: any) => item.id !== temporaryId), [{ ...data.mensaje, pending: false }]) } : previous);
          if (file && !data.mensaje.referencia_url) void refreshThread().catch(() => {});
        } else {
          await refreshThread();
          setConversation((previous: any) => previous?.consulta.id === thread ? { ...previous, mensajes: previous.mensajes.filter((item: any) => item.id !== temporaryId) } : previous);
        }
        if (file) setPendingFile(null);
        void refreshInbox().catch(() => {});
      } catch (failure: any) {
        if (activeThread.current === thread) {
          setConversation((previous: any) => previous?.consulta.id === thread ? { ...previous, mensajes: previous.mensajes.filter((item: any) => item.id !== temporaryId) } : previous);
          setText(message);
          setError(failure.message || "No pudimos enviar el mensaje.");
        }
      } finally {
        lock.current = false; setBusy(false);
      }
    })();
  };
  const imageFromTransfer = (transfer: DataTransfer) => Array.from(transfer.files).find(file => file.type.startsWith("image/")) || Array.from(transfer.items).filter(item => item.kind === "file" && item.type.startsWith("image/")).map(item => item.getAsFile()).find((file): file is File => !!file);
  const onPastePhoto = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = imageFromTransfer(event.clipboardData);
    if (file) { event.preventDefault(); addPhoto(file); }
  };
  const onDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (Array.from(event.dataTransfer.items).some(item => item.kind === "file" && item.type.startsWith("image/"))) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDraggingImage(true); }
  };
  const onDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDraggingImage(false);
  };
  const onDropPhoto = (event: React.DragEvent<HTMLElement>) => {
    const file = imageFromTransfer(event.dataTransfer);
    if (file) { event.preventDefault(); addPhoto(file); }
    setDraggingImage(false);
  };
  const submitQuote = (event: React.FormEvent) => { event.preventDefault(); void act(async () => {
    const member = draft.equipo_id || (members.length === 1 ? members[0].id : ""); if (!member) throw new Error("Elegí el profesional que va a realizar el servicio.");
    const expires = draft.vence_at ? new Date(`${draft.vence_at}:00-03:00`).toISOString() : defaultQuoteExpiry(draft.fecha, draft.hora); if (!expires) throw new Error("Elegí un día y horario futuros.");
    await post(`${prefix}/${current}/presupuestos`, { ...draft, productos: selectedProducts, sena: "0", equipo_id: member, vence_at: expires }); if (activeThread.current === current) { setScreen("chat"); stickBottom.current = true; }
  }); };
  const older = () => void act(async () => {
    if (!scrollArea.current) return; const position = { top: scrollArea.current.scrollTop, height: scrollArea.current.scrollHeight };
    const data = await api(`${prefix}/${current}?before=${conversation.anterior}`); if (activeThread.current !== current) return;
    pendingScroll.current = position; setConversation((previous: any) => ({ ...previous, anterior: data.anterior, mensajes: mergeMessages(data.mensajes, previous.mensajes), historyLoaded: true }));
  });
  const payQuote = () => void act(async () => {
    const data = await post(`${prefix}/${current}/pagar`, { presupuesto_id: activeQuote.id });
    const url = new URL(data.payment_url);
    if (url.protocol !== "https:" || !/(^|\.)mercadopago\.(com|com\.ar)$/.test(url.hostname)) throw Error("No pudimos abrir un enlace de pago seguro.");
    window.location.assign(url.href);
  });
  const inboxView = <section className="chat-inbox" aria-labelledby="chat-inbox-title"><div className="chat-inbox-heading"><h1 id="chat-inbox-title">Mensajes</h1>{embedded === "panel" && onExit && <BackButton className="chat-inbox-exit" aria-label="Volver al panel" onClick={onExit} />}</div>
    {error && <div className="chat-error" role="alert">{error}<button onClick={() => setRevision(value => value + 1)}>Reintentar</button></div>}
    {loading && !inbox.length && <InlineLoading label="Cargando mensajes…" />}
    {!loading && !inbox.length && !error && (embedded === "panel"
      ? <PanelEmptyState>Todavía no tenés mensajes. Tus consultas van a aparecer acá.</PanelEmptyState>
      : <p className="chat-empty">Todavía no tenés mensajes. Tus consultas van a aparecer acá.</p>)}
    <div className="chat-inbox-list">{inbox.map(item => <button className={`chat-inbox-item${Number(item.no_leidos) > 0 ? " unread" : ""}${item.id === current ? " active" : ""}`} key={item.id} onClick={() => setThread(item.id)} aria-label={`${item.interlocutor_nombre || item.slug}: ${messagePreview(item, business)}${Number(item.no_leidos) > 0 ? ", mensajes sin leer" : ""}`} aria-current={item.id === current ? "true" : undefined}><ChatAvatar name={item.interlocutor_nombre || item.slug} src={item.foto_url} /><span className="chat-inbox-copy"><strong>{item.interlocutor_nombre || item.slug}</strong><span>{messagePreview(item, business)}</span></span>{Number(item.no_leidos) > 0 && <span className="chat-unread-dot" aria-hidden="true" />}</button>)}</div>
  </section>;
  const Container = embedded ? "section" : "main";
  const threadView = current ? <section className={`chat-thread${draggingImage ? " chat-thread-dragging" : ""}`} aria-label="Conversación" onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDropPhoto}>
      <header className="chat-person"><ChatAvatar name={participant.nombre || "?"} src={participant.foto_url} /><h1>{participant.nombre || (loading ? "" : "Conversación")}</h1><div className="chat-person-actions">{business && conversation && <button className={`chat-tool${screen === "edit" ? " selected" : ""}`} type="button" disabled={busy} aria-label={screen === "edit" ? "Cerrar editor de presupuesto" : canEdit ? "Armar presupuesto" : "Ver presupuesto"} aria-pressed={screen === "edit"} onClick={() => screen === "edit" ? setScreen("chat") : enterEditor()}><ChatIcon name="tool" /></button>}<BackButton className="chat-back" disabled={busy} aria-label={screen === "chat" ? guestToken ? "Volver al negocio" : "Volver a mensajes" : "Volver al chat"} onClick={() => { if (screen === "chat") guestToken ? navigate(-1) : setThread(); else { setScreen("chat"); setError(""); } }} /></div></header>
      {error && <div className="chat-error" role="alert">{error}<button onClick={() => setRevision(value => value + 1)}>Reintentar</button></div>}
      {loading && !conversation && <InlineLoading label="Cargando conversación…" />}
      {conversation && screen === "chat" && <>
        {activeQuote && <div className="chat-quote-strip"><strong>{presented.service}</strong><button type="button" className={business && canEdit ? "provider" : ""} disabled={busy} onClick={() => business && canEdit ? enterEditor() : setScreen("quote")}>{business && canEdit ? "Editar Presupuesto" : "Ver Presupuesto"}</button></div>}
        <div className="chat-messages" ref={scrollArea} role="log" aria-label="Mensajes de la conversación" aria-relevant="additions" onScroll={() => { if (scrollArea.current) stickBottom.current = scrollArea.current.scrollHeight - scrollArea.current.scrollTop - scrollArea.current.clientHeight < 120; }}>
          {conversation.anterior && <button className="chat-history" disabled={busy} onClick={older}>Ver mensajes anteriores</button>}
          {!conversation.mensajes.length && <p className="chat-empty">{business ? "Cuando el cliente te cuente qué busca o comparta referencias, pueden acordar por acá el alcance, el precio, el tiempo y la disponibilidad." : `Contale al profesional qué estás buscando${conversation.servicio?.nombre ? ` para ${conversation.servicio.nombre}` : ""}. Podés describir tu idea y adjuntar fotos de referencia. Después acuerdan por acá el alcance, el precio, el tiempo y la fecha. Enviar el mensaje todavía no reserva un turno ni genera un cobro.`}</p>}
          {conversation.mensajes.map((message: any) => <article className={`chat-bubble ${message.autor === mine ? "mine" : "theirs"}${message.referencia_url ? " chat-photo-bubble" : ""}${message.pending ? " pending" : ""}`} key={message.id} aria-busy={message.pending || undefined} aria-label={`${message.autor === mine ? "Vos" : participant.nombre}, ${new Date(message.created_at).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}${message.pending ? ", enviando" : ""}`}>
            {message.texto && <p>{message.texto}</p>}{message.referencia_url && <button className="chat-reference" type="button" aria-label="Ampliar foto de referencia" onClick={() => setReference(message.referencia_url)}><img src={message.referencia_url} alt="Foto de referencia compartida" loading="lazy" onLoad={() => { if (stickBottom.current && scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight; }} /></button>}{message.pending && <small className="chat-message-status">Enviando…</small>}
          </article>)}
        </div>
        {conversation.consulta.estado !== "cerrada" ? <div className="chat-compose-area">
          {attachmentsOpen && <div className="chat-attachment-menu" aria-label="Adjuntar foto"><button type="button" disabled={busy} onClick={() => fileInput.current?.click()}><ChatIcon name="photo" />Elegir de la galería</button><button type="button" disabled={busy} onClick={() => cameraInput.current?.click()}><ChatIcon name="camera" />Tomar una foto</button><small>JPG, PNG o WebP · Hasta 2 MB. También podés pegar o arrastrar una imagen.</small></div>}
          {pendingFile && <div className="chat-pending-attachment"><img src={pendingPreview} alt="Vista previa de la foto adjunta" /><span><strong>{preparingPhoto ? "Optimizando imagen…" : "Foto lista para enviar"}</strong><small>{pendingFile.name}</small></span><button type="button" aria-label="Quitar foto adjunta" disabled={busy} onClick={() => { photoPreparation.current++; setPreparingPhoto(false); setPendingFile(null); }}><ChatIcon name="close" size={18} /></button></div>}
          <form className="chat-composer" onSubmit={send}><button className="chat-attach" type="button" aria-label="Adjuntar foto" aria-expanded={attachmentsOpen} disabled={busy || conversation.consulta.estado !== "abierta"} onClick={() => setAttachmentsOpen(value => !value)}><ChatIcon name="plus" size={25} /></button><textarea ref={composer} rows={1} aria-label="Escribe aqui..." placeholder="Escribe aqui..." maxLength={3000} value={text} onChange={event => setText(event.target.value)} onPaste={onPastePhoto} disabled={busy} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches) { event.preventDefault(); send(event); } }} /><button className="chat-send" type="submit" aria-label="Enviar mensaje" disabled={busy || preparingPhoto || (!text.trim() && !pendingFile)}><ChatIcon name="send" size={28} /></button><input className="chat-file-input" ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-label="Elegir foto de referencia" onChange={choosePhoto} /><input className="chat-file-input" ref={cameraInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" tabIndex={-1} aria-label="Tomar foto de referencia" onChange={choosePhoto} /></form>
        </div> : <p className="chat-closed">Esta consulta está cerrada.</p>}
        {draggingImage && <div className="chat-drop-overlay" aria-live="polite"><span><ChatIcon name="photo" size={28} />Soltá la imagen para adjuntarla</span></div>}
      </>}
      {conversation && screen === "edit" && <div className="chat-quote-scroll"><form className="chat-quote-form" onSubmit={submitQuote}>
        <div className="chat-quote-intro">{!activeQuote && <span className="chat-quote-kicker"><ChatIcon name="tool" size={16} />Nueva propuesta</span>}<h2>{activeQuote ? "Editar presupuesto" : "Armar presupuesto"}</h2><p>Definí el trabajo, la disponibilidad y los detalles para el cliente.</p></div>
        <section className="chat-quote-section"><div className="chat-quote-section-heading"><div><strong>Servicio</strong><small>Contá brevemente qué trabajo vas a realizar.</small></div></div><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="tag" size={15} />Nombre del servicio</span><input required minLength={2} maxLength={120} autoComplete="off" placeholder="Ej.: Tatuaje personalizado" {...field("servicio")} /></label>
          {members.length > 1 && <label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="users" size={15} />Profesional</span><select required {...field("equipo_id")}><option value="">Elegí un profesional</option>{members.map(member => <option key={member.id} value={member.id}>{member.nombre} {member.apellido || ""}</option>)}</select></label>}
        </section>
        {(productCatalogue.length > 0 || selectedProductRows.length > 0) && <section className="chat-quote-section"><div className="chat-quote-section-heading"><div><strong>Productos</strong><small>Sumá productos vinculados a este servicio.</small></div></div><div className="chat-quote-product-list">
          {productsForProfessional.map((product: any) => {
            const selected = selectedProducts.find(item => item.id === product.id);
            const unitPrice = Number(product.precio) || 0;
            const inputId = `quote-product-${product.id}`;
            return <div className={`chat-quote-product-option${selected ? " selected" : ""}`} key={product.id}>
              <label htmlFor={inputId} className="chat-quote-product-choice">
                <input id={inputId} type="checkbox" checked={!!selected} onChange={event => setSelectedProducts(previous => event.target.checked ? [...previous, { id: product.id, cantidad: 1 }] : previous.filter(item => item.id !== product.id))} />
                <span className={`chat-quote-product-check${selected ? " checked" : ""}`} aria-hidden="true">{selected && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>}</span>
                <img className="chat-quote-product-image" src={product.imagen_url || PRODUCT_IMAGE_PLACEHOLDER} alt={product.nombre} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }} />
                <span className="chat-quote-product-copy"><strong>{product.nombre}</strong><small>{money(unitPrice)} por unidad{selected ? ` · Subtotal ${money(unitPrice * selected.cantidad)}` : ""}</small></span>
              </label>
              {selected && <label className="chat-quote-product-quantity"><span>Cant.</span><input type="number" min="1" max="99" step="1" inputMode="numeric" aria-label={`Cantidad de ${product.nombre}`} value={selected.cantidad} onChange={event => { const cantidad = Math.min(99, Math.max(1, Number(event.target.value) || 1)); setSelectedProducts(previous => previous.map(item => item.id === product.id ? { ...item, cantidad } : item)); }} /></label>}
            </div>;
          })}
          {selectedProductRows.filter(product => !product.available).map(product => <div className="chat-quote-product-option unavailable selected" key={product.id}>
            <label htmlFor={`quote-product-${product.id}`} className="chat-quote-product-choice">
              <input id={`quote-product-${product.id}`} type="checkbox" checked onChange={() => setSelectedProducts(previous => previous.filter(item => item.id !== product.id))} />
              <span className="chat-quote-product-check checked" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg></span>
              <img className="chat-quote-product-image" src={product.imagen_url || PRODUCT_IMAGE_PLACEHOLDER} alt={product.nombre} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }} />
              <span className="chat-quote-product-copy"><strong>{product.nombre}</strong><small>No disponible para este profesional. Quitalo del presupuesto.</small></span>
            </label>
            <span className="chat-quote-product-price">{money(product.unitPrice)} por unidad</span>
          </div>)}
          {!productsForProfessional.length && !selectedProductRows.length && <p className="chat-quote-help">{members.length > 1 && !draft.equipo_id ? "Elegí un profesional para ver sus productos." : "No hay productos vinculados disponibles para este profesional."}</p>}
        </div></section>}
        <section className="chat-quote-section"><div className="chat-quote-section-heading"><div><strong>Disponibilidad</strong><small>Proponé un día y horario para el trabajo.</small></div></div><div className="chat-quote-row"><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="calendar" size={15} />Día</span><input required type="date" {...field("fecha")} onInput={event => setField("fecha", event.currentTarget.value)} /></label><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="clock" size={15} />Hora</span><input required type="time" {...field("hora")} onInput={event => setField("hora", event.currentTarget.value)} /></label></div><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="clock" size={15} />Duración estimada</span><span className="chat-quote-suffix-input"><input type="number" min="5" max="720" step="5" inputMode="numeric" {...field("duracion")} /><span>minutos</span></span></label></section>
        <section className="chat-quote-section"><div className="chat-quote-section-heading"><div><strong>Precio</strong><small>El cliente verá el valor antes de aceptar.</small></div></div><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="dollar" size={15} />Precio del trabajo</span><span className="chat-price-input"><span aria-hidden="true">$</span><input required type="number" min="0" max="100000000" step="0.01" inputMode="decimal" aria-label="Precio del trabajo" placeholder="0" {...field("total")} /></span></label>{selectedProducts.length > 0 && <div className="chat-quote-total-preview"><span>Trabajo + productos</span><strong>{money((Number(draft.total) || 0) + selectedProductsTotal)}</strong></div>}<p className="chat-quote-help">La seña y los medios de pago se administran desde la sección Pagos.</p></section>
        <section className="chat-quote-section"><div className="chat-quote-section-heading"><div><strong>Detalles para el cliente</strong><small>Agregá alcance, materiales o indicaciones.</small></div></div><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="align-left" size={15} />Aclaraciones <span className="chat-quote-optional">Opcional</span></span><textarea maxLength={2200} placeholder="Escribí qué incluye el presupuesto o cualquier detalle importante…" {...field("detalle")} /></label></section>
        {memberError && <p role="alert" className="chat-error">{memberError}</p>}
        <details className="chat-quote-options"><summary>Vencimiento del presupuesto</summary><label className="chat-quote-field"><span className="chat-quote-label"><ChatIcon name="calendar" size={15} />Fecha y hora límite (Argentina)</span><input type="datetime-local" {...field("vence_at")} onInput={event => setField("vence_at", event.currentTarget.value)} /></label><p>Si no elegís una fecha, se calculará automáticamente.</p></details>
        <div className="chat-quote-form-footer"><p>Enviar el presupuesto no confirma ni bloquea el turno.</p><button className="chat-quote-submit" disabled={busy || !members.length || !!memberError}>{busy ? "Enviando…" : activeQuote ? "Actualizar presupuesto" : "Enviar presupuesto"}</button></div>
      </form></div>}
{conversation && screen === "quote" && activeQuote && <div className="chat-quote-scroll"><section className="chat-quote-view" aria-label="Detalle del presupuesto"><h2>Presupuesto</h2><dl><dt>Servicio</dt><dd>{presented.service}</dd><div className="chat-quote-row"><div><dt>Día</dt><dd>{activeQuote.fecha.split("-").reverse().join("/")}</dd></div><div><dt>Hora</dt><dd>{activeQuote.hora.slice(0, 5)}</dd></div></div>{presented.products?.length > 0 && <><dt>Productos incluidos</dt><dd className="chat-quote-products-breakdown">{presented.products.map((product: any) => <span key={product.id}>{product.cantidad} × {product.nombre}<strong>{money(product.precio)}</strong></span>)}</dd></>}<dt>Precio total</dt><dd>{money(activeQuote.total)}</dd><dt>Observación</dt><dd className="chat-quote-observation">{presented.observation || "Sin observaciones adicionales."}</dd></dl>{activeQuote.estado === "aceptado" && conversation.pago_presupuesto?.habilitado && <dl className="chat-quote-payment"><dt>{conversation.pago_presupuesto.tipo === "sena" ? "Seña para reservar" : "Pago para reservar"}</dt><dd>{money(conversation.pago_presupuesto.importe)}</dd>{conversation.pago_presupuesto.saldo > 0 && <><dt>Saldo restante a pagar al profesional</dt><dd>{money(conversation.pago_presupuesto.saldo)}</dd></>}</dl>}<p className="chat-quote-note">{activeQuote.estado === "reservado" ? conversation.pagos?.some((payment: any) => payment.estado === "reservado") ? "Pago acreditado y turno reservado." : "Turno reservado. La confirmación de la reserva no acredita un pago." : quoteExpired ? "Este presupuesto venció. Pedí una nueva propuesta." : activeQuote.estado === "aceptado" && conversation.pago_online ? "Al pagar se confirma la reserva si el horario sigue disponible. Si se ocupó, el reintegro se procesa automáticamente." : activeQuote.estado === "aceptado" ? "Presupuesto aceptado. El horario se verifica nuevamente al confirmar la reserva." : "Aceptar no realiza un cobro ni bloquea el horario."}</p>{guestToken && activeQuote.estado === "propuesto" && !quoteExpired && <p className="chat-quote-note">Para aceptar y pagar un presupuesto vas a necesitar una cuenta de Turnits.</p>}{!business && !guestToken && activeQuote.estado === "propuesto" && !quoteExpired && <button className="chat-quote-submit" disabled={busy} onClick={() => act(async () => { await post(`${prefix}/${current}/aceptar`, { presupuesto_id: activeQuote.id }); })}>Aceptar Presupuesto</button>}{business && activeQuote.estado === "aceptado" && !quoteExpired && <button className="chat-quote-submit" disabled={busy} onClick={() => act(async () => { await post(`${prefix}/${current}/reservar`, { presupuesto_id: activeQuote.id }); })}>Marcar como reservado</button>}{!business && !guestToken && conversation.pago_online && activeQuote.estado === "aceptado" && !quoteExpired && !conversation.pagos?.length && <button className="chat-quote-submit chat-quote-pay" disabled={busy} onClick={payQuote}>{busy ? "Abriendo Mercado Pago…" : conversation.pago_presupuesto?.tipo === "sena" ? "Pagar seña con Mercado Pago" : "Pagar total con Mercado Pago"}</button>}{conversation.pagos?.map((payment: any, index: number) => <p className="chat-quote-note" role="status" key={index}>{payment.estado === "reintegro_pendiente" ? "No pudimos confirmar ese horario. El reintegro automático está pendiente; no vuelvas a pagar." : payment.estado === "reintegrado" ? "Pago reintegrado. Coordiná una nueva propuesta por chat." : "Pago acreditado y reserva confirmada."}</p>)}{receipt && <BookingReceipt turno={receipt} />}</section></div>}
    </section> : null;
  return <Container aria-label={embedded ? "Mensajes" : undefined} className={`consultations ${embedded ? `consultations-embedded consultations-embedded-${embedded}` : ""} ${current ? "consultations-thread" : "consultations-inbox"}${embedded === "panel" && current ? " chat-panel-has-thread" : ""}`}>{!embedded && <ChatHeader business={business} messagesOnly />}
    {!token ? guestAccessMissing ? <div className="chat-empty"><p>Por seguridad, este chat invitado solo se puede abrir desde el navegador donde lo iniciaste.</p><Link to="/browse">Volver al inicio</Link></div> : <div className="chat-empty"><p>Iniciá sesión para ver tus mensajes.</p><Link to={`/login?${new URLSearchParams({ tipo: business ? "negocio" : "usuario", volver: `/consultas${window.location.search}` })}`}>Iniciar sesión</Link></div> : embedded === "panel" ? <>
      {current ? <aside className="chat-panel-sidebar">{inboxView}</aside> : inboxView}
      {threadView || <div className="chat-panel-empty"><ChatIcon name="chat" size={34} /><strong>Tus conversaciones</strong><span>Elegí un chat para ver los mensajes y coordinar la consulta.</span></div>}
    </> : current ? threadView : inboxView}
    <dialog className="chat-reference-dialog" ref={referenceDialog} onClose={finishReferenceClose}><button type="button" className="chat-reference-close" aria-label="Cerrar foto" onClick={() => referenceDialog.current?.close()}><ChatIcon name="close" /></button>{reference && <img src={reference} alt="Foto de referencia ampliada" />}</dialog>
  </Container>;
}
