// Staging-only delivery policy. This file has no direct network, environment or database access.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const TEST_EMAIL_SUBJECT = "[TESTE] Ônix Turismo • pagamento simulado aprovado";

const emailAddress = (value) => {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return text.length <= 254 && EMAIL.test(text) ? text : "";
};

export function hasSafeTestProject(url, expectedRef, liveRef) {
  if (!/^[a-z0-9]{20}$/.test(expectedRef) || !/^[a-z0-9]{20}$/.test(liveRef) || expectedRef === liveRef) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === "https://" + expectedRef + ".supabase.co" && parsed.pathname === "/" &&
      !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  } catch { return false; }
}

export function makeTestReceiptPdf(lines) {
  const escape = (value) => value.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&");
  const stream = "BT /F1 18 Tf 48 785 Td " + lines.map((s, i) =>
    (i ? "0 -32 Td /F1 12 Tf " : "") + "(" + escape(s) + ") Tj ").join("") + "ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += (i + 1) + " 0 obj\n" + obj + "\nendobj\n";
  });
  const xref = pdf.length;
  return pdf + "xref\n0 6\n0000000000 65535 f \n" +
    offsets.slice(1).map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
}

export function buildTestPaidMail(job, allowedRecipient, from) {
  const to = emailAddress(job.email);
  if (!to || to !== emailAddress(allowedRecipient)) return null;
  if (typeof from !== "string" || from.length > 200 || !from.trim() || /[\r\n]/.test(from)) return null;
  if (!ID.test(job.id ?? "") || !ID.test(job.checkout_id ?? "") ||
    !DAY.test(job.day ?? "") || !Number.isSafeInteger(job.seats) || job.seats < 1 ||
    !Number.isSafeInteger(job.amount_cents) || job.amount_cents < 1 ||
    !["pix", "credit"].includes(job.method)) return null;
  const code = "TESTE-" + job.checkout_id.slice(0, 8).toUpperCase();
  const formattedDay = job.day.split("-").reverse().join("/");
  const method = job.method === "pix" ? "Pix" : "Cartão de crédito";
  const amount = "R$ " + (job.amount_cents / 100).toFixed(2).replace(".", ",");
  const text = [
    "Ônix Turismo Búzios | AMBIENTE DE TESTE",
    "O pagamento de teste do passeio de Escuna foi aprovado.",
    "Referência: " + code,
    "Data do passeio: " + formattedDay,
    "Passageiros: " + job.seats,
    "Forma simulada: " + method,
    "Valor simulado: " + amount,
    "O comprovante anexo é fictício e não é válido para embarque.",
  ].join("\n");
  const pdf = makeTestReceiptPdf([
    "ONIX TURISMO BUZIOS | TESTE", "Comprovante ficticio: " + code,
    "Escuna - " + formattedDay, "Passageiros: " + job.seats,
    "Forma simulada: " + (job.method === "pix" ? "Pix" : "Cartao de credito"),
    "Valor simulado: " + amount, "SEM VALIDADE PARA EMBARQUE.",
  ]);
  return { idempotencyKey: "onix-test-paid/" + job.id, payload: {
    from, to: [to], subject: TEST_EMAIL_SUBJECT, text,
    attachments: [{ filename: code + ".pdf", content: btoa(pdf) }],
  } };
}

export function classifyProviderStatus(status, channel) {
  if (status >= 200 && status < 300) return "accepted";
  if (channel === "admin_push" && (status === 404 || status === 410)) return "blocked";
  // Resend 409 can be an in-flight request for the same immutable payload.
  if (!status || status === 408 || status === 425 || status === 429 || status >= 500 ||
      (channel === "customer_email" && status === 409)) return "retry";
  return "failed";
}

export async function dispatchTestPaidJob(job, config, transport) {
  if (job?.state !== "paid" || !ID.test(job.id ?? "") || !ID.test(job.checkout_id ?? "")) return "blocked";
  try {
    if (job.channel === "customer_email") {
      if (!config.email) return "retry";
      const message = buildTestPaidMail(job, config.email.testRecipient, config.email.from);
      if (!message) return "blocked";
      return classifyProviderStatus(await transport.email(message), job.channel);
    }
    if (job.channel === "admin_push") {
      if (!config.push) return "retry";
      const enrollment = await transport.enrollment();
      if (!enrollment || enrollment.fingerprint !== config.push.testFingerprint) return "blocked";
      return classifyProviderStatus(await transport.push(enrollment.subscription, { kind: "paid_test", id: job.id }), job.channel);
    }
    return "blocked";
  } catch { return "retry"; }
}
