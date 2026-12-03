ALTER TABLE public.posts DROP CONSTRAINT posts_kind_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_kind_check CHECK (kind = ANY (ARRAY['video','image','audio','text']));
ALTER TABLE public.posts DROP CONSTRAINT posts_title_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_title_check CHECK (char_length(btrim(title)) <= 100);
ALTER TABLE public.posts ALTER COLUMN title SET DEFAULT '';
ALTER TABLE public.posts ALTER COLUMN video_path DROP NOT NULL;
CREATE OR REPLACE FUNCTION public.validate_post()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.kind = 'text' THEN
    IF NEW.video_path IS NOT NULL OR NEW.cover_path IS NOT NULL THEN
      RAISE EXCEPTION 'Une publication texte ne contient pas de fichier';
    END IF;
    IF NEW.caption IS NULL OR btrim(NEW.caption) = '' THEN
      RAISE EXCEPTION 'Le texte de la publication est vide';
    END IF;
  ELSIF NEW.video_path IS NULL OR split_part(NEW.video_path, '/', 1) <> NEW.author_id::text
     OR NEW.video_path LIKE '%..%' THEN
    RAISE EXCEPTION 'Fichier de publication invalide';
  END IF;
  IF NEW.cover_path IS NOT NULL AND (split_part(NEW.cover_path, '/', 1) <> NEW.author_id::text
     OR NEW.cover_path LIKE '%..%') THEN
    RAISE EXCEPTION 'Couverture invalide';
  END IF;
  NEW.title := btrim(COALESCE(NEW.title, ''));
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
    NEW.author_id := OLD.author_id;
    NEW.kind := OLD.kind;
  END IF;
  IF NEW.remix_of IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.remix_of IS DISTINCT FROM OLD.remix_of) THEN
    IF NOT EXISTS (SELECT 1 FROM public.posts WHERE id = NEW.remix_of AND allow_remix) THEN
      RAISE EXCEPTION 'Le créateur original n''autorise pas les remix de cette publication';
    END IF;
  END IF;
  RETURN NEW;
END $function$;