import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getAdminToken } from "@/lib/adminAuth";
import { saoPauloToday } from "@/lib/tourAvailability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface SlotTour { key: string; nome_pt: string }
interface Slot { id: string; time: string; starts_at: string; remaining: number; revision: number }

const errors: Record<string, string> = {
  checkout_slots_disabled: "A agenda de saídas não está habilitada para este ambiente.",
  departure_schema_unavailable: "A agenda de saídas ainda não está pronta. Nenhuma vaga foi alterada.",
  unauthorized: "Sua sessão do ADM expirou. Entre novamente.",
  slot_changed_refresh: "As vagas mudaram desde a última consulta. Selecione o horário novamente e confira o saldo antes de salvar.",
  tour_unavailable: "Este passeio não está mais ativo. Atualize o painel.",
  invalid_input: "Confira se a data e o horário são futuros e se o saldo é um número inteiro entre 0 e 1.000.",
};

async function slotsAdmin<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-data", {
    body: { action, token: getAdminToken(), ...input },
  });
  if (error || data?.ok !== true) {
    const context = (error as { context?: Response } | null)?.context;
    const body = context && typeof context.json === "function" ? await context.json().catch(() => null) : null;
    throw new Error(body?.error || data?.error || "checkout_slots_unavailable");
  }
  return data as T;
}

export function CheckoutSlotsAdmin() {
  // On production the existing signed admin function advertises readiness;
  // no Lovable build-time read of secrets or feature flags is required.
  const canDiscover = !!getAdminToken() && (
    window.location.origin === "https://onixturismobuzios.com.br" ||
    import.meta.env.VITE_ONIX_DEPARTURE_ADMIN === "1"
  );
  const [open, setOpen] = useState(false);
  const [tour, setTour] = useState("");
  const [date, setDate] = useState(saoPauloToday);
  const [time, setTime] = useState("");
  const [remaining, setRemaining] = useState("");
  const [editing, setEditing] = useState<Slot | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: true }>();

  const tours = useQuery({
    queryKey: ["checkout-slot-tours"], enabled: canDiscover, retry: false, staleTime: 10_000,
    queryFn: () => slotsAdmin<{ tours: SlotTour[] }>("checkout_slot_tours"),
  });
  const slots = useQuery({
    queryKey: ["checkout-slots", tour, date], enabled: open && !!tour && !!date, retry: false,
    queryFn: () => slotsAdmin<{ slots: Slot[] }>("checkout_slots_for_day", { tour_key: tour, date }),
  });
  const clearEditor = () => { setEditing(null); setTime(""); setRemaining(""); setMessage(undefined); };
  const changeOpen = (next: boolean) => {
    if (saving) return;
    if (!next) clearEditor();
    setOpen(next);
  };
  const pickSlot = (slot: Slot) => {
    setEditing(slot);
    setTime(slot.time);
    setRemaining(String(slot.remaining));
    setMessage(undefined);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!tour || !date || !time || !/^\d+$/.test(remaining) || saving || !slots.isSuccess || slots.isFetching) return;
    if (!editing && slots.data.slots.some((slot) => slot.time === time)) {
      setMessage({ text: "Este horário já existe. Selecione-o na lista para ajustar o saldo.", error: true });
      return;
    }
    setSaving(true);
    setMessage(undefined);
    try {
      await slotsAdmin("checkout_slot_save", {
        tour_key: tour, date, time, remaining: Number(remaining), expected_revision: editing?.revision ?? null,
      });
      clearEditor();
      setMessage({ text: "Vagas salvas para este horário." });
      await slots.refetch();
    } catch (error) {
      const code = (error as Error).message;
      if (code === "slot_changed_refresh") {
        clearEditor();
        await slots.refetch();
      }
      setMessage({ text: errors[code] || "Não foi possível salvar as vagas. Atualize a lista e tente novamente.", error: true });
    } finally {
      setSaving(false);
    }
  };

  // Hidden by default outside the verified CMS, when the server's
  // independent flag is off, or when the agenda table is unavailable.
  if (!canDiscover || !tours.isSuccess) return null;
  const listError = slots.error;
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="min-h-11">Vagas por data e horário</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Vagas por data e horário</DialogTitle>
          <DialogDescription>
            Informe o saldo livre confirmado com o parceiro, sem contar vagas vendidas ou retidas. Use zero para fechar o horário na agenda. Este controle não ativa pagamento.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Passeio
            <select className="block min-h-11 w-full rounded-lg border border-input bg-background px-2"
              value={tour} disabled={saving || !tours.isSuccess} onChange={(event) => { setTour(event.target.value); clearEditor(); }}>
              <option value="">Selecione</option>
              {tours.data?.tours.map((item) => <option key={item.key} value={item.key}>{item.nome_pt}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">Data do passeio
            <Input className="h-11" type="date" min={saoPauloToday()} value={date} required disabled={saving}
              onChange={(event) => { setDate(event.target.value); clearEditor(); }} />
          </label>
        </div>
        {(tours.isFetching || (tour && date && slots.isFetching)) && <p role="status" className="text-sm">Consultando horários…</p>}
        {listError && <div className="space-y-2">
          <p role="alert" className="text-sm text-amber-200">{errors[listError.message] || "Não foi possível consultar os horários."}</p>
          <Button size="sm" variant="outline" onClick={() => void slots.refetch()}>Tentar novamente</Button>
        </div>}
        {tour && date && slots.isSuccess && <>
          <div className="space-y-2">
            <p className="text-sm font-medium">Horários cadastrados (Brasília)</p>
            {slots.data.slots.length ? <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {slots.data.slots.map((slot) => (
                <Button variant={editing?.id === slot.id ? "default" : "outline"} key={slot.id}
                  className="min-h-11" disabled={saving || new Date(slot.starts_at).getTime() <= Date.now()}
                  onClick={() => pickSlot(slot)} aria-pressed={editing?.id === slot.id}>
                  {slot.time} · {slot.remaining === 1 ? "1 vaga" : `${slot.remaining} vagas`}
                </Button>
              ))}
            </div> : <p className="text-sm text-muted-foreground">Sem horário cadastrado. As pré-reservas seguem no fluxo atual.</p>}
          </div>
          <form className="space-y-3 rounded-xl border border-border p-3" onSubmit={(event) => void save(event)}>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <p className="text-sm font-semibold">{editing ? `Ajustar saldo das ${editing.time}` : "Cadastrar horário"}</p>
              {editing && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={clearEditor}>Novo horário</Button>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Horário (Brasília)
                <Input type="time" className="h-11" required step="60" value={time} disabled={saving || !!editing}
                  onChange={(event) => setTime(event.target.value)} />
              </label>
              <label className="space-y-1 text-sm">Vagas livres
                <Input type="number" className="h-11" min={0} max={1000} step={1} required value={remaining}
                  disabled={saving} onChange={(event) => setRemaining(event.target.value)} />
              </label>
            </div>
            <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={saving || slots.isFetching || !time || remaining === ""}>
              {saving ? "Salvando…" : "Salvar vagas"}
            </Button>
          </form>
        </>}
        {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-amber-200" : "text-sm text-foreground"}>{message.text}</p>}
      </DialogContent>
    </Dialog>
  );
}
