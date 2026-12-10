CREATE OR REPLACE FUNCTION public.my_push_devices()
 RETURNS TABLE(id uuid, label text, enabled boolean, updated_at timestamp with time zone, expired boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT d.id,d.label,d.enabled,d.updated_at,d.updated_at<now()-interval '270 days' FROM communication_push_devices d WHERE d.user_id=auth.uid() ORDER BY d.updated_at DESC LIMIT 100;
$function$;

CREATE OR REPLACE FUNCTION public.admin_push_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT is_staff(auth.uid()) THEN RAISE EXCEPTION 'Accès réservé'; END IF;
 RETURN jsonb_build_object('registered',(SELECT count(*) FROM communication_push_devices),'enabled',(SELECT count(*) FROM communication_push_devices WHERE enabled AND updated_at>now()-interval '270 days'),'expired',(SELECT count(*) FROM communication_push_devices WHERE updated_at<=now()-interval '270 days'),'pending',(SELECT count(*) FROM push_events WHERE status='pending' AND expires_at>now()),'expired_events',(SELECT count(*) FROM push_events WHERE status='pending' AND expires_at<=now()),'accepted',(SELECT count(*) FROM push_deliveries WHERE status='accepted'),'errors',(SELECT count(*) FROM push_deliveries WHERE status='failed'),'received',(SELECT count(*) FROM push_deliveries WHERE received_at IS NOT NULL),'opened',(SELECT count(*) FROM push_deliveries WHERE opened_at IS NOT NULL),'configured',EXISTS(SELECT 1 FROM push_dispatch_config),'recent_errors',coalesce((SELECT jsonb_agg(x) FROM (SELECT provider_status,error_code,created_at FROM push_deliveries WHERE status='failed' ORDER BY created_at DESC LIMIT 30) x),'[]'::jsonb));
END $function$;