
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_at timestamptz, ADD COLUMN IF NOT EXISTS suspended_by uuid, ADD COLUMN IF NOT EXISTS suspended_reason text;
CREATE INDEX IF NOT EXISTS profiles_suspended_at_idx ON public.profiles (suspended_at) WHERE suspended_at IS NOT NULL;

-- Les colonnes de modération ne changent que depuis les fonctions d'équipe (drapeau de transaction) ou le serveur.
CREATE OR REPLACE FUNCTION public.profiles_guard_suspension() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $f$
DECLARE role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
BEGIN
  IF role IS NULL OR role = 'service_role' OR current_setting('panu.moderation', true) = '1' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.suspended_at := NULL; NEW.suspended_by := NULL; NEW.suspended_reason := NULL;
  ELSE NEW.suspended_at := OLD.suspended_at; NEW.suspended_by := OLD.suspended_by; NEW.suspended_reason := OLD.suspended_reason; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER profiles_guard_suspension BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_suspension();

CREATE OR REPLACE FUNCTION public.posts_guard_hidden() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $f$
DECLARE role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
BEGIN
  IF role IS NULL OR role = 'service_role' OR current_setting('panu.moderation', true) = '1' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.hidden_at := NULL; NEW.hidden_by := NULL; NEW.hidden_reason := NULL;
  ELSE NEW.hidden_at := OLD.hidden_at; NEW.hidden_by := OLD.hidden_by; NEW.hidden_reason := OLD.hidden_reason; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER posts_guard_hidden BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_guard_hidden();

-- Un compte suspendu ne peut plus rien publier, envoyer ni demander.
CREATE OR REPLACE FUNCTION public.block_suspended() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND suspended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Compte suspendu';
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.block_suspended() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER posts_block_suspended BEFORE INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER post_comments_block_suspended BEFORE INSERT ON public.post_comments FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER stories_block_suspended BEFORE INSERT ON public.stories FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER direct_messages_block_suspended BEFORE INSERT ON public.direct_messages FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER live_streams_block_suspended BEFORE INSERT ON public.live_streams FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER live_comments_block_suspended BEFORE INSERT ON public.live_comments FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER gift_sends_block_suspended BEFORE INSERT ON public.gift_sends FOR EACH ROW EXECUTE FUNCTION public.block_suspended();
CREATE TRIGGER payout_requests_block_suspended BEFORE INSERT ON public.payout_requests FOR EACH ROW EXECUTE FUNCTION public.block_suspended();

ALTER TABLE public.admin_permissions DROP CONSTRAINT admin_permissions_permission_check;
ALTER TABLE public.admin_permissions ADD CONSTRAINT admin_permissions_permission_check CHECK (permission = ANY (ARRAY['content_view','content_hide','content_delete','comments_manage','reports_review','users_view','users_suspend']));

CREATE OR REPLACE FUNCTION public.my_admin_permissions()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE
    WHEN public.is_founder(auth.uid()) THEN ARRAY['content_view','content_hide','content_delete','comments_manage','reports_review','users_view','users_suspend']
    WHEN public.has_role(auth.uid(), 'admin') THEN COALESCE((SELECT array_agg(a.permission ORDER BY a.permission) FROM public.admin_permissions a WHERE a.user_id = auth.uid()), ARRAY[]::text[])
    ELSE ARRAY[]::text[] END
$f$;

CREATE OR REPLACE FUNCTION public.admin_set_permissions(_target uuid, _perms text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _clean text[];
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF public.is_founder(_target) THEN RAISE EXCEPTION 'Le compte du fondateur ne peut pas être modifié ici'; END IF;
  IF NOT public.has_role(_target, 'admin') THEN RAISE EXCEPTION 'Ce compte n''est pas administrateur'; END IF;
  SELECT COALESCE(array_agg(DISTINCT p ORDER BY p), ARRAY[]::text[]) INTO _clean FROM unnest(COALESCE(_perms, ARRAY[]::text[])) p
  WHERE p = ANY (ARRAY['content_view','content_hide','content_delete','comments_manage','reports_review','users_view','users_suspend']);
  DELETE FROM public.admin_permissions WHERE user_id = _target AND NOT (permission = ANY (_clean));
  INSERT INTO public.admin_permissions (user_id, permission, granted_by)
  SELECT _target, p, auth.uid() FROM unnest(_clean) p ON CONFLICT DO NOTHING;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), 'permissions_changed', _target, jsonb_build_object('permissions', to_jsonb(_clean)));
END $f$;

CREATE OR REPLACE FUNCTION public.account_status(_uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE
    WHEN (SELECT suspended_at FROM public.profiles WHERE id = _uid) IS NOT NULL THEN 'suspended'
    WHEN public.is_verified(_uid) THEN 'validated'
    ELSE COALESCE((SELECT CASE v.status WHEN 'pending' THEN 'pending' WHEN 'rejected' THEN 'rejected' ELSE 'validated' END
      FROM public.verification_requests v WHERE v.user_id = _uid ORDER BY v.created_at DESC LIMIT 1), 'verification_needed') END
$f$;
REVOKE ALL ON FUNCTION public.account_status(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_suspended(_target uuid, _suspended boolean, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _p public.profiles%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'users_suspend') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.profiles WHERE id = _target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Utilisateur introuvable'; END IF;
  IF public.is_founder(_target) THEN RAISE EXCEPTION 'Le compte du fondateur ne peut pas être suspendu'; END IF;
  IF _target = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas modifier votre propre compte ici'; END IF;
  IF public.has_role(_target, 'admin') AND NOT public.is_founder(auth.uid()) THEN
    RAISE EXCEPTION 'Seul le fondateur peut suspendre un administrateur';
  END IF;
  IF _suspended AND COALESCE(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif de la suspension'; END IF;
  IF _suspended = (_p.suspended_at IS NOT NULL) THEN RETURN; END IF;
  PERFORM set_config('panu.moderation', '1', true);
  UPDATE public.profiles SET suspended_at = CASE WHEN _suspended THEN now() END, suspended_by = CASE WHEN _suspended THEN auth.uid() END,
    suspended_reason = CASE WHEN _suspended THEN left(btrim(_reason), 300) END WHERE id = _target;
  PERFORM set_config('panu.moderation', '', true);
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), CASE WHEN _suspended THEN 'user_suspended' ELSE 'user_reactivated' END, _target,
    jsonb_build_object('reason', left(NULLIF(btrim(_reason), ''), 300)));
END $f$;

CREATE OR REPLACE FUNCTION public.admin_list_accounts(_q text DEFAULT NULL, _status text DEFAULT 'all', _limit integer DEFAULT 30, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, username text, display_name text, country_name text, dial_code text, created_at timestamptz, last_seen_at timestamptz, deactivated_at timestamptz, role text, plan text, status text, posts_count bigint, followers_count bigint, reports_against bigint, email text, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _founder boolean := public.is_founder(auth.uid()); _like text;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'users_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  _like := CASE WHEN _q IS NULL OR btrim(_q) = '' THEN NULL
    ELSE '%' || replace(replace(replace(lower(btrim(ltrim(btrim(_q), '@'))), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
  RETURN QUERY
  WITH base AS (
    SELECT p.id, p.username, p.display_name, p.country_name, p.dial_code, p.created_at, p.last_seen_at, p.deactivated_at,
      CASE WHEN p.id = public.founder_id() THEN 'founder'
           WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'admin') THEN 'admin' ELSE 'user' END AS role,
      COALESCE(uc.plan, 'free') AS plan, public.account_status(p.id) AS status,
      CASE WHEN _founder THEN (SELECT u.email::text FROM auth.users u WHERE u.id = p.id) END AS email
    FROM public.profiles p LEFT JOIN public.user_credits uc ON uc.user_id = p.id
    WHERE _like IS NULL OR lower(p.username) LIKE _like ESCAPE '\' OR lower(p.display_name) LIKE _like ESCAPE '\'
       OR (_founder AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id AND lower(u.email::text) LIKE _like ESCAPE '\'))
  ), f AS (SELECT * FROM base b WHERE COALESCE(_status, 'all') = 'all' OR b.status = _status)
  SELECT f.id, f.username, f.display_name, f.country_name, f.dial_code, f.created_at, f.last_seen_at, f.deactivated_at, f.role, f.plan, f.status,
    (SELECT count(*) FROM public.posts x WHERE x.author_id = f.id),
    (SELECT count(*) FROM public.follows fo WHERE fo.following_id = f.id),
    (SELECT count(*) FROM public.content_reports cr WHERE cr.target_user_id = f.id),
    f.email, count(*) OVER ()
  FROM f ORDER BY f.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(_limit, 30), 1), 100) OFFSET GREATEST(COALESCE(_offset, 0), 0);
END $f$;

CREATE OR REPLACE FUNCTION public.admin_user_detail(_target uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _founder boolean := public.is_founder(auth.uid()); _p public.profiles%ROWTYPE; _res jsonb;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'users_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.profiles WHERE id = _target;
  IF NOT FOUND THEN RAISE EXCEPTION 'Utilisateur introuvable'; END IF;
  _res := jsonb_build_object(
    'id', _p.id, 'username', _p.username, 'display_name', _p.display_name, 'bio', _p.bio,
    'country_name', _p.country_name, 'country_code', _p.country_code, 'dial_code', _p.dial_code, 'timezone', _p.timezone,
    'created_at', _p.created_at, 'last_seen_at', _p.last_seen_at, 'deactivated_at', _p.deactivated_at,
    'suspended_at', _p.suspended_at, 'suspended_reason', _p.suspended_reason,
    'suspended_by', (SELECT username FROM public.profiles WHERE id = _p.suspended_by),
    'status', public.account_status(_target),
    'role', CASE WHEN public.is_founder(_target) THEN 'founder' WHEN public.has_role(_target, 'admin') THEN 'admin' ELSE 'user' END,
    'plan', COALESCE((SELECT plan FROM public.user_credits WHERE user_id = _target), 'free'),
    'verified', public.is_verified(_target),
    'verification', (SELECT jsonb_build_object('status', v.status, 'tier', v.tier, 'created_at', v.created_at, 'reviewed_at', v.reviewed_at, 'note', v.decision_note)
       FROM public.verification_requests v WHERE v.user_id = _target ORDER BY v.created_at DESC LIMIT 1),
    'posts', (SELECT count(*) FROM public.posts WHERE author_id = _target),
    'videos', (SELECT count(*) FROM public.posts WHERE author_id = _target AND kind = 'video'),
    'posts_hidden', (SELECT count(*) FROM public.posts WHERE author_id = _target AND hidden_at IS NOT NULL),
    'comments', (SELECT count(*) FROM public.post_comments WHERE author_id = _target),
    'followers', (SELECT count(*) FROM public.follows WHERE following_id = _target),
    'following', (SELECT count(*) FROM public.follows WHERE follower_id = _target),
    'views', (SELECT count(*) FROM public.post_views v JOIN public.posts po ON po.id = v.post_id WHERE po.author_id = _target),
    'reports_open', (SELECT count(*) FROM public.content_reports WHERE target_user_id = _target AND status = 'open'),
    'reports_total', (SELECT count(*) FROM public.content_reports WHERE target_user_id = _target),
    'last_post_at', (SELECT max(created_at) FROM public.posts WHERE author_id = _target),
    'decisions', COALESCE((SELECT jsonb_agg(d) FROM (
        SELECT jsonb_build_object('action', l.action, 'actor', ap.username, 'reason', l.details ->> 'reason', 'title', l.details ->> 'title', 'at', l.created_at) d
        FROM public.admin_audit_log l LEFT JOIN public.profiles ap ON ap.id = l.actor_id
        WHERE l.target_user_id = _target ORDER BY l.created_at DESC LIMIT 20) x), '[]'::jsonb)
  );
  IF _founder THEN
    _res := _res || jsonb_build_object(
      'email', (SELECT u.email::text FROM auth.users u WHERE u.id = _target),
      'email_confirmed', (SELECT u.email_confirmed_at IS NOT NULL FROM auth.users u WHERE u.id = _target),
      'phone_confirmed', (SELECT u.phone_confirmed_at IS NOT NULL FROM auth.users u WHERE u.id = _target),
      'last_sign_in_at', (SELECT u.last_sign_in_at FROM auth.users u WHERE u.id = _target),
      'sign_in_methods', COALESCE((SELECT jsonb_agg(DISTINCT i.provider) FROM auth.identities i WHERE i.user_id = _target), '[]'::jsonb),
      'coins', COALESCE((SELECT sum(amount) FROM public.coin_ledger WHERE user_id = _target), 0),
      'payouts', (SELECT count(*) FROM public.payout_requests WHERE user_id = _target)
    );
  END IF;
  RETURN _res;
END $f$;

REVOKE ALL ON FUNCTION public.admin_set_suspended(uuid, boolean, text), public.admin_list_accounts(text, text, integer, integer), public.admin_user_detail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_suspended(uuid, boolean, text), public.admin_list_accounts(text, text, integer, integer), public.admin_user_detail(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_set_post_hidden(_post_id uuid, _hidden boolean, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _p public.posts%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_hide') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.posts WHERE id = _post_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  IF public.is_founder(_p.author_id) AND NOT public.is_founder(auth.uid()) THEN
    RAISE EXCEPTION 'Le contenu du fondateur ne peut pas être modifié par un administrateur';
  END IF;
  IF _hidden AND COALESCE(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif du masquage'; END IF;
  IF _hidden = (_p.hidden_at IS NOT NULL) THEN RETURN; END IF;
  PERFORM set_config('panu.moderation', '1', true);
  UPDATE public.posts SET hidden_at = CASE WHEN _hidden THEN now() END, hidden_by = CASE WHEN _hidden THEN auth.uid() END,
    hidden_reason = CASE WHEN _hidden THEN left(btrim(_reason), 300) END WHERE id = _post_id;
  PERFORM set_config('panu.moderation', '', true);
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), CASE WHEN _hidden THEN 'post_hidden' ELSE 'post_restored' END, _p.author_id, _post_id,
    jsonb_build_object('title', left(_p.title, 120), 'kind', _p.kind, 'reason', left(NULLIF(btrim(_reason), ''), 300)));
END $function$
;

CREATE OR REPLACE FUNCTION public.list_posts(_mode text DEFAULT 'recent'::text, _author_id uuid DEFAULT NULL::uuid, _post_id uuid DEFAULT NULL::uuid, _offset integer DEFAULT 0, _limit integer DEFAULT 30, _kind text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, author_id uuid, kind text, title text, caption text, media_path text, cover_path text, media_duration real, category text, trim_start real, trim_end real, volume real, overlay_text text, source text, allow_remix boolean, remix_of uuid, remix_of_username text, remix_of_title text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text, author_location text, likes_count bigint, comments_count bigint, shares_count bigint, views_count bigint, saves_count bigint, liked_by_me boolean, saved_by_me boolean, score double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.list_video_posts(_author_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, author_id uuid, title text, caption text, video_path text, trim_start real, trim_end real, volume real, overlay_text text, source text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT po.id, po.author_id, po.title, po.caption, po.video_path,
    po.trim_start, po.trim_end, po.volume, po.overlay_text, po.source, po.created_at,
    pr.username, pr.display_name, pr.avatar_url
  FROM public.posts po
  JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.kind = 'video' AND (_author_id IS NULL OR po.author_id = _author_id)
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL
      AND pr.suspended_at IS NULL
  ORDER BY po.created_at DESC
  LIMIT 30
$function$
;

CREATE OR REPLACE FUNCTION public.owner_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN jsonb_build_object(
    'users_total', (SELECT count(*) FROM public.profiles),
    'users_30d', (SELECT count(*) FROM public.profiles WHERE created_at >= now() - interval '30 days'),
    'users_verified', (SELECT count(*) FROM public.profiles p WHERE public.is_verified(p.id)),
    'verifications_pending', (SELECT count(*) FROM public.verification_requests WHERE status = 'pending'),
    'users_deactivated', (SELECT count(*) FROM public.profiles WHERE deactivated_at IS NOT NULL),
    'users_suspended', (SELECT count(*) FROM public.profiles WHERE suspended_at IS NOT NULL),
    'admins', (SELECT count(*) FROM public.user_roles WHERE role = 'admin' AND user_id <> public.founder_id()),
    'posts_total', (SELECT count(*) FROM public.posts),
    'videos_total', (SELECT count(*) FROM public.posts WHERE kind = 'video'),
    'posts_hidden', (SELECT count(*) FROM public.posts WHERE hidden_at IS NOT NULL),
    'posts_removed', (SELECT count(*) FROM public.admin_audit_log WHERE action = 'post_removed'),
    'views_total', (SELECT count(*) FROM public.post_views),
    'creators', (SELECT count(DISTINCT author_id) FROM public.posts),
    'reports_open', (SELECT count(*) FROM public.content_reports WHERE status = 'open'),
    'flags_open', (SELECT count(*) FROM public.moderation_flags WHERE status = 'open'),
    'countries_total', (SELECT count(*) FROM public.monetization_countries),
    'countries_active', (SELECT count(*) FROM public.monetization_countries WHERE active),
    'coins_circulating', COALESCE((SELECT sum(amount) FROM public.coin_ledger), 0),
    'orders_succeeded', (SELECT count(*) FROM public.coin_orders WHERE status = 'succeeded'),
    'orders_pending', (SELECT count(*) FROM public.coin_orders WHERE status IN ('pending','processing')),
    'orders_failed', (SELECT count(*) FROM public.coin_orders WHERE status IN ('failed','cancelled')),
    'sales', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', s.currency, 'exponent', s.exponent, 'gross_minor', s.g, 'net_minor', s.n))
       FROM (SELECT currency, exponent, sum(gross_minor) g, sum(net_minor) n FROM public.coin_net_verifications GROUP BY 1, 2) s), '[]'::jsonb),
    'gifts_sent', (SELECT count(*) FROM public.gift_sends),
    'gift_coins', COALESCE((SELECT sum(coins_spent) FROM public.gift_sends), 0),
    'payouts_requested', (SELECT count(*) FROM public.payout_requests WHERE status IN ('requested','approved')),
    'payouts_paid', (SELECT count(*) FROM public.payout_requests WHERE status = 'paid'),
    'grants', COALESCE((SELECT jsonb_agg(g) FROM (
        SELECT jsonb_build_object('username', p.username, 'name', p.display_name, 'coins', o.coins + o.bonus, 'at', o.created_at) g
        FROM public.coin_orders o JOIN public.profiles p ON p.id = o.user_id
        WHERE o.provider = 'panu_fondateur' AND o.status = 'succeeded' ORDER BY o.created_at DESC LIMIT 3) x), '[]'::jsonb),
    'recent_posts', COALESCE((SELECT jsonb_agg(r) FROM (
        SELECT jsonb_build_object('id', po.id, 'kind', po.kind, 'title', po.title, 'username', pr.username, 'hidden', po.hidden_at IS NOT NULL,
          'views', (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id), 'at', po.created_at) r
        FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id ORDER BY po.created_at DESC LIMIT 4) x), '[]'::jsonb),
    'activity', COALESCE((SELECT jsonb_agg(a) FROM (
        SELECT jsonb_build_object('action', l.action, 'actor', ap.username, 'target', tp.username, 'at', l.created_at) a
        FROM public.admin_audit_log l LEFT JOIN public.profiles ap ON ap.id = l.actor_id LEFT JOIN public.profiles tp ON tp.id = l.target_user_id
        ORDER BY l.created_at DESC LIMIT 6) x), '[]'::jsonb)
  );
END $function$
;
