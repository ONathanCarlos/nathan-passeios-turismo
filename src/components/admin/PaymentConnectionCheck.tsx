import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { getAdminToken, useIsAdmin } from "@/lib/adminAuth";
import { supabase } from "@/integrations/supabase/client";

const officialOrigin = "https://onixturismobuzios.com.br";
const failed = "Não foi possível confirmar a conexão agora. Nenhuma cobrança foi criada.";

export function PaymentConnectionCheck() {
  const isAdmin = useIsAdmin();
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  if (!isAdmin || window.location.origin !== officialOrigin) return null;

  async function verify() {
    if (busy.current) return;
    const token = getAdminToken();
    if (!token) {
      setMessage("Entre novamente no modo ADM para testar a conexão.");
      return;
    }
    busy.current = true;
    setLoading(true);
    setMessage("");
    try {
      const {data,error} = await supabase.functions.invoke("onix-payment-readiness",{body:{token}});
      if (!error && data?.ok === true && data?.connected === true && data?.chargingEnabled === false) {
        setMessage("Conexão verificada com o Mercado Pago. Cobranças continuam desativadas.");
      } else if (error?.context instanceof Response && error.context.status === 401) {
        setMessage("Sua sessão de ADM expirou. Entre novamente e repita a verificação.");
      } else {
        setMessage(failed);
      }
    } catch {
      setMessage(failed);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return <section className="rounded-xl border border-border p-3 space-y-2" aria-label="Conexão Mercado Pago">
    <Button type="button" variant="outline" disabled={loading} onClick={() => void verify()}>
      {loading ? "Verificando…" : "Verificar conexão com Mercado Pago"}
    </Button>
    <p className="text-xs text-muted-foreground">Só consulta a conta. Não cria nem ativa cobranças.</p>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
