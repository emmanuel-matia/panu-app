ALTER TABLE public.posts DROP CONSTRAINT posts_source_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_source_check CHECK (source = ANY (ARRAY['upload'::text, 'ai'::text, 'studio'::text]));