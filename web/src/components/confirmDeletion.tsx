import * as React from "react"
import { createRoot } from "react-dom/client"
import { BackButton } from "./BackButton"
import "./confirmDeletion.css"

export function confirmAction(message: string, label: string, title: string, destructive = false): Promise<boolean> {
  return new Promise(resolve => {
    const host = document.createElement("div")
    document.body.appendChild(host)
    const root = createRoot(host)
    let finished = false
    const finish = (answer: boolean) => {
      if (finished) return
      finished = true
      resolve(answer)
      window.setTimeout(() => { root.unmount(); host.remove() }, 0)
    }
    root.render(<DeletionDialog message={message} label={label} title={title} destructive={destructive} finish={finish} />)
  })
}

export const confirmDeletion = (message: string, label = "Eliminar") =>
  confirmAction(message, label, "¿Estás seguro de que querés eliminarlo?", true)

function DeletionDialog({ message, label, title, destructive, finish }: { message: string; label: string; title: string; destructive: boolean; finish: (answer: boolean) => void }) {
  const dialog = React.useRef<HTMLDialogElement>(null)
  React.useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => { if (node?.open) node.close() }
  }, [])
  return <dialog ref={dialog} className="turnits-delete-dialog" aria-labelledby="turnits-delete-title" aria-describedby="turnits-delete-message" onCancel={event => { event.preventDefault(); finish(false) }} onClose={() => finish(false)}>
    <BackButton floating autoFocus onClick={() => finish(false)} aria-label="Volver" />
    <h2 id="turnits-delete-title">{title}</h2>
    <p id="turnits-delete-message">{message}</p>
    <button type="button" className={`turnits-delete-confirm${destructive ? " is-destructive" : ""}`} onClick={() => finish(true)}>{label}</button>
  </dialog>
}
