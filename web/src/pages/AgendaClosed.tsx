import "./AgendaClosed.css"

export default function AgendaClosed() {
  return <main className="agenda-closed" aria-labelledby="agenda-closed-title">
    <div>
      <div className="agenda-closed-art">
        <img src="/assets/agenda-cerrada.png" alt="" width="1536" height="1024" />
      </div>
      <h1 id="agenda-closed-title">Cerrado temporalmente</h1>
      <p>Esta agenda está pausada</p>
    </div>
  </main>
}
