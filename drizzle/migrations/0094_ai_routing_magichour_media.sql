UPDATE public.ai_routing
SET provider_order = ARRAY['magichour'] || array_remove(provider_order, 'magichour'), updated_at = now()
WHERE capability IN ('image', 'photo_edit', 'music');