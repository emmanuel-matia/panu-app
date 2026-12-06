CREATE TABLE public.communication_push_devices (
 token text PRIMARY KEY CHECK(length(token) BETWEEN 20 AND 4096),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.communication_push_devices TO service_role;
REVOKE ALL ON public.communication_push_devices FROM anon, authenticated;
ALTER TABLE public.communication_push_devices ENABLE ROW LEVEL SECURITY;
CREATE INDEX communication_push_devices_user ON public.communication_push_devices(user_id, updated_at DESC);
CREATE FUNCTION public.register_communication_push(_token text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR length(_token) NOT BETWEEN 20 AND 4096 THEN RAISE EXCEPTION 'Appareil non autorisé'; END IF;
 INSERT INTO communication_push_devices(token,user_id) VALUES(_token,auth.uid()) ON CONFLICT(token) DO UPDATE SET user_id=auth.uid(),updated_at=now();
END $$;
CREATE FUNCTION public.remove_communication_push(_token text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
 DELETE FROM communication_push_devices WHERE token=_token AND user_id=auth.uid();
$$;
REVOKE ALL ON FUNCTION public.register_communication_push(text),public.remove_communication_push(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_communication_push(text),public.remove_communication_push(text) TO authenticated;