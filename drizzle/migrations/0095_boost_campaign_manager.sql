-- Booster campaign manager: objective, action button, multi-country audience, placements, budget type, schedule, pause / resume / stop,
-- saved audiences and founder-set limits. Additive only; payment confirmation is unchanged (boost_settle stays the only path to a paid campaign).
ALTER TABLE public.boost_campaigns
  ADD COLUMN countries text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN scheduled_start timestamptz,
  ADD COLUMN paused_at timestamptz,
  ADD COLUMN stopped_at timestamptz,
  ADD CONSTRAINT boost_campaigns_countries_check CHECK (cardinality(countries) <= 60 AND array_to_string(countries, '') ~ '^([A-Z]{2})*$'),
  ADD CONSTRAINT boost_campaigns_config_check CHECK (jsonb_typeof(config) = 'object' AND length(config::text) <= 8000);
UPDATE public.boost_campaigns SET countries = ARRAY[audience_country] WHERE audience_country IS NOT NULL;

ALTER TABLE public.boost_campaigns DROP CONSTRAINT boost_campaigns_status_check, DROP CONSTRAINT boost_campaigns_check;
ALTER TABLE public.boost_campaigns
  ADD CONSTRAINT boost_campaigns_status_check CHECK (status IN ('pending','processing','active','paused','stopped','failed','cancelled','refunded')),
  ADD CONSTRAINT boost_campaigns_check CHECK ((status IN ('active','paused','stopped','refunded')) = (paid_at IS NOT NULL AND external_reference IS NOT NULL)),
  ADD CONSTRAINT boost_campaigns_pause_check CHECK ((status = 'paused') = (paused_at IS NOT NULL));

-- Founder-set limits of a campaign (single row).
CREATE TABLE public.boost_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  min_minor bigint NOT NULL DEFAULT 100 CHECK (min_minor >= 100),
  max_minor bigint NOT NULL DEFAULT 50000,
  max_days integer NOT NULL DEFAULT 30 CHECK (max_days BETWEEN 1 AND 30),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_minor >= min_minor AND max_minor <= 10000000)
);
REVOKE ALL ON public.boost_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.boost_settings TO service_role;
ALTER TABLE public.boost_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.boost_settings DEFAULT VALUES;
COMMENT ON TABLE public.boost_settings IS 'Founder-set Booster limits. Read by the server; changed only by boost_settings_set.';

CREATE FUNCTION public.boost_settings_set(_min_minor bigint, _max_minor bigint, _max_days integer) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE old public.boost_settings; BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _min_minor IS NULL OR _max_minor IS NULL OR _max_days IS NULL OR _min_minor < 100 OR _max_minor < _min_minor OR _max_minor > 10000000 OR _max_days NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Limites invalides'; END IF;
  SELECT * INTO old FROM public.boost_settings WHERE id FOR UPDATE;
  UPDATE public.boost_settings SET min_minor=_min_minor, max_minor=_max_minor, max_days=_max_days, updated_by=auth.uid(), updated_at=now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'boost_settings_set',jsonb_build_object('min_minor',_min_minor,'max_minor',_max_minor,'max_days',_max_days,
    'previous',jsonb_build_object('min_minor',old.min_minor,'max_minor',old.max_minor,'max_days',old.max_days)));
END $fn$;
REVOKE ALL ON FUNCTION public.boost_settings_set(bigint,bigint,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.boost_settings_set(bigint,bigint,integer) TO authenticated;

-- Audiences a member saved for reuse. Written by the server only, for the authenticated member.
CREATE TABLE public.boost_audiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  config jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object' AND length(config::text) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
REVOKE ALL ON public.boost_audiences FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.boost_audiences TO service_role;
ALTER TABLE public.boost_audiences ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.boost_audiences IS 'Saved Booster audiences. Written and read only by the server after it authenticated the member.';

DROP FUNCTION public.boost_create(uuid,uuid,text,integer,bigint,text,text,boolean,uuid);
CREATE FUNCTION public.boost_create(_user uuid, _post uuid, _countries text[], _days integer, _amount_minor bigint, _currency text, _provider text, _test boolean, _request uuid, _config jsonb, _start timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; s public.boost_settings; BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text, 77));
  SELECT * INTO b FROM public.boost_campaigns WHERE user_id=_user AND request_id=_request;
  IF FOUND THEN
    IF b.post_id<>_post OR b.days<>_days OR b.amount_minor<>_amount_minor OR b.currency<>_currency OR b.provider<>_provider OR b.countries<>_countries OR b.config<>_config OR b.scheduled_start IS DISTINCT FROM _start THEN RAISE EXCEPTION 'Référence réutilisée pour une autre campagne'; END IF;
    RETURN to_jsonb(b);
  END IF;
  SELECT * INTO s FROM public.boost_settings WHERE id;
  IF _currency<>s.currency OR _amount_minor<s.min_minor OR _amount_minor>s.max_minor OR _days<1 OR _days>s.max_days THEN RAISE EXCEPTION 'Budget ou durée hors des limites fixées par PANU'; END IF;
  IF _start IS NOT NULL AND _start > now() + interval '90 days' THEN RAISE EXCEPTION 'Date de début trop éloignée'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.posts WHERE id=_post AND author_id=_user AND hidden_at IS NULL) THEN RAISE EXCEPTION 'Seul l’auteur peut booster cette publication'; END IF;
  INSERT INTO public.boost_campaigns(user_id,post_id,request_id,audience_country,countries,days,amount_minor,currency,provider,test,config,scheduled_start)
  VALUES(_user,_post,_request,CASE WHEN cardinality(_countries)=1 THEN _countries[1] END,_countries,_days,_amount_minor,_currency,_provider,_test,_config,_start) RETURNING * INTO b;
  RETURN to_jsonb(b);
END $fn$;
REVOKE ALL ON FUNCTION public.boost_create(uuid,uuid,text[],integer,bigint,text,text,boolean,uuid,jsonb,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.boost_create(uuid,uuid,text[],integer,bigint,text,text,boolean,uuid,jsonb,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.boost_state(_id uuid, _provider text, _state text, _session text DEFAULT NULL, _url text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; BEGIN
  IF _state NOT IN ('pending','processing','failed','cancelled') THEN RAISE EXCEPTION 'Statut non autorisé'; END IF;
  SELECT * INTO b FROM public.boost_campaigns WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR b.provider<>_provider THEN RAISE EXCEPTION 'Campagne incompatible'; END IF;
  IF b.status NOT IN ('pending','processing') THEN RETURN; END IF;
  IF b.status='processing' AND _state='pending' THEN _state:='processing'; END IF;
  UPDATE public.boost_campaigns SET status=_state, session_id=coalesce(_session,session_id), checkout_url=coalesce(_url,checkout_url), updated_at=now() WHERE id=b.id;
END $fn$;

-- The only path to a paid campaign: the server passes what it read from the payment provider. The paid period starts at the scheduled date when it is still ahead.
CREATE OR REPLACE FUNCTION public.boost_settle(_id uuid, _provider text, _reference text, _amount_minor bigint, _currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; t timestamptz; BEGIN
  SELECT * INTO b FROM public.boost_campaigns WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne introuvable'; END IF;
  IF b.provider<>_provider OR b.amount_minor<>_amount_minor OR b.currency<>_currency THEN RAISE EXCEPTION 'Preuve de paiement incompatible'; END IF;
  IF b.status IN ('active','paused','stopped') THEN
    IF b.external_reference<>_reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
    RETURN false;
  END IF;
  IF b.status NOT IN ('pending','processing') THEN RAISE EXCEPTION 'Campagne clôturée'; END IF;
  t := greatest(now(), coalesce(b.scheduled_start, now()));
  UPDATE public.boost_campaigns SET status='active', external_reference=btrim(_reference), paid_at=now(), starts_at=t, ends_at=t+make_interval(days=>b.days), updated_at=now() WHERE id=b.id;
  RETURN true;
END $fn$;

-- Pause, resume or stop a paid campaign, by its owner only. A pause does not consume the paid period; a stop is final.
CREATE FUNCTION public.boost_control(_id uuid, _user uuid, _action text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; BEGIN
  SELECT * INTO b FROM public.boost_campaigns WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR b.user_id<>_user THEN RAISE EXCEPTION 'Campagne introuvable'; END IF;
  IF _action='pause' THEN
    IF b.status<>'active' OR b.ends_at<=now() THEN RAISE EXCEPTION 'Cette campagne ne peut pas être suspendue'; END IF;
    UPDATE public.boost_campaigns SET status='paused', paused_at=now(), updated_at=now() WHERE id=b.id RETURNING * INTO b;
  ELSIF _action='resume' THEN
    IF b.status<>'paused' THEN RAISE EXCEPTION 'Cette campagne n’est pas suspendue'; END IF;
    UPDATE public.boost_campaigns SET status='active', ends_at=ends_at+greatest(interval '0', now()-greatest(paused_at, starts_at)), paused_at=NULL, updated_at=now() WHERE id=b.id RETURNING * INTO b;
  ELSIF _action='stop' THEN
    IF NOT (b.status='paused' OR (b.status='active' AND b.ends_at>now())) THEN RAISE EXCEPTION 'Cette campagne ne peut pas être arrêtée'; END IF;
    UPDATE public.boost_campaigns SET status='stopped', stopped_at=now(), paused_at=NULL, updated_at=now() WHERE id=b.id RETURNING * INTO b;
  ELSE RAISE EXCEPTION 'Action inconnue'; END IF;
  RETURN to_jsonb(b);
END $fn$;
REVOKE ALL ON FUNCTION public.boost_control(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.boost_control(uuid,uuid,text) TO service_role;

-- Number of real, active PANU members matching an audience. Returns a count only, never identities.
CREATE FUNCTION public.boost_audience_size(_user uuid, _type text, _countries text[], _cities text[], _age_min integer, _age_max integer) RETURNS bigint
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT count(*) FROM public.profiles p LEFT JOIN public.profiles me ON me.id=_user
  WHERE p.id<>_user AND p.deactivated_at IS NULL AND p.suspended_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.blocks b WHERE (b.blocker_id=_user AND b.blocked_id=p.id) OR (b.blocker_id=p.id AND b.blocked_id=_user))
    AND (cardinality(_countries)=0 OR upper(coalesce(p.country_code,'')) = ANY(_countries))
    AND (cardinality(_cities)=0 OR lower(btrim(coalesce(p.city,''))) = ANY(_cities))
    AND (_age_min IS NULL OR (p.birth_date IS NOT NULL AND p.birth_date <= (current_date - make_interval(years=>_age_min))::date))
    AND (_age_max IS NULL OR (p.birth_date IS NOT NULL AND p.birth_date > (current_date - make_interval(years=>_age_max+1))::date))
    AND CASE _type
      WHEN 'followers' THEN EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=p.id AND f.following_id=_user)
      WHEN 'lookalike' THEN EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=p.id AND f.following_id=_user)
        OR EXISTS(SELECT 1 FROM public.post_likes l JOIN public.posts po ON po.id=l.post_id WHERE po.author_id=_user AND l.user_id=p.id)
        OR EXISTS(SELECT 1 FROM public.post_comments c JOIN public.posts po ON po.id=c.post_id WHERE po.author_id=_user AND c.author_id=p.id)
      WHEN 'nearby' THEN me.country_code IS NOT NULL AND upper(coalesce(p.country_code,''))=upper(me.country_code)
        AND (nullif(btrim(coalesce(me.city,'')),'') IS NULL OR lower(btrim(coalesce(p.city,'')))=lower(btrim(me.city)))
      ELSE true END;
$fn$;
REVOKE ALL ON FUNCTION public.boost_audience_size(uuid,text,text[],text[],integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.boost_audience_size(uuid,text,text[],text[],integer,integer) TO service_role;