import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  bookingPushApplicationKey, browserSupportsBookingPush, deleteBookingPushSubscription,
  ensureBookingPushWorker, findBookingPushRegistration, getBookingPushConfig, saveBookingPushSubscription,
} from "@/lib/bookingPush";

type Status = "loading" | "unsupported" | "unconfigured" | "blocked" | "active" | "inactive";

export const AdminBookingPush = () => {
  const [status, setStatus] = useState<Status>("loading");
  const [publicKey, setPublicKey] = useState<string>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!browserSupportsBookingPush()) {
      setStatus("unsupported");
      return;
    }
    let live = true;
    const inspect = async () => {
      try {
        const registration = await findBookingPushRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        const config = await getBookingPushConfig().catch(() => undefined);
        if (!live) return;
        setPublicKey(config?.publicKey);
        setStatus(subscription ? "active" : Notification.permission === "denied" ? "blocked" : config?.publicKey ? "inactive" : "unconfigured");
      } catch {
        if (live) setStatus("unconfigured");
      }
    };
    void inspect();
    return () => { live = false; };
  }, []);

  const enable = async () => {
    if (working || !publicKey) return;
    setWorking(true);
    setError("");
    let created: PushSubscription | null = null;
    try {
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "inactive");
        return;
      }
      const registration = await ensureBookingPushWorker();
      const existing = await registration.pushManager.getSubscription();
      if (!existing) created = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bookingPushApplicationKey(publicKey),
      });
      await saveBookingPushSubscription((existing || created)!);
      setStatus("active");
    } catch {
      if (created) await created.unsubscribe().catch(() => false);
      setError("Não foi possível ativar os avisos. Confira a conexão e tente novamente.");
    } finally {
      setWorking(false);
    }
  };

  const disable = async () => {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      const registration = await findBookingPushRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await deleteBookingPushSubscription(subscription.endpoint);
        await subscription.unsubscribe().catch(() => false);
      }
      setStatus(publicKey ? "inactive" : "unconfigured");
    } catch {
      setError("Não foi possível desativar os avisos. Tente novamente.");
    } finally {
      setWorking(false);
    }
  };

  const description = {
    loading: "Verificando disponibilidade neste navegador…",
    unsupported: "Este navegador não oferece notificações push para o site. Tente no Chrome, no endereço público da Ônix.",
    unconfigured: "Os avisos ainda não estão configurados no servidor.",
    blocked: "O navegador bloqueou as notificações. Permita os avisos nas configurações do site e recarregue a página.",
    active: "Avisos ativos neste navegador. Repita a ativação em outro aparelho se quiser receber lá também.",
    inactive: "Receba um aviso quando chegar uma nova pré-reserva. Ative uma vez em cada aparelho.",
  }[status];

  return (
    <section className="space-y-2 rounded-xl border border-border p-3" aria-label="Avisos de novas pré-reservas">
      <div className="flex items-center gap-2 font-semibold"><Bell aria-hidden="true" className="h-4 w-4" /> Avisos de novas pré-reservas</div>
      <p className="text-xs text-muted-foreground" role="status">{description}</p>
      {status === "inactive" && <Button type="button" size="sm" disabled={working} onClick={() => void enable()}>
        {working ? "Ativando…" : "Ativar notificações"}
      </Button>}
      {status === "active" && <Button type="button" size="sm" variant="outline" disabled={working} onClick={() => void disable()}>
        {working ? "Desativando…" : "Desativar neste aparelho"}
      </Button>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </section>
  );
};
