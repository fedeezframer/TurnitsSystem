import React from "react";
import { appConfig } from "../config";
import reviewCalendar from "./review-calendar.webp";

export default function ReservationReview({ turnoId, slug, receiptToken, sessionToken }: {
  turnoId: string;
  slug: string;
  receiptToken: string;
  sessionToken?: string;
}) {
  const [rating, setRating] = React.useState(0);
  const [comment, setComment] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || saving) return;
    setSaving(true);
    setError("");
    try {
      const headers = new Headers({ "Content-Type": "application/json" });
      if (receiptToken) headers.set("x-receipt-token", receiptToken);
      else if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`);
      const response = await fetch(`${appConfig.apiUrl}/turnos/publico/${encodeURIComponent(turnoId)}/resena?slug=${encodeURIComponent(slug)}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ puntuacion: rating, comentario: comment }),
        referrerPolicy: "no-referrer",
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "No pudimos publicar la reseña. Volvé a intentar.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("No pudimos publicar la reseña. Volvé a intentar.");
    } finally {
      setSaving(false);
    }
  }

  if (submitted) return <div className="receipt-review receipt-review-thanks" role="status">
    <img src={reviewCalendar} width="560" height="560" alt="" />
    <h2>Gracias por dejar tu reseña</h2>
  </div>;

  return <form className="receipt-review" onSubmit={submit}>
    <h2>Dejá una reseña</h2>
    <p>Tu calificación y tu comentario serán públicos en la página del prestador.</p>
    <fieldset disabled={saving}>
      <legend>Calificación</legend>
      <div className="receipt-review-stars">
        {[1, 2, 3, 4, 5].map(value => <label key={value}>
          <input type="radio" name="reservation-rating" value={value} checked={rating === value} onChange={() => setRating(value)} required aria-label={`${value} ${value === 1 ? "estrella" : "estrellas"}`} />
          <span aria-hidden="true">{value <= rating ? "★" : "☆"}</span>
        </label>)}
      </div>
    </fieldset>
    <label htmlFor="reservation-review-comment">Comentario (opcional)</label>
    <textarea id="reservation-review-comment" rows={3} maxLength={1000} value={comment} onChange={event => setComment(event.target.value)} disabled={saving} />
    {error && <p className="receipt-error" role="alert">{error}</p>}
    <button type="submit" disabled={!rating || saving}>{saving ? "Publicando…" : "Publicar reseña"}</button>
  </form>;
}
