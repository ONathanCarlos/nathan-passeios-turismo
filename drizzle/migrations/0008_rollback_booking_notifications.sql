-- Reverse only the inactive booking notifications feature. Leave migration history intact.
-- Stop, instead of deleting information, if the feature has been used since inspection.
DO $rollback$
BEGIN
  PERFORM set_config('lock_timeout', '3s', true);
  LOCK TABLE public.reservas IN ACCESS EXCLUSIVE MODE;
  IF to_regclass('public.booking_delivery_jobs') IS NOT NULL THEN
    LOCK TABLE public.booking_delivery_jobs IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.booking_delivery_jobs) THEN
      RAISE EXCEPTION 'booking_delivery_jobs is not empty; aborting rollback';
    END IF;
  END IF;
  IF to_regclass('public.booking_push_subscriptions') IS NOT NULL THEN
    LOCK TABLE public.booking_push_subscriptions IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.booking_push_subscriptions) THEN
      RAISE EXCEPTION 'booking_push_subscriptions is not empty; aborting rollback';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reservas' AND column_name = 'confirmed_at'
  ) THEN
    IF EXISTS (SELECT 1 FROM public.reservas WHERE confirmed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'manual confirmations exist; aborting rollback';
    END IF;
  END IF;

  DROP TRIGGER IF EXISTS booking_push_on_insert ON public.reservas;
  DROP TRIGGER IF EXISTS booking_confirmation_on_status ON public.reservas;
  DROP TRIGGER IF EXISTS booking_receipt_on_voucher ON public.reserva_voucher_emissoes;
  DROP FUNCTION IF EXISTS public.enqueue_booking_push();
  DROP FUNCTION IF EXISTS public.enqueue_booking_confirmation();
  DROP FUNCTION IF EXISTS public.enqueue_booking_receipt();
  DROP FUNCTION IF EXISTS public.claim_booking_deliveries(integer);
  DROP TABLE IF EXISTS public.booking_delivery_jobs;
  DROP TABLE IF EXISTS public.booking_push_subscriptions;
  ALTER TABLE public.reservas DROP COLUMN IF EXISTS confirmed_at;
END
$rollback$;
