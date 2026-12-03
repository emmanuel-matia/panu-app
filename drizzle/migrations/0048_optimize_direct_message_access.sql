CREATE INDEX direct_conversations_user_high_idx ON public.direct_conversations(user_high);
CREATE INDEX direct_messages_post_id_idx ON public.direct_messages(post_id);
CREATE INDEX direct_messages_sender_id_idx ON public.direct_messages(sender_id);
DROP POLICY "Participants lisent leur conversation privée" ON public.direct_conversations;
CREATE POLICY "Participants lisent leur conversation privée" ON public.direct_conversations
  FOR SELECT TO authenticated USING (user_low = (select auth.uid()) OR user_high = (select auth.uid()));
DROP POLICY "Participants lisent leurs messages privés" ON public.direct_messages;
CREATE POLICY "Participants lisent leurs messages privés" ON public.direct_messages
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.direct_conversations c
    WHERE c.id = conversation_id AND (c.user_low = (select auth.uid()) OR c.user_high = (select auth.uid()))
  ));