ALTER TABLE public.profiles
  ADD COLUMN account_type text NOT NULL DEFAULT 'personnel' CHECK (account_type IN ('personnel','createur','professionnel','entreprise')),
  ADD COLUMN categories text[] NOT NULL DEFAULT '{}' CHECK (cardinality(categories) <= 4),
  ADD COLUMN custom_category text CHECK (custom_category IS NULL OR char_length(btrim(custom_category)) BETWEEN 2 AND 40),
  ADD COLUMN custom_category_status text NOT NULL DEFAULT 'none' CHECK (custom_category_status IN ('none','pending','approved','rejected')),
  ADD COLUMN display_country text CHECK (display_country IS NULL OR display_country ~ '^[A-Z]{2}$');

CREATE INDEX profiles_custom_category_pending_idx ON public.profiles (id) WHERE custom_category_status = 'pending';

-- Categories are catalogue identifiers; a custom category always waits for a staff decision.
CREATE FUNCTION public.profiles_guard_categories() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  item text;
BEGIN
  FOREACH item IN ARRAY NEW.categories LOOP
    IF item IS NULL OR item !~ '^[a-z0-9-]{2,60}$' THEN RAISE EXCEPTION 'Catégorie invalide'; END IF;
  END LOOP;
  IF (SELECT count(DISTINCT x) FROM unnest(NEW.categories) x) <> cardinality(NEW.categories) THEN
    RAISE EXCEPTION 'Catégorie en double';
  END IF;
  NEW.custom_category := NULLIF(btrim(NEW.custom_category), '');
  IF role IS NULL OR role = 'service_role' OR current_setting('panu.moderation', true) = '1' THEN RETURN NEW; END IF;
  IF NEW.custom_category IS NULL THEN
    NEW.custom_category_status := 'none';
  ELSIF TG_OP = 'INSERT' OR NEW.custom_category IS DISTINCT FROM OLD.custom_category THEN
    NEW.custom_category_status := 'pending';
  ELSE
    NEW.custom_category_status := OLD.custom_category_status;
  END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER profiles_guard_categories BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_categories();

CREATE FUNCTION public.admin_list_custom_categories()
 RETURNS TABLE(user_id uuid, username text, display_name text, custom_category text)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY SELECT p.id, p.username, p.display_name, p.custom_category
    FROM public.profiles p WHERE p.custom_category_status = 'pending' ORDER BY p.username LIMIT 200;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_list_custom_categories() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_custom_categories() TO authenticated;

CREATE FUNCTION public.admin_review_custom_category(_user uuid, _approve boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _label text;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  PERFORM set_config('panu.moderation', '1', true);
  UPDATE public.profiles SET custom_category_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END
    WHERE id = _user AND custom_category_status = 'pending' RETURNING custom_category INTO _label;
  PERFORM set_config('panu.moderation', '', true);
  IF NOT FOUND THEN RAISE EXCEPTION 'Catégorie introuvable ou déjà traitée'; END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), CASE WHEN _approve THEN 'custom_category_approved' ELSE 'custom_category_rejected' END, _user,
    jsonb_build_object('category', _label));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_review_custom_category(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_custom_category(uuid, boolean) TO authenticated;

DROP FUNCTION public.get_public_profile(text);
CREATE FUNCTION public.get_public_profile(_username text)
 RETURNS TABLE(id uuid, username text, display_name text, avatar_url text, cover_url text, bio text, created_at timestamp with time zone, followers_count bigint, following_count bigint, posts_count bigint, website text, city text, country text, social_links jsonb, is_professional boolean, is_locked boolean, is_founder boolean, follow_policy text, online boolean, likes_count bigint, country_code text, account_type text, categories text[], custom_category text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.cover_url, p.bio, p.created_at,
    (SELECT count(*) FROM public.follows f WHERE f.following_id = p.id),
    (SELECT count(*) FROM public.follows f WHERE f.follower_id = p.id),
    (SELECT count(*) FROM public.posts po WHERE po.author_id = p.id AND po.visibility = 'public'),
    CASE WHEN coalesce((s.prefs->>'show_website')::boolean, true) THEN p.website END,
    CASE WHEN coalesce((s.prefs->>'show_location')::boolean, true) THEN p.city END,
    CASE WHEN coalesce((s.prefs->>'show_location')::boolean, true) THEN p.country END,
    CASE WHEN coalesce((s.prefs->>'show_social')::boolean, true) THEN p.social_links ELSE '{}'::jsonb END,
    p.is_professional, p.is_locked, p.id = public.founder_id(), p.follow_policy,
    CASE WHEN p.show_online THEN coalesce(p.last_seen_at > now() - interval '5 minutes', false) END,
    (SELECT count(*) FROM (
       SELECT l.post_id, 'u' || l.user_id::text AS who
         FROM public.post_likes l JOIN public.posts po ON po.id = l.post_id
        WHERE po.author_id = p.id AND po.visibility = 'public' AND po.hidden_at IS NULL
       UNION
       SELECT e.target_id, CASE WHEN e.user_id IS NOT NULL THEN 'u' || e.user_id::text ELSE 's' || e.session_id::text END
         FROM public.public_engagement e JOIN public.posts po ON po.id = e.target_id
        WHERE e.target_kind = 'post' AND e.action = 'like' AND e.hidden_at IS NULL
          AND po.author_id = p.id AND po.visibility = 'public' AND po.hidden_at IS NULL
     ) likes),
    CASE WHEN coalesce((s.prefs->>'show_location')::boolean, true) THEN coalesce(p.display_country, p.country_code) END,
    p.account_type, p.categories,
    CASE WHEN p.custom_category_status = 'approved' THEN p.custom_category END
  FROM public.profiles p
  LEFT JOIN public.user_settings s ON s.user_id = p.id
  WHERE lower(p.username) = lower(_username) AND p.deactivated_at IS NULL
    AND (auth.uid() IS NULL OR auth.uid() = p.id OR NOT public.is_blocked_between(auth.uid(), p.id))
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.get_public_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile(text) TO anon, authenticated, service_role;