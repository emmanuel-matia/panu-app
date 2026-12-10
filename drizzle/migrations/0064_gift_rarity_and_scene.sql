ALTER TABLE public.gift_catalogue
  ADD COLUMN rarity text NOT NULL DEFAULT 'commun' CHECK (rarity IN ('commun','rare','epique','legendaire','mythique')),
  ADD COLUMN scene text NOT NULL DEFAULT 'none' CHECK (scene IN ('none','bloom','cross','swoop','rise','burst','rain','reveal','portal'));

UPDATE public.gift_catalogue SET rarity = CASE
  WHEN price_coins >= 50000 THEN 'mythique'
  WHEN price_coins >= 5000 THEN 'legendaire'
  WHEN price_coins >= 1000 THEN 'epique'
  WHEN price_coins >= 100 THEN 'rare'
  ELSE 'commun' END;
UPDATE public.gift_catalogue SET scene = 'bloom' WHERE slug = 'rose';

CREATE OR REPLACE FUNCTION public.gift_admin_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT coalesce(public.is_founder(auth.uid()),false) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 RETURN jsonb_build_object('gifts',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.position,g.created_at) FROM (SELECT id,slug,name,description,image_path,animation,animation_path,price_coins::text,category,active,available,popular,position,rarity,scene,created_at,updated_at FROM public.gift_catalogue) g),'[]'::jsonb), 'config',coalesce((SELECT to_jsonb(c) FROM public.gift_revenue_config c),jsonb_build_object('creator_percent',50,'panu_percent',50,'calculation_basis','net_verified_after_provider_fees')));
END $function$;

CREATE OR REPLACE FUNCTION public.gift_catalogue_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.position,g.created_at) FROM (SELECT id,slug,name,description,image_path,animation,animation_path,price_coins::text,category,active,available,popular,position,rarity,scene,created_at,updated_at FROM public.gift_catalogue WHERE active) g),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.gift_admin_save(_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i uuid:=coalesce(nullif(_data->>'id','')::uuid,gen_random_uuid()); old_slug text; image text:=_data->>'image_path'; animation_file text:=nullif(_data->>'animation_path','');
BEGIN
 IF NOT coalesce(public.is_founder(auth.uid()),false) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 PERFORM public.assert_step_up();
 IF NOT (image LIKE '/__l5e/assets-v1/%' OR image LIKE auth.uid()::text||'/gift-%') OR (animation_file IS NOT NULL AND animation_file NOT LIKE auth.uid()::text||'/gift-%') THEN RAISE EXCEPTION 'Visuel non autorisé'; END IF;
 SELECT slug INTO old_slug FROM public.gift_catalogue WHERE id=i FOR UPDATE;
 IF FOUND AND old_slug<>_data->>'slug' THEN RAISE EXCEPTION 'Identifiant du cadeau immuable'; END IF;
 INSERT INTO public.gift_catalogue(id,slug,name,description,image_path,animation,animation_path,price_coins,category,active,available,popular,position,rarity,scene)
 VALUES(i,_data->>'slug',btrim(_data->>'name'),coalesce(_data->>'description',''),image,_data->>'animation',animation_file,(_data->>'price_coins')::bigint,btrim(_data->>'category'),(_data->>'active')::boolean,(_data->>'available')::boolean,(_data->>'popular')::boolean,(_data->>'position')::integer,coalesce(_data->>'rarity','commun'),coalesce(_data->>'scene','none'))
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,image_path=excluded.image_path,animation=excluded.animation,animation_path=excluded.animation_path,price_coins=excluded.price_coins,category=excluded.category,active=excluded.active,available=excluded.available,popular=excluded.popular,position=excluded.position,rarity=coalesce(_data->>'rarity',public.gift_catalogue.rarity),scene=coalesce(_data->>'scene',public.gift_catalogue.scene),updated_at=now();
 INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'gift_catalogue_config',jsonb_build_object('id',i,'data',_data));
 RETURN i;
END $function$;