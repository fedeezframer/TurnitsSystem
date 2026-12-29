import LoadingRunner from "../../components/LoadingRunner"
import * as React from "react";
import { appConfig } from "../../config";
import {
  ThemeEditor_cardBase,
  ThemeEditor_Tema,
  ThemeEditor_getSlug,
  ThemeEditor_getToken,
  ThemeEditor_TEMA_DEFAULT,
  TurnitsResolveAccountPlan,
  ThemeEditor_temaCompleto,
  TurnitsGlobalSaveManager_get,
  TurnitsLockedStyle,
} from "./common";
import { TurnitsPlanRequirement } from "./shared";
import { UploadPlaceholderIcon } from "./inicio";
import { useQuoteMode } from "../../shared/agenda-mode";
import {
  CARD_SHAPES,
  DEFAULT_BOOKING_THEME,
  STORE_TEMPLATES,
  STORE_VARIANTS,
  STORE_FONTS,
  storeVariables,
  storeSectionOrder,
  type StoreSection,
  appearanceChanges,
} from "../../shared/appearance.js";
import "./temas.css";
import "../../shared/store-fonts.css";
import { StorefrontStudio } from "./StorefrontStudio";

type CoverService = {id:string; nombre:string; precio:number; orden?:number; imagen_url?:string|null; descripcion?:string|null}
type CoverProfile = {nombre?:string; descripcion?:string; categoria?:string; banner_url?:string|null; foto_perfil_url?:string|null;
  fotos?:string[]; publicaciones?:Record<string,{servicio_id?:string}>}
type CoverData = {slug:string; profile?:CoverProfile; businessName?:string; businessLogo?:string; services:CoverService[]}

// These are the same public records the storefront uses. Load once for the
// three thumbnails, without writing any business settings or blocking Studio.
function useCoverData(api:string, slug:string, active:boolean) {
  const [data,setData] = React.useState<CoverData|null>(null)
  React.useEffect(()=>{
    if (!active || !slug) return
    const encoded=encodeURIComponent(slug)
    let controller:AbortController|undefined
    const load=async()=>{
      controller?.abort()
      const request=new AbortController()
      controller=request
      const get=async(path:string)=>{
        try {
          const res=await fetch(api+path,{signal:request.signal,cache:"no-store"})
          const result=await res.json()
          return res.ok&&result?.success ? result : {}
        } catch { return {} }
      }
      const [profileResult,serviceResult,teamResult,businessResult]=await Promise.all([
        get("/perfil/"+encoded),get("/servicios/"+encoded),get("/equipo/"+encoded),get("/negocio/"+encoded)
      ])
      if(request.signal.aborted)return
      const members=Array.isArray(teamResult.equipo)?teamResult.equipo:[]
      const memberServices=await Promise.all(members.filter((member:{id?:string}|null)=>!!member?.id).map((member:{id:string})=>
        get("/servicios/"+encoded+"?equipo_id="+encodeURIComponent(member.id))))
      if(request.signal.aborted)return
      const serviceRows=(value:unknown):CoverService[]=>Array.isArray(value)?value:[]
      const services=[...new Map<string,CoverService>([...serviceRows(serviceResult.servicios),...memberServices.flatMap(result=>serviceRows(result.servicios))]
        .filter((service:CoverService)=>!!service?.id&&typeof service.nombre==="string").map((service:CoverService)=>[service.id,service])).values()]
        .sort((a,b)=>(Number(a.orden)||0)-(Number(b.orden)||0)||a.nombre.localeCompare(b.nombre,"es"))
      setData({slug,profile:profileResult.perfil||undefined,businessName:businessResult.negocio?.business_name,businessLogo:businessResult.negocio?.logo_url,services})
    }
    void load()
    const onSaved=(event:Event)=>{
      const section=(event as CustomEvent).detail?.section
      if(["perfil","servicios","equipo"].includes(section))void load()
    }
    window.addEventListener("turnits_global_saved",onSaved)
    return ()=>{controller?.abort();window.removeEventListener("turnits_global_saved",onSaved)}
  },[api,slug,active])
  return data?.slug===slug?data:null
}

type ImageSource = string|null|undefined
function CoverImage({sources,className,fallback=null}: {sources:ImageSource[];className?:string;fallback?:React.ReactNode}) {
  const [failed,setFailed]=React.useState<string[]>([])
  const src=sources.find((value):value is string=>typeof value==="string"&&!!value.trim()&&!failed.includes(value))
  return src ? <img key={src} className={className} src={src} alt="" loading="lazy" decoding="async"
    onError={()=>setFailed(previous=>previous.includes(src)?previous:[...previous,src])}/> : <>{fallback}</>
}

// A condensed storefront with the business's own images and text. Decorative
// artwork is deliberately kept behind each photo as its independent fallback.
function StoreTemplateCover({ template, theme, data }: {
  template: NonNullable<ThemeEditor_Tema["plantilla_tienda"]>
  theme: ThemeEditor_Tema
  data:CoverData|null
}) {
  const origin=template==="original",thurn=template==="catalogo"
  const content=theme.contenido_tienda
  const profile=data?.profile
  const works=Array.isArray(profile?.fotos)?profile.fotos.filter(url=>typeof url==="string"&&!!url):[]
  const services=data?.services||[]
  const serviceSources=(service:CoverService)=>[
    content?.servicios?.[service.id]?.imagen,service.imagen_url,service.descripcion?.match(/^\[img:(.*?)\]/s)?.[1],
    ...works.filter(url=>profile?.publicaciones?.[url]?.servicio_id===service.id)
  ]
  const heroSources=[content?.portada_imagen,profile?.banner_url,...(origin?[]:[...works,...services.flatMap(serviceSources)])]
  const name=profile?.nombre||data?.businessName||"Estudio Norte"
  const tagline=profile?.descripcion||profile?.categoria||""
  const title=content?.portada_titulo||(!origin&&tagline&&tagline.length<=85?tagline:name)
  const subtitle=content?.portada_texto||(origin?tagline:template==="minimals"&&tagline!==title?tagline:profile?.categoria)||"Tu momento, a tu ritmo."
  const copy=<span className="te-cover-copy"><strong>{title}</strong><small>{subtitle}</small><span className="te-cover-cta">Reservar</span></span>
  const photo=<span className="te-cover-photo"><span className="te-cover-architecture"/><span className="te-cover-furniture"/><CoverImage sources={heroSources}/></span>
  const count=origin?3:2
  const fallbackNames=["Corte clásico","Cuidado personal","Estilo"]
  const cards=Array.from({length:count},(_,i)=>services[i]||null)
  return <span aria-hidden="true" className={"te-template-cover te-cover-"+template+" store-font-"+(theme.fuente_tienda||"suave")} style={storeVariables(undefined,theme) as React.CSSProperties}>
    <span className="te-cover-header"><CoverImage className="te-cover-wordmark" sources={[content?.logo_encabezado]} fallback={<strong>{data?.profile?.nombre||data?.businessName||"NORTE."}</strong>}/><span className="te-cover-header-button">Reservar</span></span>
    <span className="te-cover-hero">
      {thurn?<>{photo}{copy}</>:origin?<>{photo}<span className="te-cover-avatar"><CoverImage sources={[profile?.foto_perfil_url,data?.businessLogo]} fallback={name.slice(0,1).toUpperCase()}/></span>{copy}</>:<>{copy}{photo}</>}
    </span>
    <span className="te-cover-body">
      <strong className="te-cover-title">{origin?"Servicios":"Nuestros servicios"}</strong>
      {!origin&&<small className="te-cover-subtitle">Explorá el catálogo</small>}
      <span className="te-cover-cards">{cards.map((service,i)=>{
        const label=service?(content?.servicios?.[service.id]?.titulo||service.nombre):fallbackNames[i]
        return <span className="te-cover-card" key={service?.id||"demo-"+i}>
          <span className={"te-cover-card-art te-cover-art-"+i}><i/><i/>{service&&<CoverImage sources={serviceSources(service)}/>}</span>
          <span className="te-cover-card-details"><span>{label}</span><b>{service?"$"+Number(service.precio||0).toLocaleString("es-AR",{maximumFractionDigits:2}):"$18.000"} <i>→</i></b></span>
        </span>
      })}</span>
    </span>
  </span>
}

type DistributionGroup = "offers" | "featured" | "categories" | "catalog" | "availability" | "works" | "memberships" | "reviews"
const distributionGroups: Partial<Record<StoreSection,DistributionGroup>> = {
  offers:"offers", promotions:"offers", featured:"featured", categories:"categories",
  services:"catalog", products:"catalog", availability:"availability", works:"works", memberships:"memberships", reviews:"reviews"
}
const distributionLabels: Record<DistributionGroup,string> = {
  offers:"Ofertas", featured:"Más comprados", categories:"Categorías", catalog:"Catálogo",
  availability:"Disponibilidad", works:"Publicaciones", memberships:"Suscripciones", reviews:"Reseñas"
}
function StoreDistributionPreview({ variant, theme }: {
  variant: NonNullable<ThemeEditor_Tema["variante_tienda"]>; theme:ThemeEditor_Tema
}) {
  const groups = [...new Set(storeSectionOrder(variant).map(key=>distributionGroups[key]).filter((key):key is DistributionGroup=>!!key))]
  return <span className="te-distribution-preview" aria-hidden="true" style={storeVariables(variant,theme) as React.CSSProperties}>
    <span className="te-distribution-cover"><span/><b>Portada</b><span/></span>
    {groups.slice(0,3).map((group,index)=><span className="te-distribution-block" data-section={group} key={group}>
      <span className={"te-distribution-icon te-distribution-"+group}><i/><i/><i/></span>
      <b>{distributionLabels[group]}</b><small>{String(index+1).padStart(2,"0")}</small>
    </span>)}
    <span className="te-distribution-tail">Resto de las secciones</span>
  </span>
}

function ThemeEditor({
  baseUrl = appConfig.apiUrl,
  accentColor = "#197128",
  style,
  quoteMode: quoteModeProp,
}: {
  baseUrl?: string;
  accentColor?: string;
  style?: React.CSSProperties;
  quoteMode?: boolean;
}) {
  const api = baseUrl.replace(/\/+$/, "");
  const detectedQuoteMode = useQuoteMode(baseUrl);
  const quoteMode = quoteModeProp ?? detectedQuoteMode;
  const [loading, setLoading] = React.useState(true),
    [enabled, setEnabled] = React.useState(false),
    [tema, setTema] = React.useState<ThemeEditor_Tema>(
      ThemeEditor_TEMA_DEFAULT,
    ),
    [error, setError] = React.useState("");
  const coverData=useCoverData(api,ThemeEditor_getSlug(),!quoteMode&&!loading&&!error);

  React.useEffect(() => {
    let alive = true,
      tries = 0,
      timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      const slug = ThemeEditor_getSlug(),
        token = ThemeEditor_getToken();
      if (!slug || !token) {
        if (++tries < 10) timer = setTimeout(load, 300);
        else if (alive) {
          setLoading(false);
          setError("Iniciá sesión para editar la apariencia.");
        }
        return;
      }
      try {
        const r = await fetch(`${api}/admin/tema/${slug}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (r.status === 401) {
          if (alive) {
            setError("Sesión expirada");
            setLoading(false);
          }
          return;
        }
        const d = await r.json();
        if (!r.ok || !d.success)
          throw new Error(d.error || "No se pudo cargar la apariencia.");
        const plan = await TurnitsResolveAccountPlan(api, slug, token, d);
        if (!alive) return;
        const full = ThemeEditor_temaCompleto(d.tema);
        setEnabled(["basico", "premium"].includes(plan));
        const manager = TurnitsGlobalSaveManager_get();
        manager?.setBaseline("tema", full);
        const pending = manager?.getPending("tema");
        setTema(
          pending ? ThemeEditor_temaCompleto({ ...full, ...pending }) : full,
        );
        setLoading(false);
      } catch (e: any) {
        if (!alive) return;
        if (++tries < 3) timer = setTimeout(load, 300);
        else {
          setLoading(false);
          setError(e.message || "No se pudo cargar la apariencia.");
        }
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api]);

  React.useEffect(() => {
    if (loading || !enabled) return;
    TurnitsGlobalSaveManager_get()?.markDirty("tema", tema);
  }, [tema, loading, enabled]);
  React.useEffect(() => {
    const onSaved = (e: any) => {
      if (e.detail?.section !== "tema") return;
      const full = ThemeEditor_temaCompleto(e.detail.data);
      setTema(
        ThemeEditor_temaCompleto(
          TurnitsGlobalSaveManager_get()?.getPending("tema") || full,
        ),
      );
    };
    window.addEventListener("turnits_global_saved", onSaved);
    return () => window.removeEventListener("turnits_global_saved", onSaved);
  }, []);

  const update = (values: Partial<ThemeEditor_Tema>) => {
    setTema((t) => ({ ...t, ...values }));
  };

  if (loading)
    return (
      <LoadingRunner card label="Cargando apariencia…" />
    );
  if (error && !enabled)
    return (
      <div style={{ ...ThemeEditor_cardBase, ...style }}>
        <p role="alert" className="te-error">
          {error}
        </p>
        <button
          type="button"
          className="te-button"
          onClick={() => window.location.reload()}
        >
          Volver a cargar
        </button>
      </div>
    );
  const template = enabled ? (tema.plantilla_tienda || "original") : "original";
  const accent = /^#[\da-f]{6}$/i.test(tema.primario)
    ? tema.primario
    : accentColor;
  return (
    <div
      className="te-editor"
      style={
        {
          ...ThemeEditor_cardBase,
          ...style,
          height: "auto",
          "--te-accent": accent,
        } as React.CSSProperties
      }
    >
      {!quoteMode && <section className="te-section">
        <h3>Plantillas de tienda</h3>
        <p>Origin está incluido en Gratis. Thurn y Minimals están disponibles desde el plan Básico.</p>
        <div className="te-store-templates" role="group" aria-label="Plantillas de tienda">
          {STORE_TEMPLATES.map(t => {
            const paid = t.value !== "original";
            const locked = paid && !enabled;
            return <button type="button" key={t.value} className="te-store-option"
              aria-pressed={template === t.value}
              disabled={locked}
              onClick={() => { if (enabled) update({ plantilla_tienda: t.value }); }}>
              <StoreTemplateCover template={t.value} theme={enabled ? tema : ThemeEditor_TEMA_DEFAULT} data={coverData} />
              <span className="te-store-option-title">
                <strong>{t.label}</strong>
                <span className={"te-store-plan" + (paid ? " te-store-plan-paid" : "")}>
                  {locked && <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>}
                  {paid ? "Desde Básico" : "Gratis"}
                </span>
              </span>
              <small>{t.description}</small>
            </button>
          })}
        </div>
      </section>}
      {!quoteMode && !enabled && <StorefrontStudio api={api} slug={ThemeEditor_getSlug()} token={ThemeEditor_getToken()}
        theme={ThemeEditor_TEMA_DEFAULT} readOnly onChange={() => {}} onUploadState={() => {}} />}
      {!enabled && <TurnitsPlanRequirement />}
      <fieldset
        disabled={!enabled}
        style={!enabled ? TurnitsLockedStyle : undefined}
        className="te-fields"
      >
        {!quoteMode && <section className="te-section">
          {template !== "original" && <>
          <h3 className="te-store-variant-title">Variantes de distribución</h3>
          <p>Elegí qué secciones aparecen primero. El diseño y el tamaño de los componentes no cambian.</p>
          <div className="te-store-templates" role="group" aria-label="Variantes de distribución">
            {STORE_VARIANTS.map(v => <button type="button" key={v.value} className="te-store-variant"
              aria-pressed={(tema.variante_tienda || "equilibrada") === v.value}
              onClick={() => update({ variante_tienda: v.value })}>
              <StoreDistributionPreview variant={v.value} theme={tema} />
              <strong>{v.label}</strong><small>{v.description}</small>
            </button>)}
          </div>
          </>}
          <h3 className="te-store-variant-title">Tipografía de la tienda</h3>
          <p>Elegí la fuente para los títulos y textos del perfil público.</p>
          <div className="te-store-fonts" role="group" aria-label="Tipografía de la tienda">
            {STORE_FONTS.map(font => <button key={font.value} type="button" className={"te-store-font store-font-" + font.value}
              aria-pressed={(tema.fuente_tienda || ThemeEditor_TEMA_DEFAULT.fuente_tienda) === font.value}
              onClick={() => update({ fuente_tienda: font.value })}>
              <span>{font.sample}</span><small>{font.label}</small>
            </button>)}
          </div>
        </section>}
        {!quoteMode && enabled && <StorefrontStudio api={api} slug={ThemeEditor_getSlug()} token={ThemeEditor_getToken()}
          theme={tema} onChange={contenido_tienda => update({ contenido_tienda })}
          onUploadState={busy => TurnitsGlobalSaveManager_get()?.setBlocker("tema", busy ? "Esperá a que termine de subir la imagen." : "")} />}
        <section className="te-section">
          <h3>Colores</h3>
          <div className="te-quote-colors">
            {([
              ["fondo", "Fondo"],
              ["texto", "Texto general"],
              ["primario", "Botón principal"],
              ["acento", "Acento"],
            ] as const).map(([key, label]) => <label className="te-quote-color" key={key}>
              <span>{label}</span>
              <input type="color" value={tema[key]} onChange={event => update({ [key]: event.target.value })} />
            </label>)}
          </div>
          <button type="button" className="te-store-original" onClick={() => update({
            ...DEFAULT_BOOKING_THEME,
            contenido_tienda: { ...tema.contenido_tienda, colores_texto: {} },
          })}>Restablecer colores a Neutro</button>
        </section>
        {!quoteMode && (
          [
            [
              "forma_tarjetas",
              "Forma de las tarjetas",
              "Se aplica a las tarjetas de la agenda y del perfil público.",
              CARD_SHAPES,
            ],
          ] as const
        ).map(([key, title, hint, options]) => (
          <section className="te-section" key={key}>
            <h3>{title}</h3>
            <p>{hint}</p>
            <div className="te-shapes" role="group" aria-label={title}>
              {options.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className="te-shape"
                  aria-pressed={(tema[key] || "original") === option.value}
                  onClick={() =>
                    update(appearanceChanges({ [key]: option.value }))
                  }
                >
                  <span
                    aria-hidden="true"
                    className="te-shape-sample"
                    style={{
                      borderRadius:
                        option.radius ||
                        "6px",
                    }}
                  />
                  {option.label}
                </button>
              ))}
            </div>
          </section>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="te-error">
          {error}
        </p>
        )}
    </div>
  );
}

function TeamManager_PlaceholderIcon({
  src,
  size = 24,
}: {
  src?: string;
  size?: number;
}) {
  if (!src) return <UploadPlaceholderIcon size={size} />;
  return (
    <img
      src={src}
      alt=""
      style={{ width: size, height: size, objectFit: "contain", opacity: 0.5 }}
    />
  );
}
export { ThemeEditor, TeamManager_PlaceholderIcon };
