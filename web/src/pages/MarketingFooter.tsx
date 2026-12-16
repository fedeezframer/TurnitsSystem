import { Link } from "react-router"
import { appConfig } from "../config"

export function MarketingFooter() {
  return <footer className="tm-footer">
    <div className="tm-footer-inner">
      <div className="tm-footer-top">
        <div className="tm-footer-brand">
          <Link to="/landing-lab"><img src={appConfig.logoUrl} alt="Turnits" width={120} height={48} /></Link>
          <p>Gestión para negocios de servicios.</p>
        </div>
        <nav className="tm-footer-group" aria-label="Producto">
          <p>Producto</p>
          <Link to="/landing-lab">Conocé Turnits</Link>
          <Link to="/planes">Planes y precios</Link>
          <Link to="/login">Ingresar a mi cuenta</Link>
        </nav>
        <nav className="tm-footer-group tm-footer-social" aria-label="Soporte y redes">
          <p>Soporte y redes</p>
          <a href="https://api.whatsapp.com/send/?phone=5493512112007"><img src="/assets/site/turnits-social-whatsapp.svg" alt="" width={17} height={17} />Soporte por WhatsApp</a>
          <a href="https://www.instagram.com/fedenmartinez/?hl=en"><img src="/assets/site/turnits-social-instagram.svg" alt="" width={17} height={17} />Instagram</a>
          <a href="https://www.tiktok.com/@fedemartiinezzz"><img src="/assets/site/turnits-social-tiktok.svg" alt="" width={17} height={17} />TikTok</a>
        </nav>
      </div>
      <div className="tm-footer-bottom">
        <small>© {new Date().getFullYear()} Turnits</small>
        <nav aria-label="Información legal">
          <Link to="/terminos-y-condiciones">Términos y condiciones</Link>
          <Link to="/politica-de-privacidad">Política de privacidad</Link>
        </nav>
      </div>
    </div>
  </footer>
}
