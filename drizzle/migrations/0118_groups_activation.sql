ALTER TABLE public.groups ADD COLUMN disabled_at timestamptz, ADD COLUMN disabled_by_staff boolean NOT NULL DEFAULT false,
  ADD COLUMN disabled_reason text CHECK (disabled_reason IS NULL OR char_length(disabled_reason) <= 300);

ALTER TABLE public.content_reports ADD COLUMN group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL, ADD COLUMN group_name text;
CREATE UNIQUE INDEX content_reports_one_per_reporter_group ON public.content_reports (reporter_id, group_id) WHERE group_id IS NOT NULL AND status = 'open';
CREATE INDEX content_reports_group_idx ON public.content_reports (group_id) WHERE group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.content_reports_prepare() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _author UUID; _title TEXT; g public.groups;
BEGIN
  IF NEW.post_id IS NULL AND NEW.group_id IS NOT NULL THEN
    SELECT * INTO g FROM public.groups WHERE id = NEW.group_id;
    IF g.id IS NULL OR NOT public.can_view_group(g.id) AND public.group_role(g.id, NEW.reporter_id) IS NULL THEN RAISE EXCEPTION 'Groupe introuvable'; END IF;
    SELECT m.user_id INTO _author FROM public.group_members m WHERE m.group_id = g.id AND m.role = 'owner';
    IF _author = NEW.reporter_id THEN RAISE EXCEPTION 'Vous ne pouvez pas signaler votre propre groupe'; END IF;
    NEW.target_user_id := _author;
    NEW.group_name := g.name;
    NEW.post_title := NULL;
    RETURN NEW;
  END IF;
  NEW.group_id := NULL; NEW.group_name := NULL;
  IF NEW.post_id IS NULL THEN RAISE EXCEPTION 'Publication requise'; END IF;
  SELECT author_id, title INTO _author, _title FROM public.posts WHERE id = NEW.post_id;
  IF _author IS NULL THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  IF _author = NEW.reporter_id THEN RAISE EXCEPTION 'Vous ne pouvez pas signaler votre propre publication'; END IF;
  IF public.is_blocked_between(_author, NEW.reporter_id) THEN RAISE EXCEPTION 'Action impossible avec ce compte'; END IF;
  NEW.target_user_id := _author;
  NEW.post_title := left(_title, 120);
  RETURN NEW;
END $function$;

-- Un groupe désactivé n'est visible que de l'équipe PANU autorisée (modération).
CREATE OR REPLACE FUNCTION public.can_view_group(_group uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND (
    (g.disabled_at IS NULL AND (g.privacy = 'public'
      OR EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = g.id AND m.user_id = auth.uid())))
    OR public.has_admin_permission(auth.uid(), 'content_view')))
$$;

DROP FUNCTION public.get_group(uuid);
CREATE FUNCTION public.get_group(_id uuid)
RETURNS TABLE(id uuid, name text, description text, category text, rules text, privacy text, join_mode text, avatar_path text, cover_path text, created_at timestamptz,
  members_count integer, my_role text, my_permissions text[], my_pending text, can_view boolean, disabled boolean, disabled_by_staff boolean, disabled_reason text, pending_requests integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name, g.description, g.category, g.rules, g.privacy, g.join_mode, g.avatar_path, g.cover_path, g.created_at,
    (SELECT count(*)::integer FROM public.group_members m WHERE m.group_id = g.id),
    me.role, me.permissions,
    (SELECT r.kind FROM public.group_requests r WHERE r.group_id = g.id AND r.user_id = auth.uid()),
    public.can_view_group(g.id), g.disabled_at IS NOT NULL, g.disabled_by_staff,
    CASE WHEN me.role = 'owner' OR public.has_admin_permission(auth.uid(), 'content_view') THEN g.disabled_reason END,
    CASE WHEN public.group_can(g.id, auth.uid(), 'members') THEN (SELECT count(*)::integer FROM public.group_requests r WHERE r.group_id = g.id AND r.kind = 'request') ELSE 0 END
  FROM public.groups g LEFT JOIN public.group_members me ON me.group_id = g.id AND me.user_id = auth.uid()
  WHERE g.id = _id AND auth.uid() IS NOT NULL
    AND (g.disabled_at IS NULL OR me.role IS NOT NULL OR public.has_admin_permission(auth.uid(), 'content_view'))
$$;

DROP FUNCTION public.list_groups(text, text, integer, integer);
CREATE FUNCTION public.list_groups(_scope text DEFAULT 'discover', _q text DEFAULT NULL, _offset integer DEFAULT 0, _limit integer DEFAULT 30)
RETURNS TABLE(id uuid, name text, description text, category text, privacy text, join_mode text, avatar_path text, members_count integer, my_role text, my_pending text, disabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name, g.description, g.category, g.privacy, g.join_mode, g.avatar_path, c.n, me.role, rq.kind, g.disabled_at IS NOT NULL
  FROM public.groups g
  CROSS JOIN LATERAL (SELECT count(*)::integer AS n FROM public.group_members m WHERE m.group_id = g.id) c
  LEFT JOIN public.group_members me ON me.group_id = g.id AND me.user_id = auth.uid()
  LEFT JOIN public.group_requests rq ON rq.group_id = g.id AND rq.user_id = auth.uid()
  WHERE auth.uid() IS NOT NULL
    AND (g.disabled_at IS NULL OR me.role = 'owner')
    AND (CASE _scope WHEN 'mine' THEN me.role IS NOT NULL WHEN 'invitations' THEN rq.kind = 'invite' ELSE true END)
    AND (nullif(btrim(coalesce(_q, '')), '') IS NULL
      OR g.name ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
      OR g.description ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
      OR g.category ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%')
  ORDER BY c.n DESC, g.created_at DESC, g.id
  LIMIT least(greatest(coalesce(_limit, 30), 1), 50) OFFSET greatest(coalesce(_offset, 0), 0)
$$;

CREATE OR REPLACE FUNCTION public.group_join(_group uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g public.groups; r public.group_requests;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group;
  IF me IS NULL OR g.id IS NULL OR g.disabled_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = me AND p.deactivated_at IS NULL AND p.suspended_at IS NULL) THEN RAISE EXCEPTION 'Groupe indisponible'; END IF;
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

CREATE OR REPLACE FUNCTION public.group_invite(_group uuid, _user uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); r public.group_requests;
BEGIN
  IF me IS NULL OR public.group_role(_group, me) IS NULL OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND g.disabled_at IS NOT NULL) THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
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

CREATE OR REPLACE FUNCTION public.posts_group_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.group_id := OLD.group_id;
    IF OLD.group_id IS NOT NULL THEN NEW.visibility := OLD.visibility; NEW.premium_only := false; END IF;
    RETURN NEW;
  END IF;
  IF NEW.group_id IS NULL THEN RETURN NEW; END IF;
  IF public.group_role(NEW.group_id, NEW.author_id) IS NULL THEN RAISE EXCEPTION 'Seuls les membres publient dans ce groupe'; END IF;
  IF EXISTS (SELECT 1 FROM public.groups g WHERE g.id = NEW.group_id AND g.disabled_at IS NOT NULL) THEN RAISE EXCEPTION 'Ce groupe est désactivé'; END IF;
  IF NEW.scheduled_for IS NOT NULL THEN RAISE EXCEPTION 'Une publication de groupe ne se programme pas'; END IF;
  NEW.visibility := 'group:' || NEW.group_id::text;
  NEW.notify_followers := false;
  NEW.premium_only := false;
  RETURN NEW;
END $$;

-- Désactivation par le propriétaire (réversible par lui, sauf décision de l'équipe PANU).
CREATE FUNCTION public.group_set_disabled(_group uuid, _disabled boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g public.groups;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group FOR UPDATE;
  IF auth.uid() IS NULL OR g.id IS NULL OR public.group_role(_group, auth.uid()) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Action réservée au propriétaire'; END IF;
  IF g.disabled_by_staff THEN RAISE EXCEPTION 'Ce groupe a été désactivé par PANU'; END IF;
  UPDATE public.groups SET disabled_at = CASE WHEN _disabled THEN coalesce(disabled_at, now()) END, disabled_reason = NULL WHERE id = _group;
END $$;

-- Suppression définitive : propriétaire seulement, nom du groupe à retaper.
CREATE FUNCTION public.group_delete(_group uuid, _confirm_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g public.groups;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = _group FOR UPDATE;
  IF auth.uid() IS NULL OR g.id IS NULL OR public.group_role(_group, auth.uid()) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Action réservée au propriétaire'; END IF;
  IF lower(btrim(coalesce(_confirm_name, ''))) <> lower(g.name) THEN RAISE EXCEPTION 'Le nom du groupe ne correspond pas'; END IF;
  INSERT INTO public.post_media_purge (path)
  SELECT DISTINCT x FROM public.posts p CROSS JOIN LATERAL unnest(ARRAY[p.video_path, p.cover_path]) x
  WHERE p.group_id = _group AND x IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.posts o WHERE o.group_id IS DISTINCT FROM _group AND (o.video_path = x OR o.cover_path = x))
  ON CONFLICT DO NOTHING;
  DELETE FROM public.groups WHERE id = _group;
END $$;

-- Supervision par l'équipe PANU.
CREATE FUNCTION public.admin_list_groups(_q text DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, name text, category text, privacy text, created_at timestamptz, owner_id uuid, owner_username text, members_count integer, posts_count integer,
  open_reports integer, disabled_at timestamptz, disabled_by_staff boolean, disabled_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT g.id, g.name, g.category, g.privacy, g.created_at, o.user_id, p.username,
    (SELECT count(*)::integer FROM public.group_members m WHERE m.group_id = g.id),
    (SELECT count(*)::integer FROM public.posts po WHERE po.group_id = g.id),
    (SELECT count(*)::integer FROM public.content_reports r WHERE r.group_id = g.id AND r.status = 'open'),
    g.disabled_at, g.disabled_by_staff, g.disabled_reason
  FROM public.groups g LEFT JOIN public.group_members o ON o.group_id = g.id AND o.role = 'owner' LEFT JOIN public.profiles p ON p.id = o.user_id
  WHERE nullif(btrim(coalesce(_q, '')), '') IS NULL
    OR g.name ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
    OR p.username ILIKE '%' || replace(replace(btrim(_q), '%', '\%'), '_', '\_') || '%'
  ORDER BY g.created_at DESC, g.id LIMIT 50 OFFSET greatest(coalesce(_offset, 0), 0);
END $$;

CREATE FUNCTION public.admin_set_group_disabled(_group uuid, _disabled boolean, _reason text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g public.groups; owner uuid;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_hide') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO g FROM public.groups WHERE id = _group FOR UPDATE;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Groupe introuvable'; END IF;
  SELECT m.user_id INTO owner FROM public.group_members m WHERE m.group_id = _group AND m.role = 'owner';
  IF public.is_founder(owner) AND NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Le groupe du fondateur ne peut pas être modifié par un administrateur'; END IF;
  IF _disabled AND coalesce(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif de la désactivation'; END IF;
  IF _disabled THEN
    UPDATE public.groups SET disabled_at = coalesce(disabled_at, now()), disabled_by_staff = true, disabled_reason = left(btrim(_reason), 300) WHERE id = _group;
  ELSE
    UPDATE public.groups SET disabled_at = NULL, disabled_by_staff = false, disabled_reason = NULL WHERE id = _group;
  END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), CASE WHEN _disabled THEN 'group_disabled' ELSE 'group_restored' END, owner,
    jsonb_build_object('group_id', _group, 'name', g.name, 'reason', left(nullif(btrim(_reason), ''), 300)));
END $$;

DROP FUNCTION public.admin_list_reports(text);
CREATE FUNCTION public.admin_list_reports(_status text DEFAULT 'open'::text)
 RETURNS TABLE(id uuid, status text, reason text, details text, created_at timestamp with time zone, post_id uuid, post_title text, post_kind text, reporter_username text, target_user_id uuid, target_username text, handled_by_username text, handled_at timestamp with time zone, resolution_note text, group_id uuid, group_name text)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT r.id, r.status, r.reason, r.details, r.created_at, r.post_id, COALESCE(po.title, r.post_title), po.kind,
    rp.username, r.target_user_id, tp.username, hp.username, r.handled_at, r.resolution_note, r.group_id, COALESCE(g.name, r.group_name)
  FROM public.content_reports r
  LEFT JOIN public.posts po ON po.id = r.post_id
  LEFT JOIN public.groups g ON g.id = r.group_id
  LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
  LEFT JOIN public.profiles tp ON tp.id = r.target_user_id
  LEFT JOIN public.profiles hp ON hp.id = r.handled_by
  WHERE _status IS NULL OR _status = 'all' OR r.status = _status
  ORDER BY r.created_at DESC
  LIMIT 100;
END $function$;

REVOKE ALL ON FUNCTION public.get_group(uuid), public.list_groups(text, text, integer, integer), public.list_group_posts(uuid, integer, integer),
  public.group_set_disabled(uuid, boolean), public.group_delete(uuid, text), public.admin_list_groups(text, integer),
  public.admin_set_group_disabled(uuid, boolean, text), public.admin_list_reports(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_group(uuid), public.list_groups(text, text, integer, integer), public.list_group_posts(uuid, integer, integer),
  public.group_set_disabled(uuid, boolean), public.group_delete(uuid, text), public.admin_list_groups(text, integer),
  public.admin_set_group_disabled(uuid, boolean, text), public.admin_list_reports(text) TO authenticated, service_role;