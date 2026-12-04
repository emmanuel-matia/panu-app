ALTER TABLE public.live_streams ADD COLUMN presentation_mode text NOT NULL DEFAULT 'auto' CHECK (presentation_mode IN ('auto','grid','focus')), ADD COLUMN focus_user_id uuid, ADD COLUMN hearts_total bigint NOT NULL DEFAULT 0;
CREATE TABLE public.live_reaction_batches (stream_id uuid NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE, session_id uuid NOT NULL REFERENCES public.visitor_sessions(id) ON DELETE CASCADE, request_id uuid NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 50), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(stream_id,session_id,request_id));
GRANT ALL ON public.live_reaction_batches TO service_role;
ALTER TABLE public.live_reaction_batches ENABLE ROW LEVEL SECURITY;
CREATE INDEX live_reaction_batches_session_idx ON public.live_reaction_batches(session_id,created_at DESC);
CREATE FUNCTION public.record_live_hearts(_stream uuid,_session uuid,_request uuid,_quantity integer) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE total bigint; inserted integer;
BEGIN
IF _quantity < 1 OR _quantity > 50 THEN RAISE EXCEPTION 'Lot de réactions invalide'; END IF;
PERFORM 1 FROM public.live_streams WHERE id=_stream AND status='live' AND last_heartbeat_at>now()-interval '60 seconds' FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Direct indisponible'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.visitor_sessions WHERE id=_session AND expires_at>now()) THEN RAISE EXCEPTION 'Session expirée'; END IF;
IF EXISTS(SELECT 1 FROM public.live_reaction_batches WHERE stream_id=_stream AND session_id=_session AND request_id=_request) THEN SELECT hearts_total INTO total FROM public.live_streams WHERE id=_stream; RETURN total; END IF;
IF (SELECT coalesce(sum(quantity),0) FROM public.live_reaction_batches WHERE stream_id=_stream AND session_id=_session AND created_at>now()-interval '2 seconds')+_quantity>50 THEN RAISE EXCEPTION 'Réactions trop rapides'; END IF;
INSERT INTO public.live_reaction_batches(stream_id,session_id,request_id,quantity) VALUES(_stream,_session,_request,_quantity) ON CONFLICT DO NOTHING;
GET DIAGNOSTICS inserted=ROW_COUNT;
UPDATE public.live_streams SET hearts_total=hearts_total+(_quantity*inserted) WHERE id=_stream RETURNING hearts_total INTO total;
RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.record_live_hearts(uuid,uuid,uuid,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_live_hearts(uuid,uuid,uuid,integer) TO service_role;