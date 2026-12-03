CREATE TABLE public.direct_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_high UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  low_read_at TIMESTAMPTZ,
  high_read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_low < user_high),
  UNIQUE (user_low, user_high)
);
GRANT SELECT ON public.direct_conversations TO authenticated;
GRANT ALL ON public.direct_conversations TO service_role;
ALTER TABLE public.direct_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants lisent leur conversation privée" ON public.direct_conversations
  FOR SELECT TO authenticated USING (auth.uid() = user_low OR auth.uid() = user_high);

CREATE TABLE public.direct_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.direct_conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX direct_messages_conversation_idx ON public.direct_messages(conversation_id, created_at DESC);
GRANT SELECT ON public.direct_messages TO authenticated;
GRANT ALL ON public.direct_messages TO service_role;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants lisent leurs messages privés" ON public.direct_messages
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.direct_conversations c
    WHERE c.id = conversation_id AND (c.user_low = auth.uid() OR c.user_high = auth.uid())
  ));

CREATE OR REPLACE FUNCTION public.send_direct_message(_recipient_id UUID, _body TEXT, _post_id UUID DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _sender UUID := auth.uid();
  _low UUID := LEAST(auth.uid(), _recipient_id);
  _high UUID := GREATEST(auth.uid(), _recipient_id);
  _conversation UUID;
  _text TEXT := btrim(COALESCE(_body, ''));
BEGIN
  IF _sender IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _recipient_id IS NULL OR _recipient_id = _sender THEN RAISE EXCEPTION 'Destinataire invalide'; END IF;
  IF char_length(_text) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Message vide ou trop long'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _recipient_id AND NOT p.is_locked AND p.deactivated_at IS NULL) THEN
    RAISE EXCEPTION 'Ce compte est indisponible';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id = _sender AND b.blocked_id = _recipient_id) OR (b.blocker_id = _recipient_id AND b.blocked_id = _sender)) THEN
    RAISE EXCEPTION 'Conversation indisponible';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = _sender AND f.following_id = _recipient_id) THEN
    RAISE EXCEPTION 'Suivez ce compte pour lui écrire';
  END IF;
  IF _post_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE po.id = _post_id AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
  ) THEN RAISE EXCEPTION 'Publication indisponible'; END IF;

  INSERT INTO public.direct_conversations(user_low, user_high) VALUES (_low, _high)
    ON CONFLICT (user_low, user_high) DO NOTHING;
  SELECT id INTO _conversation FROM public.direct_conversations WHERE user_low = _low AND user_high = _high;
  INSERT INTO public.direct_messages(conversation_id, sender_id, body, post_id) VALUES (_conversation, _sender, _text, _post_id);
  UPDATE public.direct_conversations SET
    low_read_at = CASE WHEN _sender = user_low THEN now() ELSE low_read_at END,
    high_read_at = CASE WHEN _sender = user_high THEN now() ELSE high_read_at END
    WHERE id = _conversation;
  IF _post_id IS NOT NULL THEN
    INSERT INTO public.post_shares(post_id, user_id, channel) VALUES (_post_id, _sender, 'message');
  END IF;
  RETURN _conversation;
END $$;

CREATE OR REPLACE FUNCTION public.list_direct_conversations()
RETURNS TABLE(conversation_id UUID, other_id UUID, username TEXT, display_name TEXT, avatar_url TEXT, online BOOLEAN, last_body TEXT, last_post_id UUID, last_sender_id UUID, last_at TIMESTAMPTZ, unread_count BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, p.id, p.username, p.display_name, p.avatar_url,
    (p.show_online AND p.last_seen_at > now() - interval '5 minutes'),
    m.body, m.post_id, m.sender_id, m.created_at,
    (SELECT count(*) FROM public.direct_messages u WHERE u.conversation_id = c.id AND u.sender_id <> auth.uid()
      AND u.created_at > COALESCE(CASE WHEN c.user_low = auth.uid() THEN c.low_read_at ELSE c.high_read_at END, '-infinity'::timestamptz))
  FROM public.direct_conversations c
  JOIN public.profiles p ON p.id = CASE WHEN c.user_low = auth.uid() THEN c.user_high ELSE c.user_low END
  LEFT JOIN LATERAL (SELECT d.body, d.post_id, d.sender_id, d.created_at FROM public.direct_messages d WHERE d.conversation_id = c.id ORDER BY d.created_at DESC LIMIT 1) m ON true
  WHERE c.user_low = auth.uid() OR c.user_high = auth.uid()
  ORDER BY m.created_at DESC NULLS LAST, c.created_at DESC LIMIT 100
$$;

CREATE OR REPLACE FUNCTION public.list_direct_messages(_conversation_id UUID)
RETURNS TABLE(id UUID, sender_id UUID, body TEXT, post_id UUID, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, d.sender_id, d.body, d.post_id, d.created_at FROM public.direct_messages d
  JOIN public.direct_conversations c ON c.id = d.conversation_id
  WHERE d.conversation_id = _conversation_id AND (c.user_low = auth.uid() OR c.user_high = auth.uid())
  ORDER BY d.created_at ASC LIMIT 200
$$;

CREATE OR REPLACE FUNCTION public.mark_direct_conversation_read(_conversation_id UUID)
RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.direct_conversations c SET
    low_read_at = CASE WHEN c.user_low = auth.uid() THEN now() ELSE c.low_read_at END,
    high_read_at = CASE WHEN c.user_high = auth.uid() THEN now() ELSE c.high_read_at END
  WHERE c.id = _conversation_id AND (c.user_low = auth.uid() OR c.user_high = auth.uid());
END $$;

REVOKE ALL ON FUNCTION public.send_direct_message(UUID, TEXT, UUID), public.list_direct_conversations(), public.list_direct_messages(UUID), public.mark_direct_conversation_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_direct_message(UUID, TEXT, UUID), public.list_direct_conversations(), public.list_direct_messages(UUID), public.mark_direct_conversation_read(UUID) TO authenticated, service_role;