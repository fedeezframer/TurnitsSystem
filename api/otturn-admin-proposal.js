// Authentication-encrypted, tenant-bound proposal token for administrative
// native tools. The browser and LLM cannot choose a mutation payload, scope,
// table, route, author or idempotency key. New tokens expire after five minutes.
import {createCipheriv,createDecipheriv,createHmac,randomBytes,randomUUID} from "node:crypto";
const TTL=300000,VERSION="v3", MAX=24000;
const validNonce=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
function authScope(auth){
 if(auth?.rol!=="owner"||typeof auth.slug!=="string"||!auth.slug||!auth.negocioId)throw Error("Invalid owner scope");
 return Buffer.from(JSON.stringify(["otturn-admin-v3",auth.slug,auth.negocioId]));
}
const key=secret=>createHmac("sha256",secret).update("turnits-otturn-admin-proposal-v3").digest();
export function createAdminProposalToken({proposal,auth,secret,now=Date.now(),nonce=randomUUID()}){
 if(!secret||!plain(proposal)||typeof proposal.name!=="string"||!/^[a-z_]{3,50}$/.test(proposal.name)||!plain(proposal.payload)||!validNonce(nonce))throw Error("Invalid proposal");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(secret),iv);
 cipher.setAAD(authScope(auth));
 // Exclude any caller-provided scope, nonce or expiry; the server owns these.
 const encoded=Buffer.from(JSON.stringify({name:proposal.name,payload:proposal.payload,expected:proposal.expected??null,nonce,expires:now+TTL}));
 if(encoded.length>16000)throw Error("Proposal snapshot too large");
 const body=Buffer.concat([cipher.update(encoded),cipher.final()]);
 const token=[VERSION,iv.toString("base64url"),body.toString("base64url"),cipher.getAuthTag().toString("base64url")].join(".");
 if(token.length>MAX)throw Error("Proposal snapshot too large");
 return token;
}
export function verifyAdminProposalToken({token,auth,secret,now=Date.now(),allowedNames}){
 if(!secret||typeof token!=="string"||token.length>MAX||!token.startsWith(VERSION+"."))return null;
 try{
  const [version,ivString,bodyString,tagString,...extra]=token.split(".");
  if(extra.length||version!==VERSION||![ivString,bodyString,tagString].every(v=>/^[A-Za-z0-9_-]+$/.test(v)))return null;
  const iv=Buffer.from(ivString,"base64url"),tag=Buffer.from(tagString,"base64url"),body=Buffer.from(bodyString,"base64url");
  if(iv.length!==12||tag.length!==16||body.length>16000)return null;
  const decipher=createDecipheriv("aes-256-gcm",key(secret),iv);
  decipher.setAAD(authScope(auth));decipher.setAuthTag(tag);
  const value=JSON.parse(Buffer.concat([decipher.update(body),decipher.final()]).toString());
  if(!plain(value)||!allowedNames?.has(value.name)||!plain(value.payload)||!validNonce(value.nonce)||!Number.isFinite(value.expires)||value.expires<=now||value.expires>now+TTL)return null;
  return value;
 }catch{return null}
}
