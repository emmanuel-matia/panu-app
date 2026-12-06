import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/api/public/push/receipt')({
  server: { handlers: { POST: async ({ request }) => {
    const parsed = z.object({ id: z.string().uuid(), proof: z.string().regex(/^[a-f0-9]{64}$/), opened: z.boolean() }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response('Invalid request', { status: 400 });
    const secret = process.env['PANU_PUSH_WEBHOOK_SECRET'];
    const { validReceiptProof } = await import('@/lib/push.server');
    if (!secret || !validReceiptProof(parsed.data.id, parsed.data.proof, secret)) return new Response('Unauthorized', { status: 401 });
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const existing = await db.from('push_deliveries').select('received_at,opened_at').eq('id', parsed.data.id).maybeSingle();
    if (existing.error || !existing.data) return new Response('Not found', { status: 404 });
    const result = await db.from('push_deliveries').update({ received_at: existing.data.received_at ?? new Date().toISOString(), ...(parsed.data.opened && !existing.data.opened_at ? { opened_at: new Date().toISOString() } : {}) }).eq('id', parsed.data.id);
    return result.error ? new Response('Receipt failed', { status: 503 }) : Response.json({ ok: true });
  } } },
});
