CREATE TABLE public.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  category text NOT NULL DEFAULT 'Autre' CHECK (char_length(category) BETWEEN 1 AND 40),
  rules text NOT NULL DEFAULT '' CHECK (char_length(rules) <= 2000),
  privacy text NOT NULL DEFAULT 'public' CHECK (privacy IN ('public','private')),
  join_mode text NOT NULL DEFAULT 'open' CHECK (join_mode IN ('open','approval')),
  avatar_path text,
  cover_path text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX groups_created_by_idx ON public.groups (created_by, created_at DESC);
GRANT ALL ON public.groups TO service_role;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.group_members (
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','moderator','member')),
  permissions text[] NOT NULL DEFAULT '{}' CHECK (permissions <@ ARRAY['members','roles','settings','posts']),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON public.group_members (user_id, group_id);
CREATE UNIQUE INDEX group_members_one_owner ON public.group_members (group_id) WHERE role = 'owner';
GRANT ALL ON public.group_members TO service_role;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.group_requests (
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('request','invite')),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_requests_user_idx ON public.group_requests (user_id);
CREATE INDEX group_requests_actor_idx ON public.group_requests (actor_id);
GRANT ALL ON public.group_requests TO service_role;
ALTER TABLE public.group_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.posts ADD COLUMN group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE;
CREATE INDEX posts_group_idx ON public.posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
ALTER TABLE public.posts DROP CONSTRAINT posts_visibility_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_visibility_check CHECK (
  (group_id IS NULL AND visibility IN ('public','followers','private'))
  OR (group_id IS NOT NULL AND visibility = 'group:' || group_id::text));

ALTER TABLE public.notifications ADD COLUMN group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE;
CREATE INDEX notifications_group_idx ON public.notifications (group_id) WHERE group_id IS NOT NULL;
ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY['like','comment','follow','referral','gift','live_invite','new_post','contest_win','group_invite','group_request','group_accept','group_post','group_role']));

-- Helpers -----------------------------------------------------------------
CREATE FUNCTION public.group_role(_group uuid, _user uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.role FROM public.group_members m WHERE m.group_id = _group AND m.user_id = _user
$$;
CREATE FUNCTION public.group_rank(_role text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _role WHEN 'owner' THEN 4 WHEN 'admin' THEN 3 WHEN 'moderator' THEN 2 WHEN 'member' THEN 1 ELSE 0 END
$$;
CREATE FUNCTION public.group_can(_group uuid, _user uuid, _cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT CASE m.role WHEN 'owner' THEN true WHEN 'admin' THEN _cap = ANY (m.permissions)
      WHEN 'moderator' THEN _cap IN ('members','posts') ELSE false END
    FROM public.group_members m WHERE m.group_id = _group AND m.user_id = _user), false)
$$;
CREATE FUNCTION public.can_view_group(_group uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND (g.privacy = 'public'
    OR EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = g.id AND m.user_id = auth.uid())))
$$;

CREATE FUNCTION public.group_notify(_user uuid, _actor uuid, _type text, _group uuid, _post uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _user IS NULL OR _user = _actor THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, actor_id, type, group_id, post_id) VALUES (_user, _actor, _type, _group, _post);
END $$;
CREATE FUNCTION public.group_notify_staff(_group uuid, _actor uuid, _type text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.notifications (user_id, actor_id, type, group_id)
  SELECT m.user_id, _actor, _type, _group FROM public.group_members m
  WHERE m.group_id = _group AND m.user_id <> _actor AND public.group_can(_group, m.user_id, 'members')
$$;

-- Owner succession when the owner's account disappears.
CREATE FUNCTION public.group_owner_succession() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE heir uuid;
BEGIN
  IF OLD.role <> 'owner' OR NOT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = OLD.group_id) THEN RETURN OLD; END IF;
  SELECT m.user_id INTO heir FROM public.group_members m WHERE m.group_id = OLD.group_id
  ORDER BY public.group_rank(m.role) DESC, m.joined_at LIMIT 1;
  IF heir IS NULL THEN DELETE FROM public.groups WHERE id = OLD.group_id;
  ELSE UPDATE public.group_members SET role = 'owner', permissions = '{}' WHERE group_id = OLD.group_id AND user_id = heir; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER group_members_owner_succession AFTER DELETE ON public.group_members FOR EACH ROW EXECUTE FUNCTION public.group_owner_succession();

-- Group management ----------------------------------------------------------
CREATE FUNCTION public.group_image_ok(_path text, _current text) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT _path IS NULL OR _path IS NOT DISTINCT FROM _current
    OR (split_part(_path, '/', 1) = auth.uid()::text AND _path NOT LIKE '%..%' AND char_length(_path) <= 300)
$$;

CREATE FUNCTION public.group_create(_name text, _description text, _category text, _rules text, _privacy text, _join_mode text, _avatar text DEFAULT NULL, _cover text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); gid uuid;
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = me AND p.deactivated_at IS NULL AND p.suspended_at IS NULL) THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF (SELECT count(*) FROM public.groups g WHERE g.created_by = me AND g.created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'Vous avez déjà créé 5 groupes en 24 heures';
  END IF;
  IF NOT public.group_image_ok(_avatar, NULL) OR NOT public.group_image_ok(_cover, NULL) THEN RAISE EXCEPTION 'Image invalide'; END IF;
  INSERT INTO public.groups (name, description, category, rules, privacy, join_mode, avatar_path, cover_path, created_by)
  VALUES (btrim(_name), btrim(coalesce(_description, '')), coalesce(nullif(btrim(_category), ''), 'Autre'), btrim(coalesce(_rules, '')), _privacy, _join_mode, _avatar, _cover, me)
  RETURNING id INTO gid;
  INSERT INTO public.group_members (group_id, user_id, role) VALUES (gid, me, 'owner');
  RETURN gid;
END $$;

CREATE FUNCTION public.group_update(_group uuid, _name text, _description text, _category text, _rules text, _privacy text, _join_mode text, _avatar text, _cover text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g public.groups;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group FOR UPDATE;
  IF g.id IS NULL OR NOT public.group_can(_group, auth.uid(), 'settings') THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  IF NOT public.group_image_ok(_avatar, g.avatar_path) OR NOT public.group_image_ok(_cover, g.cover_path) THEN RAISE EXCEPTION 'Image invalide'; END IF;
  UPDATE public.groups SET name = btrim(_name), description = btrim(coalesce(_description, '')), category = coalesce(nullif(btrim(_category), ''), 'Autre'),
    rules = btrim(coalesce(_rules, '')), privacy = _privacy, join_mode = _join_mode, avatar_path = _avatar, cover_path = _cover WHERE id = _group;
  -- Les publications déjà faites gardent le lien avec le groupe ; leur confidentialité suit le groupe.
END $$;

CREATE FUNCTION public.get_group(_id uuid)
RETURNS TABLE(id uuid, name text, description text, category text, rules text, privacy text, join_mode text, avatar_path text, cover_path text, created_at timestamptz,
  members_count integer, my_role text, my_permissions text[], my_pending text, can_view boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name, g.description, g.category, g.rules, g.privacy, g.join_mode, g.avatar_path, g.cover_path, g.created_at,
    (SELECT count(*)::integer FROM public.group_members m WHERE m.group_id = g.id),
    me.role, me.permissions,
    (SELECT r.kind FROM public.group_requests r WHERE r.group_id = g.id AND r.user_id = auth.uid()),
    (g.privacy = 'public' OR me.role IS NOT NULL)
  FROM public.groups g LEFT JOIN public.group_members me ON me.group_id = g.id AND me.user_id = auth.uid()
  WHERE g.id = _id
$$;

CREATE FUNCTION public.list_groups(_scope text DEFAULT 'discover', _q text DEFAULT NULL, _offset integer DEFAULT 0, _limit integer DEFAULT 30)
RETURNS TABLE(id uuid, name text, description text, category text, privacy text, join_mode text, avatar_path text, members_count integer, my_role text, my_pending text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name, g.description, g.category, g.privacy, g.join_mode, g.avatar_path, c.n, me.role, rq.kind
  FROM public.groups g
  CROSS JOIN LATERAL (SELECT count(*)::integer AS n FROM public.group_members m WHERE m.group_id = g.id) c
  LEFT JOIN public.group_members me ON me.group_id = g.id AND me.user_id = auth.uid()
  LEFT JOIN public.group_requests rq ON rq.group_id = g.id AND rq.user_id = auth.uid()
  WHERE (CASE _scope WHEN 'mine' THEN me.role IS NOT NULL WHEN 'invitations' THEN rq.kind = 'invite' ELSE true END)
    AND (nullif(btrim(coalesce(_q, '')), '') IS NULL
      OR g.name ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
      OR g.description ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
      OR g.category ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%')
  ORDER BY c.n DESC, g.created_at DESC, g.id
  LIMIT least(greatest(coalesce(_limit, 30), 1), 50) OFFSET greatest(coalesce(_offset, 0), 0)
$$;

CREATE FUNCTION public.list_group_members(_group uuid, _offset integer DEFAULT 0, _limit integer DEFAULT 50)
RETURNS TABLE(user_id uuid, username text, display_name text, avatar_url text, role text, permissions text[], joined_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.user_id, p.username, p.display_name, p.avatar_url, m.role, m.permissions, m.joined_at
  FROM public.group_members m JOIN public.profiles p ON p.id = m.user_id
  WHERE m.group_id = _group AND public.can_view_group(_group)
  ORDER BY public.group_rank(m.role) DESC, m.joined_at, m.user_id
  LIMIT least(greatest(coalesce(_limit, 50), 1), 100) OFFSET greatest(coalesce(_offset, 0), 0)
$$;

CREATE FUNCTION public.list_group_requests(_group uuid)
RETURNS TABLE(user_id uuid, username text, display_name text, avatar_url text, kind text, actor_username text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, p.username, p.display_name, p.avatar_url, r.kind, a.username, r.created_at
  FROM public.group_requests r JOIN public.profiles p ON p.id = r.user_id LEFT JOIN public.profiles a ON a.id = r.actor_id
  WHERE r.group_id = _group AND public.group_can(_group, auth.uid(), 'members')
  ORDER BY r.created_at LIMIT 200
$$;

CREATE FUNCTION public.group_join(_group uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g public.groups; r public.group_requests;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group;
  IF me IS NULL OR g.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = me AND p.deactivated_at IS NULL AND p.suspended_at IS NULL) THEN RAISE EXCEPTION 'Groupe indisponible'; END IF;
  IF public.group_role(_group, me) IS NOT NULL THEN RETURN 'member'; END IF;
  SELECT * INTO r FROM public.group_requests WHERE group_id = _group AND user_id = me;
  IF g.join_mode = 'open' OR (r.kind = 'invite' AND public.group_can(_group, r.actor_id, 'members')) THEN
    DELETE FROM public.group_requests WHERE group_id = _group AND user_id = me;
    INSERT INTO public.group_members (group_id, user_id) VALUES (_group, me);
    RETURN 'member';
  END IF;
  IF r.kind = 'request' THEN RETURN 'pending'; END IF;
  INSERT INTO public.group_requests (group_id, user_id, kind, actor_id) VALUES (_group, me, 'request', r.actor_id)
  ON CONFLICT (group_id, user_id) DO UPDATE SET kind = 'request', created_at = now();
  PERFORM public.group_notify_staff(_group, me, 'group_request');
  RETURN 'pending';
END $$;

CREATE FUNCTION public.group_leave(_group uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.group_role(_group, me) = 'owner' THEN RAISE EXCEPTION 'Transférez d''abord la propriété du groupe'; END IF;
  DELETE FROM public.group_members WHERE group_id = _group AND user_id = me;
  DELETE FROM public.group_requests WHERE group_id = _group AND user_id = me;
END $$;

CREATE FUNCTION public.group_invite(_group uuid, _user uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); r public.group_requests;
BEGIN
  IF me IS NULL OR public.group_role(_group, me) IS NULL THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  IF _user = me OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user AND p.deactivated_at IS NULL AND p.suspended_at IS NULL)
     OR public.is_blocked_between(me, _user) THEN RAISE EXCEPTION 'Invitation impossible'; END IF;
  IF public.group_role(_group, _user) IS NOT NULL THEN RETURN 'member'; END IF;
  SELECT * INTO r FROM public.group_requests WHERE group_id = _group AND user_id = _user;
  IF r.kind = 'request' THEN
    IF NOT public.group_can(_group, me, 'members') THEN RETURN 'pending'; END IF;
    DELETE FROM public.group_requests WHERE group_id = _group AND user_id = _user;
    INSERT INTO public.group_members (group_id, user_id) VALUES (_group, _user);
    PERFORM public.group_notify(_user, me, 'group_accept', _group);
    RETURN 'member';
  END IF;
  IF r.kind = 'invite' THEN RETURN 'invited'; END IF;
  IF (SELECT count(*) FROM public.group_requests q WHERE q.actor_id = me AND q.kind = 'invite' AND q.created_at > now() - interval '24 hours') >= 50 THEN
    RAISE EXCEPTION 'Vous avez déjà envoyé 50 invitations en 24 heures';
  END IF;
  INSERT INTO public.group_requests (group_id, user_id, kind, actor_id) VALUES (_group, _user, 'invite', me);
  PERFORM public.group_notify(_user, me, 'group_invite', _group);
  RETURN 'invited';
END $$;

CREATE FUNCTION public.group_review_request(_group uuid, _user uuid, _accept boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); k text;
BEGIN
  IF me IS NULL OR NOT public.group_can(_group, me, 'members') THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  DELETE FROM public.group_requests WHERE group_id = _group AND user_id = _user RETURNING kind INTO k;
  IF k IS NULL THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF _accept AND k = 'request' THEN
    INSERT INTO public.group_members (group_id, user_id) VALUES (_group, _user) ON CONFLICT DO NOTHING;
    PERFORM public.group_notify(_user, me, 'group_accept', _group);
  END IF;
END $$;

CREATE FUNCTION public.group_remove_member(_group uuid, _user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); target text := public.group_role(_group, _user);
BEGIN
  IF me IS NULL OR _user = me OR target IS NULL OR NOT public.group_can(_group, me, 'members')
     OR public.group_rank(target) >= public.group_rank(public.group_role(_group, me)) THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  DELETE FROM public.group_members WHERE group_id = _group AND user_id = _user;
END $$;

CREATE FUNCTION public.group_set_role(_group uuid, _user uuid, _role text, _permissions text[] DEFAULT '{}') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); mine text := public.group_role(_group, me); target text := public.group_role(_group, _user); perms text[];
BEGIN
  IF me IS NULL OR mine IS NULL OR target IS NULL OR _user = me OR target = 'owner' OR _role NOT IN ('admin','moderator','member') THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  IF mine <> 'owner' AND (NOT public.group_can(_group, me, 'roles') OR target NOT IN ('member','moderator') OR _role NOT IN ('member','moderator')) THEN
    RAISE EXCEPTION 'Action non autorisée';
  END IF;
  perms := CASE WHEN _role = 'admin' THEN ARRAY(SELECT DISTINCT x FROM unnest(coalesce(_permissions, '{}')) x WHERE x IN ('members','roles','settings','posts') ORDER BY x) ELSE '{}' END;
  UPDATE public.group_members SET role = _role, permissions = perms WHERE group_id = _group AND user_id = _user;
  PERFORM public.group_notify(_user, me, 'group_role', _group);
END $$;

CREATE FUNCTION public.group_transfer_ownership(_group uuid, _user uuid, _confirm_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g public.groups;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group FOR UPDATE;
  IF me IS NULL OR g.id IS NULL OR public.group_role(_group, me) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Action réservée au propriétaire'; END IF;
  IF lower(btrim(coalesce(_confirm_name, ''))) <> lower(g.name) THEN RAISE EXCEPTION 'Le nom du groupe ne correspond pas'; END IF;
  IF _user = me OR public.group_role(_group, _user) IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user AND p.deactivated_at IS NULL AND p.suspended_at IS NULL) THEN
    RAISE EXCEPTION 'Le nouveau propriétaire doit être un membre actif du groupe';
  END IF;
  UPDATE public.group_members SET role = 'admin', permissions = ARRAY['members','posts','roles','settings'] WHERE group_id = _group AND user_id = me;
  UPDATE public.group_members SET role = 'owner', permissions = '{}' WHERE group_id = _group AND user_id = _user;
  PERFORM public.group_notify(_user, me, 'group_role', _group);
END $$;

CREATE FUNCTION public.group_remove_post(_post uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.posts;
BEGIN
  SELECT * INTO p FROM public.posts WHERE id = _post FOR UPDATE;
  IF p.id IS NULL OR p.group_id IS NULL OR auth.uid() IS NULL OR NOT public.group_can(p.group_id, auth.uid(), 'posts') THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  INSERT INTO public.post_media_purge (path)
  SELECT x FROM unnest(ARRAY[p.video_path, p.cover_path]) x
  WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.posts o WHERE o.id <> _post AND (o.video_path = x OR o.cover_path = x))
  ON CONFLICT DO NOTHING;
  DELETE FROM public.posts WHERE id = _post;
END $$;

-- Posts in groups -------------------------------------------------------------
-- Runs before posts_zz_options_guard (name order).
CREATE FUNCTION public.posts_group_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.group_id := OLD.group_id;
    IF OLD.group_id IS NOT NULL THEN NEW.visibility := OLD.visibility; NEW.premium_only := false; END IF;
    RETURN NEW;
  END IF;
  IF NEW.group_id IS NULL THEN RETURN NEW; END IF;
  IF public.group_role(NEW.group_id, NEW.author_id) IS NULL THEN RAISE EXCEPTION 'Seuls les membres publient dans ce groupe'; END IF;
  IF NEW.scheduled_for IS NOT NULL THEN RAISE EXCEPTION 'Une publication de groupe ne se programme pas'; END IF;
  NEW.visibility := 'group:' || NEW.group_id::text;
  NEW.notify_followers := false;
  NEW.premium_only := false;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_zy_group_guard BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_group_guard();

CREATE FUNCTION public.posts_group_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.group_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, group_id, post_id)
    SELECT m.user_id, NEW.author_id, 'group_post', NEW.group_id, NEW.id
    FROM public.group_members m JOIN public.profiles p ON p.id = m.user_id LEFT JOIN public.user_settings s ON s.user_id = m.user_id
    WHERE m.group_id = NEW.group_id AND m.user_id <> NEW.author_id AND p.deactivated_at IS NULL AND p.suspended_at IS NULL
      AND NOT public.is_blocked_between(m.user_id, NEW.author_id)
      AND coalesce((s.prefs->>'notify_group_posts')::boolean, true);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER posts_zz_group_notify AFTER INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_group_notify();

-- A group post is visible to whoever may see the group ; everything else is unchanged.
CREATE OR REPLACE FUNCTION public.can_view_post(_author uuid, _visibility text, _locked boolean, _deactivated timestamp with time zone)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _author = auth.uid() OR (
    _deactivated IS NULL
    AND NOT public.is_blocked_between(_author, auth.uid())
    AND (
      (_visibility = 'public' AND NOT _locked)
      OR (_visibility IN ('public', 'followers') AND EXISTS (
        SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = _author))
      OR (_visibility LIKE 'group:%' AND public.can_view_group(substr(_visibility, 7)::uuid))
    )
  )
$function$;

-- General feeds never list group posts ; a single post (_post_id) stays reachable by those who may see it.
CREATE OR REPLACE FUNCTION public.list_posts(_mode text DEFAULT 'recent'::text, _author_id uuid DEFAULT NULL::uuid, _post_id uuid DEFAULT NULL::uuid, _offset integer DEFAULT 0, _limit integer DEFAULT 30, _kind text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, author_id uuid, kind text, title text, caption text, media_path text, cover_path text, media_duration real, category text, trim_start real, trim_end real, volume real, overlay_text text, source text, allow_remix boolean, remix_of uuid, remix_of_username text, remix_of_title text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text, author_location text, likes_count bigint, comments_count bigint, shares_count bigint, views_count bigint, saves_count bigint, liked_by_me boolean, saved_by_me boolean, score double precision)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  WITH base AS (
    SELECT po.*, pr.username AS a_username, pr.display_name AS a_display_name, pr.avatar_url AS a_avatar,
      pr.location AS a_location,
      (SELECT count(*) FROM public.post_likes l WHERE l.post_id = po.id) AS n_likes,
      (SELECT count(*) FROM public.post_comments c WHERE c.post_id = po.id) AS n_comments,
      (SELECT count(*) FROM public.post_shares s WHERE s.post_id = po.id) AS n_shares,
      (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id) AS n_views,
      (SELECT count(*) FROM public.post_saves sv WHERE sv.post_id = po.id) AS n_saves
    FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE (_author_id IS NULL OR po.author_id = _author_id)
      AND (_post_id IS NULL OR po.id = _post_id)
      AND (po.group_id IS NULL OR _post_id IS NOT NULL)
      AND (_kind IS NULL OR po.kind = _kind)
      AND (_mode <> 'following' OR po.author_id IN (
        SELECT f.following_id FROM public.follows f WHERE f.follower_id = auth.uid()))
      AND (_mode <> 'trending' OR po.created_at > now() - interval '30 days')
      AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
      AND po.hidden_at IS NULL
      AND pr.suspended_at IS NULL
  ), scored AS (
    SELECT b.*,
      (b.n_views + 3 * b.n_likes + 4 * b.n_comments + 5 * b.n_shares + 2 * b.n_saves)::double precision
        / power(extract(epoch FROM (now() - b.created_at)) / 3600.0 + 2.0, 1.5) AS s
    FROM base b
  )
  SELECT sc.id, sc.author_id, sc.kind, sc.title, sc.caption, sc.video_path, sc.cover_path,
    sc.media_duration, sc.category, sc.trim_start, sc.trim_end, sc.volume, sc.overlay_text,
    sc.source, sc.allow_remix, sc.remix_of, op.username, orig.title,
    sc.created_at, sc.a_username, sc.a_display_name, sc.a_avatar, sc.a_location,
    sc.n_likes, sc.n_comments, sc.n_shares, sc.n_views, sc.n_saves,
    EXISTS (SELECT 1 FROM public.post_likes l WHERE l.post_id = sc.id AND l.user_id = auth.uid()),
    EXISTS (SELECT 1 FROM public.post_saves sv WHERE sv.post_id = sc.id AND sv.user_id = auth.uid()),
    sc.s
  FROM scored sc
  LEFT JOIN public.posts orig ON orig.id = sc.remix_of
  LEFT JOIN public.profiles op ON op.id = orig.author_id
  ORDER BY CASE WHEN _mode = 'trending' THEN sc.s ELSE 0 END DESC, sc.created_at DESC, sc.id
  LIMIT least(greatest(coalesce(_limit, 30), 1), 30)
  OFFSET greatest(coalesce(_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.list_video_posts(_author_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, author_id uuid, title text, caption text, video_path text, trim_start real, trim_end real, volume real, overlay_text text, source text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT po.id, po.author_id, po.title, po.caption, po.video_path,
    po.trim_start, po.trim_end, po.volume, po.overlay_text, po.source, po.created_at,
    pr.username, pr.display_name, pr.avatar_url
  FROM public.posts po
  JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.kind = 'video' AND (_author_id IS NULL OR po.author_id = _author_id)
    AND po.group_id IS NULL
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL
      AND pr.suspended_at IS NULL
  ORDER BY po.created_at DESC
  LIMIT 30
$function$;

CREATE FUNCTION public.list_group_posts(_group uuid, _offset integer DEFAULT 0, _limit integer DEFAULT 30)
 RETURNS TABLE(id uuid, author_id uuid, kind text, title text, caption text, media_path text, cover_path text, media_duration real, category text, trim_start real, trim_end real, volume real, overlay_text text, source text, allow_remix boolean, remix_of uuid, remix_of_username text, remix_of_title text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text, author_location text, likes_count bigint, comments_count bigint, shares_count bigint, views_count bigint, saves_count bigint, liked_by_me boolean, saved_by_me boolean, score double precision)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT po.id, po.author_id, po.kind, po.title, po.caption, po.video_path, po.cover_path,
    po.media_duration, po.category, po.trim_start, po.trim_end, po.volume, po.overlay_text,
    po.source, po.allow_remix, po.remix_of, NULL::text, NULL::text,
    po.created_at, pr.username, pr.display_name, pr.avatar_url, pr.location,
    (SELECT count(*) FROM public.post_likes l WHERE l.post_id = po.id),
    (SELECT count(*) FROM public.post_comments c WHERE c.post_id = po.id),
    (SELECT count(*) FROM public.post_shares s WHERE s.post_id = po.id),
    (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id),
    (SELECT count(*) FROM public.post_saves sv WHERE sv.post_id = po.id),
    EXISTS (SELECT 1 FROM public.post_likes l WHERE l.post_id = po.id AND l.user_id = auth.uid()),
    EXISTS (SELECT 1 FROM public.post_saves sv WHERE sv.post_id = po.id AND sv.user_id = auth.uid()),
    0::double precision
  FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.group_id = _group
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
  ORDER BY po.created_at DESC, po.id
  LIMIT least(greatest(coalesce(_limit, 30), 1), 30) OFFSET greatest(coalesce(_offset, 0), 0)
$function$;

-- Mentions inside a group post reach the members of that group.
CREATE OR REPLACE FUNCTION public.enqueue_mention_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE content text; actor uuid; po posts; owner profiles;
BEGIN
 IF TG_TABLE_NAME='posts' THEN po:=NEW;content:=NEW.caption;actor:=NEW.author_id;
 ELSE SELECT * INTO po FROM posts WHERE id=NEW.post_id;content:=NEW.body;actor:=NEW.author_id; END IF;
 SELECT * INTO owner FROM profiles WHERE id=po.author_id;
 INSERT INTO push_events(user_id,actor_id,type,source_id,path,expires_at)
 SELECT DISTINCT p.id,actor,'mention',NEW.id,'/notifications',now()+interval '1 day'
 FROM regexp_matches(coalesce(content,''),'(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]+)','g') m
 JOIN profiles p ON lower(p.username)=lower(m[1]) LEFT JOIN user_settings s ON s.user_id=p.id
 WHERE p.id<>actor AND p.deactivated_at IS NULL AND owner.deactivated_at IS NULL
 AND NOT is_blocked_between(p.id,actor) AND NOT is_blocked_between(p.id,po.author_id)
 AND coalesce(s.notify_comments,true) AND (p.id=po.author_id OR (po.visibility='public' AND NOT owner.is_locked) OR (po.visibility IN ('public','followers') AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=p.id AND f.following_id=po.author_id))
   OR (po.group_id IS NOT NULL AND group_role(po.group_id,p.id) IS NOT NULL))
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $function$;

DROP FUNCTION public.list_notifications();
CREATE FUNCTION public.list_notifications()
 RETURNS TABLE(id uuid, type text, created_at timestamp with time zone, read_at timestamp with time zone, post_id uuid, post_title text, actor_id uuid, actor_username text, actor_display_name text, actor_avatar_url text, live_id uuid, live_title text, group_id uuid, group_name text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT n.id,n.type,n.created_at,n.read_at,n.post_id,po.title,a.id,a.username,a.display_name,a.avatar_url,n.live_id,l.title,n.group_id,g.name
 FROM public.notifications n LEFT JOIN public.profiles a ON a.id=n.actor_id LEFT JOIN public.posts po ON po.id=n.post_id LEFT JOIN public.live_streams l ON l.id=n.live_id
 LEFT JOIN public.groups g ON g.id=n.group_id
 WHERE n.user_id=auth.uid() ORDER BY n.created_at DESC LIMIT 100;
$function$;

REVOKE ALL ON FUNCTION public.list_notifications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_notifications() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.group_role(uuid, uuid), public.group_rank(text), public.group_can(uuid, uuid, text), public.can_view_group(uuid),
  public.group_notify(uuid, uuid, text, uuid, uuid), public.group_notify_staff(uuid, uuid, text), public.group_owner_succession(), public.group_image_ok(text, text),
  public.posts_group_guard(), public.posts_group_notify(),
  public.group_create(text, text, text, text, text, text, text, text), public.group_update(uuid, text, text, text, text, text, text, text, text),
  public.get_group(uuid), public.list_groups(text, text, integer, integer), public.list_group_members(uuid, integer, integer), public.list_group_requests(uuid),
  public.group_join(uuid), public.group_leave(uuid), public.group_invite(uuid, uuid), public.group_review_request(uuid, uuid, boolean),
  public.group_remove_member(uuid, uuid), public.group_set_role(uuid, uuid, text, text[]), public.group_transfer_ownership(uuid, uuid, text),
  public.group_remove_post(uuid), public.list_group_posts(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_group(uuid), public.list_groups(text, text, integer, integer), public.list_group_posts(uuid, integer, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.group_create(text, text, text, text, text, text, text, text), public.group_update(uuid, text, text, text, text, text, text, text, text),
  public.list_group_members(uuid, integer, integer), public.list_group_requests(uuid),
  public.group_join(uuid), public.group_leave(uuid), public.group_invite(uuid, uuid), public.group_review_request(uuid, uuid, boolean),
  public.group_remove_member(uuid, uuid), public.group_set_role(uuid, uuid, text, text[]), public.group_transfer_ownership(uuid, uuid, text),
  public.group_remove_post(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_group(uuid), public.group_role(uuid, uuid), public.group_rank(text), public.group_can(uuid, uuid, text) TO service_role;