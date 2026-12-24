import React, { useEffect } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"

const supportEmail = "federicomartinezcontacto@gmail.com"
const requestSubject = encodeURIComponent("Solicitud de eliminación de cuenta Turnits Negocios")

export default function AccountDeletion() {
    useEffect(() => {
        const previous = document.title
        document.title = "Turnits | Eliminar cuenta"
        return () => { document.title = previous }
    }, [])

    return <main className="app-page">
        <section className="app-card" aria-labelledby="account-deletion-title">
            <img className="app-brand" src={appConfig.logoUrl} alt="Turnits" />
            <h1 id="account-deletion-title">Eliminar cuenta de Turnits Negocios</h1>
            <p>Podés iniciar la eliminación desde la app en <strong>Mi cuenta → Mis datos → Eliminar cuenta</strong> y seguir la confirmación que aparece.</p>
            <p>Si no podés acceder a la app, escribinos desde el correo asociado a la cuenta para solicitar la eliminación. Incluí el nombre del negocio para que podamos identificarla.</p>
            <p><a className="app-button" href={`mailto:${supportEmail}?subject=${requestSubject}`}>Solicitar eliminación por correo</a></p>
            <p>No incluyas contraseñas, datos completos de tarjetas ni códigos de seguridad. Conservaremos únicamente la información que debamos guardar por obligaciones legales o seguridad, según la <Link to="/politica-de-privacidad#eliminacion-de-cuenta">Política de Privacidad</Link>.</p>
            <p>Cancelar un plan, desconectar Mercado Pago y eliminar la cuenta son acciones independientes.</p>
            <p><Link to="/">Volver a Turnits</Link></p>
        </section>
    </main>
}
