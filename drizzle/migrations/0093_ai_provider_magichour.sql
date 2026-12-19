DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint
  WHERE conrelid = 'public.ai_provider_settings'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%pixverse%';
  IF c IS NOT NULL THEN EXECUTE format('ALTER TABLE public.ai_provider_settings DROP CONSTRAINT %I', c); END IF;
END $$;
ALTER TABLE public.ai_provider_settings ADD CONSTRAINT ai_provider_settings_provider_check
  CHECK (provider IN ('gemini','openai','openrouter','cloudflare','stability','elevenlabs','fal','pixverse','magichour'));
INSERT INTO public.ai_provider_settings(provider, enabled) VALUES ('magichour', true) ON CONFLICT (provider) DO NOTHING;
UPDATE public.ai_routing
SET provider_order = ARRAY['magichour'] || array_remove(provider_order, 'magichour'), updated_at = now()
WHERE capability = 'video';