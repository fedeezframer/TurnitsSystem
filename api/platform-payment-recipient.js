// Operational read-only check; never export identity or credentials in a public endpoint.
export async function verificarDestinatariosMP({fetchImpl=globalThis.fetch,platformToken,subscriptionsToken}) {
  async function leer(token) {
    if(!token)return {status:"not_configured",id:null};
    try{
      const r=await fetchImpl("https://api.mercadopago.com/users/me",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000)});
      if(!r.ok)return {status:"http_"+r.status,id:null};
      const u=await r.json();const id=String(u?.id||"");
      return /^\d{1,32}$/.test(id)?{status:"verified",id}:{status:"unknown",id:null};
    }catch{return {status:"unavailable",id:null};}
  }
  const [platform,subscriptions]=await Promise.all([leer(platformToken),leer(subscriptionsToken)]);
  const mask=object=>({status:object.status,account_suffix:object.id?object.id.slice(-6):null});
  return {platform:mask(platform),subscriptions:mask(subscriptions),same_account:platform.id&&subscriptions.id?platform.id===subscriptions.id:null};
}
