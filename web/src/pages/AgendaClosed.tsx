import "./AgendaClosed.css"

export default function AgendaClosed() {
  return <AgendaStatus image="agenda-cerrada-transparente.png" title="Cerrado temporalmente" description="Esta agenda está pausada" />
}

export function MissingPage() {
  return <AgendaStatus image="agenda-no-encontrada-transparente.png" title="No se encontró" description="Intentá de nuevo o buscá otro negocio." />
}

function AgendaStatus({ image, title, description }: { image: string; title: string; description: string }) {
  return <main className="agenda-closed" aria-labelledby="agenda-status-title">
    <div>
      <div className="agenda-closed-art">
        <img src={`/assets/${image}`} alt="" width="1536" height="1024" />
      </div>
      <h1 id="agenda-status-title">{title}</h1>
      <p>{description}</p>
    </div>
  </main>
}
