ALTER TABLE public.profiles
  ADD COLUMN country_code text CHECK (country_code ~ '^[A-Z]{2}$'),
  ADD COLUMN country_name text,
  ADD COLUMN dial_code text,
  ADD COLUMN timezone text,
  ADD COLUMN detected_network text,
  ADD COLUMN last_ip_region text,
  ADD COLUMN territory_detected_at timestamptz;

-- Detected territory is written by the server only: a member cannot declare an eligible country for themselves.
CREATE FUNCTION public.profiles_guard_territory() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
BEGIN
  IF role IS NULL OR role = 'service_role' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.country_code := NULL; NEW.country_name := NULL; NEW.dial_code := NULL; NEW.timezone := NULL; NEW.detected_network := NULL; NEW.last_ip_region := NULL; NEW.territory_detected_at := NULL;
  ELSE
    NEW.country_code := OLD.country_code; NEW.country_name := OLD.country_name; NEW.dial_code := OLD.dial_code; NEW.timezone := OLD.timezone; NEW.detected_network := OLD.detected_network; NEW.last_ip_region := OLD.last_ip_region; NEW.territory_detected_at := OLD.territory_detected_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profiles_guard_territory BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_territory();

CREATE TABLE public.monetization_countries (
  country_code text PRIMARY KEY CHECK (country_code ~ '^[A-Z]{2}$'),
  active boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT ALL ON public.monetization_countries TO service_role;
ALTER TABLE public.monetization_countries ENABLE ROW LEVEL SECURITY;
INSERT INTO public.monetization_countries(country_code, active) VALUES ('CD',true),('CG',true),('CI',true),('SN',true),('CM',true),('GA',true),('FR',true),('BE',true),('CA',true),('US',true);

CREATE TABLE public.verification_tiers (
  tier text PRIMARY KEY,
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  exponent integer NOT NULL CHECK (exponent BETWEEN 0 AND 4),
  position integer NOT NULL
);
GRANT ALL ON public.verification_tiers TO service_role;
ALTER TABLE public.verification_tiers ENABLE ROW LEVEL SECURITY;
INSERT INTO public.verification_tiers(tier, price_minor, currency, exponent, position) VALUES ('protection',200,'USD',2,1),('standard',500,'USD',2,2),('pro',1000,'USD',2,3),('business',2500,'USD',2,4);

CREATE TABLE public.verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tier text NOT NULL REFERENCES public.verification_tiers(tier),
  price_minor bigint NOT NULL,
  currency text NOT NULL,
  exponent integer NOT NULL,
  full_name text NOT NULL,
  country_code text,
  category text NOT NULL CHECK (category IN ('personal','creator','business','public_figure')),
  id_document_url text NOT NULL,
  selfie_url text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  payment_reference text,
  decision_note text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  consented_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX verification_requests_one_live_idx ON public.verification_requests (user_id) WHERE status IN ('pending','approved');
CREATE INDEX verification_requests_user_created_idx ON public.verification_requests (user_id, created_at DESC);
CREATE INDEX verification_requests_status_created_idx ON public.verification_requests (status, created_at);
GRANT SELECT ON public.verification_requests TO authenticated;
GRANT ALL ON public.verification_requests TO service_role;
ALTER TABLE public.verification_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Un membre lit ses demandes de certification" ON public.verification_requests FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "identity_documents_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'identity-documents' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "identity_documents_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'identity-documents' AND (storage.foldername(name))[1] = (select auth.uid())::text);

CREATE FUNCTION public.is_verified(_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT public.is_founder(_user) OR EXISTS (SELECT 1 FROM public.verification_requests r WHERE r.user_id = _user AND r.status = 'approved')
$$;
REVOKE ALL ON FUNCTION public.is_verified(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified(uuid) TO service_role;

-- Public badge lookup: returns only the ids that carry the badge, nothing else.
CREATE FUNCTION public.verified_badges(_ids uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT x.id FROM unnest(_ids[1:200]) AS x(id) WHERE public.is_verified(x.id)
$$;
REVOKE ALL ON FUNCTION public.verified_badges(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verified_badges(uuid[]) TO anon, authenticated, service_role;

CREATE FUNCTION public.verification_state() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); p public.profiles;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = u;
  RETURN jsonb_build_object(
    'verified', public.is_verified(u),
    'founder', public.is_founder(u),
    'tiers', (SELECT jsonb_agg(jsonb_build_object('tier',t.tier,'price_minor',t.price_minor::text,'currency',t.currency,'exponent',t.exponent) ORDER BY t.position) FROM public.verification_tiers t),
    'territory', jsonb_build_object('country_code', p.country_code, 'country_name', p.country_name,
      'active', coalesce((SELECT m.active FROM public.monetization_countries m WHERE m.country_code = p.country_code), false)),
    'request', (SELECT to_jsonb(x) FROM (SELECT r.id, r.tier, r.price_minor::text AS price_minor, r.currency, r.exponent, r.full_name, r.country_code, r.category, r.status, r.decision_note, r.created_at, r.reviewed_at FROM public.verification_requests r WHERE r.user_id = u ORDER BY r.created_at DESC LIMIT 1) x));
END $$;
REVOKE ALL ON FUNCTION public.verification_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_state() TO authenticated, service_role;

CREATE FUNCTION public.verification_submit(_tier text, _full_name text, _category text, _document text, _selfie text, _consent boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); t public.verification_tiers; p public.profiles; nm text := btrim(coalesce(_full_name,'')); r public.verification_requests;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = u AND deactivated_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
  IF public.is_founder(u) THEN RAISE EXCEPTION 'Ce compte est déjà certifié'; END IF;
  IF _consent IS NOT TRUE THEN RAISE EXCEPTION 'Votre accord est nécessaire pour l’examen de votre pièce et de votre selfie'; END IF;
  SELECT * INTO t FROM public.verification_tiers WHERE tier = _tier;
  IF NOT FOUND THEN RAISE EXCEPTION 'Formule inconnue'; END IF;
  IF length(nm) NOT BETWEEN 3 AND 120 THEN RAISE EXCEPTION 'Indiquez votre nom légal complet'; END IF;
  IF _category IS NULL OR _category NOT IN ('personal','creator','business','public_figure') THEN RAISE EXCEPTION 'Catégorie de compte invalide'; END IF;
  IF _document IS NULL OR _selfie IS NULL OR _document = _selfie OR _document LIKE '%..%' OR _selfie LIKE '%..%'
     OR left(_document, 37) <> u::text || '/' OR left(_selfie, 37) <> u::text || '/' THEN RAISE EXCEPTION 'Fichiers invalides'; END IF;
  IF (SELECT count(*) FROM storage.objects o WHERE o.bucket_id = 'identity-documents' AND o.name IN (_document, _selfie)) <> 2 THEN RAISE EXCEPTION 'La pièce d’identité et le selfie doivent être envoyés'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(u::text, 91));
  IF EXISTS (SELECT 1 FROM public.verification_requests WHERE user_id = u AND status = 'approved') THEN RAISE EXCEPTION 'Ce compte est déjà certifié'; END IF;
  IF EXISTS (SELECT 1 FROM public.verification_requests WHERE user_id = u AND status = 'pending') THEN RAISE EXCEPTION 'Une demande est déjà en attente de validation'; END IF;
  INSERT INTO public.verification_requests(user_id, tier, price_minor, currency, exponent, full_name, country_code, category, id_document_url, selfie_url)
    VALUES (u, t.tier, t.price_minor, t.currency, t.exponent, nm, p.country_code, _category, _document, _selfie) RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'status', r.status);
END $$;
REVOKE ALL ON FUNCTION public.verification_submit(text,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_submit(text,text,text,text,text,boolean) TO authenticated, service_role;

-- Withdrawing a pending request deletes it; the server then removes the two files.
CREATE FUNCTION public.verification_cancel() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); r public.verification_requests;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  DELETE FROM public.verification_requests WHERE user_id = u AND status = 'pending' RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucune demande en attente'; END IF;
  RETURN jsonb_build_object('document', r.id_document_url, 'selfie', r.selfie_url);
END $$;
REVOKE ALL ON FUNCTION public.verification_cancel() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_cancel() TO authenticated, service_role;

CREATE FUNCTION public.verification_admin_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT r.id, r.user_id, p.username, p.display_name, r.tier, r.price_minor::text AS price_minor, r.currency, r.exponent, r.full_name, r.country_code, p.country_name, r.category,
      r.id_document_url, r.selfie_url, r.status, r.payment_reference, r.decision_note, r.created_at, r.reviewed_at
    FROM public.verification_requests r JOIN public.profiles p ON p.id = r.user_id
    ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 200) x), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.verification_admin_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_admin_list() TO authenticated, service_role;

CREATE FUNCTION public.verification_admin_decide(_id uuid, _action text, _note text DEFAULT '', _payment_reference text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); r public.verification_requests; note text := btrim(coalesce(_note,'')); ref text := btrim(coalesce(_payment_reference,'')); nxt text;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _action IS NULL OR _action NOT IN ('approve','reject','revoke') THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  IF length(note) > 300 OR length(ref) > 160 THEN RAISE EXCEPTION 'Texte trop long'; END IF;
  SELECT * INTO r FROM public.verification_requests WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF _action = 'approve' THEN
    IF r.status <> 'pending' THEN RAISE EXCEPTION 'Cette demande n’est plus en attente'; END IF;
    nxt := 'approved';
  ELSE
    IF length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif'; END IF;
    IF _action = 'reject' AND r.status <> 'pending' THEN RAISE EXCEPTION 'Cette demande n’est plus en attente'; END IF;
    IF _action = 'revoke' AND r.status <> 'approved' THEN RAISE EXCEPTION 'Ce compte n’est pas certifié'; END IF;
    nxt := 'rejected';
  END IF;
  UPDATE public.verification_requests SET status = nxt, decision_note = note, payment_reference = CASE WHEN _action = 'approve' THEN nullif(ref,'') ELSE payment_reference END, reviewed_by = a, reviewed_at = now() WHERE id = _id;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, 'verification_' || _action, r.user_id, jsonb_build_object('request', r.id, 'tier', r.tier, 'note', note, 'payment_reference', nullif(ref,'')));
  RETURN jsonb_build_object('id', r.id, 'status', nxt, 'document', r.id_document_url, 'selfie', r.selfie_url);
END $$;
REVOKE ALL ON FUNCTION public.verification_admin_decide(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_admin_decide(uuid,text,text,text) TO authenticated, service_role;

CREATE FUNCTION public.monetization_countries_admin() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN coalesce((SELECT jsonb_agg(m.country_code ORDER BY m.country_code) FROM public.monetization_countries m WHERE m.active), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.monetization_countries_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monetization_countries_admin() TO authenticated, service_role;

CREATE FUNCTION public.monetization_country_set(_code text, _active boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); code text := upper(btrim(coalesce(_code,'')));
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF code !~ '^[A-Z]{2}$' OR _active IS NULL THEN RAISE EXCEPTION 'Pays invalide'; END IF;
  INSERT INTO public.monetization_countries(country_code, active, updated_at, updated_by) VALUES (code, _active, now(), a)
    ON CONFLICT (country_code) DO UPDATE SET active = EXCLUDED.active, updated_at = now(), updated_by = a;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (a, 'monetization_country_set', jsonb_build_object('country', code, 'active', _active));
  RETURN jsonb_build_object('country_code', code, 'active', _active);
END $$;
REVOKE ALL ON FUNCTION public.monetization_country_set(text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monetization_country_set(text,boolean) TO authenticated, service_role;

-- Withdrawal conditions: Panu Verified, territory and identity are now really checked.
CREATE OR REPLACE FUNCTION public.payout_eligibility(_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE k public.payout_rules; birth date; ctry text; ctry_name text; followers bigint; views bigint; warnings bigint; email_ok boolean; phone_ok boolean; verified boolean; territory_ok boolean;
BEGIN
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  SELECT p.birth_date, p.country_code, p.country_name INTO birth, ctry, ctry_name FROM public.profiles p WHERE p.id = _user;
  SELECT count(*) INTO followers FROM public.follows f WHERE f.following_id = _user;
  SELECT count(*) INTO views FROM public.post_view_events v JOIN public.posts po ON po.id = v.post_id
    WHERE po.author_id = _user AND v.created_at > now() - make_interval(days => k.views_window_days);
  SELECT count(*) INTO warnings FROM public.content_reports c
    WHERE c.target_user_id = _user AND c.status = 'resolved' AND c.handled_at > now() - make_interval(days => k.clean_days);
  SELECT a.email_confirmed_at IS NOT NULL, a.phone_confirmed_at IS NOT NULL INTO email_ok, phone_ok FROM auth.users a WHERE a.id = _user;
  verified := public.is_verified(_user);
  territory_ok := coalesce((SELECT m.active FROM public.monetization_countries m WHERE m.country_code = ctry), false);
  RETURN jsonb_build_array(
    jsonb_build_object('key','age','state', CASE WHEN birth IS NOT NULL AND birth <= (current_date - make_interval(years => k.min_age))::date THEN 'met' ELSE 'unmet' END, 'required', k.min_age, 'missing', birth IS NULL),
    jsonb_build_object('key','verified','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END),
    jsonb_build_object('key','territory','state', CASE WHEN territory_ok THEN 'met' ELSE 'unmet' END, 'missing', ctry IS NULL, 'country', coalesce(ctry_name, ctry)),
    jsonb_build_object('key','followers','state', CASE WHEN followers >= k.min_followers THEN 'met' ELSE 'unmet' END, 'current', followers, 'required', k.min_followers),
    jsonb_build_object('key','views','state', CASE WHEN views >= k.min_views THEN 'met' ELSE 'unmet' END, 'current', views, 'required', k.min_views, 'days', k.views_window_days),
    jsonb_build_object('key','warnings','state', CASE WHEN warnings = 0 THEN 'met' ELSE 'unmet' END, 'current', warnings, 'days', k.clean_days),
    jsonb_build_object('key','contact','state', CASE WHEN coalesce(email_ok,false) AND coalesce(phone_ok,false) THEN 'met' ELSE 'unmet' END, 'email', coalesce(email_ok,false), 'phone', coalesce(phone_ok,false)),
    jsonb_build_object('key','kyc','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END));
END $$;