import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

/** Bouton « Refuser » d'une notification d'appel : authentifié par la preuve propre à la livraison, jamais par une session. */
export const Route = createFileRoute('/api/public/push/call-action')({
  server: { handlers: { POST: async ({ request }) => {
    const parsed = z.object({ id: z.string().uuid(), proof: z.string().regex(/^[a-f0-9]{64}$/), action: z.literal('decline') }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response('Invalid request', { status: 400 });
    const secret = process.env['PANU_PUSH_WEBHOOK_SECRET'];
    const { validReceiptProof, declineCallFromPush } = await import('@/lib/push.server');
    if (!secret || !validReceiptProof(parsed.data.id, parsed.data.proof, secret)) return new Response('Unauthorized', { status: 401 });
    try { return Response.json({ declined: await declineCallFromPush(parsed.data.id) }); }
    catch { return new Response('Action failed', { status: 503 }); }
  } } },
});
