import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAdminToken } from "@/lib/adminAuth";

const PREVIEW = "https://id-preview--e52cb92f-bc76-4ce1-935e-5b4a0c257527.lovable.app";
const SCOPE = "/onix-push-pilot/";
const SCRIPT = "/onix-push-pilot-sw.js";
type Phase = "loading" | "ready" | "active" | "busy" | "blocked" | "unavailable";

async function callPilot(action: "config" | "test", subscription?: PushSubscription) {
  const token = getAdminToken();
  if (!token) throw new Error("Sessão encerrada. Entre no ADM novamente.");
  const { data, error } = await supabase.functions.invoke("admin-push-pilot", {
    body: { action, token, subscription: subscription?.toJSON() },
  });
  if (error || data?.ok !== true) {
    const status = error?.context instanceof Response ? error.context.status : undefined;
    if (status === 410) throw new Error("A inscrição expirou. Desative o teste e ative novamente.");
    if (status === 401) throw new Error("Sessão encerrada. Entre no ADM novamente.");
    throw new Error(action === "config" ? "O teste ainda não está disponível nesta prévia." : "O Chrome não aceitou o envio. Tente de novo em instantes.");
  }
  return data;
}

function applicationKey(key: string) {
  if (!/^B[A-Za-z0-9_-]{86}$/.test(key)) throw new Error("O teste ainda não está disponível nesta prévia.");
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
}

async function existingWorker() {
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  return registration?.scope === new URL(SCOPE, location.origin).href ? registration : undefined;
}

async function prepareWorker() {
  const registration = await existingWorker() || await navigator.serviceWorker.register(SCRIPT, { scope: SCOPE });
  const worker = registration.active || registration.waiting || registration.installing;
  if (!worker || worker.scriptURL !== new URL(SCRIPT, location.origin).href) throw new Error("Não foi possível preparar o Chrome.");
  if (worker.state !== "activated") {
    await new Promise<void>((resolve, reject) => {
      const finish = (ok: boolean) => {
        window.clearTimeout(timeout);
        worker.removeEventListener("statechange", check);
        if (ok) resolve(); else reject(new Error("Não foi possível preparar o Chrome."));
      };
      const check = () => {
        if (worker.state === "activated") finish(true);
        if (worker.state === "redundant") finish(false);
      };
      const timeout = window.setTimeout(() => finish(false), 8000);
      worker.addEventListener("statechange", check);
      check();
    });
  }
  return registration;
}

function Panel() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [notice, setNotice] = useState("");
  const key = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const subscription = useRef<PushSubscription | null>(null);

  useEffect(() => {
    if (window.self !== window.top) return;
    if (!window.isSecureContext || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
      setPhase("unavailable");
      setNotice("Abra esta prévia no Chrome do celular.");
      return;
    }
    let current = true;
    void (async () => {
      try {
        const config = await callPilot("config");
        const active = (await (await existingWorker())?.pushManager.getSubscription()) || null;
        if (!current) return;
        key.current = applicationKey(config.publicKey);
        subscription.current = active;
        setPhase(Notification.permission === "denied" ? "blocked" : active && Notification.permission === "granted" ? "active" : "ready");
      } catch (error) {
        if (!current) return;
        setPhase("unavailable");
        setNotice((error as Error).message);
      }
    })();
    return () => { current = false; };
  }, []);

  async function enable() {
    if (phase !== "ready" || !key.current) return;
    setPhase("busy");
    setNotice("");
    try {
      // The permission request must begin directly from the tap, before awaiting network or service worker work.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPhase(permission === "denied" ? "blocked" : "ready");
        return;
      }
      const registration = await prepareWorker();
      const current = await registration.pushManager.getSubscription();
      subscription.current = current || await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: key.current,
      });
      setPhase("active");
    } catch {
      setPhase("ready");
      setNotice("Não consegui ativar neste Chrome. Confira se ele pode mostrar notificações no Android.");
    }
  }

  async function send() {
    if (phase !== "active" || !subscription.current) return;
    setPhase("busy");
    try {
      await callPilot("test", subscription.current);
      setNotice("Teste enviado ao Chrome. Confira as notificações do celular.");
    } catch (error) {
      setNotice((error as Error).message);
    } finally { setPhase("active"); }
  }

  async function disable() {
    if (!subscription.current) return;
    setPhase("busy");
    try {
      await subscription.current.unsubscribe();
      subscription.current = null;
      setNotice("Teste desativado neste navegador.");
      setPhase("ready");
    } catch {
      setNotice("Não foi possível desativar. Você também pode bloquear notificações nas permissões do site.");
      setPhase("active");
    }
  }

  return (
    <section aria-labelledby="onix-push-title" className="rounded-xl border border-turquoise/25 p-3 space-y-2">
      <h4 id="onix-push-title" className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4" aria-hidden /> Aviso de pré-reserva no celular</h4>
      <p className="text-xs text-muted-foreground">Modo teste. Não cria reservas nem envia avisos de clientes.</p>
      {window.self !== window.top ? (
        <Button asChild variant="outline" size="sm"><a href={PREVIEW + "/admin"} target="_blank" rel="noopener noreferrer">Abrir prévia no Chrome</a></Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          {phase === "ready" && <Button variant="outline" size="sm" onClick={enable}>Receber notificações</Button>}
          {phase === "active" && <>
            <Button variant="outline" size="sm" onClick={send}>Enviar aviso de teste</Button>
            <Button variant="ghost" size="sm" onClick={disable}>Desativar neste Chrome</Button>
          </>}
        </div>
      )}
      {window.self === window.top && <p role="status" className="text-xs text-muted-foreground">
        {phase === "blocked" ? "Notificações bloqueadas. Permita nas configurações deste site no Chrome e recarregue a página."
          : notice || (phase === "loading" || phase === "busy" ? "Preparando…" : "")}
      </p>}
    </section>
  );
}

// Never show this pilot on the public domain, even if someone publishes the preview.
export function AdminPushPilot() {
  return typeof window !== "undefined" && window.location.origin === PREVIEW ? <Panel /> : null;
}
