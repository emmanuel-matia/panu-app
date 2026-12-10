import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const registerPush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: z.string().min(20).max(4096), label: z.string().max(80).optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('register_push_device', { _token: data.token, _label: data.label ?? 'Navigateur PANU' });
    if (r.error) throw new Error(r.error.message);
    return { deviceId: r.data, confirmed: true as const };
  });

export const myPushDevices = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const r = await context.supabase.rpc('my_push_devices');
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
});

export const disablePushDevice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('disable_push_device', { _id: data.id });
    if (r.error) throw new Error(r.error.message);
  });

export const ackPush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), opened: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('ack_push_delivery', { _id: data.id, _opened: data.opened });
    if (r.error) throw new Error(r.error.message);
  });

export const adminPushStatus = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const r = await context.supabase.rpc('admin_push_status');
  if (r.error) throw new Error(r.error.message);
  return r.data;
});

export const configurePushDispatch = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const role = await context.supabase.rpc('is_founder', { _uid: context.userId });
  if (role.error || !role.data) throw new Error('Réservé au fondateur');
  const secret = process.env['PANU_PUSH_WEBHOOK_SECRET'];
  if (!secret) throw new Error('Configuration des alertes indisponible');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const r = await supabaseAdmin.from('push_dispatch_config').upsert({ id: true, endpoint: 'https://panu.site/api/public/push/dispatch', secret });
  if (r.error) throw new Error(r.error.message);
  return { configured: true };
});

export const removePush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: z.string().min(20).max(4096) }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('remove_communication_push', { _token: data.token });
    if (r.error) throw new Error(r.error.message);
  });

export const callReachability = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { callReachFor } = await import('./push.server');
    return { reach: await callReachFor(data.id, context.userId) };
  });
