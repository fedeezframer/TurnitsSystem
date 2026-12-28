import * as React from "react";
import type { StoreContent } from "../../shared/appearance.js";
import type { ThemeEditor_Tema } from "./common";
import "./storefront-studio.css";

type Service = { id: string; nombre: string; imagen_url?: string | null; descripcion?: string };
type CopyKey = "portada_titulo" | "portada_texto" | "ofertas_titulo" | "promos_titulo" | "servicios_titulo" | "categorias_titulo" | "disponibilidad_titulo";
const sections: { key: CopyKey; label: string; placeholder: string; max: number }[] = [
  { key: "ofertas_titulo", label: "Ofertas", placeholder: "Oferta de último momento", max: 90 },
  { key: "promos_titulo", label: "Promociones", placeholder: "Promociones disponibles", max: 90 },
  { key: "servicios_titulo", label: "Servicios", placeholder: "Servicios más pedidos", max: 90 },
  { key: "categorias_titulo", label: "Tipos de servicios", placeholder: "Tipos de servicios", max: 90 },
  { key: "disponibilidad_titulo", label: "Disponibilidad", placeholder: "Nuestra disponibilidad", max: 90 },
];

function StudioImage({ label, value, fallback, busy, onUpload, onChange }: {
  label: string; value?: string; fallback?: string; busy: boolean; onUpload: (file: File) => void; onChange: (url: string) => void
}) {
  const [url, setUrl] = React.useState(value || "");
  const [error, setError] = React.useState("");
  React.useEffect(() => { setUrl(value || ""); setError(""); }, [value]);
  const applyUrl = () => {
    const next = url.trim();
    if (next && !/^https:\/\/[^\s]+$/i.test(next)) { setError("Usá un enlace HTTPS válido."); return; }
    setError(""); onChange(next);
  };
  return <div className="studio-image-control">
    <div className="studio-image-thumb">{value || fallback ? <img src={value || fallback} alt="" /> : <span>Imagen</span>}</div>
    <div className="studio-image-actions">
      <strong>{label}</strong>
      <label className="studio-upload"> {busy ? "Subiendo…" : "Subir imagen"}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ""; if (file) onUpload(file);
        }} />
      </label>
      {value && <button type="button" className="studio-text-button" onClick={() => onChange("")}>Quitar</button>}
    </div>
    <div className="studio-url"><input aria-label={"URL de " + label} type="url" value={url} placeholder="https://…" onChange={event => setUrl(event.target.value)} />
      <button type="button" onClick={applyUrl}>Aplicar</button></div>
    {error && <p className="studio-error" role="alert">{error}</p>}
  </div>;
}

export function StorefrontStudio({ api, slug, token, theme, onChange, onUploadState }: {
  api: string; slug: string; token: string; theme: ThemeEditor_Tema;
  onChange: (content: StoreContent) => void; onUploadState: (busy: boolean) => void
}) {
  const content = theme.contenido_tienda || {};
  const latestContent = React.useRef(content);
  latestContent.current = content;
  const [tab, setTab] = React.useState<"portada" | "secciones" | "servicios">("portada");
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [wide, setWide] = React.useState(false);
  const [profile, setProfile] = React.useState<{ nombre?: string; descripcion?: string; banner_url?: string } | null>(null);
  const [services, setServices] = React.useState<Service[]>([]);
  const [serviceId, setServiceId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [scale, setScale] = React.useState(1);
  const [frameHeight, setFrameHeight] = React.useState(660);
  const [frameReady, setFrameReady] = React.useState(false);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const viewport = React.useRef<HTMLDivElement>(null);
  const focusField = React.useRef("");
  const frameWidth = device === "desktop" ? 1100 : 390;
  const patch = (next: Partial<StoreContent>) => onChange({ ...latestContent.current, ...next });
  const send = React.useCallback(() => {
    frame.current?.contentWindow?.postMessage({ type: "turnits-store-preview", theme }, window.location.origin);
  }, [theme]);
  React.useEffect(() => { if (frameReady) send(); }, [send, frameReady]);
  React.useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "turnits-store-preview-ready") { setFrameReady(true); send(); }
      if (event.data?.type === "turnits-store-preview-field" && typeof event.data.field === "string") {
        const field = event.data.field as string;
        if (field === "portada") { focusField.current = "portada_titulo"; setTab("portada"); }
        else if (field.startsWith("servicio:")) {
          focusField.current = "servicio"; setServiceId(field.slice(9)); setTab("servicios");
        } else if (sections.some(section => section.key === field)) {
          focusField.current = field; setTab("secciones");
        }
        window.requestAnimationFrame(() => {
          if (!focusField.current) return;
          const target = document.getElementById("studio-" + focusField.current);
          target?.focus(); target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          focusField.current = "";
        });
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [send]);
  React.useEffect(() => {
    if (!focusField.current) return;
    const target = document.getElementById("studio-" + focusField.current);
    target?.focus(); target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    focusField.current = "";
  }, [tab, serviceId]);
  React.useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const resize = () => {
      const nextScale = Math.max(.1, Math.min(1, node.clientWidth / frameWidth));
      setScale(nextScale); setFrameHeight(node.clientHeight / nextScale);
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
    load("/servicios/" + encoded)
      .then(async data => {
        if (controller.signal.aborted || !data.success || !Array.isArray(data.servicios)) return;
        let team: { id: string }[] = [];
        try { team = (await load("/equipo/" + encoded)).equipo || []; } catch {}
        const extras = await Promise.all(team.map(member => load("/servicios/" + encoded + "?equipo_id=" + encodeURIComponent(member.id)).catch(() => ({ servicios: [] }))));
        if (controller.signal.aborted) return;
        const all = [...new Map<string, Service>([...data.servicios, ...extras.flatMap(item => item.servicios || [])].map((item: Service) => [item.id, item])).values()];
        setServices(all); setServiceId(previous => previous || all[0]?.id || "");
      }).catch(() => {});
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
  const service = services.find(item => item.id === serviceId);
  const serviceOverride = content.servicios?.[serviceId] || {};
  const patchService = (next: { titulo?: string; imagen?: string }) => {
    if (!serviceId) return;
    const current = latestContent.current;
    patch({ servicios: { ...current.servicios, [serviceId]: { ...current.servicios?.[serviceId], ...next } } });
  };
  return <section className="studio">
    <div className="studio-heading"><div><h3>Editor visual de tienda</h3><p>Editá imágenes y textos mientras ves los cambios en la tienda real.</p></div>
      <span className="studio-live"><i /> Vista previa en vivo</span></div>
    <div className={"studio-workspace" + (wide ? " is-wide" : "")}>
      <div className="studio-controls">
        <div className="studio-tabs" role="group" aria-label="Contenido de tienda">
          {([["portada", "Portada"], ["secciones", "Secciones"], ["servicios", "Servicios"]] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        {tab === "portada" && <div className="studio-fields">
          <label>Título principal<input id="studio-portada_titulo" maxLength={120} value={content.portada_titulo || ""} placeholder={profile?.nombre || "Usar nombre del negocio"} onChange={event => patch({ portada_titulo: event.target.value })} /></label>
          <label>Texto de portada<textarea maxLength={300} rows={3} value={content.portada_texto || ""} placeholder={profile?.descripcion || "Descripción del negocio"} onChange={event => patch({ portada_texto: event.target.value })} /></label>
          <StudioImage label="Imagen de portada" value={content.portada_imagen} fallback={profile?.banner_url} busy={busy} onUpload={file => void upload(file, url => patch({ portada_imagen: url }))} onChange={url => patch({ portada_imagen: url })} />
        </div>}
        {tab === "secciones" && <div className="studio-fields">{sections.map(section =>
          <label key={section.key}>{section.label}<input id={"studio-" + section.key} maxLength={section.max} value={content[section.key] || ""} placeholder={section.placeholder}
            onChange={event => patch({ [section.key]: event.target.value })} /></label>)}</div>}
        {tab === "servicios" && <div className="studio-fields">
          {services.length ? <>
            <label>Servicio<select id="studio-servicio" value={serviceId} onChange={event => setServiceId(event.target.value)}>
              {services.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
            {service && <>
              <label>Nombre visible<input maxLength={100} value={serviceOverride.titulo || ""} placeholder={service.nombre} onChange={event => patchService({ titulo: event.target.value })} /></label>
              <StudioImage key={serviceId} label="Imagen del servicio" value={serviceOverride.imagen} busy={busy}
                fallback={service.imagen_url || service.descripcion?.match(/^\[img:(.*?)\]/s)?.[1]}
                onUpload={file => void upload(file, url => patchService({ imagen: url }))} onChange={url => patchService({ imagen: url })} />
            </>}
            <p className="studio-note">Estos cambios se muestran en la tienda. El servicio y su precio en la agenda se mantienen.</p>
          </> : <p className="studio-note">No hay servicios disponibles para editar.</p>}
        </div>}
        {error && <p className="studio-error" role="alert">{error}</p>}
        <p className="studio-note">Los cambios se publican al guardar desde el panel.</p>
      </div>
      <div className="studio-preview">
        <div className="studio-preview-toolbar"><strong>Vista previa</strong><div role="group" aria-label="Tamaño de pantalla">
          <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>Computadora</button>
          <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>Móvil</button>
        </div><button type="button" className="studio-expand" aria-pressed={wide} onClick={() => setWide(value => !value)}>{wide ? "Reducir" : "Ampliar"}</button></div>
        <div className={"studio-viewport studio-viewport-" + device} ref={viewport}>
          {slug && <iframe ref={frame} title="Vista previa de la tienda" src={"/" + encodeURIComponent(slug) + "?turnits_preview=1"}
            onLoad={() => { setFrameReady(true); send(); }}
            style={{ width: frameWidth, height: frameHeight, transform: "scale(" + scale + ")" }} />}
        </div>
        <p className="studio-note">Tocá una sección de la vista previa para editarla.</p>
      </div>
    </div>
  </section>;
}
