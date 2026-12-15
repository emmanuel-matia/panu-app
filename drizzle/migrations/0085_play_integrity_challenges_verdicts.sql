-- Play Integrity : défis à usage unique et verdicts vérifiés par le serveur. Aucune table existante n'est modifiée.
CREATE TABLE public.integrity_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  nonce text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
CREATE INDEX integrity_challenges_user_idx ON public.integrity_challenges (user_id, created_at DESC);
REVOKE ALL ON public.integrity_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.integrity_challenges TO service_role;
ALTER TABLE public.integrity_challenges ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.integrity_verdicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('verified', 'rejected', 'unavailable')),
  level text CHECK (level IN ('trusted', 'attention', 'risk', 'unevaluated')),
  signals jsonb NOT NULL DEFAULT '[]'::jsonb,
  version_code text,
  sdk_version integer,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integrity_verdicts_user_idx ON public.integrity_verdicts (user_id, created_at DESC);
CREATE INDEX integrity_verdicts_created_idx ON public.integrity_verdicts (created_at DESC);
REVOKE ALL ON public.integrity_verdicts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.integrity_verdicts TO service_role;
ALTER TABLE public.integrity_verdicts ENABLE ROW LEVEL SECURITY;

-- Consomme un défi une seule fois, pour son propriétaire, dans les dix minutes.
CREATE FUNCTION public.integrity_use_challenge(_user uuid, _nonce text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE found uuid;
BEGIN
  UPDATE public.integrity_challenges SET used_at = now()
   WHERE nonce = _nonce AND user_id = _user AND used_at IS NULL AND created_at > now() - interval '10 minutes'
   RETURNING id INTO found;
  RETURN found IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.integrity_use_challenge(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.integrity_use_challenge(uuid, text) TO service_role;

-- Vue d'ensemble réservée au fondateur : uniquement des contrôles réellement effectués.
CREATE FUNCTION public.integrity_admin_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN jsonb_build_object(
    'checks_30d', (SELECT count(*) FROM public.integrity_verdicts WHERE created_at > now() - interval '30 days'),
    'accounts_30d', (SELECT count(DISTINCT user_id) FROM public.integrity_verdicts WHERE created_at > now() - interval '30 days'),
    'last_at', (SELECT max(created_at) FROM public.integrity_verdicts),
    'levels', COALESCE((SELECT jsonb_object_agg(k, n) FROM (
        SELECT COALESCE(level, outcome) k, count(*) n FROM public.integrity_verdicts
        WHERE created_at > now() - interval '30 days' GROUP BY 1) x), '{}'::jsonb),
    'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('category', c, 'state', s, 'n', n)) FROM (
        SELECT e->>'category' c, e->>'state' s, count(*) n
        FROM public.integrity_verdicts v, jsonb_array_elements(v.signals) e
        WHERE v.created_at > now() - interval '30 days' AND v.outcome = 'verified' GROUP BY 1, 2) x), '[]'::jsonb),
    'alerts', COALESCE((SELECT jsonb_agg(a) FROM (
        SELECT jsonb_build_object('id', v.id, 'username', p.username, 'name', p.display_name, 'outcome', v.outcome, 'level', v.level,
          'signals', v.signals, 'version_code', v.version_code, 'sdk_version', v.sdk_version, 'detail', v.detail, 'at', v.created_at) a
        FROM public.integrity_verdicts v JOIN public.profiles p ON p.id = v.user_id
        WHERE v.outcome = 'rejected' OR v.level IN ('risk', 'attention')
        ORDER BY v.created_at DESC LIMIT 40) x), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.integrity_admin_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.integrity_admin_overview() TO authenticated, service_role;
