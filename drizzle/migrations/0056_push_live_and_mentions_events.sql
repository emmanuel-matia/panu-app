CREATE FUNCTION public.enqueue_live_started_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status<>'live' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status IN ('live','paused') THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM profiles WHERE id=NEW.host_id AND (is_locked OR deactivated_at IS NOT NULL)) THEN RETURN NEW; END IF;
 INSERT INTO push_events(user_id,actor_id,type,source_id,path,expires_at)
 SELECT f.follower_id,NEW.host_id,'live_started',NEW.id,'/live/'||NEW.id::text,now()+interval '10 minutes'
 FROM follows f JOIN profiles p ON p.id=f.follower_id LEFT JOIN user_settings s ON s.user_id=f.follower_id
 WHERE f.following_id=NEW.host_id AND f.follower_id<>NEW.host_id AND p.deactivated_at IS NULL AND NOT is_blocked_between(f.follower_id,NEW.host_id) AND coalesce((s.prefs->>'notify_lives')::boolean,true)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_live_started_push() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER live_started_push AFTER INSERT OR UPDATE OF status ON public.live_streams FOR EACH ROW EXECUTE FUNCTION public.enqueue_live_started_push();
CREATE FUNCTION public.enqueue_mention_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 AND coalesce(s.notify_comments,true) AND (p.id=po.author_id OR (po.visibility='public' AND NOT owner.is_locked) OR (po.visibility IN ('public','followers') AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=p.id AND f.following_id=po.author_id)))
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_mention_push() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER posts_mention_push AFTER INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.enqueue_mention_push();
CREATE TRIGGER comments_mention_push AFTER INSERT ON public.post_comments FOR EACH ROW EXECUTE FUNCTION public.enqueue_mention_push();