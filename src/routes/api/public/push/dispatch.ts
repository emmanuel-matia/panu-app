import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/api/public/push/dispatch')({
  server: { handlers: { POST: async ({ request }) => {
    const secret = process.env['PANU_PUSH_WEBHOOK_SECRET'];
    const { verifyPushWebhook, dispatchPushEvent } = await import('@/lib/push.server');
    if (!secret || !verifyPushWebhook(request.headers.get('Authorization'), secret)) return new Response('Unauthorized', { status: 401 });
    const parsed = z.union([z.object({ eventId: z.string().uuid() }), z.object({ setup: z.literal(true) })]).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response('Invalid request', { status: 400 });
    if ('setup' in parsed.data) {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const configured = await supabaseAdmin.from('push_dispatch_config').upsert({ id: true, endpoint: 'https://panu.site/api/public/push/dispatch', secret });
      return configured.error ? new Response('Setup failed', { status: 503 }) : Response.json({ configured: true });
    }
    try { await dispatchPushEvent(parsed.data.eventId); return Response.json({ ok: true }); }
    catch (error) { console.error('Push dispatch failed', error instanceof Error ? error.message : 'Error'); return new Response('Dispatch failed', { status: 503 }); }
  } } },
});
