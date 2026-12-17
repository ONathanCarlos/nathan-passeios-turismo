CREATE TABLE public.tour_day_occupancy (
 tour_key text NOT NULL CHECK(tour_key IN ('escuna','catamara','jardineira','arraial','cabofrio')),
 travel_date date NOT NULL,
 external_seats integer NOT NULL DEFAULT 0 CHECK(external_seats>=0),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tour_key,travel_date)
);
CREATE TABLE public.reservation_seat_confirmations (
 reservation_id uuid NOT NULL REFERENCES public.reservas(id) ON DELETE CASCADE,
 tour_key text NOT NULL CHECK(tour_key IN ('escuna','catamara','jardineira','arraial','cabofrio')),
 travel_date date NOT NULL,
 adults integer NOT NULL CHECK(adults>=0),
 children integer NOT NULL CHECK(children>=0),
 confirmed_at timestamptz NOT NULL DEFAULT now(),
 CHECK(adults+children BETWEEN 1 AND 500),
 PRIMARY KEY(reservation_id,tour_key,travel_date)
);
CREATE INDEX reservation_seats_day ON public.reservation_seat_confirmations(tour_key,travel_date);
REVOKE ALL ON public.tour_day_occupancy,public.reservation_seat_confirmations FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.tour_day_occupancy,public.reservation_seat_confirmations TO service_role;
ALTER TABLE public.tour_day_occupancy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservation_seat_confirmations ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.tour_day_availability(p_date date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_agg(jsonb_build_object('tour_key',k,'date',p_date,'remaining',CASE WHEN o.reviewed_at IS NULL THEN NULL ELSE greatest(0,cap-coalesce(s.n,0)-o.external_seats) END))
 FROM (VALUES('escuna',50),('catamara',70),('jardineira',20),('arraial',30),('cabofrio',30)) c(k,cap)
 LEFT JOIN public.tour_day_occupancy o ON o.tour_key=k AND o.travel_date=p_date
 LEFT JOIN LATERAL (SELECT sum(adults+children)::integer n FROM public.reservation_seat_confirmations f JOIN public.reservas r ON r.id=f.reservation_id WHERE f.tour_key=k AND f.travel_date=p_date AND r.status='concluida') s ON true;
$$;
CREATE FUNCTION public.set_tour_day_occupancy(p_key text,p_date date,p_seats integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cap integer; occupied integer;
BEGIN
 cap:=CASE p_key WHEN 'escuna' THEN 50 WHEN 'catamara' THEN 70 WHEN 'jardineira' THEN 20 WHEN 'arraial' THEN 30 WHEN 'cabofrio' THEN 30 END;
 IF cap IS NULL OR p_date IS NULL OR p_seats IS NULL OR p_seats<0 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_key||p_date::text,0));
 SELECT coalesce(sum(f.adults+f.children),0) INTO occupied FROM public.reservation_seat_confirmations f JOIN public.reservas r ON r.id=f.reservation_id WHERE f.tour_key=p_key AND f.travel_date=p_date AND r.status='concluida';
 IF occupied+p_seats>cap THEN RAISE EXCEPTION 'capacity_exceeded'; END IF;
 INSERT INTO public.tour_day_occupancy VALUES(p_key,p_date,p_seats,now()) ON CONFLICT(tour_key,travel_date) DO UPDATE SET external_seats=p_seats,reviewed_at=now();
END $$;
CREATE FUNCTION public.confirm_reservation_seats(p_id uuid,p_key text,p_date date,p_adults integer,p_children integer,p_confirm boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cap integer; occupied integer; ext integer;
BEGIN
 cap:=CASE p_key WHEN 'escuna' THEN 50 WHEN 'catamara' THEN 70 WHEN 'jardineira' THEN 20 WHEN 'arraial' THEN 30 WHEN 'cabofrio' THEN 30 END;
 IF cap IS NULL OR p_date IS NULL OR p_confirm IS NULL THEN RAISE EXCEPTION 'invalid_input'; END IF;
 PERFORM 1 FROM public.reservas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'reservation_missing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_key||p_date::text,0));
 IF NOT p_confirm THEN DELETE FROM public.reservation_seat_confirmations WHERE reservation_id=p_id AND tour_key=p_key AND travel_date=p_date; RETURN; END IF;
 IF p_adults IS NULL OR p_children IS NULL OR p_adults<0 OR p_children<0 OR p_adults+p_children NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'invalid_occupants'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.reserva_passeios i JOIN public.reserva_voucher_emissoes e ON e.id=i.emissao_id WHERE e.reserva_id=p_id AND e.status='issued' AND i.tour_key=p_key AND i.data_viagem=p_date) THEN RAISE EXCEPTION 'structured_component_required'; END IF;
 SELECT external_seats INTO ext FROM public.tour_day_occupancy WHERE tour_key=p_key AND travel_date=p_date;
 IF ext IS NULL THEN RAISE EXCEPTION 'review_external_occupancy_first'; END IF;
 SELECT coalesce(sum(f.adults+f.children),0) INTO occupied FROM public.reservation_seat_confirmations f JOIN public.reservas r ON r.id=f.reservation_id WHERE f.tour_key=p_key AND f.travel_date=p_date AND f.reservation_id<>p_id AND r.status='concluida';
 IF occupied+ext+p_adults+p_children>cap THEN RAISE EXCEPTION 'capacity_exceeded'; END IF;
 UPDATE public.reservas SET status='concluida' WHERE id=p_id;
 INSERT INTO public.reservation_seat_confirmations VALUES(p_id,p_key,p_date,p_adults,p_children,now()) ON CONFLICT(reservation_id,tour_key,travel_date) DO UPDATE SET adults=p_adults,children=p_children,confirmed_at=now();
END $$;
CREATE FUNCTION public.clear_reversed_seats() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN IF NEW.status IS DISTINCT FROM 'concluida' THEN DELETE FROM public.reservation_seat_confirmations WHERE reservation_id=NEW.id; END IF; RETURN NEW; END $$;
CREATE TRIGGER clear_reversed_seats AFTER UPDATE OF status ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.clear_reversed_seats();
REVOKE ALL ON FUNCTION public.tour_day_availability(date),public.set_tour_day_occupancy(text,date,integer),public.confirm_reservation_seats(uuid,text,date,integer,integer,boolean),public.clear_reversed_seats() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tour_day_availability(date),public.set_tour_day_occupancy(text,date,integer),public.confirm_reservation_seats(uuid,text,date,integer,integer,boolean) TO service_role;
