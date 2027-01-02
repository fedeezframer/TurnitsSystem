import {otturnAmbiguousDate,otturnAmbiguousTime} from "./otturn-language.js";
export const normalizeToolText=v=>String(v??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const dayNames=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const months="enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const words={una:1,uno:1,un:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veinticinco:25,treinta:30,cuarenta:40,cincuenta:50,cien:100};
const wordClock=Object.keys(words).filter(x=>words[x]<=23).join("|");
export function todayAt(now,timezone){
 return new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
const plusDays=(iso,n)=>{const d=new Date(iso+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const isDay=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export function dateEvidence(input,now,timezone){
 let text=normalizeToolText(input).replace(/\b(?:de la|por la|a la|en la) manana\b/g,"");
 if(otturnAmbiguousDate(text))return {ambiguous:true,values:[]};
 const today=todayAt(now,timezone),d=new Date(today+"T00:00:00Z"),year=d.getUTCFullYear(),vals=[];
 const add=value=>{if(isDay(value)&&!vals.includes(value))vals.push(value)};
 text=text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,(whole)=>{add(whole);return " "});
 text=text.replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/g,(_,day,month,y)=>{add(String(y?+y+(y.length===2?2000:0):year).padStart(4,"0")+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0"));return " "});
 text=text.replace(/\b(\d{1,2})\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+)?(\d{4}))?\b/g,(_,day,month,y)=>{add((y||year)+"-"+String(months.indexOf(month)+1).padStart(2,"0")+"-"+day.padStart(2,"0"));return " "});
 text=text.replace(/\bpasado manana\b/g,()=>{add(plusDays(today,2));return " "});
 text=text.replace(/\b(?:dentro de|en)\s+(\d{1,2}|un|uno|dos|tres|cuatro|cinco)\s+dias?\b/g,(_,n)=>{const days=words[n]??Number(n);if(days>=1&&days<=90)add(plusDays(today,days));return " "});
 text=text.replace(/\b(hoy|manana|ayer)\b/g,(_,v)=>{add(plusDays(today,v==="hoy"?0:v==="manana"?1:-1));return " "});
 for(const name of dayNames){
  const r=new RegExp("\\b(?:el |proximo |proxima )?"+name+"(?: que viene)?\\b","g");
  for(const found of text.matchAll(r)){let offset=(dayNames.indexOf(name)-d.getUTCDay()+7)%7;if(!offset&&/proxim|que viene/.test(found[0]))offset=7;add(plusDays(today,offset))}
 }
 return {ambiguous:vals.length>1,values:vals};
}
const clock=(h,m=0)=>Number.isInteger(h)&&h>=0&&h<=23&&Number.isInteger(m)&&m>=0&&m<60?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0"):undefined;
export function timeEvidence(input){
 const text=normalizeToolText(input),values=[];
 if(otturnAmbiguousTime(text))return {ambiguous:true,values};
 let invalid=false;
 const pattern=new RegExp("\\b(?:a las?|para las?|desde las?|hasta las?|de las?|de|desde|hasta)\\s+("+wordClock+"|\\d{1,2})(?::(\\d{2})|\\s+y\\s+(media|cuarto))?(?:\\s*(?:hs?|horas?))?(?:\\s*(de la (?:tarde|noche|manana)|a\\.?m\\.?|p\\.?m\\.?))?(?![\\d/-])","g");
 const add=(v)=>{if(v&&!values.includes(v))values.push(v)};
 for(const m of text.matchAll(pattern)){
  let h=words[m[1]]??Number(m[1]);const minute=m[2]?+m[2]:m[3]==="media"?30:m[3]==="cuarto"?15:0;
  const part=m[4]||"";
  if(h>=1&&h<=12){if(/tarde|noche|p\.?m/.test(part))h=h===12?12:h+12;else if(/manana|a\.?m/.test(part))h=h===12?0:h;else if(!(m[2]&&m[1].length===2))invalid=true}
  const t=clock(h,minute);if(!t)invalid=true;else add(t)
 }
 for(const m of text.matchAll(/(?<![\d:])(\d{2}):([0-5]\d)(?![\d:])/g)){
  // A 05:30 explicit followed by "de la tarde" is interpreted by the
  // previous pattern instead of adding a conflicting raw time.
  if(/^(?:\s*(?:de la (?:tarde|noche|manana)|[ap]\.?m\.?))/.test(text.slice(m.index+m[0].length)))continue;
  const t=clock(+m[1],+m[2]);if(t)add(t)
 }
 if(!values.length&&/^\s*(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*$/.test(text)){
  const [h,m="00"]=text.trim().split(":");if(+h>=1&&+h<=12&&h.length<2)invalid=true;else add(clock(+h,+m))
 }
 return {ambiguous:invalid||values.length>1,values};
}
export function monthEvidence(input,now,timezone){
 const text=normalizeToolText(input),today=todayAt(now,timezone),y=Number(today.slice(0,4)),m=Number(today.slice(5,7)),values=[];
 const add=v=>{if(/^\d{4}-(?:0[1-9]|1[0-2])$/.test(v)&&!values.includes(v))values.push(v)};
 for(const match of text.matchAll(/\b(\d{4}-(?:0[1-9]|1[0-2]))(?!-\d{2})\b/g))add(match[1]);
 for(const name of months){const match=text.match(new RegExp("\\b"+name+"(?:\\s+(?:de\\s+)?(\\d{4}))?\\b"));if(match)add(String(match[1]||y)+"-"+String(months.indexOf(name)+1).padStart(2,"0"))}
 if(/\b(?:este mes|mes actual|del mes)\b/.test(text))add(today.slice(0,7));
 if(/\b(?:mes pasado|mes anterior)\b/.test(text)){const prev=new Date(Date.UTC(y,m-2,1));add(prev.toISOString().slice(0,7))}
 return {ambiguous:values.length>1,values};
}
export function integerEvidence(input){
 let text=normalizeToolText(input);const values=new Set();
 for(const m of text.matchAll(/(?:\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:\s*(mil|lucas|k))?\b/g)){
  if(/[\d:./-]/.test(text[m.index-1]||"")||/[:./-]/.test(text[m.index+m[0].length]||""))continue;
  const number=Number(m[1].replaceAll(".",""))*(m[2]?1000:1);
  if(Number.isSafeInteger(number))values.add(number)
 }
 text=text.replace(new RegExp("\\b("+Object.keys(words).join("|")+")\\s+(mil|lucas)\\b","g"),(_,word)=>{values.add(words[word]*1000);return " "})
 text=text.replace(/\b(treinta|cuarenta|cincuenta) y (uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g,(_,tens,units)=>{values.add(words[tens]+words[units]);return " "})
 for(const m of text.matchAll(new RegExp("\\b("+Object.keys(words).join("|")+")\\b","g")))values.add(words[m[1]])
 return values;
}
export const validDay=isDay;
