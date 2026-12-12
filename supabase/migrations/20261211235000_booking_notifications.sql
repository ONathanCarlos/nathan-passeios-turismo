-- Opt-in delivery infrastructure. No historical backfill and no payment changes.
ALTER TABLE public.reservas ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.booking_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 20 AND 2048),
  p256dh text NOT NULL CHECK (length(p256dh) = 87),
  auth text NOT NULL CHECK (length(auth) = 22),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.booking_delivery_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.reservas(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('push', 'receipt', 'confirmation')),
  target_key text NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'working', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0,
  run_after timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (reservation_id, kind, target_key)
);
CREATE INDEX IF NOT EXISTS booking_delivery_ready_idx
  ON public.booking_delivery_jobs (run_after, created_at) WHERE state IN ('queued', 'working');
CREATE INDEX IF NOT EXISTS booking_delivery_receipt_target_idx
  ON public.booking_delivery_jobs (target_key, created_at DESC) WHERE kind = 'receipt';

ALTER TABLE public.booking_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_push_subscriptions, public.booking_delivery_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_push_subscriptions, public.booking_delivery_jobs TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_booking_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.booking_delivery_jobs (reservation_id, kind, target_key)
    SELECT NEW.id, 'push', s.id::text FROM public.booking_push_subscriptions s
    WHERE NEW.status = 'pendente'
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_booking_receipt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  recipient text;
  recipient_key text;
  eligible boolean;
BEGIN
  IF NEW.status <> 'issued' OR NEW.mensagem_ciphertext IS NULL OR NEW.mensagem_iv IS NULL THEN RETURN NEW; END IF;
  SELECT lower(trim(r.email)), r.confirmed_at IS NOT NULL
    INTO recipient, eligible FROM public.reservas r
    WHERE r.id = NEW.reserva_id AND r.created_at >= TG_ARGV[0]::timestamptz
      AND r.created_at > now() - interval '1 day';
  IF recipient IS NULL OR length(recipient) > 200 OR recipient !~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+[.][^[:space:]@<>,;]+$' THEN RETURN NEW; END IF;
  recipient_key := md5(recipient);
  PERFORM pg_advisory_xact_lock(hashtext('onix-reservation-receipt:' || recipient_key));
  IF (SELECT count(*) FROM public.booking_delivery_jobs
      WHERE kind = 'receipt' AND target_key = recipient_key AND created_at > now() - interval '10 minutes') >= 3
    THEN RETURN NEW; END IF;
  INSERT INTO public.booking_delivery_jobs (reservation_id, kind, target_key)
    VALUES (NEW.reserva_id, 'receipt', recipient_key) ON CONFLICT DO NOTHING;
  IF eligible THEN
    INSERT INTO public.booking_delivery_jobs (reservation_id, kind, target_key)
      VALUES (NEW.reserva_id, 'confirmation', recipient_key) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_booking_confirmation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.confirmed_at IS NULL AND NEW.confirmed_at IS NOT NULL AND NEW.status = 'concluida' THEN
    INSERT INTO public.booking_delivery_jobs (reservation_id, kind, target_key)
      SELECT NEW.id, 'confirmation', j.target_key
      FROM public.booking_delivery_jobs j WHERE j.reservation_id = NEW.id AND j.kind = 'receipt'
      ON CONFLICT (reservation_id, kind, target_key) DO UPDATE
      SET state = 'queued', attempts = 0, run_after = now(), created_at = now(), finished_at = NULL
      WHERE booking_delivery_jobs.state = 'skipped';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_booking_deliveries(p_limit integer DEFAULT 8)
RETURNS SETOF public.booking_delivery_jobs LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH candidates AS (
    SELECT j.id FROM public.booking_delivery_jobs j
    WHERE j.state IN ('queued', 'working') AND j.run_after <= now()
    ORDER BY j.run_after, j.created_at, CASE j.kind WHEN 'receipt' THEN 0 ELSE 1 END
    LIMIT greatest(1, least(coalesce(p_limit, 8), 12))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.booking_delivery_jobs j
  SET state = 'working', run_after = now() + interval '3 minutes', attempts = j.attempts + 1
  FROM candidates q WHERE j.id = q.id RETURNING j.*;
$$;

DROP TRIGGER IF EXISTS booking_push_on_insert ON public.reservas;
CREATE TRIGGER booking_push_on_insert AFTER INSERT ON public.reservas
FOR EACH ROW EXECUTE FUNCTION public.enqueue_booking_push();
DROP TRIGGER IF EXISTS booking_receipt_on_voucher ON public.reserva_voucher_emissoes;
DO $$
BEGIN
  EXECUTE format(
    'CREATE TRIGGER booking_receipt_on_voucher AFTER UPDATE OF mensagem_ciphertext ON public.reserva_voucher_emissoes FOR EACH ROW EXECUTE FUNCTION public.enqueue_booking_receipt(%L)',
    now()::text
  );
END;
$$;
DROP TRIGGER IF EXISTS booking_confirmation_on_status ON public.reservas;
CREATE TRIGGER booking_confirmation_on_status AFTER UPDATE OF confirmed_at ON public.reservas
FOR EACH ROW EXECUTE FUNCTION public.enqueue_booking_confirmation();

REVOKE ALL ON FUNCTION public.enqueue_booking_push(), public.enqueue_booking_receipt(),
  public.enqueue_booking_confirmation(), public.claim_booking_deliveries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_booking_deliveries(integer) TO service_role;
