import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { BackButton } from "./BackButton"
import { useOverlayScrollLock } from "./useOverlayScrollLock"
import "./PublicationDialog.css"

export type Publication = {
  url: string
  description: string
  post?: { servicio_id?: string; servicio_nombre?: string }
}
export type PublicationReview = {
  id: string
  nombre: string
  comentario?: string
  puntuacion: number
}

const reasons = [
  ["inapropiado", "Contenido inapropiado"],
  ["privacidad", "Privacidad o uso de una imagen sin permiso"],
  ["enganoso", "Contenido engañoso o spam"],
  ["otro", "Otro motivo"],
]

async function reportPublication(api: string, slug: string, photo: string, reason: string) {
  const response = await fetch(`${api.replace(/\/$/, "")}/perfil/${encodeURIComponent(slug)}/publicaciones/reportes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ foto: photo, motivo: reason }),
  })
  if (!response.ok) throw new Error("No se pudo registrar el reporte.")
}

export function usePublicationBlock(slug: string) {
  const key = `turnits-blocked-publications:${slug}`
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  let blocked = changed[key] ?? false
  if (!(key in changed)) {
    try { blocked = localStorage.getItem(key) === "1" } catch { /* Storage may be unavailable. */ }
  }
  function setBlocked(value: boolean) {
    try { if (value) localStorage.setItem(key, "1"); else localStorage.removeItem(key) } catch { /* Keep the choice for this visit. */ }
    setChanged(previous => ({ ...previous, [key]: value }))
  }
  return { blocked, setBlocked }
}

export function PublicationDialog({ publication, author, serviceName, api, slug, onBlock, onClose }: {
  publication: Publication
  author: string
  serviceName?: string
  api: string
  slug: string
  onBlock: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const moderation = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState<"menu" | "report" | "block" | null>(null)
  const [reason, setReason] = useState("")
  const [status, setStatus] = useState<"sending" | "sent" | "failed" | null>(null)
  useOverlayScrollLock(true, dialog, scroller)
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  const moderationOpen = view !== null
  useOverlayScrollLock(moderationOpen, moderation)
  useLayoutEffect(() => {
    if (!moderationOpen) return
    const element = moderation.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [moderationOpen])

  const serviceId = publication.post?.servicio_id
  const [reviews, setReviews] = useState<PublicationReview[] | "error" | null>(null)
  useEffect(() => {
    if (!serviceId) return
    const controller = new AbortController()
    const query = new URLSearchParams({ servicio_id: serviceId })
    fetch(`${api.replace(/\/$/, "")}/perfil/${encodeURIComponent(slug)}/resenas?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Array.isArray(data.resenas)) throw new Error()
        if (!controller.signal.aborted) setReviews(data.resenas)
      })
      .catch(() => { if (!controller.signal.aborted) setReviews("error") })
    return () => controller.abort()
  }, [api, slug, serviceId])

  return createPortal(
    <>
      <dialog ref={dialog} className="publication-dialog" aria-label={`Publicación de ${author}`}
        onCancel={event => { event.preventDefault(); onClose() }}
        onClick={event => { if (event.target === event.currentTarget) onClose() }}>
        <div className="publication-dialog-layout">
          <div className="publication-dialog-image">
            <img src={publication.url} alt={publication.description || `Publicación de ${author}`} />
          </div>
          <div className="publication-dialog-details" ref={scroller}>
            <header className="publication-dialog-header">
              <div><h2>{author}</h2>{serviceName && <span>{serviceName}</span>}</div>
              <div className="publication-dialog-actions">
                <button type="button" className="publication-dialog-more" aria-label="Opciones de la publicación" aria-haspopup="dialog" aria-expanded={moderationOpen} onClick={() => setView("menu")}>
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="19" cy="12" r="1.8" />
                  </svg>
                </button>
                <BackButton aria-label="Cerrar publicación" onClick={onClose} autoFocus />
              </div>
            </header>
            {publication.description && <p className="publication-dialog-description">{publication.description}</p>}
            <section className="publication-dialog-reviews">
              <h3>Reseñas del servicio</h3>
              {Array.isArray(reviews) && reviews.length > 0 ? reviews.map(review => <article key={review.id}>
                <strong>{review.nombre}</strong>
                <div aria-label={`${review.puntuacion} de 5 estrellas`}>{Array.from({ length: 5 }, (_, index) => index < review.puntuacion ? "★" : "☆").join("")}</div>
                {review.comentario && <p>{review.comentario}</p>}
              </article>) : <p role="status">{!serviceId ? "Esta publicación no tiene un servicio vinculado." : reviews === null ? "Cargando reseñas…" : reviews === "error" ? "No pudimos cargar las reseñas." : "Todavía no hay reseñas para este servicio."}</p>}
            </section>
          </div>
        </div>
      </dialog>
      {moderationOpen && <dialog
        ref={moderation}
        className="publication-moderation-dialog"
        aria-labelledby="publication-moderation-title"
        onCancel={event => { event.preventDefault(); setView(null) }}
        onClick={event => { if (event.target === event.currentTarget) setView(null) }}
      >
        <div className="publication-moderation-body">
          <h2 id="publication-moderation-title">{view === "report" ? "Reportar publicación" : view === "block" ? "Bloquear al autor" : "Opciones de la publicación"}</h2>
          {view === "menu" && <div className="publication-dialog-options">
            <button type="button" autoFocus onClick={() => setView("report")}>Reportar publicación</button>
            <button type="button" onClick={() => setView("block")}>Bloquear al autor</button>
          </div>}
          {view === "report" && <form className="publication-dialog-options" onSubmit={async event => {
            event.preventDefault()
            if (!reason || status === "sending" || status === "sent") return
            setStatus("sending")
            try { await reportPublication(api, slug, publication.url, reason); setStatus("sent") } catch { setStatus("failed") }
          }}>
            {status === "sent" ? <p role="status">Recibimos tu reporte.</p> : <>
              <label>Motivo<select autoFocus required value={reason} onChange={event => setReason(event.target.value)}>
                <option value="">Elegí un motivo</option>
                {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <button type="submit" disabled={!reason || status === "sending"}>{status === "sending" ? "Enviando…" : "Enviar reporte"}</button>
              {status === "failed" && <p role="alert">No pudimos enviar el reporte. Volvé a intentar.</p>}
            </>}
            <button type="button" onClick={() => setView(null)}>Volver a la publicación</button>
          </form>}
          {view === "block" && <div className="publication-dialog-options">
            <p>Dejarás de ver las publicaciones de {author} en este navegador.</p>
            <button type="button" onClick={onBlock}>Confirmar bloqueo</button>
            <button type="button" autoFocus onClick={() => setView(null)}>Cancelar</button>
          </div>}
          {view === "menu" && <button className="publication-moderation-close" type="button" onClick={() => setView(null)}>Cancelar</button>}
        </div>
      </dialog>}
    </>, document.body
  )
}
