import * as React from "react";
import "./ImageDropzone.css";

export function ImageUploadIcon({ size = 28 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 18h9.5a4 4 0 0 0 .58-7.96 5.5 5.5 0 0 0-10.6-1.98A4.5 4.5 0 0 0 7 18Z" />
    <path d="M12 9.5v7.5m-2.75-4.75L12 9.5l2.75 2.75" />
  </svg>;
}

// One neutral action for every removable image or pending attachment. Keep
// it outside the upload label so removing never opens the file picker.
export function ImageRemoveButton({ onClick, disabled, label = "Quitar imagen" }: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return <button className="image-dropzone-remove" type="button" aria-label={label} disabled={disabled} onClick={onClick}>Quitar</button>;
}

export function ImageDropzone({ label, className = "", disabled, busy, onFile, image, fit = "cover", compact, prompt = "Elegí o arrastrá una imagen", capture, style, children }: {
  label: string;
  className?: string;
  disabled?: boolean;
  busy?: boolean;
  onFile: (file: File) => void;
  image?: string | null;
  fit?: "cover" | "contain";
  compact?: boolean;
  prompt?: string;
  capture?: "user" | "environment";
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [failedImage, setFailedImage] = React.useState<string>();
  const preview = image && image !== failedImage ? image : undefined;
  return <label className={"image-dropzone " + className} data-compact={compact || undefined} style={style}
    aria-busy={busy || undefined}
    onDragOver={event => {
      event.preventDefault();
      event.stopPropagation();
      const canDrop = inputRef.current?.matches(":enabled");
      event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
      if (canDrop) event.currentTarget.dataset.dragging = "true";
    }}
    onDragLeave={event => { delete event.currentTarget.dataset.dragging; }}
    onDrop={event => {
      event.preventDefault();
      event.stopPropagation();
      delete event.currentTarget.dataset.dragging;
      const file = event.dataTransfer.files[0];
      if (file && inputRef.current?.matches(":enabled")) onFile(file);
    }}>
    {preview && <img className="image-dropzone-preview" src={preview} alt="" data-fit={fit} onError={() => setFailedImage(preview)} />}
    <span className={"image-dropzone-cue" + (preview && !busy ? " image-dropzone-cue-over-preview" : "")}>
      <ImageUploadIcon />
      {busy ? <span className="image-dropzone-prompt" role="status">Subiendo…</span> : !compact && !preview && <span className="image-dropzone-prompt">{prompt}</span>}
      {children}
    </span>
    <input ref={inputRef} type="file" aria-label={label} accept="image/jpeg,image/png,image/webp" capture={capture} disabled={disabled || busy}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) onFile(file);
      }} />
  </label>;
}
