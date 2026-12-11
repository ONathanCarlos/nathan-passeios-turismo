/** Self-contained email and PNG renderer; works in Supabase Edge and Node with Web APIs. */
export interface BookingReceiptInput {
  /** A public voucher/reservation code, not an internal database ID. */
  reference?: string | null;
  destination: string;
  date?: string | null;
  schedule?: string | null;
  passengers?: number | null;
  total?: number | null;
  voucherUrl?: string | null;
  locale?: string | null;
  /** Only set for an explicit administrative confirmation. This never asserts payment. */
  confirmed?: boolean;
}

type Lang = "pt" | "en" | "es" | "fr" | "it";
type Copy = [string, string, string, string, string, string, string, string, string, string, string, string];
const copy: Record<Lang, Copy> = {
  pt: ["Recebemos sua pré-reserva", "PRÉ-RESERVA RECEBIDA", "Seu pedido foi recebido pela Ônix Turismo Búzios.", "A pré-reserva aguarda confirmação e não garante vaga ou embarque. Este voucher não comprova pagamento.", "Abrir voucher", "Passeio", "Data", "Horário", "Pessoas", "Valor informado", "Código", "AGUARDA CONFIRMAÇÃO"],
  en: ["We received your booking request", "BOOKING REQUEST RECEIVED", "Ônix Turismo Búzios has received your request.", "This request is pending confirmation and does not guarantee availability or boarding. This voucher is not proof of payment.", "Open voucher", "Tour", "Date", "Time", "Guests", "Quoted total", "Code", "PENDING CONFIRMATION"],
  es: ["Recibimos tu solicitud de reserva", "SOLICITUD RECIBIDA", "Ônix Turismo Búzios recibió tu solicitud.", "La solicitud está pendiente de confirmación y no garantiza disponibilidad ni embarque. El comprobante no acredita el pago.", "Abrir voucher", "Excursión", "Fecha", "Horario", "Personas", "Importe indicado", "Código", "PENDIENTE DE CONFIRMACIÓN"],
  fr: ["Nous avons reçu votre demande de réservation", "DEMANDE REÇUE", "Ônix Turismo Búzios a reçu votre demande.", "La demande est en attente de confirmation et ne garantit ni place ni embarquement. Le bon ne constitue pas une preuve de paiement.", "Ouvrir le bon", "Excursion", "Date", "Heure", "Personnes", "Montant indiqué", "Code", "EN ATTENTE DE CONFIRMATION"],
  it: ["Abbiamo ricevuto la tua richiesta di prenotazione", "RICHIESTA RICEVUTA", "Ônix Turismo Búzios ha ricevuto la tua richiesta.", "La richiesta è in attesa di conferma e non garantisce disponibilità o imbarco. Il voucher non è una prova di pagamento.", "Apri il voucher", "Escursione", "Data", "Orario", "Persone", "Importo indicato", "Codice", "IN ATTESA DI CONFERMA"],
};
const imageDisclaimer: Record<Lang, string> = {pt:"NÃO GARANTE EMBARQUE NEM COMPROVA PAGAMENTO",en:"NO BOARDING GUARANTEE OR PROOF OF PAYMENT",es:"NO GARANTIZA EMBARQUE NI ACREDITA PAGO",fr:"NI GARANTIE D EMBARQUEMENT NI PREUVE DE PAIEMENT",it:"NON GARANTISCE IMBARCO E NON ATTESTA PAGAMENTO"};
const confirmation: Record<Lang, [string, string, string, string, string, string]> = {
  pt:["Reserva confirmada", "RESERVA CONFIRMADA", "A Ônix Turismo Búzios confirmou sua reserva.", "A confirmação é da reserva. Este voucher não comprova pagamento.", "CONFIRMADA PELA ONIX", "NÃO É COMPROVANTE DE PAGAMENTO"],
  en:["Your reservation is confirmed", "RESERVATION CONFIRMED", "Ônix Turismo Búzios has confirmed your reservation.", "This confirms the reservation. This voucher is not proof of payment.", "CONFIRMED BY ONIX", "NOT PROOF OF PAYMENT"],
  es:["Reserva confirmada", "RESERVA CONFIRMADA", "Ônix Turismo Búzios confirmó tu reserva.", "Esto confirma la reserva. El comprobante no acredita el pago.", "CONFIRMADA POR ONIX", "NO ACREDITA EL PAGO"],
  fr:["Votre réservation est confirmée", "RÉSERVATION CONFIRMÉE", "Ônix Turismo Búzios a confirmé votre réservation.", "Ce message confirme la réservation. Le bon ne constitue pas une preuve de paiement.", "CONFIRMÉE PAR ONIX", "CECI N EST PAS UNE PREUVE DE PAIEMENT"],
  it:["La tua prenotazione è confermata", "PRENOTAZIONE CONFERMATA", "Ônix Turismo Búzios ha confermato la tua prenotazione.", "Questo messaggio conferma la prenotazione. Il voucher non è una prova di pagamento.", "CONFERMATA DA ONIX", "NON ATTESTA PAGAMENTO"],
};
const locales: Record<Lang, string> = {pt:"pt-BR", en:"en-GB", es:"es", fr:"fr", it:"it"};
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const clean = (s: string | null | undefined, max=140) => s?.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max) || "";
const canonicalVoucherUrl = (s?: string | null) => {
  try {
    const u = new URL(s || "");
    if (u.origin !== "https://onixturismobuzios.com.br" || u.pathname !== "/v" || u.search || u.username || u.password) return "";
    return /^#(?:[A-Fa-f0-9]{64}|[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048])$/.test(u.hash) ? u.href : "";
  } catch {
    return "";
  }
};

const glyphs: Record<string, string> = {
 A:"0E111F11111111",B:"1E111E1111111E",C:"0F10101010100F",D:"1E11111111111E",E:"1F101E1010101F",F:"1F101E10101010",G:"0F10101711110F",H:"11111F11111111",I:"0E04040404040E",J:"0702020212120C",K:"11121418141211",L:"1010101010101F",M:"111B1515111111",N:"11191915131311",O:"0E11111111110E",P:"1E11111E101010",Q:"0E11111115120D",R:"1E11111E141211",S:"0F100E0101011E",T:"1F040404040404",U:"1111111111110E",V:"11111111110A04",W:"11111115151B11",X:"11110A040A1111",Y:"11110A04040404",Z:"1F01020408101F",
 "0":"0E11131519110E","1":"040C040404040E","2":"0E11010204081F","3":"1E01010E01011E","4":"02060A121F0202","5":"1F10101E01011E","6":"0E10101E11110E","7":"1F010204080808","8":"0E11110E11110E","9":"0E11110F01010E",
 "-":"0000001F000000",":":"00040000040000",".":"00000000000004",",":"00000000000408","/":"01010204081010","$":"040F140E051E04","&":"0C12140815120D","+":"0004041F040400","(":"02040808080402",")":"08040202020408","'":"04040800000000","!":"04040404040004","?":"0E110102040004"," ":"00000000000000",
};
const sanitizeGlyphs = (value:string) => value.normalize("NFD").replace(/\p{M}/gu,"").replace(/\s/gu," ").toUpperCase().replace(/[’‘]/g,"'").replace(/[–—]/g,"-");
const fit = (value:string, length:number) => value.length > length ? value.slice(0,length-3)+"..." : value;
const wrap = (value:string, length:number, maxLines:number) => {
  const s=sanitizeGlyphs(value);
  const lines:string[] = [];
  let remaining=s;
  while(remaining.length && lines.length < maxLines){
    if(lines.length === maxLines-1){lines.push(fit(remaining,length));break;}
    if(remaining.length <= length){lines.push(remaining);break;}
    const space=remaining.slice(0,length+1).lastIndexOf(" ");
    const split=space > 0 ? space : length;
    lines.push(remaining.slice(0,split));
    remaining=remaining.slice(split).trimStart();
  }
  return lines;
};
type RGB = readonly [number,number,number];
const rgb = (v:number):RGB => [(v>>>16)&255,(v>>>8)&255,v&255];
const toHex32 = (n:number) => {const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n);return b;};
const join = (...parts:Uint8Array[]) => {
  const b=new Uint8Array(parts.reduce((a,p)=>a+p.length,0));
  let i=0;for(const p of parts){b.set(p,i);i+=p.length;}return b;
};
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i>>>0;
});
const pngChunk=(name:string,data:Uint8Array)=>{
  const payload=join(new TextEncoder().encode(name),data);
  let crc=0xffffffff;
  for(const n of payload) crc=crcTable[(crc^n)&255]^(crc>>>8);
  return join(toHex32(data.length),payload,toHex32((crc^0xffffffff)>>>0));
};
const base64=(bytes:Uint8Array)=>{
  let binary="";
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
};
async function renderPng(subject:string, destination:string, rows:[string,string][], status:string, disclaimer:string) {
  const width=760,height=326+Math.ceil(rows.length/2)*66;
  const stride=width*3+1,pixels=new Uint8Array(stride*height);
  const rect=(x:number,y:number,w:number,h:number,c:RGB)=>{
    for(let j=Math.max(0,y);j<Math.min(height,y+h);j++){
      let offset=j*stride+1+Math.max(0,x)*3;
      for(let k=Math.max(0,x);k<Math.min(width,x+w);k++){
        pixels[offset++]=c[0];pixels[offset++]=c[1];pixels[offset++]=c[2];
      }
    }
  };
  const text=(value:string,x:number,y:number,scale:number,c:RGB)=>{
    let offset=x;
    for(const char of sanitizeGlyphs(value)){
      const gs=glyphs[char]||glyphs["?"];
      for(let row=0;row<7;row++){
        const mask=parseInt(gs.slice(row*2,row*2+2),16);
        for(let col=0;col<5;col++) if(mask & (1<<(4-col))) rect(offset+col*scale,y+row*scale,scale,scale,c);
      }
      offset+=6*scale;
    }
  };
  const night=rgb(0x091c2d),white=rgb(0xf5faff),sea=rgb(0x5ee4df),muted=rgb(0xaac2cf),tile=rgb(0x112d40);
  rect(0,0,width,height,night);rect(0,0,width,7,sea);rect(40,37,9,24,sea);
  text("ONIX TURISMO BUZIOS",64,39,3,white);
  text(subject,40,94,3,sea);
  wrap(destination,28,2).forEach((s,i)=>text(s,40,137+i*43,4,white));
  let rowIndex=0;
  for(const [label,value] of rows){
    const x=40+(rowIndex%2)*348,y=236+Math.floor(rowIndex/2)*66;
    rect(x,y-12,332,58,tile);
    text(fit(sanitizeGlyphs(label),23),x+12,y,2,muted);
    text(fit(sanitizeGlyphs(value),24),x+12,y+23,2,white);
    rowIndex++;
  }
  rect(40,height-72,width-80,52,rgb(0x333122));
  text(fit(sanitizeGlyphs(status),50),55,height-63,2,rgb(0xffdb91));
  text(fit(sanitizeGlyphs(disclaimer),53),55,height-42,2,rgb(0xffdb91));
  const header=join(toHex32(width),toHex32(height),new Uint8Array([8,2,0,0,0]));
  const zipped=new Uint8Array(await new Response(new Blob([pixels]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  return join(new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header),pngChunk("IDAT",zipped),pngChunk("IEND",new Uint8Array()));
}

export async function buildBookingReceipt(input: BookingReceiptInput) {
  const rawLang = input.locale?.toLowerCase().split(/[-_]/)[0] || "";
  const lang: Lang = Object.hasOwn(copy, rawLang) ? rawLang as Lang : "pt";
  const [defaultSubject, defaultBadge, defaultIntro, defaultWarning, linkLabel, tourLabel, dateLabel, timeLabel, paxLabel, totalLabel, codeLabel, defaultStatus] = copy[lang];
  const confirmed = input.confirmed === true;
  const [subject, badge, intro, warning, status, disclaimer] = confirmed
    ? confirmation[lang]
    : [defaultSubject, defaultBadge, defaultIntro, defaultWarning, defaultStatus, imageDisclaimer[lang]];
  const destination = clean(input.destination) || "Ônix Turismo Búzios";
  const date = clean(input.date,20);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date+"T12:00:00Z") : null;
  const displayDate = parsed && !Number.isNaN(parsed.getTime()) ? new Intl.DateTimeFormat(locales[lang],{dateStyle:"medium",timeZone:"UTC"}).format(parsed) : date;
  const entries:[string,string][] = [
    [dateLabel,displayDate],
    [timeLabel,clean(input.schedule,60)],
    [paxLabel,typeof input.passengers === "number" && Number.isSafeInteger(input.passengers) && input.passengers>0 ? String(input.passengers) : ""],
    [totalLabel,typeof input.total === "number" && Number.isFinite(input.total) && input.total>=0 ? new Intl.NumberFormat(locales[lang],{style:"currency",currency:"BRL"}).format(input.total) : ""],
    [codeLabel,clean(input.reference,60)],
  ];
  const rows = entries.filter(([,value])=>value);
  const url = canonicalVoucherUrl(input.voucherUrl);
  const contentId = "voucher-onix";
  const png = await renderPng(badge,destination,rows,status,disclaimer);
  return {
    subject,
    text: [intro,"",`${tourLabel}: ${destination}`,...rows.map(([k,v])=>`${k}: ${v}`),"",warning,...(url?["",`${linkLabel}: ${url}`]:[])].join("\n"),
    html: `<!doctype html><html lang="${lang}"><body style="margin:0;background:#edf5f7;font-family:Arial,sans-serif;color:#152934"><div style="max-width:620px;margin:0 auto;padding:24px;background:#fff"><p style="color:#126266;font-weight:bold">Ônix Turismo Búzios</p><h1 style="font-size:25px">${esc(subject)}</h1><p>${esc(intro)}</p><p style="background:#fff4d5;padding:12px;border-radius:6px">${esc(warning)}</p><dl><dt style="font-weight:bold">${esc(tourLabel)}</dt><dd style="margin:0 0 10px">${esc(destination)}</dd>${rows.map(([k,v])=>`<dt style="font-weight:bold">${esc(k)}</dt><dd style="margin:0 0 10px">${esc(v)}</dd>`).join("")}</dl>${url?`<p><a href="${esc(url)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#08666a;color:#fff;text-decoration:none;font-weight:bold">${esc(linkLabel)}</a></p>`:""}<img src="cid:${contentId}" width="580" style="display:block;width:100%;height:auto;border-radius:8px" alt="${esc(subject)}"></div></body></html>`,
    imageBase64: base64(png),
    filename: confirmed ? "voucher-reserva-onix.png" : "voucher-pre-reserva-onix.png",
    contentId,
  };
}
