CREATE TABLE public.moderation_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind text NOT NULL CHECK (target_kind IN ('post','comment','live_comment','story','profile')),
  target_id uuid NOT NULL,
  author_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','clean','flagged','skipped')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (target_kind, target_id)
);
CREATE INDEX moderation_queue_pending_idx ON public.moderation_queue (created_at) WHERE status = 'pending';

CREATE TABLE public.moderation_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind text NOT NULL CHECK (target_kind IN ('post','comment','live_comment','story','profile')),
  target_id uuid NOT NULL,
  author_id uuid NOT NULL,
  post_id uuid,
  excerpt text,
  categories text[] NOT NULL DEFAULT '{}',
  top_score real NOT NULL DEFAULT 0,
  severity text NOT NULL CHECK (severity IN ('review','high')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','confirmed','dismissed')),
  handled_by uuid,
  handled_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_flags_status_idx ON public.moderation_flags (status, created_at DESC);
CREATE UNIQUE INDEX moderation_flags_open_target_idx ON public.moderation_flags (target_kind, target_id) WHERE status = 'open';

ALTER TABLE public.moderation_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moderation_queue, public.moderation_flags FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.moderation_queue, public.moderation_flags TO service_role;

CREATE OR REPLACE FUNCTION public.moderation_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _kind text := TG_ARGV[0]; _author uuid;
BEGIN
  IF _kind = 'profile' THEN
    _author := NEW.id;
    IF TG_OP = 'UPDATE' AND NEW.display_name IS NOT DISTINCT FROM OLD.display_name AND NEW.bio IS NOT DISTINCT FROM OLD.bio
       AND NEW.username IS NOT DISTINCT FROM OLD.username AND NEW.avatar_url IS NOT DISTINCT FROM OLD.avatar_url THEN
      RETURN NEW;
    END IF;
  ELSE
    _author := NEW.author_id;
  END IF;
  INSERT INTO public.moderation_queue (target_kind, target_id, author_id)
  VALUES (_kind, NEW.id, _author)
  ON CONFLICT (target_kind, target_id) DO UPDATE
    SET status = 'pending', attempts = 0, last_error = NULL, created_at = now(), processed_at = NULL;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block a publication because the moderation queue failed.
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.moderation_enqueue() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER moderation_enqueue_post AFTER INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.moderation_enqueue('post');
CREATE TRIGGER moderation_enqueue_comment AFTER INSERT ON public.post_comments FOR EACH ROW EXECUTE FUNCTION public.moderation_enqueue('comment');
CREATE TRIGGER moderation_enqueue_live_comment AFTER INSERT ON public.live_comments FOR EACH ROW EXECUTE FUNCTION public.moderation_enqueue('live_comment');
CREATE TRIGGER moderation_enqueue_story AFTER INSERT ON public.stories FOR EACH ROW EXECUTE FUNCTION public.moderation_enqueue('story');
CREATE TRIGGER moderation_enqueue_profile AFTER INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.moderation_enqueue('profile');

CREATE OR REPLACE FUNCTION public.admin_list_moderation_flags(_status text DEFAULT 'open')
RETURNS TABLE(id uuid, target_kind text, target_id uuid, post_id uuid, author_username text, excerpt text, categories text[],
  top_score real, severity text, status text, handled_by_username text, handled_at timestamptz, note text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT f.id, f.target_kind, f.target_id, f.post_id, ap.username, f.excerpt, f.categories, f.top_score, f.severity, f.status,
         hp.username, f.handled_at, f.note, f.created_at
  FROM public.moderation_flags f
  LEFT JOIN public.profiles ap ON ap.id = f.author_id
  LEFT JOIN public.profiles hp ON hp.id = f.handled_by
  WHERE _status IS NULL OR _status = 'all' OR f.status = _status
  ORDER BY (f.severity = 'high') DESC, f.created_at DESC
  LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.admin_resolve_moderation_flag(_id uuid, _status text, _note text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _f public.moderation_flags%ROWTYPE;
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF _status NOT IN ('confirmed','dismissed') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  UPDATE public.moderation_flags SET status = _status, handled_by = auth.uid(), handled_at = now(),
    note = left(NULLIF(btrim(_note), ''), 500)
  WHERE id = _id AND status = 'open' RETURNING * INTO _f;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable ou déjà traitée'; END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), 'moderation_' || _status, _f.author_id,
    (SELECT p.id FROM public.posts p WHERE p.id = _f.post_id),
    jsonb_build_object('flag_id', _id, 'target_kind', _f.target_kind, 'categories', _f.categories));
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_list_moderation_flags(text), public.admin_resolve_moderation_flag(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_moderation_flags(text), public.admin_resolve_moderation_flag(uuid, text, text) TO authenticated, service_role;