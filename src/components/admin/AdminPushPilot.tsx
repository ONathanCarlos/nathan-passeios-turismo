import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAdminToken } from "@/lib/adminAuth";

const PREVIEW = "https://id-preview--e52cb92f-bc76-4ce1-935e-5b4a0c257527.lovable.app";
const LIVE = "https://onixturismobuzios.com.br";
const PILOT = { fn: "admin-push-pilot", scope: "/onix-push-pilot/", script: "/onix-push-pilot-sw.js", live: false };
const ANDROID = { fn: "admin-push-android", scope: "/onix-android-booking/", script: "/onix-android-booking-sw.js", live: true };
type Mode = typeof PILOT;
type Phase = "loading" | "ready" | "active" | "busy" | "blocked" | "unavailable";

async function callPush(mode: Mode, action: "config" | "subscribe" | "unsubscribe" | "test" | "name_preference", subscription?: PushSubscription, showFirstName?: boolean) {
  const token = getAdminToken();
  if (!token) throw new Error("Sessão encerrada. Entre no ADM novamente.");
  const { data, error } = await supabase.functions.invoke(mode.fn, {
    body: { action, token, subscription: subscription?.toJSON(), ...(showFirstName === undefined ? {} : { showFirstName }) },
  });
  if (error || data?.ok !== true) {
    const status = error?.context instanceof Response ? error.context.status : undefined;
    if (status === 410) throw new Error("A inscrição expirou. Desative o teste e ative novamente.");
    if (status === 401) throw new Error("Sessão encerrada. Entre no ADM novamente.");
    throw new Error(action === "config"
      ? (mode.live ? "Não consegui consultar os avisos agora. Reabra a aba Reservas para tentar novamente." : "O teste ainda não está disponível nesta prévia.")
      : action === "test" ? "O Chrome não aceitou o envio. Tente de novo em instantes."
      : "Não consegui salvar a alteração neste momento. Tente novamente.");
  }
  return data;
}

function applicationKey(key: string) {
  if (!/^B[A-Za-z0-9_-]{86}$/.test(key)) throw new Error("O teste ainda não está disponível nesta prévia.");
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
}

async function existingWorker(mode: Mode) {
  const registration = await navigator.serviceWorker.getRegistration(mode.scope);
  const scriptUrl = new URL(mode.script, location.origin).href;
  return registration?.scope === new URL(mode.scope, location.origin).href &&
    [registration.active, registration.waiting, registration.installing].some(worker => worker?.scriptURL === scriptUrl)
    ? registration : undefined;
}

async function prepareWorker(mode: Mode) {
  const registration = await existingWorker(mode) || await navigator.serviceWorker.register(mode.script, { scope: mode.scope });
  const worker = registration.active || registration.waiting || registration.installing;
  if (!worker || worker.scriptURL !== new URL(mode.script, location.origin).href) throw new Error("Não foi possível preparar o Chrome.");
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

function Panel({ mode }: { mode: Mode }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [notice, setNotice] = useState("");
  const [firstName, setFirstName] = useState(false);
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
        const registration = await existingWorker(mode);
        // This worker has a narrow scope, so refresh it explicitly when the ADM reopens.
        if (mode.live && registration) await registration.update().catch(() => undefined);
        const active = (await registration?.pushManager.getSubscription()) || null;
        const config = await callPush(mode, "config", mode.live ? active ?? undefined : undefined);
        if (!current) return;
        key.current = applicationKey(config.publicKey);
        subscription.current = active;
        setFirstName(mode.live && config.showFirstName === true);
        setPhase(Notification.permission === "denied" ? "blocked" : active && Notification.permission === "granted" && (!mode.live || config.active === true) ? "active" : "ready");
      } catch (error) {
        if (!current) return;
        setPhase("unavailable");
        setNotice((error as Error).message);
      }
    })();
    return () => { current = false; };
  }, [mode]);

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
      const registration = await prepareWorker(mode);
      let current = await registration.pushManager.getSubscription();
      const oldKey = current?.options?.applicationServerKey;
      if (current && oldKey && new Uint8Array(oldKey).some((byte, i) => byte !== key.current![i])) {
        await current.unsubscribe();
        current = null;
      }
      const next = current || await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: key.current,
      });
      if (mode.live) {
        await callPush(mode, "subscribe", next);
        setFirstName(false);
        setNotice("Avisos de novas pré-reservas ativados neste Chrome.");
      }
      subscription.current = next;
      setPhase("active");
    } catch (error) {
      setPhase("ready");
      setNotice(error instanceof Error && error.message.startsWith("Não consegui salvar") ? error.message
        : "Não consegui ativar neste Chrome. Confira se ele pode mostrar notificações no Android.");
    }
  }

  async function changeFirstName(value: boolean) {
    if (phase !== "active" || !subscription.current) return;
    setPhase("busy");
    try {
      await callPush(mode, "name_preference", subscription.current, value);
      setFirstName(value);
      setNotice(value ? "Primeiro nome ativado para este Chrome." : "Avisos sem nome ativados.");
    } catch (error) {
      setNotice((error as Error).message);
    } finally { setPhase("active"); }
  }

  async function send() {
    if (phase !== "active" || !subscription.current) return;
    setPhase("busy");
    try {
      await callPush(mode, "test", subscription.current);
      setNotice("Teste enviado ao Chrome. Confira as notificações do celular.");
    } catch (error) {
      setNotice((error as Error).message);
    } finally { setPhase("active"); }
  }

  async function disable() {
    if (!subscription.current) return;
    setPhase("busy");
    try {
      if (mode.live) await callPush(mode, "unsubscribe", subscription.current);
      try { await subscription.current.unsubscribe(); } catch (error) { if (!mode.live) throw error; }
      subscription.current = null;
      setNotice(mode.live ? "Avisos desativados neste navegador." : "Teste desativado neste navegador.");
      setPhase("ready");
    } catch {
      setNotice("Não foi possível desativar. Você também pode bloquear notificações nas permissões do site.");
      setPhase("active");
    }
  }

  return (
    <section aria-labelledby="onix-push-title" className="rounded-xl border border-turquoise/25 p-3 space-y-2">
      <h4 id="onix-push-title" className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4" aria-hidden /> Aviso de pré-reserva no celular</h4>
      <p className="text-xs text-muted-foreground">{mode.live
        ? "Receba os avisos de novas pré-reservas neste Chrome. Só um celular pode ficar ativo por vez."
        : "Modo teste. Não cria reservas nem envia avisos de clientes."}</p>
      {window.self !== window.top ? (
        <Button asChild variant="outline" size="sm"><a href={PREVIEW + "/admin"} target="_blank" rel="noopener noreferrer">Abrir prévia no Chrome</a></Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          {phase === "ready" && <Button variant="outline" size="sm" onClick={enable}>Receber notificações</Button>}
          {mode.live && phase === "active" && <label className="flex w-full items-start gap-2 text-xs">
            <input type="checkbox" className="mt-0.5 accent-cyan-500" checked={firstName}
              aria-describedby="onix-first-name-note" onChange={(event) => void changeFirstName(event.target.checked)} />
            <span>Mostrar primeiro nome nos avisos
              <span id="onix-first-name-note" className="block text-muted-foreground">O nome pode aparecer na tela bloqueada.</span>
            </span>
          </label>}
          {phase === "active" && <>
            <Button variant="outline" size="sm" onClick={send}>Enviar aviso de teste</Button>
            <Button variant="ghost" size="sm" onClick={disable}>Desativar neste Chrome</Button>
          </>}
        </div>
      )}
      {mode.live && <details className="text-xs text-muted-foreground">
        <summary>Como fazer o aviso aparecer na tela</summary>
        <p className="mt-1">No Android, mantenha o aviso pressionado e abra as configurações da categoria. Marque Alerta e, se aparecer, Mostrar na tela. Não perturbe pode esconder o banner.</p>
      </details>}
      {window.self === window.top && <p role="status" className="text-xs text-muted-foreground">
        {phase === "blocked" ? "Notificações bloqueadas. Permita nas configurações deste site no Chrome e recarregue a página."
          : notice || (phase === "loading" || phase === "busy" ? "Preparando…" : "")}
      </p>}
    </section>
  );
}

export function AdminPushPilot() {
  if (typeof window === "undefined") return null;
  if (window.location.origin === PREVIEW) return <Panel mode={PILOT} />;
  if (window.location.origin === LIVE && /Android/i.test(navigator.userAgent)) return <Panel mode={ANDROID} />;
  return null;
}
