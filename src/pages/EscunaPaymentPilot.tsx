import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  confirmPilot, expirePilot, formatPilotBrl, parseFullBrl, recordSimulation, releasePilot, startPilot,
  type PilotBooking, type PilotMethod,
} from "@/lib/escunaPaymentPilot";

const labels = {
  prebooked: "Pré-reserva · aguardando liberação",
  awaiting: "Aguardando pagamento de teste",
  paid: "Pagamento simulado aprovado · aguardando confirmação da Ônix",
  confirmed: "Reserva de teste confirmada",
  expired: "Prazo de pagamento expirado",
} as const;

export default function EscunaPaymentPilot() {
  const [pix, setPix] = useState("70,00");
  const [credit, setCredit] = useState("77,00");
  const [method, setMethod] = useState<PilotMethod>("pix");
  const [booking, setBooking] = useState<PilotBooking>();
  const [checked, setChecked] = useState(false);
  const [opened, setOpened] = useState(false);
  const [feedback, setFeedback] = useState("");
  const fullCents = parseFullBrl(method === "pix" ? pix : credit);

  const simulate = (approved: boolean) => {
    if (!booking?.releaseId) return;
    const next = recordSimulation(booking, {
      releaseId: booking.releaseId, paymentId: crypto.randomUUID(), amountCents: booking.fullCents,
      currency: "BRL", method: booking.method, approved, environment: "simulation",
    }, Date.now());
    setBooking(next);
    setFeedback(next.phase === "paid" ? "Aviso no ADM: pagamento de teste aprovado." :
      next.phase === "expired" ? "Prazo encerrado. Nenhum pagamento processado." : "Pagamento simulado recusado.");
  };

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
      <p className="rounded-lg border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm font-semibold">
        Ambiente local de teste. Nenhum valor será cobrado.
      </p>
      <div>
        <h1 className="text-2xl font-bold">Piloto de pagamento da Escuna</h1>
        <p className="mt-1 text-sm text-muted-foreground">Use somente informações fictícias. Não há acesso a reservas do site.</p>
      </div>
      {!booking ? (
        <form className="space-y-4 rounded-xl border border-border p-4" onSubmit={(event) => {
          event.preventDefault();
          if (fullCents !== null) setBooking(startPilot(method, fullCents));
        }}>
          <h2 className="font-semibold">1. Pré-reserva</h2>
          <p className="text-sm text-muted-foreground">Valores totais de exemplo, já com os ajustes que seriam conferidos pela Ônix.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">Total no Pix (R$)
              <Input inputMode="decimal" value={pix} onChange={(e) => setPix(e.target.value)} />
            </label>
            <label className="space-y-1 text-sm">Total no crédito (R$)
              <Input inputMode="decimal" value={credit} onChange={(e) => setCredit(e.target.value)} />
            </label>
          </div>
          <label className="block space-y-1 text-sm">Forma de pagamento
            <select className="block w-full rounded-md border border-input bg-background p-2"
              value={method} onChange={(e) => setMethod(e.target.value === "credit" ? "credit" : "pix")}>
              <option value="pix">Pix</option><option value="credit">Cartão de crédito</option>
            </select>
          </label>
          <Button disabled={fullCents === null} type="submit">Simular pré-reserva</Button>
        </form>
      ) : (
        <>
          <section className="space-y-3 rounded-xl border border-border p-4">
            <h2 className="font-semibold">Reserva de teste</h2>
            <p>Valor total: <strong>{formatPilotBrl(booking.fullCents)}</strong> · {booking.method === "pix" ? "Pix" : "Cartão de crédito"}</p>
            <p role="status">{labels[booking.phase]}</p>
            {booking.phase !== "confirmed" && <p className="text-sm text-muted-foreground">A vaga não está garantida até a confirmação da Ônix.</p>}
          </section>
          {booking.phase === "prebooked" && (
            <section className="space-y-3 rounded-xl border border-border p-4">
              <h2 className="font-semibold">2. ADM simulado</h2>
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                Conferi a vaga no horário do passeio e o valor total.
              </label>
              <Button disabled={!checked} onClick={() => setBooking(releasePilot(booking, checked, crypto.randomUUID(), Date.now()))}>
                Liberar pagamento de teste
              </Button>
            </section>
          )}
          {booking.phase === "awaiting" && (
            <section className="space-y-3 rounded-xl border border-border p-4">
              <h2 className="font-semibold">3. Pagamento simulado</h2>
              <Button onClick={() => {
                const next = expirePilot(booking, Date.now());
                setBooking(next);
                setOpened(next.phase === "awaiting");
              }}>{booking.method === "pix" ? "Simular geração do Pix" : "Simular abertura do checkout"}</Button>
              {opened && <>
                <p className="text-sm text-muted-foreground">{booking.method === "pix"
                  ? "O Pix real terá QR e Copia e Cola. Esta simulação não gera código pagável."
                  : "O cartão será digitado no Mercado Pago. Esta simulação não abre checkout nem pede dados."}</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => simulate(true)}>Simular aprovação</Button>
                  <Button variant="outline" onClick={() => simulate(false)}>Simular recusa</Button>
                </div>
              </>}
              <Button variant="ghost" onClick={() => {
                setBooking(expirePilot(booking, (booking.expiresAt ?? Date.now())));
                setFeedback("Prazo de teste encerrado.");
              }}>Simular expiração</Button>
            </section>
          )}
          {booking.phase === "paid" && (
            <section className="space-y-3 rounded-xl border border-border p-4">
              <h2 className="font-semibold">4. ADM simulado</h2>
              <Button onClick={() => { setBooking(confirmPilot(booking)); setFeedback(""); }}>Confirmar reserva de teste</Button>
            </section>
          )}
          {feedback && <p aria-live="polite" className="text-sm">{feedback}</p>}
          <Button variant="outline" onClick={() => {
            setBooking(undefined); setChecked(false); setOpened(false); setFeedback("");
          }}>Reiniciar simulação</Button>
        </>
      )}
      <Link to="/passeios/escuna" className="text-sm underline">Voltar para a Escuna</Link>
    </main>
  );
}
