CREATE TABLE public.two_factor_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  totp_secret TEXT,
  totp_pending TEXT,
  totp_pending_at TIMESTAMPTZ,
  totp_last_step BIGINT NOT NULL DEFAULT 0,
  email_enabled BOOLEAN NOT NULL DEFAULT false,
  email_pending_at TIMESTAMPTZ,
  enabled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT two_factor_enabled_matches CHECK (enabled = (totp_secret IS NOT NULL OR email_enabled))
);
GRANT ALL ON public.two_factor_settings TO service_role;
ALTER TABLE public.two_factor_settings ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.two_factor_settings IS 'Serveur uniquement (service_role) : volontairement sans politique. Secrets TOTP chiffrés (AES-GCM) par le serveur.';

CREATE TABLE public.two_factor_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('enroll', 'login', 'step_up')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX two_factor_codes_user_idx ON public.two_factor_codes (user_id, purpose, created_at DESC);
GRANT ALL ON public.two_factor_codes TO service_role;
ALTER TABLE public.two_factor_codes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.two_factor_codes IS 'Serveur uniquement (service_role) : volontairement sans politique. Empreintes de codes à usage unique.';

CREATE TABLE public.two_factor_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX two_factor_recovery_user_idx ON public.two_factor_recovery_codes (user_id);
GRANT ALL ON public.two_factor_recovery_codes TO service_role;
ALTER TABLE public.two_factor_recovery_codes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.two_factor_recovery_codes IS 'Serveur uniquement (service_role) : volontairement sans politique.';

CREATE TABLE public.two_factor_sessions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  method TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, session_id)
);
GRANT ALL ON public.two_factor_sessions TO service_role;
ALTER TABLE public.two_factor_sessions ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.two_factor_sessions IS 'Serveur uniquement (service_role) : volontairement sans politique. Sessions ayant passé la deuxième vérification.';

CREATE TABLE public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  method TEXT,
  success BOOLEAN NOT NULL DEFAULT true,
  ip_hash TEXT,
  device TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX security_events_user_idx ON public.security_events (user_id, created_at DESC);
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.security_events IS 'Serveur uniquement (service_role) : volontairement sans politique. Journal de sécurité du compte.';

-- La confirmation renforcée accepte les codes de double authentification.
ALTER TABLE public.step_up_events DROP CONSTRAINT step_up_events_method_check;
ALTER TABLE public.step_up_events ADD CONSTRAINT step_up_events_method_check
  CHECK (method IN ('passkey', 'password', 'totp', 'email', 'recovery'));

-- Passkey présente : passkey ou application d'authentification. Double authentification seule : un de ses codes.
-- Ni l'une ni l'autre : mot de passe ou code reçu par e-mail (secours).
CREATE OR REPLACE FUNCTION public.assert_step_up() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _has_pk BOOLEAN; _has_2fa BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.passkey_credentials WHERE user_id = auth.uid()) INTO _has_pk;
  SELECT EXISTS (SELECT 1 FROM public.two_factor_settings WHERE user_id = auth.uid() AND enabled) INTO _has_2fa;
  IF NOT EXISTS (
    SELECT 1 FROM public.step_up_events e
    WHERE e.user_id = auth.uid() AND e.verified_at > now() - interval '10 minutes'
      AND CASE
        WHEN _has_pk THEN e.method IN ('passkey', 'totp')
        WHEN _has_2fa THEN e.method IN ('totp', 'email', 'recovery')
        ELSE true
      END
  ) THEN
    RAISE EXCEPTION 'Confirmation de sécurité requise';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_step_up() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_step_up() TO service_role;

-- Actions sensibles des membres : confirmation exigée seulement si le compte a activé la double authentification.
CREATE OR REPLACE FUNCTION public.assert_sensitive() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.two_factor_settings WHERE user_id = auth.uid() AND enabled) THEN
    PERFORM public.assert_step_up();
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_sensitive() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_sensitive() TO service_role;

CREATE OR REPLACE FUNCTION public.payout_request(_request uuid, _currency text, _amount_minor bigint, _method text, _provider text, _country text, _holder text, _account text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid := auth.uid(); r public.payout_requests; b record; k public.payout_rules;
  prov text := btrim(coalesce(_provider,'')); hold text := btrim(coalesce(_holder,'')); acc text := btrim(coalesce(_account,'')); ctry text := upper(btrim(coalesce(_country,'')));
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = u AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
  IF _request IS NULL OR _amount_minor IS NULL OR _amount_minor <= 0 THEN RAISE EXCEPTION 'Demande invalide'; END IF;
  IF _method IS NULL OR _method NOT IN ('mobile_money','aggregator','bank_transfer','other') THEN RAISE EXCEPTION 'Méthode de retrait invalide'; END IF;
  IF length(prov) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Indiquez le service de paiement (2 à 60 caractères)'; END IF;
  IF ctry !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Pays invalide'; END IF;
  IF length(hold) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Indiquez le nom du titulaire du compte'; END IF;
  IF length(acc) NOT BETWEEN 4 AND 120 THEN RAISE EXCEPTION 'Indiquez le numéro ou l’identifiant du compte'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(u::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE user_id = u AND request_id = _request;
  IF FOUND THEN RETURN jsonb_build_object('id', r.id, 'duplicate', true); END IF;
  PERFORM public.assert_sensitive();
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.payout_eligibility(u)) c WHERE c->>'state' <> 'met') THEN RAISE EXCEPTION 'Votre compte ne remplit pas encore toutes les conditions de retrait'; END IF;
  SELECT * INTO b FROM public.payout_balances(u) x WHERE x.currency = _currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun revenu disponible dans cette devise'; END IF;
  IF b.minimum_minor IS NULL THEN RAISE EXCEPTION 'Les retraits ne sont pas encore ouverts dans cette devise'; END IF;
  IF _amount_minor < b.minimum_minor THEN RAISE EXCEPTION 'Montant inférieur au minimum de retrait'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_requests WHERE user_id = u AND currency = _currency AND status IN ('requested','approved')) THEN RAISE EXCEPTION 'Une demande de retrait est déjà en cours'; END IF;
  IF public.payout_month_count(u) >= k.monthly_max THEN RAISE EXCEPTION 'Nombre maximum de retraits atteint pour ce mois (%)', k.monthly_max; END IF;
  IF _amount_minor > b.available_minor THEN RAISE EXCEPTION 'Montant supérieur à vos revenus disponibles'; END IF;
  INSERT INTO public.payout_requests(user_id, request_id, currency, exponent, amount_minor, method, provider, country, holder, account)
    VALUES (u, _request, _currency, b.exponent, _amount_minor, _method, prov, ctry, hold, acc) RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'duplicate', false);
END $function$;

-- Barrière appliquée avant chaque requête à la base : un compte protégé dont la session n'a pas passé
-- la deuxième vérification ne lit et n'écrit rien. Toute erreur inattendue laisse passer (jamais de panne générale).
CREATE OR REPLACE FUNCTION public.two_factor_gate() RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE _claims jsonb; _uid uuid; _blocked boolean := false;
BEGIN
  BEGIN
    _claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    IF _claims IS NULL OR _claims->>'role' IS DISTINCT FROM 'authenticated' THEN RETURN; END IF;
    _uid := nullif(_claims->>'sub', '')::uuid;
    IF _uid IS NULL THEN RETURN; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.two_factor_settings s WHERE s.user_id = _uid AND s.enabled) THEN RETURN; END IF;
    _blocked := NOT EXISTS (
      SELECT 1 FROM public.two_factor_sessions v
      WHERE v.user_id = _uid AND v.session_id = coalesce(_claims->>'session_id', '')
    );
  EXCEPTION WHEN OTHERS THEN
    RETURN;
  END;
  IF _blocked THEN
    RAISE EXCEPTION 'Double authentification requise' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.two_factor_gate() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.two_factor_gate() TO anon, authenticated, service_role;