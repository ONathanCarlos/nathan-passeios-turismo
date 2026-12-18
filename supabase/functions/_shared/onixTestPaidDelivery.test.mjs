import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatchTestPaidJob, hasSafeTestProject, makeTestReceiptPdf } from "./onixTestPaidDelivery.mjs";
const job = {
  id: "36ee7328-7874-47a6-950c-2f5600d7ce51", checkout_id: "15d259e7-ada1-4dd0-9230-6aa11f7934bc",
  state: "paid", channel: "customer_email", email: "TESTE@Exemplo.test", day: "2026-12-22",
  seats: 2, method: "pix", amount_cents: 18000,
};
const settings = {
  email: { testRecipient: "teste@exemplo.test", from: "Ônix TESTE <teste@notifica.exemplo.test>" },
  push: { testFingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
};
test("allow the explicit staging ref only, never the live backend", () => {
  const staging = "abcdefghijklmnopqrst", live = "tznharvftwgjpkqmxleb";
  assert.equal(hasSafeTestProject("https://" + staging + ".supabase.co", staging, live), true);
  assert.equal(hasSafeTestProject("https://" + live + ".supabase.co", live, live), false);
  assert.equal(hasSafeTestProject("https://" + staging + ".supabase.co.attacker.test", staging, live), false);
  assert.equal(hasSafeTestProject("https://user@" + staging + ".supabase.co", staging, live), false);
});
test("required test recipient exactly matches, pending payment cannot send", async () => {
  let count = 0;
  const fake = { email: async () => { count++; return 200; } };
  assert.equal(await dispatchTestPaidJob({ ...job, email: "outro@exemplo.test" }, settings, fake), "blocked");
  assert.equal(await dispatchTestPaidJob({ ...job, state: "pending" }, settings, fake), "blocked");
  assert.equal(await dispatchTestPaidJob(job, {}, fake), "retry");
  assert.equal(count, 0);
});
test("Resend retry repeats key and payload byte-for-byte; PDF is clearly fictitious", async () => {
  let first;
  const fake = { email: async (message) => {
    if (!first) { first = message; return 429; }
    assert.deepEqual(message, first); return 202;
  } };
  assert.equal(await dispatchTestPaidJob(job, settings, fake), "retry");
  assert.equal(await dispatchTestPaidJob(job, settings, fake), "accepted");
  assert.equal(first.idempotencyKey, "onix-test-paid/" + job.id);
  assert.deepEqual(first.payload.to, ["teste@exemplo.test"]);
  assert.match(first.payload.subject, /\[TESTE\]/);
  assert.match(first.payload.text, /R\$ 180,00/);
  assert.equal(first.payload.attachments[0].filename, "TESTE-15D259E7.pdf");
  const pdf = Buffer.from(first.payload.attachments[0].content, "base64").toString("ascii");
  assert.match(pdf, /^%PDF/);
  assert.match(pdf, /SEM VALIDADE PARA EMBARQUE/);
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
  assert.equal(pdf.includes(job.email), false);
  assert.match(makeTestReceiptPdf(["A (B)"]), /A \\\(B\\\)/);
});
test("restrict paid push to one explicitly allowlisted staging endpoint, retry safely, omit PII", async () => {
  const pushJob = { ...job, channel: "admin_push" };
  let first;
  const fake = {
    enrollment: async () => ({ subscription: { endpoint: "fixture" }, fingerprint: settings.push.testFingerprint }),
    push: async (sub, payload) => {
      assert.equal(sub.endpoint, "fixture");
      assert.deepEqual(Object.keys(payload).sort(), ["id", "kind"]);
      assert.equal(payload.kind, "paid_test");
      if (!first) { first = payload; throw new Error("network"); }
      assert.deepEqual(first, payload);
      return 201;
    },
  };
  assert.equal(await dispatchTestPaidJob(pushJob, settings, fake), "retry");
  assert.equal(await dispatchTestPaidJob(pushJob, settings, fake), "accepted");
  assert.equal(await dispatchTestPaidJob(pushJob, settings, {
    ...fake, enrollment: async () => ({ fingerprint: "wrong" }), push: async () => { throw new Error("must not send"); },
  }), "blocked");
  assert.equal(await dispatchTestPaidJob(pushJob, settings, { ...fake, push: async () => 410 }), "blocked");
});
