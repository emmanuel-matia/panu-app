import { createFileRoute } from '@tanstack/react-router';

// Hourly job: asks Google for refunds and chargebacks. The caller only rings; every fact is read from Google.
export const Route = createFileRoute('/api/public/coins/play-refunds')({
  server: { handlers: { POST: async ({ request }) => {
    const { authenticateCronRequest } = await import('@/integrations/supabase/cron-auth');
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
    try {
      const { syncPlayRefunds } = await import('@/lib/play-refunds.server');
      const result = await syncPlayRefunds();
      return Response.json({ configured: result.configured, refunded: result.refunded, errors: result.errors });
    } catch (error) { console.error('Play refunds sync failed', error instanceof Error ? error.message : 'Error'); return new Response('Sync failed', { status: 503 }); }
  } } },
});
