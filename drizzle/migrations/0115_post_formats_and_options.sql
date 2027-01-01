-- lovable-cron-fallback-reviewed: one one-shot job per scheduled or self-destructing post (runs once at its due minute, then removes itself); no permanent polling job.
ALTER TABLE public.posts
  ADD COLUMN format text NOT NULL DEFAULT 'standard',
  ADD COLUMN label text,
  ADD COLUMN body text,
  ADD COLUMN poll_options text[],
  ADD COLUMN contest_prize text,
  ADD COLUMN contest_ends_at timestamptz,
  ADD COLUMN contest_winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN quiet boolean NOT NULL DEFAULT false,
  ADD COLUMN notify_followers boolean NOT NULL DEFAULT false,
  ADD COLUMN followers_notified_at timestamptz,
  ADD COLUMN expires_at timestamptz,
  ADD COLUMN scheduled_for timestamptz,
  ADD COLUMN scheduled_visibility text;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_format_check CHECK (format IN ('standard','question','poll','article','contest')),
  ADD CONSTRAINT posts_label_check CHECK (label IS NULL OR label IN ('reel','ia','classique')),
  ADD CONSTRAINT posts_body_check CHECK (body IS NULL OR char_length(body) <= 20000),
  ADD CONSTRAINT posts_scheduled_visibility_check CHECK (scheduled_visibility IS NULL OR scheduled_visibility IN ('public','followers'));

CREATE INDEX posts_contest_winner_idx ON public.posts (contest_winner_id) WHERE contest_winner_id IS NOT NULL;

CREATE TABLE public.post_poll_votes (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option smallint NOT NULL CHECK (option BETWEEN 1 AND 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_poll_votes_user_idx ON public.post_poll_votes (user_id);
GRANT ALL ON public.post_poll_votes TO service_role;
ALTER TABLE public.post_poll_votes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.post_contest_entries (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_contest_entries_user_idx ON public.post_contest_entries (user_id);
GRANT ALL ON public.post_contest_entries TO service_role;
ALTER TABLE public.post_contest_entries ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.post_media_purge (
  path text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.post_media_purge TO service_role;
ALTER TABLE public.post_media_purge ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY['like','comment','follow','referral','gift','live_invite','new_post','contest_win']));

-- Runs after posts_validate (name order), so its created_at on release stands.
CREATE FUNCTION public.posts_options_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE internal boolean := coalesce(current_setting('panu.post_internal', true), '') = '1'; opt text; cleaned text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.contest_winner_id := NULL; NEW.followers_notified_at := NULL; NEW.scheduled_visibility := NULL;
    IF NEW.format <> 'poll' THEN NEW.poll_options := NULL; END IF;
    IF NEW.format <> 'contest' THEN NEW.contest_prize := NULL; NEW.contest_ends_at := NULL; END IF;
    IF NEW.format <> 'article' THEN NEW.body := NULL; END IF;
    IF NEW.format IN ('question','poll','article') AND NEW.kind <> 'text' THEN
      RAISE EXCEPTION 'Ce format est une publication texte';
    END IF;
    IF NEW.format = 'poll' THEN
      FOREACH opt IN ARRAY coalesce(NEW.poll_options, '{}') LOOP
        opt := btrim(regexp_replace(coalesce(opt, ''), '\s+', ' ', 'g'));
        IF opt = '' OR char_length(opt) > 60 OR opt = ANY (cleaned) THEN RAISE EXCEPTION 'Choix de sondage invalide'; END IF;
        cleaned := cleaned || opt;
      END LOOP;
      IF coalesce(array_length(cleaned, 1), 0) NOT BETWEEN 2 AND 4 THEN RAISE EXCEPTION 'Un sondage propose de 2 à 4 choix'; END IF;
      NEW.poll_options := cleaned;
    ELSIF NEW.format = 'article' THEN
      NEW.body := btrim(coalesce(NEW.body, ''));
      IF btrim(coalesce(NEW.title, '')) = '' OR NEW.body = '' THEN RAISE EXCEPTION 'Un article a un titre et un texte'; END IF;
    ELSIF NEW.format = 'contest' THEN
      IF NEW.kind NOT IN ('text','image') THEN RAISE EXCEPTION 'Un concours est une publication texte ou photo'; END IF;
      NEW.contest_prize := btrim(coalesce(NEW.contest_prize, ''));
      IF NEW.contest_prize = '' OR char_length(NEW.contest_prize) > 120 THEN RAISE EXCEPTION 'Indiquez le lot du concours'; END IF;
      IF NEW.contest_ends_at IS NULL OR NEW.contest_ends_at < now() + interval '1 hour' OR NEW.contest_ends_at > now() + interval '60 days' THEN
        RAISE EXCEPTION 'La fin du concours doit être dans 1 heure à 60 jours';
      END IF;
    END IF;
    IF NEW.scheduled_for IS NOT NULL THEN
      IF NEW.visibility = 'private' THEN RAISE EXCEPTION 'Une publication privée ne se programme pas'; END IF;
      NEW.scheduled_for := date_trunc('minute', NEW.scheduled_for);
      IF NEW.scheduled_for < now() + interval '2 minutes' OR NEW.scheduled_for > now() + interval '90 days' THEN
        RAISE EXCEPTION 'La date de programmation doit être dans 2 minutes à 90 jours';
      END IF;
      NEW.scheduled_visibility := NEW.visibility;
      NEW.visibility := 'private';
    END IF;
    IF NEW.expires_at IS NOT NULL THEN NEW.expires_at := coalesce(NEW.scheduled_for, now()) + interval '24 hours'; END IF;
    IF NEW.notify_followers AND (SELECT count(*) FROM public.posts p WHERE p.author_id = NEW.author_id AND p.notify_followers AND p.created_at > now() - interval '24 hours') >= 3 THEN
      RAISE EXCEPTION 'Vous avez déjà prévenu vos abonnés 3 fois en 24 heures';
    END IF;
    RETURN NEW;
  END IF;

  NEW.format := OLD.format; NEW.poll_options := OLD.poll_options;
  NEW.contest_prize := OLD.contest_prize; NEW.contest_ends_at := OLD.contest_ends_at;
  NEW.notify_followers := OLD.notify_followers;
  IF OLD.format = 'article' THEN
    NEW.body := btrim(coalesce(NEW.body, ''));
    IF btrim(coalesce(NEW.title, '')) = '' OR NEW.body = '' THEN RAISE EXCEPTION 'Un article a un titre et un texte'; END IF;
  ELSE NEW.body := NULL; END IF;
  IF NOT internal THEN
    NEW.contest_winner_id := OLD.contest_winner_id; NEW.followers_notified_at := OLD.followers_notified_at;
  END IF;
  IF OLD.scheduled_for IS NULL THEN
    NEW.scheduled_for := NULL; NEW.scheduled_visibility := NULL;
    -- Autodestruction : ne peut qu'être annulée.
    IF NEW.expires_at IS NOT NULL THEN NEW.expires_at := OLD.expires_at; END IF;
  ELSIF NEW.scheduled_for IS NULL THEN
    -- Mise en ligne (heure atteinte, ou « publier maintenant » par l'auteur).
    IF NEW.visibility = 'private' THEN NEW.visibility := OLD.scheduled_visibility; END IF;
    NEW.scheduled_visibility := NULL;
    NEW.created_at := now();
    IF OLD.expires_at IS NOT NULL AND NEW.expires_at IS NOT NULL THEN NEW.expires_at := now() + interval '24 hours'; ELSE NEW.expires_at := NULL; END IF;
  ELSE
    NEW.scheduled_for := OLD.scheduled_for;
    IF NEW.visibility <> 'private' THEN NEW.scheduled_visibility := NEW.visibility; NEW.visibility := 'private';
    ELSE NEW.scheduled_visibility := OLD.scheduled_visibility; END IF;
    IF NEW.expires_at IS NOT NULL THEN NEW.expires_at := OLD.expires_at; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_zz_options_guard BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_options_guard();

CREATE FUNCTION public.posts_notify_followers(_post uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE author uuid;
BEGIN
  PERFORM set_config('panu.post_internal', '1', true);
  UPDATE public.posts SET followers_notified_at = now()
    WHERE id = _post AND notify_followers AND followers_notified_at IS NULL AND scheduled_for IS NULL
      AND visibility IN ('public','followers') AND hidden_at IS NULL
    RETURNING author_id INTO author;
  PERFORM set_config('panu.post_internal', '', true);
  IF author IS NULL THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, actor_id, type, post_id)
  SELECT f.follower_id, author, 'new_post', _post
  FROM public.follows f
  JOIN public.profiles p ON p.id = f.follower_id
  LEFT JOIN public.user_settings s ON s.user_id = f.follower_id
  WHERE f.following_id = author AND p.deactivated_at IS NULL AND p.suspended_at IS NULL
    AND NOT public.is_blocked_between(f.follower_id, author)
    AND coalesce((s.prefs->>'notify_new_posts')::boolean, true);
END $$;

CREATE FUNCTION public.post_due(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n text := 'panu-post-due-' || _id::text; p public.posts;
BEGIN
  SELECT * INTO p FROM public.posts WHERE id = _id FOR UPDATE;
  IF p.id IS NOT NULL AND p.scheduled_for IS NOT NULL THEN
    IF p.scheduled_for > clock_timestamp() THEN RETURN; END IF;
    UPDATE public.posts SET scheduled_for = NULL WHERE id = _id;
    RETURN;
  END IF;
  IF p.id IS NOT NULL AND p.expires_at IS NOT NULL THEN
    IF p.expires_at > clock_timestamp() THEN RETURN; END IF;
    INSERT INTO public.post_media_purge (path)
    SELECT x FROM unnest(ARRAY[p.video_path, p.cover_path]) x
    WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.posts o WHERE o.id <> _id AND (o.video_path = x OR o.cover_path = x))
    ON CONFLICT DO NOTHING;
    DELETE FROM public.posts WHERE id = _id;
    RETURN;
  END IF;
  BEGIN PERFORM cron.unschedule(n); EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

CREATE FUNCTION public.posts_options_after() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n text; due timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.scheduled_for IS NOT NULL OR OLD.expires_at IS NOT NULL THEN
      BEGIN PERFORM cron.unschedule('panu-post-due-' || OLD.id::text); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN OLD;
  END IF;
  n := 'panu-post-due-' || NEW.id::text;
  due := coalesce(NEW.scheduled_for, NEW.expires_at);
  IF due IS NOT NULL AND (TG_OP = 'INSERT' OR due IS DISTINCT FROM coalesce(OLD.scheduled_for, OLD.expires_at)) THEN
    due := date_trunc('minute', due) + CASE WHEN due = date_trunc('minute', due) THEN interval '0' ELSE interval '1 minute' END;
    PERFORM cron.schedule(n, to_char(due AT TIME ZONE 'UTC', 'FMMI FMHH24 FMDD FMMM') || ' *', format('SELECT public.post_due(%L::uuid)', NEW.id::text));
  ELSIF due IS NULL AND TG_OP = 'UPDATE' AND (OLD.scheduled_for IS NOT NULL OR OLD.expires_at IS NOT NULL) THEN
    BEGIN PERFORM cron.unschedule(n); EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
  IF NEW.notify_followers AND NEW.followers_notified_at IS NULL AND NEW.scheduled_for IS NULL
     AND (TG_OP = 'INSERT' OR OLD.scheduled_for IS NOT NULL) THEN
    PERFORM public.posts_notify_followers(NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_zz_options_after AFTER INSERT OR UPDATE OR DELETE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_options_after();

-- Mode calme : l'auteur ne reçoit pas les alertes de J'aime et de commentaires.
CREATE OR REPLACE FUNCTION public.notify_on_like() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id = NEW.post_id AND NOT quiet), NEW.user_id, 'like', NEW.post_id);
  RETURN NULL;
END $function$;
CREATE OR REPLACE FUNCTION public.notify_on_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id = NEW.post_id AND NOT quiet), NEW.author_id, 'comment', NEW.post_id);
  RETURN NULL;
END $function$;
CREATE OR REPLACE FUNCTION public.notify_on_public_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.target_kind = 'post' AND NEW.action = 'comment' AND NEW.hidden_at IS NULL THEN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id=NEW.target_id AND NOT quiet), NEW.user_id, 'comment', NEW.target_id);
 END IF;
 RETURN NULL;
END $function$;

CREATE FUNCTION public.post_extras(_ids uuid[])
RETURNS TABLE(post_id uuid, format text, label text, quiet boolean, expires_at timestamptz, scheduled_for timestamptz, scheduled_visibility text,
  poll_options text[], poll_counts integer[], poll_my_vote integer, contest_prize text, contest_ends_at timestamptz, contest_entries integer, contest_joined boolean, contest_winner_username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT po.id, po.format, po.label, po.quiet, po.expires_at, po.scheduled_for, po.scheduled_visibility,
    po.poll_options,
    (SELECT array_agg((SELECT count(*) FROM public.post_poll_votes v WHERE v.post_id = po.id AND v.option = i)::integer ORDER BY i)
       FROM generate_subscripts(po.poll_options, 1) i),
    (SELECT v.option::integer FROM public.post_poll_votes v WHERE v.post_id = po.id AND v.user_id = auth.uid()),
    po.contest_prize, po.contest_ends_at,
    (SELECT count(*)::integer FROM public.post_contest_entries e WHERE e.post_id = po.id),
    EXISTS (SELECT 1 FROM public.post_contest_entries e WHERE e.post_id = po.id AND e.user_id = auth.uid()),
    (SELECT w.username FROM public.profiles w WHERE w.id = po.contest_winner_id)
  FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.id = ANY (_ids[1:60])
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
$$;

CREATE FUNCTION public.post_article(_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT po.body FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.id = _id AND po.format = 'article'
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
$$;

CREATE FUNCTION public.poll_vote(_post uuid, _option integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT array_length(po.poll_options, 1) INTO n FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.id = _post AND po.format = 'poll' AND po.scheduled_for IS NULL AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at);
  IF n IS NULL OR _option IS NULL OR _option < 1 OR _option > n THEN RAISE EXCEPTION 'Sondage indisponible'; END IF;
  INSERT INTO public.post_poll_votes (post_id, user_id, option) VALUES (_post, auth.uid(), _option)
  ON CONFLICT (post_id, user_id) DO UPDATE SET option = EXCLUDED.option, created_at = now();
END $$;

CREATE FUNCTION public.contest_join(_post uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE author uuid; ends timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT po.author_id, po.contest_ends_at INTO author, ends FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.id = _post AND po.format = 'contest' AND po.scheduled_for IS NULL AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at);
  IF author IS NULL THEN RAISE EXCEPTION 'Concours indisponible'; END IF;
  IF author = auth.uid() THEN RAISE EXCEPTION 'Vous organisez ce concours'; END IF;
  IF ends <= now() THEN RAISE EXCEPTION 'Ce concours est terminé'; END IF;
  INSERT INTO public.post_contest_entries (post_id, user_id) VALUES (_post, auth.uid()) ON CONFLICT DO NOTHING;
END $$;

CREATE FUNCTION public.contest_draw(_post uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.posts; winner uuid; name text;
BEGIN
  SELECT * INTO p FROM public.posts WHERE id = _post AND format = 'contest' FOR UPDATE;
  IF p.id IS NULL OR auth.uid() IS NULL OR p.author_id <> auth.uid() THEN RAISE EXCEPTION 'Concours indisponible'; END IF;
  IF p.contest_winner_id IS NOT NULL THEN RAISE EXCEPTION 'Le gagnant a déjà été tiré au sort'; END IF;
  IF p.contest_ends_at > now() THEN RAISE EXCEPTION 'Le concours n''est pas encore terminé'; END IF;
  SELECT e.user_id, pr.username INTO winner, name FROM public.post_contest_entries e JOIN public.profiles pr ON pr.id = e.user_id
  WHERE e.post_id = _post AND pr.deactivated_at IS NULL AND pr.suspended_at IS NULL AND NOT public.is_blocked_between(e.user_id, p.author_id)
  ORDER BY random() LIMIT 1;
  IF winner IS NULL THEN RAISE EXCEPTION 'Aucun participant à tirer au sort'; END IF;
  PERFORM set_config('panu.post_internal', '1', true);
  UPDATE public.posts SET contest_winner_id = winner WHERE id = _post;
  PERFORM set_config('panu.post_internal', '', true);
  INSERT INTO public.notifications (user_id, actor_id, type, post_id) VALUES (winner, p.author_id, 'contest_win', _post);
  RETURN name;
END $$;

REVOKE ALL ON FUNCTION public.posts_options_guard(), public.posts_options_after(), public.posts_notify_followers(uuid), public.post_due(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_extras(uuid[]), public.post_article(uuid), public.poll_vote(uuid, integer), public.contest_join(uuid), public.contest_draw(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_extras(uuid[]), public.post_article(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.poll_vote(uuid, integer), public.contest_join(uuid), public.contest_draw(uuid) TO authenticated, service_role;