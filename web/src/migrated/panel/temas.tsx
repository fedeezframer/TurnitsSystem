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
  appearanceChanges,
} from "../../shared/appearance.js";
import "./temas.css";
import "../../shared/store-fonts.css";
import { StorefrontStudio } from "./StorefrontStudio";

function StorePreview({ template, variant, theme }: {
  template: NonNullable<ThemeEditor_Tema["plantilla_tienda"]>
  variant: NonNullable<ThemeEditor_Tema["variante_tienda"]>
  theme: ThemeEditor_Tema
}) {
  return <span aria-hidden="true" className={"te-store-preview te-store-" + template + " te-layout-" + variant} style={storeVariables(variant, theme) as React.CSSProperties}>
    <span className="te-store-bar"><i /><b /><b /></span>
    <span className="te-store-hero"><i /><span><b /><b /></span></span>
    <span className="te-store-heading" />
    <span className="te-store-items">{[0, 1, 2].map(i => <span className="te-store-item" key={i}>
      <i className={"te-store-art te-store-art-" + i} /><span className="te-store-lines"><b /><b /></span>
    </span>)}</span>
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
              <StorePreview template={t.value} variant={tema.variante_tienda || "equilibrada"} theme={enabled ? tema : ThemeEditor_TEMA_DEFAULT} />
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
          <p>Elegí cómo se organiza la información de la plantilla.</p>
          <div className="te-store-templates" role="group" aria-label="Variantes de distribución">
            {STORE_VARIANTS.map(v => <button type="button" key={v.value} className="te-store-variant"
              aria-pressed={(tema.variante_tienda || "equilibrada") === v.value}
              onClick={() => update({ variante_tienda: v.value })}>
              <StorePreview template={template} variant={v.value} theme={tema} />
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
