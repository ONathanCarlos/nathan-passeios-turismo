import { AdminBookingPush } from "@/components/admin/AdminBookingPush";
import { useEffect, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { RefreshCw, CalendarCheck2, CheckCircle2, Clock } from "lucide-react";
import { fetchReservas, updateReservaStatus, type Reserva, type BookingDeliveryStatus } from "@/lib/db";
import { getFirstName } from "@/lib/firstName";
import { toast } from "sonner";

type StatusRow = "pendente" | "concluida";

const normalizeStatus = (status: string): StatusRow =>
  ["concluida", "concluído"].includes((status || "").toLowerCase()) ? "concluida" : "pendente";

const DELIVERY_LABEL: Record<BookingDeliveryStatus, string> = {
  queued: "Aguardando envio", working: "Enviando", sent: "Enviado", failed: "Falha no envio", skipped: "Não enviado",
};

export const ReservasSection = () => {
  const [filter, setFilter] = useState<"all" | StatusRow>("all");
  const [rows, setRows] = useState<Reserva[]>([]);
  const [loading, setLoading] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await fetchReservas(200));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleStatus = async (reservation: Reserva) => {
    const next: StatusRow = normalizeStatus(reservation.status) === "concluida" ? "pendente" : "concluida";
    if (next === "concluida" && !window.confirm(
      "Confirmar esta reserva? Isso não registra pagamento. Se o cliente pediu aviso por e-mail, a confirmação será enviada.",
    )) return;
    setPendingId(reservation.id);
    const ok = await updateReservaStatus(reservation.id, next);
    try {
      if (!ok) { toast.error("Não foi possível atualizar o status."); return; }
      toast.success(next === "concluida" ? "Reserva confirmada. Nenhum pagamento foi registrado." : "Reserva voltou a ficar pendente.");
      await load();
    } finally {
      setPendingId(null);
    }
  };

  const visibleRows = filter === "all" ? rows : rows.filter((row) => normalizeStatus(row.status) === filter);

  return (
    <div className="space-y-3">
      <AdminBookingPush />
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-foreground">Reservas</h3>
          <p className="text-[11px] text-muted-foreground">Pré-reservas recebidas pelo site e confirmação manual. O status não indica pagamento.</p>
        </div>
        <Button variant="outline" size="sm" className="border-turquoise/40" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1 h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </Button>
      </div>
      <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-2">
        {([["all", "Todas"], ["pendente", "Pré-reservas"], ["concluida", "Confirmadas / concluídas"]] as const).map(([value, label]) => (
          <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} aria-pressed={filter === value}
            onClick={() => setFilter(value)}>{label}</Button>
        ))}
      </div>
      <div className="glass-card overflow-x-auto rounded-xl p-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Telefone</TableHead>
              <TableHead>E-mail / envio</TableHead>
              <TableHead>Destino</TableHead>
              <TableHead>Códigos do voucher</TableHead>
              <TableHead>Data</TableHead>
              <TableHead>Pax</TableHead>
              <TableHead>Cupom</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Aceite dos termos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="py-6 text-center text-muted-foreground">
                  <CalendarCheck2 className="mr-2 inline h-4 w-4" /> Nenhuma reserva neste filtro
                </TableCell>
              </TableRow>
            ) : visibleRows.map((reservation) => {
              const isDone = normalizeStatus(reservation.status) === "concluida";
              return (
                <TableRow key={reservation.id}>
                  <TableCell className="font-medium">{getFirstName(reservation.nome)}</TableCell>
                  <TableCell className="font-mono text-xs">{reservation.telefone}</TableCell>
                  <TableCell className="max-w-48 break-all text-xs">
                    {reservation.email || "—"}
                    {reservation.receipt_status && <p className="mt-1 text-muted-foreground">Voucher: {DELIVERY_LABEL[reservation.receipt_status]}</p>}
                    {reservation.confirmation_email_status && <p className="text-muted-foreground">Confirmação: {DELIVERY_LABEL[reservation.confirmation_email_status]}</p>}
                  </TableCell>
                  <TableCell className="text-xs">{reservation.destino}</TableCell>
                  <TableCell className="min-w-48 text-[10px]">
                    <div className="space-y-1">
                      {reservation.codigo_reserva && <div className="font-bold text-turquoise">{reservation.codigo_reserva}</div>}
                      {(reservation.voucher_items || []).map((item) => (
                        <div key={item.code} className="break-all"><span>{item.name}: </span><code>{item.code}</code></div>
                      ))}
                      {!reservation.codigo_reserva && !reservation.voucher_items?.length && "—"}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{reservation.data_viagem || "—"}</TableCell>
                  <TableCell className="text-xs">{reservation.passageiros ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{reservation.cupom_aplicado || "—"}</TableCell>
                  <TableCell className="text-xs">
                    {reservation.valor_com_desconto != null
                      ? `R$ ${reservation.valor_com_desconto}`
                      : reservation.valor_original != null ? `R$ ${reservation.valor_original}` : "—"}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => void toggleStatus(reservation)}
                      disabled={pendingId !== null || loading}
                      title={isDone ? "Voltar para pré-reserva" : "Confirmar reserva sem registrar pagamento"}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 ${
                        isDone
                          ? "border-emerald-500/40 bg-emerald-700/30 text-emerald-200 hover:bg-emerald-700/40"
                          : "border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {isDone ? (reservation.confirmed_at ? "Confirmada" : "Concluída") : "Confirmar pré-reserva"}
                    </button>
                  </TableCell>
                  <TableCell className="min-w-40 text-[10px]">
                    {reservation.terms_acceptance ? <>
                      <div className="font-semibold text-turquoise">{reservation.terms_acceptance.version}</div>
                      <time dateTime={reservation.terms_acceptance.accepted_at}>{new Date(reservation.terms_acceptance.accepted_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília)</time>
                    </> : "Sem registro / não aplicável"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
