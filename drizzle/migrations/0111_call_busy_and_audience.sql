CREATE OR REPLACE FUNCTION public.start_private_call(_recipient uuid, _kind text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid:=auth.uid(); c uuid; who text;
BEGIN
 PERFORM open_direct_conversation(_recipient);
 IF _kind NOT IN ('audio','video') THEN RAISE EXCEPTION 'Type invalide'; END IF;
 -- Réglage du destinataire « Qui peut m'appeler » : tout le monde (défaut), ses abonnés, personne.
 SELECT prefs->>'call_audience' INTO who FROM user_settings WHERE user_id=_recipient;
 IF who='nobody' THEN RAISE EXCEPTION 'Ce membre n''accepte pas les appels.'; END IF;
 IF who='followers' AND NOT EXISTS(SELECT 1 FROM follows WHERE follower_id=u AND following_id=_recipient) THEN RAISE EXCEPTION 'Ce membre n''accepte que les appels de ses abonnés.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(least(u,_recipient)::text));
 PERFORM pg_advisory_xact_lock(hashtext(greatest(u,_recipient)::text));
 UPDATE private_calls SET status='missed',ended_at=now() WHERE status='ringing' AND created_at<now()-interval '45 seconds' AND (caller_id IN(u,_recipient) OR callee_id IN(u,_recipient));
 UPDATE private_calls SET status='ended',ended_at=now() WHERE status IN ('accepted','connected') AND greatest(caller_seen_at,callee_seen_at)<now()-interval '60 seconds' AND (caller_id IN(u,_recipient) OR callee_id IN(u,_recipient));
 IF EXISTS(SELECT 1 FROM private_calls WHERE status IN('ringing','accepted','connected') AND u IN(caller_id,callee_id)) THEN RAISE EXCEPTION 'Vous êtes déjà en appel.'; END IF;
 IF EXISTS(SELECT 1 FROM private_calls WHERE status IN('ringing','accepted','connected') AND _recipient IN(caller_id,callee_id)) THEN RAISE EXCEPTION 'Votre correspondant est déjà en appel. Réessayez dans un instant.'; END IF;
 INSERT INTO private_calls(caller_id,callee_id,kind) VALUES(u,_recipient,_kind) RETURNING id INTO c; RETURN c;
END $function$;