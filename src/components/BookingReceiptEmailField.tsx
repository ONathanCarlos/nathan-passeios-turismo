import { useEffect, useId, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Lang } from "@/lib/i18n";

const copy: Record<Lang, [string, string, string]> = {
  pt: ["E-mail (opcional)", "Receba o resumo do pedido e o voucher por e-mail.", "Informe um e-mail válido ou deixe o campo vazio."],
  es: ["Correo electrónico (opcional)", "Recibe el resumen de tu solicitud y el voucher por correo.", "Introduce un correo válido o deja el campo vacío."],
  en: ["Email (optional)", "Get your request summary and voucher by email.", "Enter a valid email address or leave this blank."],
  fr: ["E-mail (facultatif)", "Recevez le récapitulatif de votre demande et le bon par e-mail.", "Saisissez une adresse valide ou laissez ce champ vide."],
  it: ["Email (facoltativa)", "Ricevi il riepilogo della richiesta e il voucher via email.", "Inserisci un indirizzo valido o lascia il campo vuoto."],
};

export function useBookingReceiptEmail() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase.functions.invoke("public-data", { body: { action: "booking_notification_config" } });
        if (active && !error && data?.ok === true) setEnabled(data.email === true);
      } catch { /* the form and WhatsApp work without email */ }
    }
    void load();
    return () => { active = false; };
  }, []);
  return enabled;
}

export const validOptionalBookingEmail = (value: string) =>
  !value.trim() || (value.trim().length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value.trim()));

export function BookingReceiptEmailField({ lang, value, onChange, error, className }: {
  lang: Lang; value: string; onChange: (value: string) => void; error?: boolean; className?: string;
}) {
  const id = useId();
  const [label, hint, invalid] = copy[lang];
  return (
    <div className={`space-y-1.5 ${error ? "field-error" : ""}`}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="email" autoComplete="email" maxLength={200}
        value={value} onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint`} className={className} />
      <p id={`${id}-hint`} className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {error ? invalid : hint}
      </p>
    </div>
  );
}
