DO $m$
DECLARE d text; anchor text;
BEGIN
  -- 1. The founder cannot be both the verifier and the beneficiary of a manual Coin grant.
  d := pg_get_functiondef('public.coin_admin_grant(uuid,uuid,text,text,bigint,uuid,text)'::regprocedure);
  anchor := ' IF _user IS NULL OR _price IS NULL OR _request IS NULL THEN';
  IF position(anchor in d) = 0 THEN RAISE EXCEPTION 'coin_admin_grant: repère introuvable'; END IF;
  d := replace(d, anchor, ' IF _user = a THEN RAISE EXCEPTION ''Le fondateur ne peut pas s''''attribuer des Coins à lui-même''; END IF;' || E'\n' || anchor);
  EXECUTE d;

  -- 2. Only the founder may price a template below the standard cost of its kind.
  d := pg_get_functiondef('public.admin_save_template(uuid,jsonb)'::regprocedure);
  anchor := '  IF _id IS NULL THEN';
  IF position(anchor in d) = 0 OR position('''created'', _id IS NULL)' in d) = 0 THEN RAISE EXCEPTION 'admin_save_template: repère introuvable'; END IF;
  d := replace(d, anchor,
    '  IF (_data->>''credit_cost'') IS NULL OR (_data->>''credit_cost'')::int < 0 THEN RAISE EXCEPTION ''Coût en crédits invalide''; END IF;' || E'\n' ||
    '  IF NOT public.is_founder(auth.uid()) AND (_data->>''credit_cost'')::int < (CASE _data->>''kind'' WHEN ''video'' THEN 10 WHEN ''music'' THEN 5 WHEN ''image'' THEN 2 ELSE 1 END) THEN' || E'\n' ||
    '    RAISE EXCEPTION ''Seul le fondateur peut fixer un coût inférieur au tarif standard''; END IF;' || E'\n' || anchor);
  d := replace(d, '''created'', _id IS NULL)', '''created'', _id IS NULL, ''credit_cost'', (_data->>''credit_cost'')::int)');
  EXECUTE d;

  -- 3. Referral codes come from a cryptographic random source.
  d := pg_get_functiondef('public.my_referral_code()'::regprocedure);
  anchor := '_code := upper(substr(md5(random()::text || clock_timestamp()::text || _uid::text), 1, 8));';
  IF position(anchor in d) = 0 THEN RAISE EXCEPTION 'my_referral_code: repère introuvable'; END IF;
  d := replace(d, anchor, '_code := upper(encode(extensions.gen_random_bytes(6), ''hex''));');
  EXECUTE d;
END $m$;

-- 4. A member cannot rewrite their birth date once it is used as evidence.
CREATE FUNCTION public.profiles_guard_birth_date() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
BEGIN
  IF NEW.birth_date IS NOT DISTINCT FROM OLD.birth_date THEN RETURN NEW; END IF;
  IF role IS NULL OR role = 'service_role' THEN RETURN NEW; END IF;
  IF NEW.birth_date IS NOT NULL AND NEW.birth_date > current_date THEN RAISE EXCEPTION 'Date de naissance invalide'; END IF;
  IF OLD.birth_date IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.verification_requests v WHERE v.user_id = NEW.id)
    OR EXISTS (SELECT 1 FROM public.payout_requests r WHERE r.user_id = NEW.id)) THEN
    RAISE EXCEPTION 'Date de naissance verrouillée : une demande de certification ou de retrait existe déjà';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.profiles_guard_birth_date() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_guard_birth_date BEFORE UPDATE OF birth_date ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_birth_date();