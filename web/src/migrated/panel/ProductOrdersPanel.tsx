import * as React from "react"
import { appConfig } from "../../config"
import { ServiciosManager_getSlug, ServiciosManager_getToken } from "./common"
import "./ProductOrdersPanel.css"

type Order = {id:string;nombre:string;cantidad:number;importe:number;sucursal_nombre:string;sucursal_direccion?:string;cliente:string;email:string;telefono:string;estado:string;metodo_pago:string;created_at:string;comprobante:boolean}
type Action = "cobrar"|"retirar"|"cancelar"
const states:Record<string,string>={pendiente:"Pendiente",pagado:"Pagado",retirado:"Retirado",cancelado:"Cancelado",vencido:"Vencido",reintegrado:"Reintegrado",reintegro_pendiente:"Reintegro pendiente"}
const methods:Record<string,string>={mercadopago:"Mercado Pago / tarjeta",transferencia:"Transferencia",efectivo:"Efectivo"}
const amount = (value:number) => Number(value||0).toLocaleString("es-AR",{style:"currency",currency:"ARS"})

export function ProductOrdersPanel({baseUrl=appConfig.apiUrl}:{baseUrl?:string}) {
  const [orders,setOrders]=React.useState<Order[]>([]),[enabled,setEnabled]=React.useState(false),[loading,setLoading]=React.useState(true)
  const [error,setError]=React.useState(""),[busy,setBusy]=React.useState(""),[proof,setProof]=React.useState<{id:string;url:string}|null>(null)
  const [pending,setPending]=React.useState<{order:Order;action:Action}|null>(null)
  const endpoint=baseUrl.replace(/\/+$/,"")+"/admin/productos/"+encodeURIComponent(ServiciosManager_getSlug())+"/pedidos"
  const headers=()=>({Authorization:"Bearer "+ServiciosManager_getToken()})
  const reload=React.useCallback(async(signal?:AbortSignal)=>{
    try{
      const r=await fetch(endpoint,{headers:headers(),cache:"no-store",signal})
      if(!r.ok){if([401,403,404].includes(r.status)){setEnabled(false);return}throw Error("No pudimos cargar los pedidos.")}
      const d=await r.json()
      if(signal?.aborted)return
      if(!d.success)throw Error(d.error||"No pudimos cargar los pedidos.")
      setEnabled(true);setOrders(d.pedidos||[]);setError("")
    }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"No pudimos cargar los pedidos.")}
    finally{if(!signal?.aborted)setLoading(false)}
  },[endpoint])
  React.useEffect(()=>{const c=new AbortController();void reload(c.signal);const timer=window.setInterval(()=>void reload(c.signal),30000);return()=>{c.abort();window.clearInterval(timer)}},[reload])
  async function act(order:Order,action:Action){
    setBusy(order.id);setError("")
    try{
      const r=await fetch(endpoint+"/"+order.id,{method:"PUT",headers:{...headers(),"Content-Type":"application/json"},body:JSON.stringify({accion:action})})
      const d=await r.json()
      if(!r.ok||!d.success)throw Error(d.error||"No pudimos actualizar el pedido.")
      setPending(null);await reload()
    }catch(e){setError(e instanceof Error?e.message:"No pudimos actualizar el pedido.")}
    finally{setBusy("")}
  }
  async function showProof(order:Order){
    setBusy(order.id);setError("")
    try{const r=await fetch(endpoint+"/"+order.id+"/comprobante",{headers:headers(),cache:"no-store"});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||"Comprobante no disponible.");setProof({id:order.id,url:d.url})}
    catch(e){setError(e instanceof Error?e.message:"Comprobante no disponible.")}
    finally{setBusy("")}
  }
  if(!enabled)return null
  return <section className="product-orders">
    <header><div><h3>Pedidos para retiro en local</h3><p>Compras directas desde el catálogo público, sin generar un turno.</p></div><button type="button" onClick={()=>void reload()} disabled={loading||!!busy}>Actualizar</button></header>
    {error&&<p className="product-orders-error" role="alert">{error}</p>}
    {!orders.length?<p>No hay pedidos de productos todavía.</p>:<div className="product-orders-list">{orders.map(order=><article key={order.id} className="product-order-card">
      <div className="product-order-title"><strong>{order.cantidad} × {order.nombre}</strong><span data-state={order.estado}>{states[order.estado]||order.estado}</span></div>
      <strong>{amount(order.importe)}</strong><small>{methods[order.metodo_pago]||order.metodo_pago} · {new Date(order.created_at).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"})}</small>
      <span>{order.cliente} · {order.telefono}</span><small>{order.email}</small>
      <span><b>Punto de retiro:</b> {order.sucursal_nombre}{order.sucursal_direccion?" · "+order.sucursal_direccion:""}</span>
      <div className="product-order-actions">
        {order.comprobante&&(proof?.id===order.id?<a href={proof.url} target="_blank" rel="noreferrer">Abrir comprobante</a>:<button type="button" disabled={!!busy} onClick={()=>void showProof(order)}>Ver comprobante</button>)}
        {order.estado==="pendiente"&&order.metodo_pago!=="mercadopago"&&(order.metodo_pago==="efectivo"||order.comprobante)&&<button type="button" disabled={!!busy} onClick={()=>setPending({order,action:"cobrar"})}>Confirmar cobro</button>}
        {order.estado==="pagado"&&<button type="button" disabled={!!busy} onClick={()=>setPending({order,action:"retirar"})}>Marcar retirado</button>}
        {order.estado==="pendiente"&&order.metodo_pago!=="mercadopago"&&<button type="button" disabled={!!busy} onClick={()=>setPending({order,action:"cancelar"})}>Cancelar pedido</button>}
      </div>
      {pending?.order.id===order.id&&<div className="product-order-confirm">
        <p>{pending.action==="cobrar"?"¿Confirmás que recibiste el importe completo?":pending.action==="retirar"?"¿Confirmás que entregaste el producto?":"¿Cancelar este pedido? Si recibiste una transferencia, resolvé el reintegro antes."}</p>
        <button type="button" disabled={!!busy} onClick={()=>setPending(null)}>Volver</button>
        <button type="button" disabled={!!busy} onClick={()=>void act(order,pending.action)}>{busy?"Confirmando…":"Confirmar"}</button>
      </div>}
    </article>)}</div>}
  </section>
}
