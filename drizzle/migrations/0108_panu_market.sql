CREATE TABLE public.market_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  commission_bps integer NOT NULL DEFAULT 1000 CHECK (commission_bps BETWEEN 0 AND 5000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.market_settings DEFAULT VALUES;

CREATE TABLE public.market_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 40),
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.market_categories (name, position) VALUES
 ('Mode et vêtements',1),('Beauté et soins',2),('Téléphones et accessoires',3),('Électronique',4),('Maison et décoration',5),
 ('Alimentation',6),('Art et artisanat',7),('Bébés et enfants',8),('Sport et loisirs',9),('Auto et moto',10),('Services',11),('Autres',12);

CREATE TABLE public.market_stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category_id uuid REFERENCES public.market_categories(id) ON DELETE SET NULL,
  logo_path text, cover_path text,
  phone text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', whatsapp text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '', country text NOT NULL DEFAULT '',
  delivery_info text NOT NULL DEFAULT '',
  delivers boolean NOT NULL DEFAULT true, pickup boolean NOT NULL DEFAULT true,
  delivery_fee_minor bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_minor >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','CDF')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  status_reason text, reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_stores_status_idx ON public.market_stores (status, created_at DESC);
CREATE INDEX market_stores_category_idx ON public.market_stores (category_id);

CREATE TABLE public.market_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.market_stores(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.market_categories(id) ON DELETE SET NULL,
  name text NOT NULL, description text NOT NULL DEFAULT '',
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  promo_minor bigint CHECK (promo_minor IS NULL OR (promo_minor > 0 AND promo_minor < price_minor)),
  currency text NOT NULL CHECK (currency IN ('USD','CDF')),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sku text NOT NULL DEFAULT '',
  condition text NOT NULL DEFAULT 'new' CHECK (condition IN ('new','used','refurbished')),
  colors text[] NOT NULL DEFAULT '{}', sizes text[] NOT NULL DEFAULT '{}',
  video_path text, delivery_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','deleted')),
  hidden_at timestamptz, hidden_by uuid, hidden_reason text,
  views integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_products_store_idx ON public.market_products (store_id, created_at DESC);
CREATE INDEX market_products_category_idx ON public.market_products (category_id);
CREATE INDEX market_products_listing_idx ON public.market_products (created_at DESC) WHERE status = 'active' AND hidden_at IS NULL;

CREATE TABLE public.market_product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.market_products(id) ON DELETE CASCADE,
  path text NOT NULL, position integer NOT NULL DEFAULT 0
);
CREATE INDEX market_product_images_product_idx ON public.market_product_images (product_id, position);

CREATE TABLE public.market_product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.market_products(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  price_minor bigint CHECK (price_minor IS NULL OR price_minor > 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  position integer NOT NULL DEFAULT 0
);
CREATE INDEX market_product_variants_product_idx ON public.market_product_variants (product_id, position);

CREATE TABLE public.market_favorites (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.market_products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX market_favorites_product_idx ON public.market_favorites (product_id);

CREATE TABLE public.market_cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.market_products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES public.market_product_variants(id) ON DELETE CASCADE,
  color text NOT NULL DEFAULT '', size text NOT NULL DEFAULT '',
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX market_cart_items_line_idx ON public.market_cart_items (user_id, product_id, COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid), color, size);
CREATE INDEX market_cart_items_product_idx ON public.market_cart_items (product_id);
CREATE INDEX market_cart_items_variant_idx ON public.market_cart_items (variant_id);

CREATE TABLE public.market_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  checkout_id uuid NOT NULL,
  buyer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  store_id uuid REFERENCES public.market_stores(id) ON DELETE SET NULL,
  seller_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  store_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','payment_pending','paid','confirmed','preparing','shipped','delivered','cancelled','refunded')),
  payment_method text NOT NULL DEFAULT 'on_delivery' CHECK (payment_method IN ('on_delivery','online')),
  paid_at timestamptz,
  currency text NOT NULL,
  subtotal_minor bigint NOT NULL CHECK (subtotal_minor >= 0),
  delivery_fee_minor bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  commission_bps integer NOT NULL, commission_minor bigint NOT NULL,
  delivery_method text NOT NULL CHECK (delivery_method IN ('delivery','pickup')),
  recipient_name text NOT NULL, recipient_phone text NOT NULL,
  recipient_address text NOT NULL DEFAULT '', recipient_city text NOT NULL DEFAULT '',
  buyer_note text NOT NULL DEFAULT '', tracking text NOT NULL DEFAULT '',
  received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_orders_buyer_idx ON public.market_orders (buyer_id, created_at DESC);
CREATE INDEX market_orders_store_idx ON public.market_orders (store_id, created_at DESC);
CREATE INDEX market_orders_seller_idx ON public.market_orders (seller_id, created_at DESC);

CREATE TABLE public.market_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.market_products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES public.market_product_variants(id) ON DELETE SET NULL,
  name text NOT NULL, variant_label text NOT NULL DEFAULT '', color text NOT NULL DEFAULT '', size text NOT NULL DEFAULT '',
  image_path text, unit_minor bigint NOT NULL, quantity integer NOT NULL CHECK (quantity > 0)
);
CREATE INDEX market_order_items_order_idx ON public.market_order_items (order_id);
CREATE INDEX market_order_items_product_idx ON public.market_order_items (product_id);
CREATE INDEX market_order_items_variant_idx ON public.market_order_items (variant_id);

CREATE TABLE public.market_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  status text NOT NULL, actor_id uuid, note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_order_events_order_idx ON public.market_order_events (order_id, created_at);

CREATE TABLE public.market_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.market_products(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, buyer_id)
);
CREATE INDEX market_reviews_buyer_idx ON public.market_reviews (buyer_id);

CREATE TABLE public.market_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  store_id uuid REFERENCES public.market_stores(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.market_products(id) ON DELETE CASCADE,
  reason text NOT NULL, details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  handled_by uuid, handled_at timestamptz, resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (store_id IS NOT NULL OR product_id IS NOT NULL)
);
CREATE INDEX market_reports_status_idx ON public.market_reports (status, created_at DESC);
CREATE INDEX market_reports_reporter_idx ON public.market_reports (reporter_id);
CREATE INDEX market_reports_store_idx ON public.market_reports (store_id);
CREATE INDEX market_reports_product_idx ON public.market_reports (product_id);

GRANT ALL ON public.market_settings, public.market_categories, public.market_stores, public.market_products, public.market_product_images,
  public.market_product_variants, public.market_favorites, public.market_cart_items, public.market_orders, public.market_order_items,
  public.market_order_events, public.market_reviews, public.market_reports TO service_role;
ALTER TABLE public.market_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_reports ENABLE ROW LEVEL SECURITY;

-- ---------- helpers ----------
CREATE FUNCTION public.market_member() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid();
BEGIN
  IF v IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour continuer'; END IF;
  IF EXISTS (SELECT 1 FROM profiles WHERE id = v AND suspended_at IS NOT NULL) THEN RAISE EXCEPTION 'Compte suspendu'; END IF;
  RETURN v;
END $$;

CREATE FUNCTION public.market_own_path(_path text, _uid uuid) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _path IS NULL OR (_path LIKE _uid::text || '/market/%' AND _path NOT LIKE '%..%' AND length(_path) < 300)
$$;

CREATE FUNCTION public.market_card(_pid uuid, _viewer uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price_minor, 'promo', p.promo_minor, 'currency', p.currency, 'stock', p.stock,
    'status', p.status, 'hidden', p.hidden_at IS NOT NULL, 'hidden_reason', p.hidden_reason, 'category_id', p.category_id, 'created_at', p.created_at,
    'image', (SELECT i.path FROM market_product_images i WHERE i.product_id = p.id ORDER BY i.position LIMIT 1),
    'store_id', s.id, 'store_name', s.name, 'store_slug', s.slug, 'store_status', s.status, 'owner_id', s.owner_id,
    'favorite', _viewer IS NOT NULL AND EXISTS (SELECT 1 FROM market_favorites f WHERE f.user_id = _viewer AND f.product_id = p.id),
    'rating', (SELECT round(avg(r.rating), 1) FROM market_reviews r WHERE r.product_id = p.id),
    'reviews', (SELECT count(*) FROM market_reviews r WHERE r.product_id = p.id))
  FROM market_products p JOIN market_stores s ON s.id = p.store_id WHERE p.id = _pid
$$;

CREATE FUNCTION public.market_order_json(_oid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'payment_method', o.payment_method, 'paid_at', o.paid_at,
    'currency', o.currency, 'subtotal', o.subtotal_minor, 'delivery_fee', o.delivery_fee_minor, 'total', o.total_minor,
    'commission_bps', o.commission_bps, 'commission', o.commission_minor, 'delivery_method', o.delivery_method,
    'recipient_name', o.recipient_name, 'recipient_phone', o.recipient_phone, 'recipient_address', o.recipient_address, 'recipient_city', o.recipient_city,
    'buyer_note', o.buyer_note, 'tracking', o.tracking, 'created_at', o.created_at, 'updated_at', o.updated_at, 'received_at', o.received_at,
    'store_id', o.store_id, 'store_name', o.store_name, 'store_slug', s.slug, 'store_phone', s.phone, 'store_whatsapp', s.whatsapp, 'store_address', s.address, 'store_city', s.city,
    'seller_id', o.seller_id, 'buyer_id', o.buyer_id, 'buyer_username', b.username, 'buyer_name', b.display_name,
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'product_id', i.product_id, 'name', i.name, 'variant', i.variant_label, 'color', i.color, 'size', i.size,
        'image', i.image_path, 'unit', i.unit_minor, 'quantity', i.quantity) ORDER BY i.name), '[]') FROM market_order_items i WHERE i.order_id = o.id),
    'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'at', e.created_at) ORDER BY e.created_at), '[]') FROM market_order_events e WHERE e.order_id = o.id))
  FROM market_orders o LEFT JOIN market_stores s ON s.id = o.store_id LEFT JOIN profiles b ON b.id = o.buyer_id WHERE o.id = _oid
$$;

-- ---------- public reads ----------
CREATE FUNCTION public.market_catalogue(_f jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); q text := left(nullif(btrim(coalesce(_f->>'q','')), ''), 80);
  cat uuid := nullif(_f->>'category','')::uuid; st uuid := nullif(_f->>'store','')::uuid;
  mn bigint := nullif(_f->>'min','')::bigint; mx bigint := nullif(_f->>'max','')::bigint; cur text := nullif(_f->>'currency','');
  instock boolean := coalesce((_f->>'in_stock')::boolean, false); promo boolean := coalesce((_f->>'promo')::boolean, false);
  fav boolean := coalesce((_f->>'favorites')::boolean, false); srt text := coalesce(_f->>'sort', 'new');
  lim integer := least(greatest(coalesce((_f->>'limit')::integer, 20), 1), 40); off integer := greatest(coalesce((_f->>'offset')::integer, 0), 0); res jsonb;
BEGIN
  IF (srt = 'recommended' OR fav) AND v IS NULL THEN RETURN '[]'::jsonb; END IF;
  IF q IS NOT NULL THEN q := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'; END IF;
  SELECT coalesce(jsonb_agg(t.c ORDER BY t.rn), '[]'::jsonb) INTO res FROM (
    SELECT public.market_card(p.id, v) AS c, row_number() OVER (ORDER BY
        CASE WHEN srt = 'price_asc' THEN coalesce(p.promo_minor, p.price_minor) END ASC NULLS LAST,
        CASE WHEN srt = 'price_desc' THEN coalesce(p.promo_minor, p.price_minor) END DESC NULLS LAST,
        CASE WHEN srt = 'popular' THEN pop.score END DESC NULLS LAST,
        p.created_at DESC, p.id) AS rn
    FROM market_products p JOIN market_stores s ON s.id = p.store_id
    CROSS JOIN LATERAL (SELECT
        (SELECT coalesce(sum(oi.quantity), 0) FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled','refunded')) * 5
        + (SELECT count(*) FROM market_favorites f WHERE f.product_id = p.id) * 2 + p.views * 0.1 AS score) pop
    WHERE p.status = 'active' AND p.hidden_at IS NULL AND s.status = 'approved'
      AND (q IS NULL OR p.name ILIKE q OR p.description ILIKE q OR s.name ILIKE q OR p.sku ILIKE q)
      AND (cat IS NULL OR p.category_id = cat) AND (st IS NULL OR p.store_id = st) AND (cur IS NULL OR p.currency = cur)
      AND (mn IS NULL OR coalesce(p.promo_minor, p.price_minor) >= mn) AND (mx IS NULL OR coalesce(p.promo_minor, p.price_minor) <= mx)
      AND (NOT instock OR p.stock > 0) AND (NOT promo OR p.promo_minor IS NOT NULL)
      AND (NOT fav OR EXISTS (SELECT 1 FROM market_favorites f WHERE f.user_id = v AND f.product_id = p.id))
      AND (srt <> 'popular' OR pop.score > 0)
      AND (srt <> 'recommended' OR (s.owner_id <> v
        AND NOT EXISTS (SELECT 1 FROM market_favorites f WHERE f.user_id = v AND f.product_id = p.id)
        AND p.category_id IN (SELECT p2.category_id FROM market_products p2 WHERE p2.id IN (
              SELECT f.product_id FROM market_favorites f WHERE f.user_id = v
              UNION SELECT oi.product_id FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE o.buyer_id = v))))
    ORDER BY rn LIMIT lim OFFSET off) t;
  RETURN res;
END $$;

CREATE FUNCTION public.market_overview() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'categories', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
        'count', (SELECT count(*) FROM market_products p JOIN market_stores s ON s.id = p.store_id WHERE p.category_id = c.id AND p.status = 'active' AND p.hidden_at IS NULL AND s.status = 'approved')) ORDER BY c.position, c.name), '[]')
      FROM market_categories c WHERE c.active),
    'stores', (SELECT coalesce(jsonb_agg(x.j ORDER BY x.n DESC, x.created_at), '[]') FROM (
        SELECT jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug, 'logo', s.logo_path, 'owner_id', s.owner_id, 'city', s.city, 'products', pc.n) AS j, pc.n, s.created_at
        FROM market_stores s CROSS JOIN LATERAL (SELECT count(*) AS n FROM market_products p WHERE p.store_id = s.id AND p.status = 'active' AND p.hidden_at IS NULL) pc
        WHERE s.status = 'approved' ORDER BY pc.n DESC, s.created_at LIMIT 24) x),
    'cart', (SELECT coalesce(sum(ci.quantity), 0) FROM market_cart_items ci WHERE ci.user_id = auth.uid()),
    'my_store', (SELECT jsonb_build_object('id', s.id, 'slug', s.slug, 'status', s.status) FROM market_stores s WHERE s.owner_id = auth.uid()))
$$;

CREATE FUNCTION public.market_store_public(_slug text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug, 'description', s.description, 'logo', s.logo_path, 'cover', s.cover_path, 'owner_id', s.owner_id,
    'owner_username', pr.username, 'category', c.name, 'phone', s.phone, 'email', s.email, 'whatsapp', s.whatsapp, 'address', s.address, 'city', s.city, 'country', s.country,
    'delivery_info', s.delivery_info, 'delivers', s.delivers, 'pickup', s.pickup, 'delivery_fee', s.delivery_fee_minor, 'currency', s.currency, 'status', s.status,
    'mine', s.owner_id = auth.uid(), 'created_at', s.created_at,
    'rating', (SELECT round(avg(r.rating), 1) FROM market_reviews r JOIN market_products p ON p.id = r.product_id WHERE p.store_id = s.id),
    'reviews', (SELECT count(*) FROM market_reviews r JOIN market_products p ON p.id = r.product_id WHERE p.store_id = s.id))
  FROM market_stores s JOIN profiles pr ON pr.id = s.owner_id LEFT JOIN market_categories c ON c.id = s.category_id
  WHERE s.slug = _slug AND (s.status = 'approved' OR s.owner_id = auth.uid() OR public.is_staff(auth.uid()))
$$;

CREATE FUNCTION public.market_product(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); p market_products%ROWTYPE; s market_stores%ROWTYPE; res jsonb;
BEGIN
  SELECT * INTO p FROM market_products WHERE id = _id AND status <> 'deleted';
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO s FROM market_stores WHERE id = p.store_id;
  IF NOT ((p.status = 'active' AND p.hidden_at IS NULL AND s.status = 'approved') OR s.owner_id = v OR public.is_staff(v)) THEN RETURN NULL; END IF;
  IF v IS DISTINCT FROM s.owner_id AND p.status = 'active' THEN UPDATE market_products SET views = views + 1 WHERE id = _id; END IF;
  res := public.market_card(_id, v) || jsonb_build_object(
    'description', p.description, 'sku', p.sku, 'condition', p.condition, 'colors', to_jsonb(p.colors), 'sizes', to_jsonb(p.sizes), 'video', p.video_path,
    'delivery_note', p.delivery_note, 'mine', s.owner_id = v,
    'category', (SELECT c.name FROM market_categories c WHERE c.id = p.category_id),
    'images', (SELECT coalesce(jsonb_agg(i.path ORDER BY i.position), '[]') FROM market_product_images i WHERE i.product_id = _id),
    'variants', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label, 'price', x.price_minor, 'stock', x.stock) ORDER BY x.position), '[]') FROM market_product_variants x WHERE x.product_id = _id),
    'store', jsonb_build_object('name', s.name, 'slug', s.slug, 'logo', s.logo_path, 'city', s.city, 'delivers', s.delivers, 'pickup', s.pickup,
      'delivery_fee', s.delivery_fee_minor, 'delivery_info', s.delivery_info),
    'review_list', (SELECT coalesce(jsonb_agg(jsonb_build_object('rating', r.rating, 'comment', r.comment, 'at', r.created_at, 'author', coalesce(nullif(pr.display_name, ''), pr.username)) ORDER BY r.created_at DESC), '[]')
      FROM (SELECT * FROM market_reviews WHERE product_id = _id ORDER BY created_at DESC LIMIT 30) r JOIN profiles pr ON pr.id = r.buyer_id),
    'my_review', (SELECT jsonb_build_object('rating', r.rating, 'comment', r.comment) FROM market_reviews r WHERE r.product_id = _id AND r.buyer_id = v),
    'can_review', v IS NOT NULL AND EXISTS (SELECT 1 FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE oi.product_id = _id AND o.buyer_id = v AND o.status = 'delivered'));
  RETURN res;
END $$;

-- ---------- buyer ----------
CREATE FUNCTION public.market_favorite_set(_product uuid, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member();
BEGIN
  IF _on THEN
    IF NOT EXISTS (SELECT 1 FROM market_products WHERE id = _product AND status <> 'deleted') THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
    INSERT INTO market_favorites (user_id, product_id) VALUES (v, _product) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM market_favorites WHERE user_id = v AND product_id = _product; END IF;
END $$;

CREATE FUNCTION public.market_cart_set(_product uuid, _variant uuid, _color text, _size text, _quantity integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); p market_products%ROWTYPE; s market_stores%ROWTYPE; avail integer; col text := left(btrim(coalesce(_color, '')), 30); siz text := left(btrim(coalesce(_size, '')), 30);
  zero uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  IF coalesce(_quantity, 0) <= 0 THEN
    DELETE FROM market_cart_items WHERE user_id = v AND product_id = _product AND coalesce(variant_id, zero) = coalesce(_variant, zero) AND color = col AND size = siz;
  ELSE
    SELECT * INTO p FROM market_products WHERE id = _product;
    IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
    SELECT * INTO s FROM market_stores WHERE id = p.store_id;
    IF p.status <> 'active' OR p.hidden_at IS NOT NULL OR s.status <> 'approved' THEN RAISE EXCEPTION 'Ce produit n''est plus disponible'; END IF;
    IF s.owner_id = v THEN RAISE EXCEPTION 'Vous ne pouvez pas acheter dans votre propre boutique'; END IF;
    IF EXISTS (SELECT 1 FROM market_product_variants WHERE product_id = _product) THEN
      SELECT stock INTO avail FROM market_product_variants WHERE id = _variant AND product_id = _product;
      IF NOT FOUND THEN RAISE EXCEPTION 'Choisissez une variante'; END IF;
    ELSE
      IF _variant IS NOT NULL THEN RAISE EXCEPTION 'Variante inconnue'; END IF;
      avail := p.stock;
    END IF;
    IF cardinality(p.colors) > 0 AND NOT (col = ANY (p.colors)) THEN RAISE EXCEPTION 'Choisissez une couleur'; END IF;
    IF cardinality(p.sizes) > 0 AND NOT (siz = ANY (p.sizes)) THEN RAISE EXCEPTION 'Choisissez une taille'; END IF;
    IF cardinality(p.colors) = 0 THEN col := ''; END IF;
    IF cardinality(p.sizes) = 0 THEN siz := ''; END IF;
    IF avail <= 0 THEN RAISE EXCEPTION 'Rupture de stock'; END IF;
    IF _quantity > least(avail, 99) THEN RAISE EXCEPTION 'Stock disponible : %', least(avail, 99); END IF;
    UPDATE market_cart_items SET quantity = _quantity WHERE user_id = v AND product_id = _product AND coalesce(variant_id, zero) = coalesce(_variant, zero) AND color = col AND size = siz;
    IF NOT FOUND THEN INSERT INTO market_cart_items (user_id, product_id, variant_id, color, size, quantity) VALUES (v, _product, _variant, col, siz, _quantity); END IF;
  END IF;
  RETURN jsonb_build_object('count', (SELECT coalesce(sum(quantity), 0) FROM market_cart_items WHERE user_id = v));
END $$;

CREATE FUNCTION public.market_cart() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('line', ci.id, 'product_id', p.id, 'variant_id', ci.variant_id, 'variant', x.label, 'color', ci.color, 'size', ci.size, 'quantity', ci.quantity,
      'name', p.name, 'unit', coalesce(x.price_minor, p.promo_minor, p.price_minor), 'currency', p.currency,
      'available', CASE WHEN p.status = 'active' AND p.hidden_at IS NULL AND s.status = 'approved' THEN coalesce(x.stock, p.stock) ELSE 0 END,
      'image', (SELECT i.path FROM market_product_images i WHERE i.product_id = p.id ORDER BY i.position LIMIT 1),
      'store_id', s.id, 'store_name', s.name, 'store_slug', s.slug, 'owner_id', s.owner_id, 'delivers', s.delivers, 'pickup', s.pickup, 'delivery_fee', s.delivery_fee_minor,
      'store_city', s.city, 'store_address', s.address) ORDER BY s.name, ci.created_at), '[]')
  FROM market_cart_items ci JOIN market_products p ON p.id = ci.product_id JOIN market_stores s ON s.id = p.store_id
    LEFT JOIN market_product_variants x ON x.id = ci.variant_id
  WHERE ci.user_id = auth.uid()
$$;

CREATE FUNCTION public.market_checkout(_p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); rname text := btrim(coalesce(_p->>'name', '')); rphone text := regexp_replace(coalesce(_p->>'phone', ''), '[^0-9+]', '', 'g');
  raddr text := left(btrim(coalesce(_p->>'address', '')), 300); rcity text := left(btrim(coalesce(_p->>'city', '')), 80); note text := left(btrim(coalesce(_p->>'note', '')), 500);
  checkout uuid := gen_random_uuid(); bps integer; st record; ln record; meth text; oid uuid; sub bigint; fee bigint; unit bigint; avail integer; out jsonb := '[]'::jsonb; num text;
BEGIN
  IF length(rname) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Indiquez le nom du destinataire'; END IF;
  IF rphone !~ '^\+?[0-9]{8,15}$' THEN RAISE EXCEPTION 'Indiquez un numéro de téléphone valide'; END IF;
  IF NOT EXISTS (SELECT 1 FROM market_cart_items WHERE user_id = v) THEN RAISE EXCEPTION 'Votre panier est vide'; END IF;
  SELECT commission_bps INTO bps FROM market_settings WHERE id;
  FOR st IN SELECT DISTINCT s.* FROM market_cart_items ci JOIN market_products p ON p.id = ci.product_id JOIN market_stores s ON s.id = p.store_id WHERE ci.user_id = v ORDER BY s.id LOOP
    IF st.status <> 'approved' THEN RAISE EXCEPTION 'La boutique « % » n''est plus disponible : retirez ses articles du panier', st.name; END IF;
    meth := coalesce(_p->'methods'->>(st.id::text), CASE WHEN st.delivers THEN 'delivery' ELSE 'pickup' END);
    IF meth = 'delivery' AND NOT st.delivers THEN RAISE EXCEPTION 'La boutique « % » ne livre pas : choisissez le retrait', st.name; END IF;
    IF meth = 'pickup' AND NOT st.pickup THEN RAISE EXCEPTION 'La boutique « % » ne propose pas le retrait', st.name; END IF;
    IF meth NOT IN ('delivery', 'pickup') THEN RAISE EXCEPTION 'Mode de livraison invalide'; END IF;
    IF meth = 'delivery' AND (length(raddr) < 5 OR length(rcity) < 2) THEN RAISE EXCEPTION 'Indiquez l''adresse et la ville de livraison'; END IF;
    num := 'PM-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    INSERT INTO market_orders (number, checkout_id, buyer_id, store_id, seller_id, store_name, currency, subtotal_minor, delivery_fee_minor, total_minor, commission_bps, commission_minor,
        delivery_method, recipient_name, recipient_phone, recipient_address, recipient_city, buyer_note)
      VALUES (num, checkout, v, st.id, st.owner_id, st.name, st.currency, 0, 0, 0, bps, 0, meth, rname, rphone, raddr, rcity, note) RETURNING id INTO oid;
    sub := 0;
    FOR ln IN SELECT ci.*, p.name AS pname, p.status AS pstatus, p.hidden_at, p.price_minor, p.promo_minor, p.stock AS pstock,
          (SELECT i.path FROM market_product_images i WHERE i.product_id = p.id ORDER BY i.position LIMIT 1) AS img
        FROM market_cart_items ci JOIN market_products p ON p.id = ci.product_id WHERE ci.user_id = v AND p.store_id = st.id ORDER BY p.id, ci.id FOR UPDATE OF p LOOP
      IF ln.pstatus <> 'active' OR ln.hidden_at IS NOT NULL THEN RAISE EXCEPTION '« % » n''est plus disponible : retirez-le du panier', ln.pname; END IF;
      IF ln.variant_id IS NOT NULL THEN
        SELECT x.stock, coalesce(x.price_minor, ln.promo_minor, ln.price_minor) INTO avail, unit FROM market_product_variants x WHERE x.id = ln.variant_id FOR UPDATE;
      ELSE
        SELECT p.stock INTO avail FROM market_products p WHERE p.id = ln.product_id; unit := coalesce(ln.promo_minor, ln.price_minor);
      END IF;
      IF avail < ln.quantity THEN RAISE EXCEPTION 'Stock insuffisant pour « % » (reste %)', ln.pname, avail; END IF;
      INSERT INTO market_order_items (order_id, product_id, variant_id, name, variant_label, color, size, image_path, unit_minor, quantity)
        VALUES (oid, ln.product_id, ln.variant_id, ln.pname, coalesce((SELECT label FROM market_product_variants WHERE id = ln.variant_id), ''), ln.color, ln.size, ln.img, unit, ln.quantity);
      IF ln.variant_id IS NOT NULL THEN UPDATE market_product_variants SET stock = stock - ln.quantity WHERE id = ln.variant_id; END IF;
      UPDATE market_products SET stock = stock - ln.quantity, updated_at = now() WHERE id = ln.product_id;
      sub := sub + unit * ln.quantity;
    END LOOP;
    fee := CASE WHEN meth = 'delivery' THEN st.delivery_fee_minor ELSE 0 END;
    UPDATE market_orders SET subtotal_minor = sub, delivery_fee_minor = fee, total_minor = sub + fee, commission_minor = round(sub * bps / 10000.0) WHERE id = oid;
    INSERT INTO market_order_events (order_id, status, actor_id) VALUES (oid, 'pending', v);
    out := out || jsonb_build_object('id', oid, 'number', num);
  END LOOP;
  DELETE FROM market_cart_items WHERE user_id = v;
  RETURN out;
END $$;

CREATE FUNCTION public.market_orders_list(_role text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(public.market_order_json(o.id) ORDER BY o.created_at DESC), '[]')
  FROM (SELECT id, created_at FROM market_orders WHERE auth.uid() IS NOT NULL AND CASE WHEN _role = 'seller' THEN seller_id = auth.uid() ELSE buyer_id = auth.uid() END
        ORDER BY created_at DESC LIMIT 200) o
$$;

CREATE FUNCTION public.market_order_action(_id uuid, _action text, _note text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); o market_orders%ROWTYPE; nxt text; note text := left(btrim(coalesce(_note, '')), 300); it record;
BEGIN
  SELECT * INTO o FROM market_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR (o.buyer_id IS DISTINCT FROM v AND o.seller_id IS DISTINCT FROM v) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.seller_id = v THEN
    nxt := CASE WHEN _action = 'confirm' AND o.status IN ('pending', 'paid') THEN 'confirmed'
                WHEN _action = 'prepare' AND o.status = 'confirmed' THEN 'preparing'
                WHEN _action = 'ship' AND o.status IN ('confirmed', 'preparing') THEN 'shipped'
                WHEN _action = 'cancel' AND o.status IN ('pending', 'confirmed', 'preparing') AND o.paid_at IS NULL THEN 'cancelled' END;
    IF _action = 'cancel' AND nxt IS NOT NULL AND length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif de l''annulation'; END IF;
  ELSE
    nxt := CASE WHEN _action = 'cancel' AND o.status = 'pending' AND o.paid_at IS NULL THEN 'cancelled'
                WHEN _action = 'receive' AND o.status = 'shipped' THEN 'delivered' END;
  END IF;
  IF nxt IS NULL THEN RAISE EXCEPTION 'Cette action n''est pas possible pour cette commande'; END IF;
  IF nxt = 'cancelled' THEN
    FOR it IN SELECT product_id, variant_id, quantity FROM market_order_items WHERE order_id = _id ORDER BY product_id LOOP
      IF it.variant_id IS NOT NULL THEN UPDATE market_product_variants SET stock = stock + it.quantity WHERE id = it.variant_id; END IF;
      UPDATE market_products SET stock = stock + it.quantity WHERE id = it.product_id AND (it.variant_id IS NULL OR EXISTS (SELECT 1 FROM market_product_variants WHERE id = it.variant_id));
    END LOOP;
  END IF;
  UPDATE market_orders SET status = nxt, updated_at = now(), tracking = CASE WHEN nxt = 'shipped' THEN note ELSE tracking END,
    received_at = CASE WHEN nxt = 'delivered' THEN now() ELSE received_at END WHERE id = _id;
  INSERT INTO market_order_events (order_id, status, actor_id, note) VALUES (_id, nxt, v, note);
  RETURN public.market_order_json(_id);
END $$;

CREATE FUNCTION public.market_review_save(_product uuid, _rating integer, _comment text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member();
BEGIN
  IF _rating IS NULL OR _rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Note invalide'; END IF;
  IF NOT EXISTS (SELECT 1 FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE oi.product_id = _product AND o.buyer_id = v AND o.status = 'delivered') THEN
    RAISE EXCEPTION 'Seuls les acheteurs ayant reçu ce produit peuvent donner un avis'; END IF;
  INSERT INTO market_reviews (product_id, buyer_id, rating, comment) VALUES (_product, v, _rating, left(btrim(coalesce(_comment, '')), 500))
  ON CONFLICT (product_id, buyer_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = now();
END $$;

CREATE FUNCTION public.market_report(_product uuid, _store uuid, _reason text, _details text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member();
BEGIN
  IF _product IS NULL AND _store IS NULL THEN RAISE EXCEPTION 'Signalement invalide'; END IF;
  IF length(btrim(coalesce(_reason, ''))) NOT BETWEEN 2 AND 40 THEN RAISE EXCEPTION 'Choisissez un motif'; END IF;
  IF (SELECT count(*) FROM market_reports WHERE reporter_id = v AND created_at > now() - interval '1 day') >= 20 THEN RAISE EXCEPTION 'Trop de signalements aujourd''hui'; END IF;
  INSERT INTO market_reports (reporter_id, product_id, store_id, reason, details)
  VALUES (v, _product, coalesce(_store, (SELECT store_id FROM market_products WHERE id = _product)), btrim(_reason), left(btrim(coalesce(_details, '')), 500));
END $$;

-- ---------- seller ----------
CREATE FUNCTION public.market_store_save(_p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); s market_stores%ROWTYPE; nm text := btrim(coalesce(_p->>'name', '')); base text; sl text; n integer := 0;
  cur text := coalesce(_p->>'currency', 'USD'); fee bigint := coalesce(nullif(_p->>'delivery_fee', '')::bigint, 0);
  dl boolean := coalesce((_p->>'delivers')::boolean, true); pk boolean := coalesce((_p->>'pickup')::boolean, true);
  ph text := regexp_replace(coalesce(_p->>'phone', ''), '[^0-9+]', '', 'g'); wa text := regexp_replace(coalesce(_p->>'whatsapp', ''), '[^0-9+]', '', 'g');
  cat uuid := nullif(_p->>'category_id', '')::uuid; logo text := nullif(_p->>'logo_path', ''); cover text := nullif(_p->>'cover_path', '');
BEGIN
  IF length(nm) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Le nom commercial doit compter 2 à 60 caractères'; END IF;
  IF cur NOT IN ('USD', 'CDF') THEN RAISE EXCEPTION 'Devise invalide'; END IF;
  IF fee < 0 OR fee > 100000000 THEN RAISE EXCEPTION 'Frais de livraison invalides'; END IF;
  IF NOT dl AND NOT pk THEN RAISE EXCEPTION 'Activez la livraison ou le retrait'; END IF;
  IF ph !~ '^\+?[0-9]{8,15}$' THEN RAISE EXCEPTION 'Indiquez un numéro de téléphone valide pour la boutique'; END IF;
  IF cat IS NULL OR NOT EXISTS (SELECT 1 FROM market_categories WHERE id = cat AND active) THEN RAISE EXCEPTION 'Choisissez une catégorie'; END IF;
  IF NOT public.market_own_path(logo, v) OR NOT public.market_own_path(cover, v) THEN RAISE EXCEPTION 'Image invalide'; END IF;
  SELECT * INTO s FROM market_stores WHERE owner_id = v FOR UPDATE;
  IF FOUND THEN
    IF s.status = 'suspended' THEN RAISE EXCEPTION 'Boutique suspendue : modification impossible'; END IF;
    IF cur <> s.currency AND EXISTS (SELECT 1 FROM market_products WHERE store_id = s.id AND status <> 'deleted') THEN RAISE EXCEPTION 'La devise ne peut plus changer une fois des produits publiés'; END IF;
    UPDATE market_stores SET name = nm, description = left(btrim(coalesce(_p->>'description', '')), 1000), category_id = cat, logo_path = logo, cover_path = cover,
      phone = ph, email = left(btrim(coalesce(_p->>'email', '')), 120), whatsapp = wa, address = left(btrim(coalesce(_p->>'address', '')), 300),
      city = left(btrim(coalesce(_p->>'city', '')), 80), country = left(btrim(coalesce(_p->>'country', '')), 60), delivery_info = left(btrim(coalesce(_p->>'delivery_info', '')), 500),
      delivers = dl, pickup = pk, delivery_fee_minor = fee, currency = cur, updated_at = now(),
      status = CASE WHEN s.status = 'rejected' THEN 'pending' ELSE s.status END, status_reason = CASE WHEN s.status = 'rejected' THEN NULL ELSE s.status_reason END
    WHERE id = s.id;
  ELSE
    base := trim(BOTH '-' FROM regexp_replace(lower(translate(nm, 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucaaaeeeeiioouuuc')), '[^a-z0-9]+', '-', 'g'));
    IF length(base) < 2 THEN base := 'boutique'; END IF;
    base := left(base, 40); sl := base;
    WHILE EXISTS (SELECT 1 FROM market_stores WHERE slug = sl) LOOP n := n + 1; sl := base || '-' || (n + 1); END LOOP;
    INSERT INTO market_stores (owner_id, slug, name, description, category_id, logo_path, cover_path, phone, email, whatsapp, address, city, country, delivery_info, delivers, pickup, delivery_fee_minor, currency)
    VALUES (v, sl, nm, left(btrim(coalesce(_p->>'description', '')), 1000), cat, logo, cover, ph, left(btrim(coalesce(_p->>'email', '')), 120), wa, left(btrim(coalesce(_p->>'address', '')), 300),
      left(btrim(coalesce(_p->>'city', '')), 80), left(btrim(coalesce(_p->>'country', '')), 60), left(btrim(coalesce(_p->>'delivery_info', '')), 500), dl, pk, fee, cur);
  END IF;
  RETURN (SELECT jsonb_build_object('id', id, 'slug', slug, 'status', status) FROM market_stores WHERE owner_id = v);
END $$;

CREATE FUNCTION public.market_product_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); s market_stores%ROWTYPE; pid uuid := nullif(_p->>'id', '')::uuid; nm text := btrim(coalesce(_p->>'name', ''));
  price bigint := nullif(_p->>'price', '')::bigint; promo bigint := nullif(_p->>'promo', '')::bigint; stk integer := coalesce(nullif(_p->>'stock', '')::integer, 0);
  cat uuid := nullif(_p->>'category_id', '')::uuid; cond text := coalesce(_p->>'condition', 'new'); vid text := nullif(_p->>'video_path', '');
  cols text[]; sizs text[]; imgs text[]; vr jsonb; keep uuid[] := '{}'; vid_id uuid; pos integer := 0; img text; has_var boolean;
BEGIN
  SELECT * INTO s FROM market_stores WHERE owner_id = v;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ouvrez d''abord votre boutique'; END IF;
  IF s.status = 'suspended' THEN RAISE EXCEPTION 'Boutique suspendue'; END IF;
  IF length(nm) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Le nom du produit doit compter 2 à 120 caractères'; END IF;
  IF price IS NULL OR price <= 0 OR price > 100000000000 THEN RAISE EXCEPTION 'Indiquez un prix valide'; END IF;
  IF promo IS NOT NULL AND (promo <= 0 OR promo >= price) THEN RAISE EXCEPTION 'Le prix promotionnel doit être inférieur au prix'; END IF;
  IF stk < 0 OR stk > 1000000 THEN RAISE EXCEPTION 'Quantité invalide'; END IF;
  IF cond NOT IN ('new', 'used', 'refurbished') THEN RAISE EXCEPTION 'État invalide'; END IF;
  IF cat IS NULL OR NOT EXISTS (SELECT 1 FROM market_categories WHERE id = cat AND active) THEN RAISE EXCEPTION 'Choisissez une catégorie'; END IF;
  cols := ARRAY(SELECT DISTINCT left(btrim(x), 30) FROM jsonb_array_elements_text(coalesce(_p->'colors', '[]'::jsonb)) x WHERE btrim(x) <> '' LIMIT 12);
  sizs := ARRAY(SELECT DISTINCT left(btrim(x), 30) FROM jsonb_array_elements_text(coalesce(_p->'sizes', '[]'::jsonb)) x WHERE btrim(x) <> '' LIMIT 12);
  imgs := ARRAY(SELECT x FROM jsonb_array_elements_text(coalesce(_p->'images', '[]'::jsonb)) WITH ORDINALITY t(x, o) ORDER BY o);
  IF cardinality(imgs) NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'Ajoutez entre 1 et 8 photos'; END IF;
  FOREACH img IN ARRAY imgs LOOP IF NOT public.market_own_path(img, v) THEN RAISE EXCEPTION 'Photo invalide'; END IF; END LOOP;
  IF NOT public.market_own_path(vid, v) THEN RAISE EXCEPTION 'Vidéo invalide'; END IF;
  IF jsonb_array_length(coalesce(_p->'variants', '[]'::jsonb)) > 20 THEN RAISE EXCEPTION '20 variantes au maximum'; END IF;
  has_var := jsonb_array_length(coalesce(_p->'variants', '[]'::jsonb)) > 0;
  IF has_var THEN SELECT coalesce(sum(greatest(coalesce(nullif(x->>'stock', '')::integer, 0), 0)), 0) INTO stk FROM jsonb_array_elements(_p->'variants') x; END IF;
  IF pid IS NULL THEN
    IF (SELECT count(*) FROM market_products WHERE store_id = s.id AND status <> 'deleted') >= 500 THEN RAISE EXCEPTION '500 produits au maximum par boutique'; END IF;
    INSERT INTO market_products (store_id, category_id, name, description, price_minor, promo_minor, currency, stock, sku, condition, colors, sizes, video_path, delivery_note)
    VALUES (s.id, cat, nm, left(btrim(coalesce(_p->>'description', '')), 3000), price, promo, s.currency, stk, left(btrim(coalesce(_p->>'sku', '')), 60), cond, cols, sizs, vid, left(btrim(coalesce(_p->>'delivery_note', '')), 300))
    RETURNING id INTO pid;
  ELSE
    UPDATE market_products SET category_id = cat, name = nm, description = left(btrim(coalesce(_p->>'description', '')), 3000), price_minor = price, promo_minor = promo, stock = stk,
      sku = left(btrim(coalesce(_p->>'sku', '')), 60), condition = cond, colors = cols, sizes = sizs, video_path = vid, delivery_note = left(btrim(coalesce(_p->>'delivery_note', '')), 300), updated_at = now()
    WHERE id = pid AND store_id = s.id AND status <> 'deleted';
    IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
  END IF;
  DELETE FROM market_product_images WHERE product_id = pid;
  FOREACH img IN ARRAY imgs LOOP INSERT INTO market_product_images (product_id, path, position) VALUES (pid, img, pos); pos := pos + 1; END LOOP;
  pos := 0;
  FOR vr IN SELECT x FROM jsonb_array_elements(coalesce(_p->'variants', '[]'::jsonb)) x LOOP
    IF length(btrim(coalesce(vr->>'label', ''))) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Nommez chaque variante'; END IF;
    vid_id := nullif(vr->>'id', '')::uuid;
    IF vid_id IS NOT NULL THEN
      UPDATE market_product_variants SET label = btrim(vr->>'label'), price_minor = nullif(vr->>'price', '')::bigint, stock = greatest(coalesce(nullif(vr->>'stock', '')::integer, 0), 0), position = pos
      WHERE id = vid_id AND product_id = pid;
      IF NOT FOUND THEN vid_id := NULL; END IF;
    END IF;
    IF vid_id IS NULL THEN
      INSERT INTO market_product_variants (product_id, label, price_minor, stock, position)
      VALUES (pid, btrim(vr->>'label'), nullif(vr->>'price', '')::bigint, greatest(coalesce(nullif(vr->>'stock', '')::integer, 0), 0), pos) RETURNING id INTO vid_id;
    END IF;
    keep := keep || vid_id; pos := pos + 1;
  END LOOP;
  DELETE FROM market_product_variants WHERE product_id = pid AND NOT (id = ANY (keep));
  RETURN pid;
END $$;

CREATE FUNCTION public.market_product_set(_id uuid, _action text, _value integer DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); p market_products%ROWTYPE;
BEGIN
  SELECT p0.* INTO p FROM market_products p0 JOIN market_stores s ON s.id = p0.store_id WHERE p0.id = _id AND s.owner_id = v AND p0.status <> 'deleted' FOR UPDATE OF p0;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
  IF _action = 'pause' THEN UPDATE market_products SET status = 'paused', updated_at = now() WHERE id = _id;
  ELSIF _action = 'resume' THEN UPDATE market_products SET status = 'active', updated_at = now() WHERE id = _id;
  ELSIF _action = 'delete' THEN
    UPDATE market_products SET status = 'deleted', updated_at = now() WHERE id = _id;
    DELETE FROM market_cart_items WHERE product_id = _id; DELETE FROM market_favorites WHERE product_id = _id;
  ELSIF _action = 'stock' THEN
    IF _value IS NULL OR _value < 0 OR _value > 1000000 THEN RAISE EXCEPTION 'Quantité invalide'; END IF;
    IF EXISTS (SELECT 1 FROM market_product_variants WHERE product_id = _id) THEN RAISE EXCEPTION 'Ce produit a des variantes : modifiez leur stock dans la fiche'; END IF;
    UPDATE market_products SET stock = _value, updated_at = now() WHERE id = _id;
  ELSE RAISE EXCEPTION 'Action inconnue'; END IF;
END $$;

CREATE FUNCTION public.market_seller() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'store', to_jsonb(s) - 'reviewed_by',
    'commission_bps', (SELECT commission_bps FROM market_settings WHERE id),
    'products', (SELECT coalesce(jsonb_agg(public.market_card(p.id, NULL) || jsonb_build_object('views', p.views, 'sku', p.sku,
        'has_variants', EXISTS (SELECT 1 FROM market_product_variants x WHERE x.product_id = p.id),
        'favorites', (SELECT count(*) FROM market_favorites f WHERE f.product_id = p.id),
        'sold', (SELECT coalesce(sum(oi.quantity), 0) FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status = 'delivered'),
        'ordered', (SELECT coalesce(sum(oi.quantity), 0) FROM market_order_items oi JOIN market_orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled', 'refunded'))) ORDER BY p.created_at DESC), '[]')
      FROM market_products p WHERE p.store_id = s.id AND p.status <> 'deleted'),
    'orders', (SELECT coalesce(jsonb_object_agg(x.status, x.n), '{}') FROM (SELECT status, count(*) n FROM market_orders WHERE seller_id = s.owner_id GROUP BY status) x),
    'delivered_total', (SELECT coalesce(sum(subtotal_minor), 0) FROM market_orders WHERE seller_id = s.owner_id AND status = 'delivered'),
    'paid_total', (SELECT coalesce(sum(subtotal_minor - commission_minor), 0) FROM market_orders WHERE seller_id = s.owner_id AND paid_at IS NOT NULL AND status NOT IN ('cancelled', 'refunded')),
    'reviews', (SELECT coalesce(jsonb_agg(jsonb_build_object('product', p.name, 'rating', r.rating, 'comment', r.comment, 'at', r.created_at, 'author', coalesce(nullif(pr.display_name, ''), pr.username)) ORDER BY r.created_at DESC), '[]')
      FROM market_reviews r JOIN market_products p ON p.id = r.product_id JOIN profiles pr ON pr.id = r.buyer_id WHERE p.store_id = s.id))
  FROM market_stores s WHERE s.owner_id = auth.uid()
$$;

-- ---------- administration ----------
CREATE FUNCTION public.market_admin(_kind text, _status text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid();
BEGIN
  IF NOT public.is_staff(v) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF _kind = 'overview' THEN
    RETURN jsonb_build_object(
      'stores', (SELECT coalesce(jsonb_object_agg(status, n), '{}') FROM (SELECT status, count(*) n FROM market_stores GROUP BY status) x),
      'products', (SELECT count(*) FROM market_products WHERE status <> 'deleted'),
      'products_hidden', (SELECT count(*) FROM market_products WHERE hidden_at IS NOT NULL AND status <> 'deleted'),
      'orders', (SELECT coalesce(jsonb_object_agg(status, n), '{}') FROM (SELECT status, count(*) n FROM market_orders GROUP BY status) x),
      'delivered', (SELECT coalesce(jsonb_object_agg(currency, t), '{}') FROM (SELECT currency, sum(subtotal_minor) t FROM market_orders WHERE status = 'delivered' GROUP BY currency) x),
      'paid_online', (SELECT count(*) FROM market_orders WHERE paid_at IS NOT NULL),
      'reports_open', (SELECT count(*) FROM market_reports WHERE status = 'open'),
      'commission_bps', (SELECT commission_bps FROM market_settings WHERE id),
      'founder', public.is_founder(v), 'can_moderate', public.has_admin_permission(v, 'content_hide'));
  ELSIF _kind = 'stores' THEN
    RETURN (SELECT coalesce(jsonb_agg((to_jsonb(s) - 'reviewed_by') || jsonb_build_object('owner_username', pr.username, 'category', c.name,
        'products', (SELECT count(*) FROM market_products p WHERE p.store_id = s.id AND p.status <> 'deleted'),
        'orders', (SELECT count(*) FROM market_orders o WHERE o.store_id = s.id)) ORDER BY (s.status = 'pending') DESC, s.created_at DESC), '[]')
      FROM market_stores s JOIN profiles pr ON pr.id = s.owner_id LEFT JOIN market_categories c ON c.id = s.category_id WHERE _status IS NULL OR s.status = _status);
  ELSIF _kind = 'products' THEN
    RETURN (SELECT coalesce(jsonb_agg(public.market_card(p.id, NULL) ORDER BY p.created_at DESC), '[]') FROM (SELECT * FROM market_products WHERE status <> 'deleted'
        AND (_status IS NULL OR (_status = 'hidden' AND hidden_at IS NOT NULL) OR (_status = 'visible' AND hidden_at IS NULL)) ORDER BY created_at DESC LIMIT 300) p);
  ELSIF _kind = 'orders' THEN
    RETURN (SELECT coalesce(jsonb_agg(public.market_order_json(o.id) ORDER BY o.created_at DESC), '[]') FROM (SELECT id, created_at FROM market_orders WHERE _status IS NULL OR status = _status ORDER BY created_at DESC LIMIT 300) o);
  ELSIF _kind = 'reports' THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at, 'note', r.resolution_note,
        'reporter', pr.username, 'product_id', r.product_id, 'product', p.name, 'store', s.name, 'store_slug', s.slug) ORDER BY r.created_at DESC), '[]')
      FROM market_reports r LEFT JOIN profiles pr ON pr.id = r.reporter_id LEFT JOIN market_products p ON p.id = r.product_id LEFT JOIN market_stores s ON s.id = r.store_id
      WHERE _status IS NULL OR r.status = _status);
  ELSIF _kind = 'categories' THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'position', c.position, 'active', c.active,
        'products', (SELECT count(*) FROM market_products p WHERE p.category_id = c.id AND p.status <> 'deleted')) ORDER BY c.position, c.name), '[]') FROM market_categories c);
  END IF;
  RAISE EXCEPTION 'Rubrique inconnue';
END $$;

CREATE FUNCTION public.market_admin_store(_id uuid, _action text, _reason text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); s market_stores%ROWTYPE; nxt text; why text := left(btrim(coalesce(_reason, '')), 300);
BEGIN
  IF NOT public.has_admin_permission(v, 'content_hide') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO s FROM market_stores WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Boutique introuvable'; END IF;
  IF public.is_founder(s.owner_id) AND NOT public.is_founder(v) THEN RAISE EXCEPTION 'La boutique du fondateur ne peut pas être modifiée par un administrateur'; END IF;
  nxt := CASE WHEN _action = 'approve' AND s.status IN ('pending', 'rejected') THEN 'approved'
              WHEN _action = 'reject' AND s.status = 'pending' THEN 'rejected'
              WHEN _action = 'suspend' AND s.status = 'approved' THEN 'suspended'
              WHEN _action = 'restore' AND s.status = 'suspended' THEN 'approved' END;
  IF nxt IS NULL THEN RAISE EXCEPTION 'Action impossible pour cette boutique'; END IF;
  IF nxt IN ('rejected', 'suspended') AND length(why) < 4 THEN RAISE EXCEPTION 'Indiquez le motif'; END IF;
  UPDATE market_stores SET status = nxt, status_reason = CASE WHEN nxt = 'approved' THEN NULL ELSE why END, reviewed_by = v, reviewed_at = now(), updated_at = now() WHERE id = _id;
  INSERT INTO admin_audit_log (actor_id, action, target_user_id, details) VALUES (v, 'market_store_' || nxt, s.owner_id, jsonb_build_object('store', s.name, 'reason', nullif(why, '')));
END $$;

CREATE FUNCTION public.market_admin_product(_id uuid, _hidden boolean, _reason text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); p market_products%ROWTYPE; owner uuid; why text := left(btrim(coalesce(_reason, '')), 300);
BEGIN
  IF NOT public.has_admin_permission(v, 'content_hide') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO p FROM market_products WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
  SELECT owner_id INTO owner FROM market_stores WHERE id = p.store_id;
  IF public.is_founder(owner) AND NOT public.is_founder(v) THEN RAISE EXCEPTION 'Les produits du fondateur ne peuvent pas être modifiés par un administrateur'; END IF;
  IF _hidden AND length(why) < 4 THEN RAISE EXCEPTION 'Indiquez le motif du masquage'; END IF;
  UPDATE market_products SET hidden_at = CASE WHEN _hidden THEN now() END, hidden_by = CASE WHEN _hidden THEN v END, hidden_reason = CASE WHEN _hidden THEN why END WHERE id = _id;
  INSERT INTO admin_audit_log (actor_id, action, target_user_id, details) VALUES (v, CASE WHEN _hidden THEN 'market_product_hidden' ELSE 'market_product_restored' END, owner,
    jsonb_build_object('product', left(p.name, 120), 'reason', nullif(why, '')));
END $$;

CREATE FUNCTION public.market_admin_category(_id uuid, _name text, _position integer, _active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); nm text := btrim(coalesce(_name, ''));
BEGIN
  IF NOT public.is_founder(v) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF length(nm) NOT BETWEEN 2 AND 40 THEN RAISE EXCEPTION 'Le nom doit compter 2 à 40 caractères'; END IF;
  IF EXISTS (SELECT 1 FROM market_categories WHERE lower(name) = lower(nm) AND id IS DISTINCT FROM _id) THEN RAISE EXCEPTION 'Cette catégorie existe déjà'; END IF;
  IF _id IS NULL THEN INSERT INTO market_categories (name, position, active) VALUES (nm, coalesce(_position, 99), coalesce(_active, true));
  ELSE UPDATE market_categories SET name = nm, position = coalesce(_position, position), active = coalesce(_active, active) WHERE id = _id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Catégorie introuvable'; END IF; END IF;
  INSERT INTO admin_audit_log (actor_id, action, details) VALUES (v, 'market_category_saved', jsonb_build_object('name', nm, 'active', coalesce(_active, true)));
END $$;

CREATE FUNCTION public.market_admin_commission(_bps integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid(); old integer;
BEGIN
  IF NOT public.is_founder(v) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _bps IS NULL OR _bps NOT BETWEEN 0 AND 5000 THEN RAISE EXCEPTION 'La commission doit être comprise entre 0 et 50 %%'; END IF;
  SELECT commission_bps INTO old FROM market_settings WHERE id;
  UPDATE market_settings SET commission_bps = _bps, updated_at = now(), updated_by = v WHERE id;
  INSERT INTO admin_audit_log (actor_id, action, details) VALUES (v, 'market_commission_changed', jsonb_build_object('from_bps', old, 'to_bps', _bps));
END $$;

CREATE FUNCTION public.market_admin_report(_id uuid, _note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid();
BEGIN
  IF NOT public.has_admin_permission(v, 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF length(btrim(coalesce(_note, ''))) < 4 THEN RAISE EXCEPTION 'Indiquez la suite donnée'; END IF;
  UPDATE market_reports SET status = 'resolved', handled_by = v, handled_at = now(), resolution_note = left(btrim(_note), 300) WHERE id = _id AND status = 'open';
  IF NOT FOUND THEN RAISE EXCEPTION 'Signalement introuvable ou déjà traité'; END IF;
  INSERT INTO admin_audit_log (actor_id, action, details) VALUES (v, 'market_report_resolved', jsonb_build_object('report', _id, 'note', left(btrim(_note), 300)));
END $$;

-- ---------- execution rights ----------
REVOKE ALL ON FUNCTION public.market_member(), public.market_own_path(text, uuid), public.market_card(uuid, uuid), public.market_order_json(uuid),
  public.market_catalogue(jsonb), public.market_overview(), public.market_store_public(text), public.market_product(uuid),
  public.market_favorite_set(uuid, boolean), public.market_cart_set(uuid, uuid, text, text, integer), public.market_cart(), public.market_checkout(jsonb),
  public.market_orders_list(text), public.market_order_action(uuid, text, text), public.market_review_save(uuid, integer, text), public.market_report(uuid, uuid, text, text),
  public.market_store_save(jsonb), public.market_product_save(jsonb), public.market_product_set(uuid, text, integer), public.market_seller(),
  public.market_admin(text, text), public.market_admin_store(uuid, text, text), public.market_admin_product(uuid, boolean, text),
  public.market_admin_category(uuid, text, integer, boolean), public.market_admin_commission(integer), public.market_admin_report(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.market_member(), public.market_own_path(text, uuid), public.market_card(uuid, uuid), public.market_order_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.market_catalogue(jsonb), public.market_overview(), public.market_store_public(text), public.market_product(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.market_favorite_set(uuid, boolean), public.market_cart_set(uuid, uuid, text, text, integer), public.market_cart(), public.market_checkout(jsonb),
  public.market_orders_list(text), public.market_order_action(uuid, text, text), public.market_review_save(uuid, integer, text), public.market_report(uuid, uuid, text, text),
  public.market_store_save(jsonb), public.market_product_save(jsonb), public.market_product_set(uuid, text, integer), public.market_seller(),
  public.market_admin(text, text), public.market_admin_store(uuid, text, text), public.market_admin_product(uuid, boolean, text),
  public.market_admin_category(uuid, text, integer, boolean), public.market_admin_commission(integer), public.market_admin_report(uuid, text) TO authenticated, service_role;