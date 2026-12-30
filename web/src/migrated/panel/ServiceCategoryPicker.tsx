import * as React from "react";
import { createPortal } from "react-dom";
import { ServiciosManager_getSlug, ServiciosManager_getToken } from "./common";
import "./service-category-picker.css";

export interface ServiceCategory {
  id: string;
  titulo: string;
  descripcion: string;
}

function CategoryDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  React.useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => { if (node?.open) node.close(); };
  }, []);

  return createPortal(
    <dialog ref={dialog} className="svc-category-dialog" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="svc-category-dialog-content">
        <header><h2 id={titleId}>{title}</h2><button aria-label="Cerrar" className="svc-category-close" type="button" onClick={onClose}>×</button></header>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

export function ServiceCategoryPicker({ api, value, onChange }: {
  api: string;
  value?: string | null;
  onChange: (id: string | null) => void;
}) {
  const endpoint = api.replace(/\/+$/, "") + "/admin/categorias-servicios/" + encodeURIComponent(ServiciosManager_getSlug());
  const id = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = React.useState<"list" | "create" | null>(null);
  const [categories, setCategories] = React.useState<ServiceCategory[]>([]);
  const [load, setLoad] = React.useState({ busy: true, error: "" });
  const [attempt, setAttempt] = React.useState(0);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    const controller = new AbortController();
    setLoad({ busy: true, error: "" });
    fetch(endpoint, { signal: controller.signal, headers: { Authorization: "Bearer " + ServiciosManager_getToken() } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.categorias)) throw new Error(data.error || "No se pudieron cargar las categorías.");
        if (controller.signal.aborted) return;
        setCategories(data.categorias);
        setLoad({ busy: false, error: "" });
      })
      .catch(problem => {
        if (!controller.signal.aborted) setLoad({ busy: false, error: problem.message });
      });
    return () => controller.abort();
  }, [endpoint, attempt]);

  const close = () => {
    setDialog(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const choose = (categoryId: string | null) => { onChange(categoryId); close(); };
  const selectNew = () => {
    setTitle("");
    setDescription("");
    setError("");
    setDialog("create");
  };
  const createCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (saving || !title.trim()) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + ServiciosManager_getToken(), "Content-Type": "application/json" },
        body: JSON.stringify({ titulo: title.trim(), descripcion: description.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.categoria?.id) throw new Error(data.error || "No se pudo crear la categoría.");
      const created: ServiceCategory = data.categoria;
      setCategories(previous => [...previous, created].sort((a, b) => a.titulo.localeCompare(b.titulo, "es")));
      choose(created.id);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "No se pudo crear la categoría.");
    } finally {
      setSaving(false);
    }
  };

  const selected = categories.find(category => category.id === value);
  return <div className="svc-category-field">
    <label htmlFor={id}>Categoría</label>
    <button id={id} type="button" ref={trigger} className="svc-category-trigger" aria-haspopup="dialog"
      aria-expanded={!!dialog} onClick={() => setDialog("list")}>
      {selected?.titulo || (value && load.busy ? "Cargando…" : "Seleccioná una categoría")}
      <img src="/assets/panel-nav/akar-icons_arrow-down.svg" alt="" />
    </button>
    {dialog === "list" && <CategoryDialog key="list" title="Categoría" onClose={close}>
      <button className="svc-category-new" type="button" data-initial-focus onClick={selectNew} disabled={load.busy || !!load.error}>Crear nueva</button>
      {load.busy && <p role="status">Cargando categorías…</p>}
      {load.error && <><p role="alert">{load.error}</p><button type="button" onClick={() => setAttempt(previous => previous + 1)}>Reintentar</button></>}
      {!load.busy && !load.error && (categories.length ? <ul className="svc-category-options">
        {categories.map(category => <li key={category.id}>
          <button type="button" aria-pressed={category.id === value} onClick={() => choose(category.id)}>
            <strong>{category.titulo}</strong>
            {category.descripcion && <span>{category.descripcion}</span>}
          </button>
        </li>)}
      </ul> : <p>Aún no tenés categorías.</p>)}
      {value && <button type="button" className="svc-category-clear" onClick={() => choose(null)}>Dejar sin categoría</button>}
    </CategoryDialog>}
    {dialog === "create" && <CategoryDialog key="create" title="Crear categoría" onClose={() => { if (!saving) setDialog("list"); }}>
      <form className="svc-category-form" onSubmit={createCategory}>
        <label>Título de la categoría<input data-initial-focus required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Descripción de la categoría<textarea maxLength={500} rows={3} value={description} onChange={event => setDescription(event.target.value)} /></label>
        {error && <p role="alert">{error}</p>}
        <button className="svc-category-new" type="submit" disabled={saving || !title.trim()}>{saving ? "Guardando…" : "Crear categoría"}</button>
      </form>
    </CategoryDialog>}
  </div>;
}
