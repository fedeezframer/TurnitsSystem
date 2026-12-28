import * as React from "react";
import "./ImageDropzone.css";

export function ImageDropzone({ label, className, disabled, onFile, children }: {
  label: string;
  className: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  children: React.ReactNode;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  return <label className={"image-dropzone " + className}
    onDragOver={event => {
      event.preventDefault();
      const canDrop = inputRef.current?.matches(":enabled");
      event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
      if (canDrop) event.currentTarget.dataset.dragging = "true";
    }}
    onDragLeave={event => { delete event.currentTarget.dataset.dragging; }}
    onDrop={event => {
      event.preventDefault();
      delete event.currentTarget.dataset.dragging;
      const file = event.dataTransfer.files[0];
      if (file && inputRef.current?.matches(":enabled")) onFile(file);
    }}>
    {children}
    <input ref={inputRef} type="file" aria-label={label} accept="image/jpeg,image/png,image/webp" disabled={disabled}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) onFile(file);
      }} />
  </label>;
}
