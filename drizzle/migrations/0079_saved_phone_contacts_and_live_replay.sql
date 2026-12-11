CREATE TABLE public.phone_contacts (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  other_numbers text[] NOT NULL DEFAULT '{}' CHECK (coalesce(array_length(other_numbers, 1), 0) <= 5),
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 120),
  invited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, phone)
);
ALTER TABLE public.phone_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phone_contacts FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.phone_contacts TO authenticated;
GRANT ALL ON public.phone_contacts TO service_role;
CREATE POLICY "Contacts lisibles par leur propriétaire" ON public.phone_contacts FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Contacts effaçables par leur propriétaire" ON public.phone_contacts FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE FUNCTION public.save_phone_contacts(_contacts jsonb, _replace boolean) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); total integer;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _contacts IS NULL OR jsonb_typeof(_contacts) <> 'array' OR jsonb_array_length(_contacts) > 5000 THEN RAISE EXCEPTION 'Contacts invalides (5000 maximum)'; END IF;
  CREATE TEMP TABLE _incoming ON COMMIT DROP AS
    SELECT DISTINCT ON (e->>'phone') e->>'phone' AS phone,
      left(btrim(coalesce(e->>'name', '')), 120) AS name,
      ARRAY(SELECT x FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(e->'others') = 'array' THEN e->'others' ELSE '[]'::jsonb END) x
            WHERE x ~ '^\+[1-9][0-9]{7,14}$' AND x <> e->>'phone' LIMIT 5) AS others
    FROM jsonb_array_elements(_contacts) e
    WHERE jsonb_typeof(e) = 'object' AND e->>'phone' ~ '^\+[1-9][0-9]{7,14}$';
  INSERT INTO public.phone_contacts(user_id, phone, other_numbers, name)
    SELECT u, i.phone, i.others, i.name FROM _incoming i
  ON CONFLICT (user_id, phone) DO UPDATE SET name = EXCLUDED.name, other_numbers = EXCLUDED.other_numbers, updated_at = now();
  IF _replace THEN DELETE FROM public.phone_contacts c WHERE c.user_id = u AND c.phone NOT IN (SELECT i.phone FROM _incoming i); END IF;
  SELECT count(*) INTO total FROM public.phone_contacts c WHERE c.user_id = u;
  IF total > 5000 THEN RAISE EXCEPTION 'Trop de contacts enregistrés (5000 maximum)'; END IF;
  DROP TABLE _incoming;
  RETURN total;
END $$;

CREATE FUNCTION public.list_phone_contacts() RETURNS TABLE(phone text, other_numbers text[], name text, invited_at timestamptz, member_id uuid, username text, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.phone, c.other_numbers, c.name, c.invited_at, m.id, m.username, m.display_name, m.avatar_url
  FROM public.phone_contacts c
  LEFT JOIN LATERAL (
    SELECT p.id, p.username, p.display_name, p.avatar_url
    FROM public.phone_lookup l JOIN public.profiles p ON p.id = l.user_id
    WHERE l.discoverable
      AND l.phone_hash IN (SELECT public.phone_key(n) FROM unnest(c.phone || c.other_numbers) n)
      AND p.id <> auth.uid() AND NOT p.is_locked AND p.deactivated_at IS NULL
      AND NOT public.is_blocked_between(p.id, auth.uid())
    LIMIT 1
  ) m ON true
  WHERE c.user_id = auth.uid()
  ORDER BY c.name, c.phone
$$;

CREATE FUNCTION public.mark_phone_contact_invited(_phone text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.phone_contacts SET invited_at = now() WHERE user_id = auth.uid() AND phone = _phone
$$;

REVOKE ALL ON FUNCTION public.save_phone_contacts(jsonb, boolean), public.list_phone_contacts(), public.mark_phone_contact_invited(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_phone_contacts(jsonb, boolean), public.list_phone_contacts(), public.mark_phone_contact_invited(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.live_finalize_replay(_stream uuid,_path text,_mime text,_duration real,_title text,_publish boolean) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_streams; p uuid; visibility text; comments boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_stream::text,73));
 SELECT * INTO s FROM public.live_streams WHERE id=_stream AND host_id=auth.uid() AND status='ended' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Replay non autorisé ou direct encore actif'; END IF;
 IF _path IS NULL OR _path NOT LIKE auth.uid()::text||'/video-%' OR position('..' in _path)>0 THEN RAISE EXCEPTION 'Fichier replay non autorisé'; END IF;
 IF _mime NOT IN ('video/webm','video/mp4','video/ogg') OR _duration<0 OR _duration>86400 OR _title IS NULL OR char_length(btrim(_title)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Métadonnées replay invalides'; END IF;
 IF s.replay_path IS NOT NULL AND s.replay_path<>_path THEN RAISE EXCEPTION 'Un autre replay est déjà enregistré'; END IF;
 IF s.replay_post_id IS NOT NULL THEN RETURN s.replay_post_id; END IF;
 IF _publish THEN
  SELECT coalesce(nullif(prefs->>'default_post_visibility',''),'public'),coalesce((prefs->>'default_allow_comments')::boolean,true) INTO visibility,comments FROM public.user_settings WHERE user_id=auth.uid();
  IF visibility NOT IN ('public','followers','private') THEN visibility:='public'; END IF;
  INSERT INTO public.posts(author_id,kind,source,title,caption,video_path,cover_path,media_duration,category,visibility,allow_comments)
  VALUES(auth.uid(),'video','upload',btrim(_title),'Rediffusion du direct',_path,s.cover_path,_duration,'Replay LIVE',coalesce(visibility,'public'),coalesce(comments,true)) RETURNING id INTO p;
 END IF;
 UPDATE public.live_streams SET replay_path=_path,replay_mime=_mime,replay_duration=_duration,replay_post_id=p WHERE id=s.id;
 RETURN p;
END $$;