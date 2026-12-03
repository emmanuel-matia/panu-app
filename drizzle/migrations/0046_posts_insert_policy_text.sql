DROP POLICY "Un utilisateur publie en son nom" ON public.posts;
CREATE POLICY "Un utilisateur publie en son nom" ON public.posts FOR INSERT TO authenticated
WITH CHECK ((select auth.uid()) = author_id AND (
  (kind = 'text' AND video_path IS NULL)
  OR split_part(video_path, '/', 1) = (select auth.uid())::text));