import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { buildBookingReceipt } from "./booking-receipt.ts";

const token = "a".repeat(42)+"A";
const voucherUrl = "https://onixturismobuzios.com.br/v#"+token;
const input = { destination:"Passeio de Buggy em Búzios", reference:"ONX-0001", date:"2026-12-31", schedule:"11:00", passengers:2, total:148.80, voucherUrl };

test("produces a branded valid-size PNG, with required warning and matched attachment CID", async()=>{
  const r=await buildBookingReceipt(input);
  assert.match(r.subject,/pré-reserva/);
  assert.match(r.text,/aguarda confirmação e não garante vaga ou embarque/);
  assert.match(r.text,/Passeio de Buggy em Búzios/);
  assert.match(r.text,/31 de dez\. de 2026/);
  assert.match(r.text,/R\$\s*148,80/);
  assert.match(r.text,/ONX-0001/);
  assert.ok(r.html.includes('href="'+voucherUrl+'"'));
  assert.ok(r.html.includes('src="cid:'+r.contentId+'"'));
  assert.equal(r.filename,"voucher-pre-reserva-onix.png");
  const b=Buffer.from(r.imageBase64,"base64");
  assert.deepEqual([...b.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  assert.equal(width,760);
  let ptr=8,data=[];
  while(ptr<b.length){
    const length=b.readUInt32BE(ptr), type=b.toString("ascii",ptr+4,ptr+8);
    if(type==="IDAT") data.push(b.subarray(ptr+8,ptr+8+length));
    ptr+=length+12;
  }
  const pixels=inflateSync(Buffer.concat(data));
  assert.equal(pixels.length,height*(width*3+1));
  assert.deepEqual([...pixels.subarray(1,4)],[94,228,223]); // turquoise brand stripe
  assert.deepEqual([...pixels.subarray(1+width*3*8+8,4+width*3*8+8)],[9,28,45]);
  assert.ok(b.length<40_000);
});

test("escapes customer-facing text and refuses noncanonical voucher links",async()=>{
  for(const bad of ["javascript:alert(1)","https://other.test/v#"+token,"https://onixturismobuzios.com.br/a#"+token,"https://onixturismobuzios.com.br/v?elsewhere=1#"+token]){
    const r=await buildBookingReceipt({destination:"<img onerror=alert(1)>&",voucherUrl:bad,locale:"bogus"});
    assert.match(r.html,/&lt;img onerror=alert\(1\)&gt;&amp;/);
    assert.ok(!r.html.includes(bad));
    assert.ok(!r.html.includes("<a href="));
    assert.ok(!r.text.includes(bad));
  }
});

test("uses supplied supported language and keeps reservation visibly pending",async()=>{
  const r=await buildBookingReceipt({...input, locale:"en-US"});
  assert.match(r.subject,/booking request/);
  assert.match(r.text,/pending confirmation/);
  assert.ok(r.html.includes('lang="en"'));
});

test("only explicit confirmation changes the status, without asserting payment", async()=>{
  const r=await buildBookingReceipt({...input, confirmed:true});
  assert.equal(r.subject,"Reserva confirmada");
  assert.match(r.text,/confirmou sua reserva/);
  assert.match(r.text,/não comprova pagamento/);
  assert.doesNotMatch(r.text,/aguarda confirmação|pré-reserva/);
  assert.match(r.html,/Reserva confirmada/);
  assert.equal(r.filename,"voucher-reserva-onix.png");
  const pending=await buildBookingReceipt({...input, confirmed:false});
  assert.notEqual(r.imageBase64,pending.imageBase64);
  assert.match(pending.text,/aguarda confirmação e não garante vaga ou embarque/);
  assert.match(pending.subject,/pré-reserva/);
});
