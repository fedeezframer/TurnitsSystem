import React from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import Form from "../migrated/public/ReprogramarTurno"
import "./Reschedule.css"
export default function Reschedule() {
  return <main className="rs-page">
    <header className="rs-brand">
      <Link to="/" aria-label="Turnits, inicio"><img src={appConfig.logoUrl} alt="Turnits" width={124} /></Link>
    </header>
    <Form baseUrl={appConfig.apiUrl} />
  </main>
}
