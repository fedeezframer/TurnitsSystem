import { timingSafeEqual } from "node:crypto";

// Only the staging server may call the authenticated PC bridge.
export async function interpretRemote(message, services) {
  const url = new URL(process.env.OTTURN_BRIDGE_URL || "https://invalid.invalid");
  if (url.protocol !== "https:" || !/^[a-z0-9-]+\.trycloudflare\.com$/.test(url.hostname) || !process.env.OTTURN_BRIDGE_TOKEN)
    throw new Error("Bridge not configured");
  const response = await fetch(url.origin + "/interpret", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(95000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.OTTURN_BRIDGE_TOKEN },
    body: JSON.stringify({ message, services: services.filter(s => { const normalize = v => String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); return normalize(message).includes(normalize(s.nombre)) && /\b(precio|precios|cuesta|cuestan|valor|duracion|dura|minutos|cambia|cambiar|actualiza|modifica)\b/.test(normalize(message)); }).map(s => ({ id:s.id, nombre:s.nombre })) })
  });
  if (!response.ok) throw new Error("Bridge unavailable");
  const { intent } = await response.json();
  if (!intent || !["answer","list","read","propose","clarify"].includes(intent.kind)) return { kind:"clarify" };
  if (intent.kind === "answer") return typeof intent.answer === "string" ? {kind:"answer",answer:intent.answer.slice(0,1500)} : {kind:"clarify"};
  if (intent.kind === "list" || intent.kind === "clarify") return {kind:intent.kind};
  if (!services.some(s => s.id === intent.id)) return {kind:"clarify"};
  if (intent.kind === "read") return {kind:"read",id:intent.id};
  if (!["precio","duracion"].includes(intent.field) || !Number.isSafeInteger(intent.value) ||
      (intent.field === "precio" ? intent.value < 2500 || intent.value > 1000000000 : intent.value < 1 || intent.value > 1440))
    return {kind:"clarify"};
  return {kind:"propose",id:intent.id,field:intent.field,value:intent.value};
}

export async function understandRemote(message, context) {
  const url = new URL(process.env.OTTURN_BRIDGE_URL || "https://invalid.invalid");
  if (url.protocol !== "https:" || !/^[a-z0-9-]+\.trycloudflare\.com$/.test(url.hostname) || !process.env.OTTURN_BRIDGE_TOKEN)
    throw new Error("Bridge not configured");
  const response = await fetch(url.origin + "/understand", {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(90000),
    headers:{"Content-Type":"application/json",Authorization:"Bearer " + process.env.OTTURN_BRIDGE_TOKEN},
    body:JSON.stringify({message,context})
  });
  if(!response.ok) throw new Error("Bridge unavailable");
  const {understanding:u}=await response.json();
  if(!u || !["greeting","booking","cancel","confirm","help","other","clarify","unsupported"].includes(u.intent)) throw new Error("Invalid response");
  const result={intent:u.intent};
  for(const key of ["client","service","date","time","payment","reply"])
    result[key]=typeof u[key]==="string"?u[key].slice(0,key==="reply"?1000:100):null;
  return result;
}
