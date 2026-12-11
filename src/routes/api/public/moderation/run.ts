import { createFileRoute } from '@tanstack/react-router';

// Hourly job: analyses the public contents waiting in the moderation queue. The caller only rings; nothing is read from the request.
export const Route = createFileRoute('/api/public/moderation/run')({
  server: { handlers: { POST: async ({ request }) => {
    const { authenticateCronRequest } = await import('@/integrations/supabase/cron-auth');
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
    try {
      const { processModerationQueue } = await import('@/lib/moderation.server');
      return Response.json(await processModerationQueue(40));
    } catch (error) { console.error('Moderation pass failed', error instanceof Error ? error.message : 'Error'); return new Response('Pass failed', { status: 503 }); }
  } } },
});
