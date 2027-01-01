import * as React from "react";
import type { StoreContent, StoreCopyKey } from "../../shared/appearance.js";
import { storeCopyColor } from "../../shared/appearance.js";
import type { ThemeEditor_Tema } from "./common";
import { ImageDropzone, ImageRemoveButton } from "../../components/ImageDropzone";
import "./storefront-studio.css";
const BusinessLandingPreview = React.lazy(() => import("../../pages/BusinessLanding"));

const sections: { key: StoreCopyKey; label: string; placeholder: string; max: number }[] = [
  { key: "ofertas_titulo", label: "Ofertas", placeholder: "Oferta de último momento", max: 90 },
  { key: "promos_titulo", label: "Promociones", placeholder: "Promociones disponibles", max: 90 },
  { key: "servicios_titulo", label: "Servicios", placeholder: "Nuestros servicios", max: 90 },
  { key: "categorias_titulo", label: "Tipos de servicios", placeholder: "Tipos de servicios", max: 90 },
  { key: "disponibilidad_titulo", label: "Disponibilidad", placeholder: "Nuestra disponibilidad", max: 90 },
];

function StudioImage({ label, value, fallback, busy, onUpload, onRemove, logo = false }: {
  label: string; value?: string; fallback?: string; busy: boolean; onUpload: (file: File) => void; onRemove: () => void; logo?: boolean
}) {
  return <div className={"studio-image-control" + (logo ? " studio-logo-control" : "")}>
    <strong>{label}</strong>
    <ImageDropzone className="studio-image-thumb" label={label} busy={busy} onFile={onUpload}
      image={value || fallback} fit={logo ? "contain" : "cover"} />
    {value && <ImageRemoveButton label={`Quitar ${label.toLowerCase()}`} disabled={busy} onClick={onRemove} />}
  </div>;
}

export function StorefrontStudio({ api, slug, token, theme, onChange, onUploadState, readOnly = false }: {
  api: string; slug: string; token: string; theme: ThemeEditor_Tema;
  onChange: (content: StoreContent) => void; onUploadState: (busy: boolean) => void; readOnly?: boolean
}) {
  const content = theme.contenido_tienda || {};
  const latestContent = React.useRef(content);
  latestContent.current = content;
  const [tab, setTab] = React.useState<"portada" | "secciones" | "encabezado">("portada");
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [profile, setProfile] = React.useState<{ nombre?: string; descripcion?: string; banner_url?: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [scale, setScale] = React.useState(1);
  const viewport = React.useRef<HTMLDivElement>(null);
  const focusField = React.useRef("");
  const frameWidth = device === "desktop" ? 1100 : 390;
  const patch = (next: Partial<StoreContent>) => onChange({ ...latestContent.current, ...next });
  const textColor = (key: StoreCopyKey, label: string) => {
    const colors = content.colores_texto || {};
    const savedColor = colors[key];
    const effectiveColor = storeCopyColor(theme, key);
    const colorStatus = !savedColor ? "Automático" : savedColor.toLowerCase() !== effectiveColor.toLowerCase() ? "Ajustado al fondo" : "";
    return <div className="studio-text-color">
      <label className="studio-color-picker">
        <span className="studio-color-swatch" style={{ background: effectiveColor }}>
          <input type="color" value={savedColor || effectiveColor} onChange={event =>
            patch({ colores_texto: { ...latestContent.current.colores_texto, [key]: event.target.value } })} />
        </span>
        <span>Color de {label}<small>{effectiveColor.toUpperCase()}{colorStatus && " · " + colorStatus}</small></span>
      </label>
      {colors[key] && <button type="button" className="studio-text-button" onClick={() => {
        const next = { ...latestContent.current.colores_texto };
        delete next[key];
        patch({ colores_texto: next });
      }}>Restablecer</button>}
    </div>;
  };
  const selectField = (field: string) => {
        if (readOnly) return;
        if (field === "encabezado") { focusField.current = "encabezado"; setTab("encabezado"); }
        else if (field === "portada") { focusField.current = "portada_titulo"; setTab("portada"); }
        else if (sections.some(section => section.key === field)) {
          focusField.current = field; setTab("secciones");
        }
        window.requestAnimationFrame(() => {
          if (!focusField.current) return;
          const target = document.getElementById("studio-" + focusField.current);
          target?.focus(); target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          focusField.current = "";
        });
  };
  React.useEffect(() => {
    if (!focusField.current) return;
    const target = document.getElementById("studio-" + focusField.current);
    target?.focus(); target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    focusField.current = "";
  }, [tab]);
  React.useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const resize = () => {
      const nextScale = Math.max(.1, Math.min(1, node.clientWidth / frameWidth));
      setScale(nextScale);
    };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(node);
    return () => observer.disconnect();
  }, [frameWidth]);
  React.useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const load = (path: string) => fetch(api + path, { signal: controller.signal, cache: "no-store" }).then(response => response.json());
    const encoded = encodeURIComponent(slug);
    load("/perfil/" + encoded).then(data => { if (!controller.signal.aborted && data.success) setProfile(data.perfil); }).catch(() => {});
    return () => controller.abort();
  }, [api, slug]);
  const upload = async (file: File, apply: (url: string) => void) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError("Usá una imagen JPG, PNG o WebP de hasta 3 MB."); return;
    }
    setBusy(true); onUploadState(true); setError("");
    try {
      const body = new FormData(); body.append("foto", file);
      const response = await fetch(api + "/admin/perfil/" + encodeURIComponent(slug) + "/foto", {
        method: "POST", headers: { Authorization: "Bearer " + token }, body,
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.url) throw new Error(data.error || "No se pudo subir la imagen.");
      apply(data.url);
    } catch (e: any) { setError(e.message || "No se pudo subir la imagen."); }
    finally { setBusy(false); onUploadState(false); }
  };
  return <section className={"studio" + (readOnly ? " studio-readonly" : "")}>
    <div className="studio-heading"><div><h3>{readOnly ? "Vista previa de Origin" : "Editor visual de tienda"}</h3><p>{readOnly ? "Así se ve el perfil público incluido en tu plan Gratis." : "Editá imágenes y textos mientras ves los cambios en la tienda real."}</p></div>
      <span className="studio-live"><i /> Vista previa en vivo</span></div>
    <div className="studio-workspace">
      {!readOnly && <div className="studio-controls">
        <div className="studio-tabs" role="group" aria-label="Contenido de tienda">
          {([["portada", "Portada"], ["encabezado", "Encabezado"], ["secciones", "Secciones"]] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        {tab === "portada" && <div className="studio-fields studio-cover-fields">
          <label>Título principal<input id="studio-portada_titulo" maxLength={120} value={content.portada_titulo || ""} placeholder={profile?.nombre || "Usar nombre del negocio"} onChange={event => patch({ portada_titulo: event.target.value })} /></label>
          {textColor("portada_titulo", "título principal")}
          <label>Texto de portada<textarea maxLength={300} rows={3} value={content.portada_texto || ""} placeholder={profile?.descripcion || "Descripción del negocio"} onChange={event => patch({ portada_texto: event.target.value })} /></label>
          {textColor("portada_texto", "texto de portada")}
          <StudioImage label="Imagen de portada" value={content.portada_imagen} fallback={profile?.banner_url} busy={busy} onUpload={file => void upload(file, url => patch({ portada_imagen: url }))} onRemove={() => patch({ portada_imagen: "" })} />
        </div>}
        {tab === "encabezado" && <div id="studio-encabezado" className="studio-fields" tabIndex={-1}>
          <StudioImage logo label="Logo del encabezado" value={content.logo_encabezado} busy={busy}
            onUpload={file => void upload(file, url => patch({ logo_encabezado: url }))}
            onRemove={() => patch({ logo_encabezado: "" })} />
          <p className="studio-note">PNG, JPG o WebP de hasta 3 MB. Para un fondo transparente, usá PNG o WebP.</p>
        </div>}
        {tab === "secciones" && <div className="studio-fields">{sections.map(section =>
          <div className="studio-section-field" key={section.key}><label>{section.label}<input id={"studio-" + section.key} maxLength={section.max} value={section.key === "servicios_titulo" && /^m[aá]s\s+comprados$/i.test(content[section.key]?.trim() || "") ? "Nuestros servicios" : content[section.key] || ""} placeholder={section.placeholder}
            onChange={event => patch({ [section.key]: event.target.value })} /></label>{textColor(section.key, section.label.toLowerCase())}</div>)}</div>}
        {error && <p className="studio-error" role="alert">{error}</p>}
      </div>}
      <div className="studio-preview">
        <div className="studio-preview-toolbar"><strong>Vista previa</strong><div role="group" aria-label="Tamaño de pantalla">
          <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>Computadora</button>
          <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>Móvil</button>
        </div></div>
        <div className={"studio-viewport studio-viewport-" + device} ref={viewport}>
          {slug && <div className="studio-screen" style={{ width: frameWidth, zoom: scale }}>
            <React.Suspense fallback={<p className="studio-note">Cargando vista previa…</p>}>
              <BusinessLandingPreview preview={{ slug, theme, onFieldSelect: selectField }} />
            </React.Suspense>
          </div>}
        </div>
        <p className="studio-note">{readOnly ? "Podés recorrer tu tienda en computadora o móvil." : "Tocá una sección de la vista previa para editarla."}</p>
      </div>
    </div>
  </section>;
}
