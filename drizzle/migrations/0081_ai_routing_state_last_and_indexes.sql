CREATE INDEX assistant_messages_user_idx ON public.assistant_messages (user_id);
ALTER POLICY "Conversations lisibles par leur propriétaire" ON public.assistant_conversations USING (user_id = (select auth.uid()));
ALTER POLICY "Conversations effaçables par leur propriétaire" ON public.assistant_conversations USING (user_id = (select auth.uid()));
ALTER POLICY "Messages lisibles par leur propriétaire" ON public.assistant_messages USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.ai_admin_state() RETURNS jsonb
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
    'last', (SELECT coalesce(jsonb_agg(l), '[]'::jsonb) FROM (
        SELECT DISTINCT ON (e.provider, e.capability) e.provider, e.capability, e.ok, e.message, e.created_at
        FROM public.ai_provider_events e ORDER BY e.provider, e.capability, e.created_at DESC) l),
    'errors', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
        SELECT e.provider, e.capability, e.message, e.created_at
        FROM public.ai_provider_events e WHERE NOT e.ok ORDER BY e.created_at DESC LIMIT 30) x)
  );
END $$;
CREATE INDEX ai_provider_events_last_idx ON public.ai_provider_events (provider, capability, created_at DESC);