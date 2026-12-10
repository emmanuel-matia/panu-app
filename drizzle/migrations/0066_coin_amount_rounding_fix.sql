-- power(10, int) returns double precision, and round(double precision, int) does not exist:
-- every coin order creation failed. Same definitions, with a numeric base.
DO $fix$
DECLARE d text;
BEGIN
 FOR d IN SELECT pg_get_functiondef(p) FROM unnest(ARRAY['public.coin_admin_grant(uuid,uuid,text,text,bigint,uuid,text)'::regprocedure,'public.coin_create_order(uuid,uuid,uuid)'::regprocedure]) p LOOP
  IF position('power(10,r.exponent)' in d)=0 THEN RAISE EXCEPTION 'Expression attendue introuvable'; END IF;
  EXECUTE replace(d,'power(10,r.exponent)','power(10::numeric,r.exponent)');
 END LOOP;
END $fix$;