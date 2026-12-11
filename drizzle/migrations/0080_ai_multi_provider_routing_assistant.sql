CREATE TABLE public.ai_provider_settings (
  provider text PRIMARY KEY CHECK (provider IN ('gemini','openai','openrouter','cloudflare','stability','elevenlabs','fal','pixverse')),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.ai_provider_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_provider_settings TO service_role;
INSERT INTO public.ai_provider_settings(provider, enabled) VALUES
  ('gemini', true), ('openai', true), ('openrouter', true), ('cloudflare', true),
  ('stability', true), ('elevenlabs', true), ('fal', false), ('pixverse', false);

CREATE TABLE public.ai_routing (
  capability text PRIMARY KEY CHECK (capability IN ('text','vision','image','photo_edit','voice','music','video')),
  provider_order text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.ai_routing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_routing FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_routing TO service_role;
INSERT INTO public.ai_routing(capability, provider_order) VALUES
  ('text', ARRAY['gemini','openai','openrouter','cloudflare']),
  ('vision', ARRAY['gemini','openai']),
  ('image', ARRAY['gemini','openai','cloudflare','stability','fal']),
  ('photo_edit', ARRAY['gemini','stability','fal']),
  ('voice', ARRAY['gemini','openai','elevenlabs']),
  ('music', ARRAY['elevenlabs','gemini']),
  ('video', ARRAY['fal','pixverse']);

CREATE TABLE public.ai_provider_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL,
  capability text NOT NULL,
  ok boolean NOT NULL,
  message text,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_provider_events_recent_idx ON public.ai_provider_events (created_at DESC);
ALTER TABLE public.ai_provider_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_provider_events TO service_role;

CREATE TABLE public.ai_provider_checks (
  provider text PRIMARY KEY,
  ok boolean NOT NULL,
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_provider_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_checks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_provider_checks TO service_role;

CREATE FUNCTION public.ai_admin_state() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN jsonb_build_object(
    'providers', (SELECT coalesce(jsonb_agg(jsonb_build_object('provider', s.provider, 'enabled', s.enabled, 'updated_at', s.updated_at)), '[]'::jsonb) FROM public.ai_provider_settings s),
    'routing', (SELECT coalesce(jsonb_object_agg(r.capability, to_jsonb(r.provider_order)), '{}'::jsonb) FROM public.ai_routing r),
    'checks', (SELECT coalesce(jsonb_object_agg(c.provider, jsonb_build_object('ok', c.ok, 'summary', c.summary, 'details', c.details, 'checked_at', c.checked_at)), '{}'::jsonb) FROM public.ai_provider_checks c),
    'usage', (SELECT coalesce(jsonb_agg(u), '[]'::jsonb) FROM (
        SELECT e.provider, e.capability, count(*) FILTER (WHERE e.ok) AS ok, count(*) FILTER (WHERE NOT e.ok) AS failed
        FROM public.ai_provider_events e WHERE e.created_at > now() - interval '7 days'
        GROUP BY e.provider, e.capability) u),
    'errors', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
        SELECT e.provider, e.capability, e.message, e.created_at
        FROM public.ai_provider_events e WHERE NOT e.ok ORDER BY e.created_at DESC LIMIT 30) x)
  );
END $$;
REVOKE ALL ON FUNCTION public.ai_admin_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_admin_state() TO authenticated, service_role;

CREATE FUNCTION public.ai_admin_set_provider(_provider text, _enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid();
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF _enabled IS NULL THEN RAISE EXCEPTION 'État invalide'; END IF;
  UPDATE public.ai_provider_settings SET enabled = _enabled, updated_at = now(), updated_by = a WHERE provider = _provider;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fournisseur inconnu'; END IF;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (a, 'ai_provider_set', jsonb_build_object('provider', _provider, 'enabled', _enabled));
  RETURN jsonb_build_object('provider', _provider, 'enabled', _enabled);
END $$;
REVOKE ALL ON FUNCTION public.ai_admin_set_provider(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_admin_set_provider(text, boolean) TO authenticated, service_role;

CREATE FUNCTION public.ai_admin_set_route(_capability text, _order text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); n int := coalesce(array_length(_order, 1), 0);
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF n = 0 OR n > 8 THEN RAISE EXCEPTION 'Ordre invalide'; END IF;
  IF (SELECT count(DISTINCT p) FROM unnest(_order) p) <> n THEN RAISE EXCEPTION 'Un fournisseur est répété'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(_order) p WHERE p NOT IN (SELECT s.provider FROM public.ai_provider_settings s)) THEN RAISE EXCEPTION 'Fournisseur inconnu'; END IF;
  UPDATE public.ai_routing SET provider_order = _order, updated_at = now(), updated_by = a WHERE capability = _capability;
  IF NOT FOUND THEN RAISE EXCEPTION 'Type de demande inconnu'; END IF;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (a, 'ai_route_set', jsonb_build_object('capability', _capability, 'order', to_jsonb(_order)));
  RETURN jsonb_build_object('capability', _capability, 'order', to_jsonb(_order));
END $$;
REVOKE ALL ON FUNCTION public.ai_admin_set_route(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_admin_set_route(text, text[]) TO authenticated, service_role;

CREATE TABLE public.assistant_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_conversations_user_idx ON public.assistant_conversations (user_id, updated_at DESC);
ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assistant_conversations FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.assistant_conversations TO authenticated;
GRANT ALL ON public.assistant_conversations TO service_role;
CREATE POLICY "Conversations lisibles par leur propriétaire" ON public.assistant_conversations
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Conversations effaçables par leur propriétaire" ON public.assistant_conversations
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.assistant_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  attachment_name text,
  provider text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_messages_conversation_idx ON public.assistant_messages (conversation_id, id);
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assistant_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.assistant_messages TO authenticated;
GRANT ALL ON public.assistant_messages TO service_role;
CREATE POLICY "Messages lisibles par leur propriétaire" ON public.assistant_messages
  FOR SELECT TO authenticated USING (user_id = auth.uid());