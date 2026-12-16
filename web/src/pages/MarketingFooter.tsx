import { Link } from "react-router"
import { SocialIcon } from "../components/SocialIcon"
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
          <a href="https://api.whatsapp.com/send/?phone=5493512112007"><SocialIcon name="whatsapp" />Soporte por WhatsApp</a>
          <a href="https://www.instagram.com/fedenmartinez/?hl=en"><SocialIcon name="instagram" />Instagram</a>
          <a href="https://www.tiktok.com/@fedemartiinezzz"><SocialIcon name="tiktok" />TikTok</a>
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
